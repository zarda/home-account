import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  FormGroupDirective,
  ReactiveFormsModule,
  ValidationErrors
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Observable, firstValueFrom } from 'rxjs';

import {
  HOUSEHOLD_NAME_MAX_LENGTH,
  HouseholdCleanupError,
  HouseholdPurgeError,
  HouseholdService,
  householdNameValidator,
  inviteEmailValid
} from '../../../core/services/household.service';
import type { LedgerShareProgress } from '../../../core/services/ledger-share.service';
import { INVITE_MAIL_DEADLINE_MS } from '../../../core/services/household-invite-callable';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { NOTIFICATION_DURATION_MS, NotificationService } from '../../../core/services/notification.service';
import { PwaService } from '../../../core/services/pwa.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnalyticsEventParams } from '../../../core/config/analytics-events';
import { memberDisplayName } from '../../../core/utils/person-name.utils';
import {
  ConfirmDialogComponent,
  ConfirmDialogData
} from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MemberChipComponent } from '../../../shared/components/member-chip/member-chip.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';
import { Household, HouseholdInvite, HouseholdInviteMail, HouseholdMember } from '../../../models';
import { writeFailureMessage } from '../household-failure';
import { HouseholdPageFocus, OpenDialog, closeDialogsOnSwitch, sameShownHousehold } from '../household-focus';

/**
 * What an invite's age is allowed beyond the callable's mail deadline
 * (INVITE_MAIL_DEADLINE_MS) before a `failed` reads as final: the callable
 * charges the mail budget before it sends and records the outcome after, and
 * the two clocks compared here, the server's stamp and this device's, need
 * not agree.
 */
export const INVITE_MAIL_MARGIN_MS = 30_000;

const INVITE_MAIL_SETTLE_MS = INVITE_MAIL_DEADLINE_MS + INVITE_MAIL_MARGIN_MS;

/**
 * The word a dissolve's typed confirmation asks for. Kept literal in every
 * language, as the account deletion's is, and named to the reader through the
 * message rather than translated.
 */
const DISSOLVE_CONFIRM_TEXT = 'DELETE';

/** An empty field asks for an address; anything else the callable would refuse is malformed. */
function inviteEmail(control: AbstractControl<string>): ValidationErrors | null {
  if (!control.value.trim()) return { required: true };
  return inviteEmailValid(control.value) ? null : { inviteEmail: true };
}

type HouseholdAction = AnalyticsEventParams<'household_action'>['action'];

/**
 * A leave or dissolve done bar its shared rows says so in two sentences, up
 * as long as an error so the second is still there to be read.
 */
const LONGER_NOTICE = { durationMs: NOTIFICATION_DURATION_MS.error };

/**
 * The purge of the rows a removed member shared into the household
 * (HouseholdService.remove), as the section shows it: running with the
 * removal, failed, or running again at the owner's asking.
 */
interface Removal {
  /** The household the member was removed from. */
  household: Household;
  uid: string;
  /**
   * The name the member gave, as it stood when they were removed. One who
   * gave none is named by the catalog's word each time a line says them, so
   * a language switch says that word anew.
   */
  displayName: string;
  state: 'running' | 'failed' | 'retrying';
  /** Copies purged, of those listed; 0 of 0 until they are. */
  done: number;
  total: number;
}

interface RemovalView extends Removal {
  /** The removal's key among those the section holds (removalKey). */
  key: string;
  /** The member's name where a sentence opens with it: the purge that failed. */
  name: string;
  /**
   * The same where a sentence carries it mid-way: the purge running, and Try
   * again's name, which reads alike for two members who gave no name, as
   * their Remove does.
   */
  nameInline: string;
  /** The line that says how the purge stands, which Try again is described by. */
  statusId: string;
  /** How far the purge has got, 0–100; null until its copies are listed. */
  percent: number | null;
}

/** One removal per member of one household: removed again, a member was a member again. */
const removalKey = (household: Household, uid: string): string => `${household.id}|${uid}`;

/** What became of an invite's mail, as the pending list says it. */
type InviteMailView = 'sent' | 'sending' | 'failed' | 'held';

interface MemberView {
  member: HouseholdMember;
  /**
   * The member as a sentence carries them mid-way (memberDisplayName's inline
   * form), which names their Remove. Two members who gave no name read alike:
   * a member carries no address to tell them apart.
   */
  name: string;
  /** The DOM id of their Remove, where focus goes when a neighbour's row is removed. */
  removeId: string;
  owner: boolean;
  self: boolean;
  removable: boolean;
}

interface InviteView {
  invite: HouseholdInvite;
  expired: boolean;
  expiry: string;
  mail: InviteMailView;
  /** When a `sending` stops being read as one; 0 for every other status. */
  settlesAt: number;
}

/** A row an action removed, and where focus goes once the row has gone. */
interface Departure {
  /** `member:{uid}` or `invite:{id}`. */
  key: string;
  landings: string[];
}

/**
 * What the invite callable answered about the invite it wrote. That invite
 * is the first document under its id whose createdAt is not the one that
 * stood there before the call, so a document the call replaced keeps its own
 * status, and so does one a later invite to the same address writes.
 */
interface MailAnswer {
  mail: HouseholdInviteMail;
  /** The createdAt of the document standing under the id before the call; null when none did. */
  replaced: number | null;
  /** The createdAt of the document the call wrote; null until the list has shown it. */
  createdAt: number | null;
}

/**
 * The household's members, and what each can do about the household: the
 * owner invites by email, withdraws a pending invite, renames the household,
 * removes a member and dissolves it; a member can only leave.
 *
 * Every refusal comes from the service already in the reader's language,
 * the offline one included, and is shown as it came. Every message goes
 * through NotificationService, which announces it: nothing here speaks for
 * itself as well.
 *
 * One action runs at a time. Each is a server round trip whose outcome
 * changes what the others would act on, and a dissolve begun while an
 * invite is in flight could leave that invite standing.
 *
 * Focus is never dropped on the document. Every button stays focusable while
 * an action runs, held rather than disabled, and the action in flight refuses
 * a second press. Remove and Revoke take their own row away, so focus goes on
 * once the row has gone: to a neighbouring member's Remove, or to the
 * heading of what is left. Leave and Dissolve take the whole view away; the
 * page moves focus into the setup that replaces it.
 *
 * Remove, Revoke, Rename, Leave and Dissolve act on the household the page
 * showed when they began, handed to the service by id and generation; an
 * invite, sent as it is asked for, goes to the one shown. A confirm belongs
 * to the household it was opened for: it closes, unanswered, once the page
 * shows another household, another generation of it, or none, and when the
 * section goes. A loss that moves the page on while a Dissolve is being
 * confirmed so never dissolves another household.
 *
 * A removal takes the rows the member shared out of the household after
 * them. The section says so while it runs, and when it fails, with the
 * member already out, offers to try the purge again; either is shown only
 * while the household it was for is, one line for each removal. A leave or
 * dissolve that ended the membership with the account's shared rows still
 * to be taken out is done all the same, and says what is left.
 */
@Component({
  selector: 'app-household-members',
  standalone: true,
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MemberChipComponent,
    ReactiveFormsModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './household-members.component.html',
  styleUrl: './household-members.component.scss'
})
export class HouseholdMembersComponent {
  private readonly household = inject(HouseholdService);
  private readonly notification = inject(NotificationService);
  private readonly translation = inject(TranslationService);
  private readonly dateFormat = inject(DateFormatService);
  private readonly analytics = inject(AnalyticsService);
  private readonly dialog = inject(MatDialog);
  private readonly isOnline = inject(PwaService).isOnline;
  private readonly pageFocus = inject(HouseholdPageFocus);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };
  private readonly departing = signal<Departure | null>(null);
  /**
   * Each removal whose purge is running or failed, by removalKey, in the
   * order they began: one failed stays, with its Try again, while others
   * start, fail or finish.
   */
  private readonly removals = signal<ReadonlyMap<string, Removal>>(new Map());

  /** The confirms open from here, each with the household it was opened for. */
  private readonly confirmsOpen = new Map<OpenDialog, Household | null>();

  readonly isOwner = this.household.isOwner;
  readonly maxLength = HOUSEHOLD_NAME_MAX_LENGTH;

  /** Whether an action is on its way; every control waits for it. */
  readonly pending = signal(false);

  readonly inviteForm = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [inviteEmail] })
  });
  readonly renameForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [householdNameValidator] })
  });
  /**
   * A submit marks its directive submitted, and Material shows an invalid
   * control's error for a submitted form; only the directive's reset clears
   * that, so an emptied field is not refused.
   */
  private readonly inviteDirective = viewChild<FormGroupDirective>('inviteDirective');
  private readonly renameDirective = viewChild<FormGroupDirective>('renameDirective');
  private readonly inviteInput = viewChild<ElementRef<HTMLInputElement>>('inviteInput');

  /**
   * Bumped when a `sending` invite's window closes or the callable answers,
   * so the list reads again: neither is a signal of its own.
   */
  private readonly reread = signal(0);

  /**
   * When this page first saw each provisional `failed`, by this device's
   * clock, keyed by invite id and createdAt: a document rewritten under the
   * same id is another invite.
   */
  private readonly firstSeen = new Map<string, number>();

  /** The callable's answers this session, by invite id. */
  private readonly answers = new Map<string, MailAnswer>();

  /**
   * The purges of the removals from the household shown. Each member is
   * named through the translation service, whose catalog is a signal, so a
   * language switch renames a nameless member in the line and in Try again.
   */
  readonly purges = computed<RemovalView[]>(() => {
    const shown = this.household.household();
    const translate = (key: string) => this.t(key);
    return [...this.removals()]
      .filter(([, removal]) => sameShownHousehold(removal.household, shown))
      .map(([key, removal]) => ({
        ...removal,
        key,
        name: memberDisplayName(removal.displayName, translate),
        nameInline: memberDisplayName(removal.displayName, translate, 'inline'),
        statusId: `household-member-purge-${removal.uid}`,
        percent: removal.total > 0 ? Math.round((100 * removal.done) / removal.total) : null
      }));
  });

  /**
   * Each member's row. The name is read through the translation service,
   * whose catalog is a signal, so a language switch renames a nameless
   * member's Remove.
   */
  readonly memberViews = computed<MemberView[]>(() => {
    const me = this.household.ownMember()?.uid;
    const owner = this.isOwner();
    const translate = (key: string) => this.t(key);
    return this.household.members().map(member => ({
      member,
      name: memberDisplayName(member.displayName, translate, 'inline'),
      removeId: `household-member-remove-${member.uid}`,
      owner: member.role === 'owner',
      self: member.uid === me,
      removable: owner && member.uid !== me && member.role !== 'owner'
    }));
  });

  /**
   * The callable writes an invite as `failed` before it mails and corrects it
   * once the mail settles, so a `failed` younger than the mail's deadline
   * and its margin is still sending, unless the callable has already said
   * what became of it. Its age runs from the earlier of the server's stamp
   * and this page's first sight of it: a device clock running behind the
   * server's would otherwise keep it sending for as long as it runs behind.
   * Expiry is judged when the list last changed, as the setup judges it.
   */
  readonly invites = computed<InviteView[]>(() => {
    this.reread();
    const now = Date.now();
    const invites = this.household.sentInvites();
    const provisional = new Set<string>();
    const views = invites.map((invite): InviteView => {
      const createdAt = invite.createdAt.toMillis();
      const answered = this.answeredMail(invite.id, createdAt);
      let settlesAt = 0;
      if (!answered && invite.mail === 'failed') {
        const key = `${invite.id}:${createdAt}`;
        provisional.add(key);
        const firstSeen = this.firstSeen.get(key) ?? now;
        this.firstSeen.set(key, firstSeen);
        const settles = Math.min(createdAt, firstSeen) + INVITE_MAIL_SETTLE_MS;
        if (settles > now) settlesAt = settles;
      }
      return {
        invite,
        expired: invite.expiresAt.toMillis() <= now,
        expiry: this.dateFormat.formatDate(invite.expiresAt),
        mail: settlesAt ? 'sending' : (answered ?? invite.mail),
        settlesAt
      };
    });

    // Forget what no listed invite can be read by again. An answer waiting
    // for the document its call wrote is kept until the list shows it.
    for (const key of this.firstSeen.keys()) {
      if (!provisional.has(key)) this.firstSeen.delete(key);
    }
    const listed = new Set(invites.map(invite => `${invite.id}:${invite.createdAt.toMillis()}`));
    for (const [id, answer] of this.answers) {
      if (answer.createdAt !== null && !listed.has(`${id}:${answer.createdAt}`)) this.answers.delete(id);
    }
    return views;
  });

  constructor() {
    // A `sending` that nothing corrects has to become `failed` on its own;
    // the list is read again the moment the first such window closes.
    effect(onCleanup => {
      const settles = this.invites().map(view => view.settlesAt).filter(at => at > 0);
      if (settles.length === 0) return;
      // Never more than one window away, so no reading of either clock can
      // ask setTimeout for a delay past its range, which it would fire at once.
      /**
       * Never more than one window away, so no reading of either clock can ask
       * setTimeout for a delay past its range, which it would fire at once.
       */
      const delay = Math.min(INVITE_MAIL_SETTLE_MS, Math.max(0, Math.min(...settles) - Date.now()));
      const timer = setTimeout(() => this.reread.update(n => n + 1), delay);
      onCleanup(() => clearTimeout(timer));
    });

    effect(() => {
      const departure = this.departing();
      if (!departure) return;
      const listed = new Set([
        ...this.memberViews().map(view => `member:${view.member.uid}`),
        ...this.invites().map(view => `invite:${view.invite.id}`)
      ]);
      if (listed.has(departure.key)) return;
      untracked(() => {
        this.departing.set(null);
        focusWhenRendered(this.focus, departure.landings, { onlyIfDropped: true });
      });
    });

    // The field follows the household's name until the owner starts editing
    // it, so a rename made on another device shows here too.
    effect(() => {
      const name = this.household.household()?.name ?? '';
      untracked(() => {
        const control = this.renameForm.controls.name;
        if (!control.dirty) control.setValue(name);
      });
    });

    closeDialogsOnSwitch(() => this.household.household(), this.confirmsOpen, this.focus.destroyRef);
  }

  async invite(): Promise<void> {
    if (this.pending()) return;
    const email = this.inviteForm.controls.email;
    email.markAsTouched();
    if (email.invalid) return;

    const address = email.value.trim();
    const standing = new Map(
      this.household.sentInvites().map(invite => [invite.id, invite.createdAt.toMillis()])
    );
    await this.run('invite', async () => {
      const { inviteId, mail } = await this.household.invite(address);
      this.answers.set(inviteId, { mail, replaced: standing.get(inviteId) ?? null, createdAt: null });
      this.reread.update(n => n + 1);
      // The field stays open while the call is out: whatever was typed since
      // is kept.
      if (email.value.trim() === address) this.clearInvite();
      this.notification.success(
        mail === 'sent'
          ? this.t('household.members.inviteSent', { email: address })
          : this.t('household.members.inviteWaiting', { email: address })
      );
    });
  }

  /**
   * Empties the invite form and leaves it neutral. An Enter sends with focus
   * still in the field, and the blur that ends that focus marks the emptied
   * field touched, which would refuse it. Moving focus out of the field
   * instead would drop it on the document, so the touch is undone each time
   * the field is blurred, until focus moves elsewhere on the page or the owner
   * types in it.
   */
  private clearInvite(): void {
    this.inviteDirective()?.resetForm();
    const input = this.inviteInput()?.nativeElement;
    if (!input || input !== input.ownerDocument.activeElement) return;
    const email = this.inviteForm.controls.email;
    // Registered after the value accessor's own blur listener, so it runs
    // after that touch and before the error state is read again.
    /**
     * Registered after the value accessor's own blur listener, so it runs after
     * that touch and before the error state is read again.
     */
    const settle = (): void => {
      if (email.pristine) email.markAsUntouched();
      // A window or tab switch blurs the field yet leaves it the document's
      // focused element, and focus comes back to it on return. A move within
      // the page has already let go of it by the time blur fires. A typed
      // field stays dirty until the next reset, which leaves nothing to undo.
      if (email.dirty || input.ownerDocument.activeElement !== input) {
        input.removeEventListener('blur', settle);
      }
    };
    input.addEventListener('blur', settle);
  }

  /**
   * Focus goes to the list's heading, never to another Revoke: nothing asks
   * before a revoke, so a repeated Enter would withdraw a second invite.
   */
  async revoke(invite: HouseholdInvite): Promise<void> {
    const opened = this.shownHousehold();
    await this.run('revoke', async () => {
      await this.household.revoke(invite.id, opened);
      this.departing.set({ key: `invite:${invite.id}`, landings: ['#household-pending-title'] });
      this.notification.success(this.t('household.members.revoked'));
    });
  }

  async rename(): Promise<void> {
    if (this.pending()) return;
    const control = this.renameForm.controls.name;
    control.markAsTouched();
    if (control.invalid) return;

    const name = control.value.trim();
    if (name === this.currentHouseholdName()) {
      this.renameDirective()?.resetForm({ name });
      return;
    }
    const opened = this.shownHousehold();
    await this.run('rename', async () => {
      await this.household.rename(name, opened);
      // Pristine again, so the field follows the name the listener brings,
      // unless the owner typed on while the rename was out.
      if (control.value.trim() === name) this.renameDirective()?.resetForm({ name });
      this.notification.success(this.t('household.members.renamed'));
    });
  }

  /**
   * The member goes, then the rows they shared (HouseholdService.remove).
   * Their row goes with the first step, so focus moves on then; the purge's
   * line stays until the second is done. A purge that fails leaves the
   * removal done, and counted, with the offer to try the purge again. A
   * removal refused before the member went leaves no line of its own, and
   * any earlier one for the same member as it was.
   */
  async remove(view: MemberView): Promise<void> {
    if (this.pending() || this.refusedOffline()) return;
    const opened = this.household.household();
    const translate = (key: string) => this.t(key);
    // A member with no name reads as a word, which is capitalised where a
    // sentence opens with it and not where it carries them mid-way. Opening
    // with them: removed, and the purge that failed. Carrying them: the title
    // and the message that asks, and the purge running and done.
    const name = memberDisplayName(view.member.displayName, translate);
    const inline = memberDisplayName(view.member.displayName, translate, 'inline');
    const confirmed = await this.confirm({
      title: this.t('household.members.removeTitle', { name: inline }),
      message: this.t('household.members.removeMessage', { name: inline }),
      confirmLabel: this.t('household.members.removeConfirm'),
      confirmColor: 'warn',
      icon: 'group_remove'
    }, opened);
    if (!confirmed || !opened) return;

    // A confirm stands in front of every Remove, so focus may go on to the
    // next one: pressing it asks again.
    const uid = view.member.uid;
    const removable = this.memberViews().filter(each => each.removable);
    const at = removable.findIndex(each => each.member.uid === uid);
    const landings = [removable[at + 1], removable[at - 1]]
      .filter((each): each is MemberView => each !== undefined)
      .map(each => `#${each.removeId}`);

    const key = removalKey(opened, uid);
    await this.run('remove', async () => {
      this.departing.set({ key: `member:${uid}`, landings: [...landings, '#household-members-title'] });
      const earlier = this.removals().get(key);
      const { displayName } = view.member;
      this.setRemoval(key, { household: opened, uid, displayName, state: 'running', done: 0, total: 0 });
      try {
        await this.household.remove(uid, opened, this.purgeProgress(key));
      } catch (error) {
        if (!(error instanceof HouseholdPurgeError)) {
          this.departing.set(null);
          this.setRemoval(key, earlier);
          throw error;
        }
        this.purgeFailed(key, error);
        return;
      }
      this.setRemoval(key, undefined);
      this.notification.success(this.t('household.members.removed', { name }));
    });
  }

  /**
   * One removal's failed purge, tried again. Its Try again stays, held,
   * while it runs, so focus stays on it; once the purge is done and the
   * line gone, focus lands on the section's heading.
   */
  async retryPurge(key: string): Promise<void> {
    const removal = this.removals().get(key);
    const shown = this.purges().some(view => view.key === key);
    if (!removal || !shown || removal.state !== 'failed' || this.pending() || this.refusedOffline()) return;
    const { household, uid, displayName } = removal;
    await this.hold(async () => {
      this.setRemoval(key, { ...removal, state: 'retrying', done: 0, total: 0 });
      try {
        await this.household.purgeRemoved(uid, household, this.purgeProgress(key));
      } catch (error) {
        this.purgeFailed(key, error);
        return;
      }
      this.setRemoval(key, undefined);
      this.notification.success(
        this.t('household.members.purged', { name: memberDisplayName(displayName, key => this.t(key), 'inline') })
      );
      focusWhenRendered(this.focus, '#household-members-title', { onlyIfDropped: true });
    });
  }

  async leave(): Promise<void> {
    if (this.pending() || this.refusedOffline()) return;
    const opened = this.household.household();
    const name = this.currentHouseholdName();
    const confirmed = await this.confirm({
      title: this.t('household.members.leaveTitle', { name }),
      message: this.t('household.members.leaveMessage'),
      confirmLabel: this.t('household.members.leaveConfirm'),
      confirmColor: 'warn',
      icon: 'logout'
    }, opened);
    if (!confirmed || !opened) return;

    await this.run('leave', async () => {
      const finished = await this.ended(this.household.leave(opened));
      this.pageFocus.afterSwapTo('none');
      if (finished) this.notification.success(this.t('household.members.left', { name }));
      else this.notification.info(this.t('household.members.leftPending', { name }), LONGER_NOTICE);
    });
  }

  /**
   * Gated twice, as the account deletion is: a warning, then the typed word.
   * Nobody's own records go, but every member loses every other's at once,
   * and nothing brings the household back.
   */
  async dissolve(): Promise<void> {
    if (this.pending() || this.refusedOffline()) return;
    const opened = this.household.household();
    const name = this.currentHouseholdName();
    const warned = await this.confirm({
      title: this.t('household.members.dissolveTitle', { name }),
      message: this.t('household.members.dissolveMessage'),
      confirmLabel: this.t('household.members.dissolveContinue'),
      confirmColor: 'warn',
      icon: 'warning'
    }, opened);
    if (!warned) return;
    const typed = await this.confirm({
      title: this.t('household.members.finalTitle'),
      message: this.t('household.members.dissolveTypeConfirm', { text: DISSOLVE_CONFIRM_TEXT, name }),
      confirmLabel: this.t('household.members.dissolveConfirm'),
      confirmColor: 'warn',
      requireText: DISSOLVE_CONFIRM_TEXT
    }, opened);
    if (!typed || !opened) return;

    await this.run('dissolve', async () => {
      const finished = await this.ended(this.household.dissolve(opened));
      this.pageFocus.afterSwapTo('none');
      if (finished) this.notification.success(this.t('household.members.dissolved'));
      else this.notification.info(this.t('household.members.dissolvedPending'), LONGER_NOTICE);
    });
  }

  /** Runs one action, counting it only once it succeeded. */
  private async run(action: HouseholdAction, work: () => Promise<void>): Promise<void> {
    await this.hold(async () => {
      await work();
      this.analytics.trackHouseholdAction({ action });
    });
  }

  /** Holds every control while work runs, and shows what stopped it. */
  private async hold(work: () => Promise<void>): Promise<void> {
    if (this.pending()) return;
    this.pending.set(true);
    try {
      await work();
    } catch (error) {
      this.notification.error(writeFailureMessage(error, key => this.t(key)));
    } finally {
      this.pending.set(false);
    }
  }

  /**
   * Whether an ending of the account's own membership (a leave, a
   * dissolve) finished in full. False when the membership is over with the
   * rows it shared still to be taken out (HouseholdCleanupError): the action
   * is done all the same, and the next tidy finishes it. Anything else is
   * the action failing.
   */
  private async ended(ending: Promise<void>): Promise<boolean> {
    try {
      await ending;
      return true;
    } catch (error) {
      if (error instanceof HouseholdCleanupError) return false;
      throw error;
    }
  }

  /** Sets one removal, or with undefined forgets it. */
  private setRemoval(key: string, removal: Removal | undefined): void {
    this.removals.update(removals => {
      const next = new Map(removals);
      if (removal) next.set(key, removal);
      else next.delete(key);
      return next;
    });
  }

  /** Hands a purge's progress to the removal it belongs to, while the section holds it. */
  private purgeProgress(key: string): LedgerShareProgress {
    return (done, total) => {
      const removal = this.removals().get(key);
      if (removal) this.setRemoval(key, { ...removal, done, total });
    };
  }

  /**
   * A purge that stopped. Its own failure is said with the member's name;
   * anything that refused the retry before it started, in the service's
   * words.
   */
  private purgeFailed(key: string, error: unknown): void {
    const removal = this.removals().get(key);
    if (!removal) return;
    this.setRemoval(key, { ...removal, state: 'failed' });
    this.notification.error(
      error instanceof HouseholdPurgeError
        ? this.t('household.members.purgeFailed', { name: memberDisplayName(removal.displayName, key => this.t(key)) })
        : writeFailureMessage(error, key => this.t(key))
    );
  }

  /**
   * Refuses offline before the first question. The service refuses too, but
   * only once it is called, which for these is after every confirm has been
   * answered; it still catches a connection lost while one is open.
   */
  private refusedOffline(): boolean {
    if (this.isOnline()) return false;
    this.notification.error(this.t('household.errors.offline'));
    return true;
  }

  /**
   * What the callable answered about this document, if it is the one the
   * call wrote. The first document other than the one it replaced is taken
   * as that one, and remembered.
   */
  private answeredMail(inviteId: string, createdAt: number): HouseholdInviteMail | null {
    const answer = this.answers.get(inviteId);
    if (!answer) return null;
    if (answer.createdAt === null && createdAt !== answer.replaced) answer.createdAt = createdAt;
    return answer.createdAt === createdAt ? answer.mail : null;
  }

  /**
   * Asks, for the household `opened`, answering false without asking once
   * the page shows another. The confirm is held among those open from here
   * until it closes.
   */
  private async confirm(data: ConfirmDialogData, opened: Household | null): Promise<boolean> {
    if (!sameShownHousehold(opened, this.household.household())) return false;
    const ref = this.dialog.open(ConfirmDialogComponent, { data });
    this.confirmsOpen.set(ref, opened);
    try {
      const closed: Observable<unknown> = ref.afterClosed();
      return (await firstValueFrom(closed, { defaultValue: undefined })) === true;
    } finally {
      this.confirmsOpen.delete(ref);
    }
  }

  private currentHouseholdName(): string {
    return this.household.household()?.name ?? '';
  }

  /** The household shown, for an action that starts at once. */
  private shownHousehold(): Household | undefined {
    return this.household.household() ?? undefined;
  }

  private t(key: string, params?: Record<string, string | number>): string {
    return this.translation.t(key, params);
  }
}
