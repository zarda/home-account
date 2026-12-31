import { WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { Subject, of } from 'rxjs';

import en from '../../../../assets/i18n/en.json';
import { HouseholdMembersComponent, INVITE_MAIL_MARGIN_MS } from './household-members.component';
import {
  HOUSEHOLD_NAME_MAX_LENGTH,
  HouseholdCleanupError,
  HouseholdError,
  HouseholdPurgeError,
  HouseholdService
} from '../../../core/services/household.service';
import {
  HouseholdInviteResponse,
  INVITE_MAIL_DEADLINE_MS
} from '../../../core/services/household-invite-callable';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';
import { PwaService } from '../../../core/services/pwa.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import {
  accessibleDescription,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  createTranslationStub,
  holdsShownWords,
  pressKey,
  provideNoMotion
} from '../../../core/services/testing';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { namelessOrdinals } from '../../../core/utils/person-name.utils';
import { Household, HouseholdInvite, HouseholdMember } from '../../../models';
import { HouseholdPageFocus } from '../household-focus';

const DAY = 24 * 60 * 60 * 1000;
const CREATED = Timestamp.fromMillis(1_700_000_000_000);

const HOUSEHOLD: Household = { id: 'h1', name: 'The Lins', ownerId: 'alex', createdAt: CREATED };

function member(uid: string, displayName: string, role: HouseholdMember['role'] = 'member'): HouseholdMember {
  return { uid, displayName, role, since: CREATED, joinedAt: CREATED };
}

const alex = member('alex', 'Alex Lin', 'owner');
const sam = member('sam', 'Sam Ito');
const kai = member('kai', 'Kai');

function sentInvite(overrides: Partial<HouseholdInvite> = {}): HouseholdInvite {
  const inviteeUid = overrides.inviteeUid ?? 'robin';
  return {
    id: `h1_${inviteeUid}`,
    householdId: 'h1',
    householdCreatedAt: CREATED,
    householdName: 'The Lins',
    inviterUid: 'alex',
    inviterName: 'Alex Lin',
    inviteeUid,
    inviteeEmail: `${inviteeUid}@example.com`,
    locale: 'en',
    createdAt: Timestamp.fromMillis(Date.now() - DAY),
    expiresAt: Timestamp.fromMillis(Date.now() + 6 * DAY),
    mail: 'sent',
    ...overrides
  };
}

type Actions = Pick<HouseholdService, 'invite' | 'revoke' | 'rename' | 'remove' | 'purgeRemoved' | 'leave' | 'dissolve'>;

describe('HouseholdMembersComponent', () => {
  let fixture: ComponentFixture<HouseholdMembersComponent>;
  let household: WritableSignal<Household | null>;
  let members: WritableSignal<HouseholdMember[]>;
  let ownMember: WritableSignal<HouseholdMember | null>;
  let sentInvites: WritableSignal<HouseholdInvite[]>;
  let online: WritableSignal<boolean>;
  let service: jasmine.SpyObj<Actions>;
  let notification: jasmine.SpyObj<Pick<NotificationService, 'success' | 'error' | 'info'>>;
  let announcer: jasmine.SpyObj<Pick<AnnouncerService, 'announce'>>;
  let analytics: jasmine.SpyObj<Pick<AnalyticsService, 'trackHouseholdAction'>>;
  let dialog: jasmine.SpyObj<Pick<MatDialog, 'open'>>;
  let formatDate: jasmine.Spy;
  let afterSwapTo: jasmine.Spy;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => element().textContent ?? '';
  const memberRows = (): HTMLElement[] => Array.from(element().querySelectorAll<HTMLElement>('.member'));
  const memberRow = (name: string): HTMLElement | undefined =>
    memberRows().find(row => row.querySelector('app-member-chip')?.textContent?.includes(name));
  const inviteRows = (): HTMLElement[] => Array.from(element().querySelectorAll<HTMLElement>('.invite'));
  const mailStatus = (): string => inviteRows()[0]?.querySelector('.invite-mail')?.textContent ?? '';
  const emailInput = (): HTMLInputElement | null => element().querySelector<HTMLInputElement>('input[name="inviteEmail"]');
  const sendButton = (): HTMLButtonElement => element().querySelector<HTMLButtonElement>('button.invite-send')!;
  const renameInput = (): HTMLInputElement | null => element().querySelector<HTMLInputElement>('input[name="householdRename"]');
  const renameButton = (): HTMLButtonElement => element().querySelector<HTMLButtonElement>('button.rename-save')!;
  const button = (selector: string): HTMLButtonElement | null => element().querySelector<HTMLButtonElement>(selector);

  const dialogData = (call = dialog.open.calls.mostRecent()): ConfirmDialogData =>
    (call.args[1] as { data: ConfirmDialogData }).data;

  /** Each dialog in turn answers with the next of these. */
  function answerDialogs(...answers: unknown[]): void {
    const queue = [...answers];
    dialog.open.and.callFake((() => ({ afterClosed: () => of(queue.shift()), close: () => undefined })) as never);
  }

  /** The next dialog, left open until the spec answers it or the component closes it. */
  function holdDialog(): { answer: (value: unknown) => void; close: jasmine.Spy } {
    const closed = new Subject<unknown>();
    const settle = (value?: unknown) => {
      closed.next(value);
      closed.complete();
    };
    const close = jasmine.createSpy('close').and.callFake(settle);
    dialog.open.and.returnValue({ afterClosed: () => closed.asObservable(), close } as never);
    return { answer: settle, close };
  }

  function render(): void {
    fixture.detectChanges();
  }

  /** Lets afterNextRender run: it fires on the app's own tick, which detectChanges alone does not run. */
  async function settleFocus(): Promise<void> {
    render();
    await fixture.whenStable();
    TestBed.tick();
  }

  /** Held while an action runs: marked unavailable, and still focusable. */
  const held = (target: HTMLButtonElement | null | undefined): boolean =>
    target?.getAttribute('aria-disabled') === 'true' && !target.disabled;

  /** Settles the service call a click started, and whatever it did after. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    render();
  }

  /**
   * Settles a chain begun in a callback, past every continuation of its
   * awaits: a macrotask. whenStable answers too early for a chain begun in a
   * dialog's callback, and waits out a `sending` invite's timer, which only
   * the render after the call's answer clears.
   */
  async function drain(): Promise<void> {
    await new Promise(resolve => setTimeout(resolve));
    render();
  }

  async function click(target: HTMLButtonElement | null | undefined): Promise<void> {
    expect(target).withContext('the button is there').toBeTruthy();
    target!.click();
    render();
    await settle();
  }

  function type(input: HTMLInputElement | null, value: string): void {
    input!.value = value;
    input!.dispatchEvent(new Event('input'));
    render();
  }

  function viewAs(viewer: HouseholdMember): void {
    ownMember.set(viewer);
    render();
  }

  beforeEach(async () => {
    household = signal<Household | null>(HOUSEHOLD);
    members = signal<HouseholdMember[]>([alex, sam, kai]);
    ownMember = signal<HouseholdMember | null>(alex);
    sentInvites = signal<HouseholdInvite[]>([]);
    online = signal(true);
    service = jasmine.createSpyObj('HouseholdService', ['invite', 'revoke', 'rename', 'remove', 'purgeRemoved', 'leave', 'dissolve']);
    service.invite.and.resolveTo({ inviteId: 'h1_robin', mail: 'sent' });
    service.revoke.and.resolveTo();
    service.rename.and.resolveTo();
    service.remove.and.resolveTo();
    service.purgeRemoved.and.resolveTo();
    service.leave.and.resolveTo();
    service.dissolve.and.resolveTo();
    notification = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackHouseholdAction']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    answerDialogs(true, true);
    formatDate = jasmine.createSpy('formatDate').and.returnValue('Oct 2, 2026');

    await TestBed.configureTestingModule({
      imports: [HouseholdMembersComponent],
      providers: [
        {
          provide: HouseholdService,
          useValue: {
            ...service,
            household,
            members,
            memberListNumbers: computed(() => namelessOrdinals(members())),
            ownMember,
            isOwner: computed(() => ownMember()?.role === 'owner'),
            sentInvites
          }
        },
        { provide: NotificationService, useValue: notification },
        { provide: AnnouncerService, useValue: announcer },
        { provide: AnalyticsService, useValue: analytics },
        { provide: MatDialog, useValue: dialog },
        { provide: PwaService, useValue: { isOnline: online } },
        { provide: DateFormatService, useValue: { formatDate } },
        { provide: TranslationService, useValue: createTranslationStub() },
        HouseholdPageFocus,
        provideNoMotion()
      ]
    }).compileComponents();

    afterSwapTo = spyOn(TestBed.inject(HouseholdPageFocus), 'afterSwapTo');
    fixture = TestBed.createComponent(HouseholdMembersComponent);
    render();
  });

  describe('the members', () => {
    it('lists every member with their name and role, the owner marked as such', () => {
      expect(element().querySelector('h2')?.textContent).toContain('household.members.title');
      expect(memberRows().length).toBe(3);

      const owner = memberRow('Alex Lin')!;
      expect(owner.querySelector('.member-role')?.textContent).toContain('household.members.roleOwner');
      expect(owner.classList).toContain('is-owner');
      for (const name of ['Sam Ito', 'Kai']) {
        const row = memberRow(name)!;
        expect(row.querySelector('.member-role')?.textContent).withContext(name).toContain('household.members.roleMember');
        expect(row.classList).withContext(name).not.toContain('is-owner');
      }
    });

    it("marks the viewer's own row", () => {
      viewAs(sam);

      expect(memberRow('Sam Ito')?.querySelector('.member-self')?.textContent).toContain('household.members.you');
      expect(memberRow('Alex Lin')?.querySelector('.member-self')).toBeNull();
      expect(memberRow('Kai')?.querySelector('.member-self')).toBeNull();
    });

    it("offers the owner Remove on every other member's row, never on its own", () => {
      expect(memberRow('Alex Lin')?.querySelector('button.member-remove')).toBeNull();
      expect(memberRow('Sam Ito')?.querySelector('button.member-remove')).not.toBeNull();
      expect(memberRow('Kai')?.querySelector('button.member-remove')).not.toBeNull();
    });

    it('offers a member no Remove at all', () => {
      viewAs(sam);

      expect(element().querySelectorAll('button.member-remove').length).toBe(0);
    });

    it('names each Remove by its member, one who gave no name by the word a sentence carries mid-way, and describes it by nothing that repeats them', () => {
      members.set([alex, sam, member('kai', '  ')]);
      render();

      const removes = Array.from(element().querySelectorAll<HTMLButtonElement>('button.member-remove'));
      expect(removes.map(remove => remove.getAttribute('aria-label'))).toEqual([
        `household.members.removeNamed:${JSON.stringify({ name: 'Sam Ito' })}`,
        `household.members.removeNamed:${JSON.stringify({ name: 'household.unnamedMemberInline' })}`
      ]);
      for (const remove of removes) {
        expect(remove.hasAttribute('aria-describedby')).withContext(remove.getAttribute('aria-label')!).toBeFalse();
      }
    });

    it('tells two members who gave no name apart by their order in the list, on each chip and each Remove, and numbers a lone one not at all', () => {
      const numbered = (key: string, n: number): string => `${key}:${JSON.stringify({ n })}`;
      members.set([alex, member('kai', '  '), sam, member('lee', '')]);
      render();

      const removes = Array.from(element().querySelectorAll<HTMLButtonElement>('button.member-remove'));
      expect(removes.map(remove => remove.getAttribute('aria-label'))).toEqual([
        `household.members.removeNamed:${JSON.stringify({ name: numbered('household.unnamedMemberInlineNumbered', 1) })}`,
        `household.members.removeNamed:${JSON.stringify({ name: 'Sam Ito' })}`,
        `household.members.removeNamed:${JSON.stringify({ name: numbered('household.unnamedMemberInlineNumbered', 2) })}`
      ]);
      expect(memberRows().map(row => row.querySelector('.member-name')?.textContent?.trim())).toEqual([
        'Alex Lin',
        numbered('household.unnamedMemberNumbered', 1),
        'Sam Ito',
        numbered('household.unnamedMemberNumbered', 2)
      ]);

      members.set([alex, member('kai', '  '), sam]);
      render();

      expect(memberRows().map(row => row.querySelector('.member-name')?.textContent?.trim()))
        .withContext('one nameless member')
        .toEqual(['Alex Lin', 'household.unnamedMember', 'Sam Ito']);
    });

    it("keeps the number a nameless member was removed under in the confirm, the purge line, Try again's name and the notice, whatever the one left reads", async () => {
      const numbered = (key: string, n: number): string => `${key}:${JSON.stringify({ n })}`;
      const START = JSON.stringify({ name: numbered('household.unnamedMemberNumbered', 2) });
      const INLINE = JSON.stringify({ name: numbered('household.unnamedMemberInlineNumbered', 2) });
      members.set([alex, member('kai', '  '), member('lee', '')]);
      render();
      service.remove.and.callFake((async () => {
        members.set([alex, member('kai', '  ')]);
        throw new HouseholdPurgeError('household.errors.purge');
      }) as never);

      await click(element().querySelectorAll<HTMLButtonElement>('button.member-remove')[1]);
      await drain();
      render();

      expect(dialogData().title).toBe(`household.members.removeTitle:${INLINE}`);
      expect(notification.error).toHaveBeenCalledOnceWith(`household.members.purgeFailed:${START}`);
      expect(element().querySelector('.member-purge p')?.textContent).toContain(`household.members.purgeFailed:${START}`);
      expect(element().querySelector('button.member-purge-retry')?.getAttribute('aria-label'))
        .toBe(`household.members.purgeRetryNamed:${INLINE}`);
      expect(element().querySelector('button.member-remove')?.getAttribute('aria-label'))
        .withContext('the one left')
        .toBe(`household.members.removeNamed:${JSON.stringify({ name: 'household.unnamedMemberInline' })}`);
    });

    describe('removing one', () => {
      const remove = () => click(memberRow('Sam Ito')?.querySelector<HTMLButtonElement>('button.member-remove'));

      it('asks first, in a warning naming them', async () => {
        answerDialogs(false);
        await remove();

        expect(dialog.open).toHaveBeenCalledTimes(1);
        expect(dialog.open.calls.mostRecent().args[0]).toBe(ConfirmDialogComponent);
        expect(dialogData().title).toBe(`household.members.removeTitle:${JSON.stringify({ name: 'Sam Ito' })}`);
        expect(dialogData().message).toBe(`household.members.removeMessage:${JSON.stringify({ name: 'Sam Ito' })}`);
        expect(dialogData().confirmLabel).toBe('household.members.removeConfirm');
        expect(dialogData().confirmColor).toBe('warn');
        expect(service.remove).not.toHaveBeenCalled();
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('hands the confirm a long name whole in its title, one word of sixty letters, for the dialog to break', async () => {
        const longName = 'Wolfeschlegelstein'.repeat(4).slice(0, 60);
        members.set([alex, member('sam', longName)]);
        render();
        answerDialogs(false);
        await click(memberRow(longName)?.querySelector<HTMLButtonElement>('button.member-remove'));

        expect(dialog.open.calls.mostRecent().args[0]).toBe(ConfirmDialogComponent);
        expect(dialogData().title).toBe(`household.members.removeTitle:${JSON.stringify({ name: longName })}`);
      });

      it('removes that member on a confirm, says so, and counts it once', async () => {
        await remove();

        expect(service.remove).toHaveBeenCalledOnceWith('sam', HOUSEHOLD, jasmine.any(Function));
        expect(notification.success).toHaveBeenCalledOnceWith(
          `household.members.removed:${JSON.stringify({ name: 'Sam Ito' })}`
        );
        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'remove' });
      });

      it('names a member without a name generically, in the form each sentence needs', async () => {
        members.set([alex, member('sam', '  ')]);
        render();
        await click(element().querySelector<HTMLButtonElement>('button.member-remove'));

        expect(dialogData().title).toBe(
          `household.members.removeTitle:${JSON.stringify({ name: 'household.unnamedMemberInline' })}`
        );
        expect(dialogData().message).toBe(
          `household.members.removeMessage:${JSON.stringify({ name: 'household.unnamedMemberInline' })}`
        );
        expect(notification.success).toHaveBeenCalledOnceWith(
          `household.members.removed:${JSON.stringify({ name: 'household.unnamedMember' })}`
        );
      });

      describe('where focus goes', () => {
        const removeOf = (name: string): HTMLButtonElement =>
          memberRow(name)!.querySelector<HTMLButtonElement>('button.member-remove')!;

        async function removeWithFocus(name: string, left: HouseholdMember[]): Promise<void> {
          const target = removeOf(name);
          target.focus();
          await click(target);
          expect(document.activeElement).withContext('held, Remove keeps focus until its row goes').toBe(target);
          members.set(left);
          await settleFocus();
        }

        it("moves on to the next member's Remove once the removed member's row goes", async () => {
          await removeWithFocus('Sam Ito', [alex, kai]);

          expect(document.activeElement).toBe(removeOf('Kai'));
        });

        it("asks about no one else for an Enter held through the hand-off to the next Remove", async () => {
          await removeWithFocus('Sam Ito', [alex, kai]);
          expect(document.activeElement).withContext("focus, on Kai's Remove").toBe(removeOf('Kai'));

          for (const n of [1, 2, 3]) {
            const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true });
            await settle();
            expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
          }
          expect(dialog.open).withContext('the confirms asked').toHaveBeenCalledTimes(1);
          expect(service.remove).toHaveBeenCalledOnceWith('sam', HOUSEHOLD, jasmine.any(Function));
        });

        it('moves back to the one before when the last is removed', async () => {
          await removeWithFocus('Kai', [alex, sam]);

          expect(document.activeElement).toBe(removeOf('Sam Ito'));
        });

        it("moves to the section's heading when no other member can be removed", async () => {
          members.set([alex, sam]);
          render();
          await removeWithFocus('Sam Ito', [alex]);

          const heading = element().querySelector<HTMLElement>('#household-members-title');
          expect(document.activeElement).toBe(heading);
          expect(heading?.getAttribute('tabindex')).withContext('script can focus it, Tab does not').toBe('-1');
        });

        it('stays on Remove, no longer held, when the service refuses', async () => {
          service.remove.and.rejectWith(new HouseholdError('household.errors.notOwner'));
          const target = removeOf('Sam Ito');
          target.focus();
          await click(target);
          await settleFocus();

          expect(document.activeElement).toBe(target);
          expect(target.getAttribute('aria-disabled')).not.toBe('true');
        });

        it('leaves focus where the owner moved it while the row was going', async () => {
          const target = removeOf('Sam Ito');
          target.focus();
          await click(target);
          const kaiRemove = removeOf('Kai');
          kaiRemove.focus();
          members.set([alex, kai]);
          await settleFocus();

          expect(document.activeElement).toBe(kaiRemove);
        });
      });

      it("shows a refusal in the service's words, and nothing else", async () => {
        service.remove.and.rejectWith(new HouseholdError('household.errors.notOwner'));
        await remove();

        expect(notification.error).toHaveBeenCalledOnceWith('household.errors.notOwner');
        expect(notification.success).not.toHaveBeenCalled();
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('cannot start offline: the offline refusal comes before any question', async () => {
        online.set(false);
        await remove();

        expect(dialog.open).not.toHaveBeenCalled();
        expect(service.remove).not.toHaveBeenCalled();
        expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
        expect(notification.success).not.toHaveBeenCalled();
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('shows the offline refusal the service gives for a connection lost while the owner was asked', async () => {
        service.remove.and.rejectWith(new HouseholdError('household.errors.offline'));
        await remove();

        expect(service.remove).toHaveBeenCalledTimes(1);
        expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
        expect(notification.success).not.toHaveBeenCalled();
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('says to reload when the failure the service worded was a shut-down client (#675)', async () => {
        service.remove.and.rejectWith(new HouseholdError('errors.generic', { cause: new ClientShutDownError() }));
        await remove();

        expect(notification.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
        expect(notification.success).not.toHaveBeenCalled();
      });

      describe('the rows they shared', () => {
        const purge = (): HTMLElement | null => element().querySelector<HTMLElement>('.member-purge');
        const bar = (): HTMLElement | null => purge()?.querySelector<HTMLElement>('mat-progress-bar') ?? null;
        const retry = (): HTMLButtonElement | null => button('button.member-purge-retry');
        const PURGING = `household.members.purging:${JSON.stringify({ name: 'Sam Ito' })}`;
        const PURGE_FAILED = `household.members.purgeFailed:${JSON.stringify({ name: 'Sam Ito' })}`;

        it('shows the purge while it runs, and how far it has got', async () => {
          let finish!: () => void;
          service.remove.and.callFake(((_uid: string, _household: unknown, progress: (done: number, total: number) => void) => {
            progress(0, 4);
            progress(2, 4);
            return new Promise<void>(resolve => (finish = resolve));
          }) as never);
          await remove();

          expect(purge()?.textContent).toContain(PURGING);
          expect(bar()?.getAttribute('aria-valuenow')).toBe('50');
          expect(bar()?.getAttribute('aria-labelledby')).toBe(purge()?.querySelector('p')?.id ?? 'none');

          finish();
          await drain();

          expect(purge()).toBeNull();
          expect(notification.success).toHaveBeenCalledOnceWith(
            `household.members.removed:${JSON.stringify({ name: 'Sam Ito' })}`
          );
        });

        it('says so when the member is out but their rows are not, counts the removal, and offers to try the purge again', async () => {
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          await remove();
          await drain();

          expect(notification.error).toHaveBeenCalledOnceWith(PURGE_FAILED);
          expect(notification.success).not.toHaveBeenCalled();
          expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'remove' });
          expect(purge()?.textContent).toContain(PURGE_FAILED);
          expect(retry()?.textContent).toContain('household.members.purgeRetry');
        });

        it('tries the purge alone again, in the household it was for, and lands focus on the heading once it is done', async () => {
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          await remove();
          await drain();
          retry()!.focus();

          await click(retry());
          await settleFocus();

          expect(service.remove).toHaveBeenCalledTimes(1);
          expect(service.purgeRemoved).toHaveBeenCalledOnceWith('sam', HOUSEHOLD, jasmine.any(Function));
          expect(purge()).toBeNull();
          expect(notification.success).toHaveBeenCalledOnceWith(
            `household.members.purged:${JSON.stringify({ name: 'Sam Ito' })}`
          );
          expect(document.activeElement).toBe(element().querySelector<HTMLElement>('#household-members-title'));
          expect(analytics.trackHouseholdAction).toHaveBeenCalledTimes(1);
        });

        it('leaves focus where the owner moved it while the purge was tried again', async () => {
          const elsewhere = document.body.appendChild(document.createElement('button'));
          elsewhere.type = 'button';
          try {
            service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
            await remove();
            await drain();
            let finish!: () => void;
            service.purgeRemoved.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
            retry()!.focus();
            await click(retry());
            elsewhere.focus();

            finish();
            await settleFocus();

            expect(purge()).withContext('the purge line, gone').toBeNull();
            expect(document.activeElement).toBe(elsewhere);
          } finally {
            elsewhere.remove();
          }
        });

        describe('of a member without a name', () => {
          const START = JSON.stringify({ name: 'household.unnamedMember' });
          const INLINE = JSON.stringify({ name: 'household.unnamedMemberInline' });
          const removeNameless = async (): Promise<void> => {
            members.set([alex, member('sam', '  ')]);
            render();
            await click(element().querySelector<HTMLButtonElement>('button.member-remove'));
          };

          it("reads the word the sentence needs: mid-way while the rows go and in Try again's name, first once the removal is said", async () => {
            let rejectRemoval!: () => void;
            service.remove.and.callFake((() =>
              new Promise<void>((_resolve, reject) => (rejectRemoval = () => reject(new HouseholdPurgeError('household.errors.purge'))))) as never);
            await removeNameless();

            expect(purge()?.textContent).toContain(`household.members.purging:${INLINE}`);

            rejectRemoval();
            await drain();

            expect(notification.error).toHaveBeenCalledOnceWith(`household.members.purgeFailed:${START}`);
            expect(purge()?.textContent).toContain(`household.members.purgeFailed:${START}`);
            expect(retry()?.getAttribute('aria-label'))
              .withContext('Try again carries them mid-way')
              .toBe(`household.members.purgeRetryNamed:${INLINE}`);

            await click(retry());
            await drain();

            expect(notification.success).toHaveBeenCalledOnceWith(`household.members.purged:${INLINE}`);
          });

          it("reads the word in the language switched to, in the line, in Try again's name and once the purge is done", async () => {
            const locale = signal('en');
            Object.assign(TestBed.inject(TranslationService), {
              t: (key: string, params?: Record<string, string | number>) =>
                params ? `${locale()}:${key}:${JSON.stringify(params)}` : `${locale()}:${key}`,
              currentLocale: locale
            });
            const said = (key: string, word: string): string => `ja:${key}:${JSON.stringify({ name: `ja:${word}` })}`;
            service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
            await removeNameless();
            await drain();

            locale.set('ja');
            render();

            expect(purge()?.querySelector('p')?.textContent)
              .withContext('the line says it in the language read now')
              .toContain(said('household.members.purgeFailed', 'household.unnamedMember'));
            expect(retry()?.getAttribute('aria-label'))
              .withContext("Try again's name holds no word of the language read before")
              .toBe(said('household.members.purgeRetryNamed', 'household.unnamedMemberInline'));

            await click(retry());
            await drain();

            expect(notification.success).toHaveBeenCalledOnceWith(said('household.members.purged', 'household.unnamedMemberInline'));
          });
        });

        it('keeps the offer, and focus on it, when the purge fails again', async () => {
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          service.purgeRemoved.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          await remove();
          await drain();
          const target = retry()!;
          target.focus();

          await click(target);
          await drain();

          expect(notification.error.calls.allArgs()).toEqual([[PURGE_FAILED], [PURGE_FAILED]]);
          expect(retry()).toBe(target);
          expect(document.activeElement).toBe(target);
        });

        it('says to reload when a shut-down client refuses the retry before the purge starts (#675)', async () => {
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          await remove();
          await drain();
          notification.error.calls.reset();
          service.purgeRemoved.and.rejectWith(new HouseholdError('errors.generic', { cause: new ClientShutDownError() }));

          await click(retry());
          await drain();

          expect(notification.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
          expect(notification.success).not.toHaveBeenCalled();
        });

        it("keeps the purge's own words, with the member's name, when a shut-down client is what stopped it (#675)", async () => {
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge', { cause: new ClientShutDownError() }));
          await remove();
          await drain();

          expect(notification.error.calls.allArgs()).toEqual([[PURGE_FAILED]]);
        });

        it('ties Try again to the line that says what it retries, failed and held', async () => {
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          service.purgeRemoved.and.returnValue(new Promise<void>(() => undefined));
          await remove();
          await drain();
          const status = purge()?.querySelector('p')?.id;
          expect(status).toBeTruthy();
          expect(retry()?.getAttribute('aria-describedby')).toBe(status!);

          await click(retry());

          expect(held(retry())).toBeTrue();
          expect(retry()?.getAttribute('aria-describedby')).toBe(status!);
        });

        it("keeps each failed purge's own Try again when another removal starts, fails before its member is out, or fails its purge too", async () => {
          const purges = (): HTMLElement[] => Array.from(element().querySelectorAll<HTMLElement>('.member-purge'));
          const removeKai = () => click(memberRow('Kai')?.querySelector<HTMLButtonElement>('button.member-remove'));
          const KAI_FAILED = `household.members.purgeFailed:${JSON.stringify({ name: 'Kai' })}`;
          answerDialogs(true, true, true);
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          await remove();
          await drain();

          service.remove.and.rejectWith(new HouseholdError('household.errors.offline'));
          await removeKai();
          await drain();

          expect(purges().map(line => line.textContent)).toEqual([jasmine.stringContaining(PURGE_FAILED)]);

          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          await removeKai();
          await drain();

          expect(purges().map(line => line.textContent)).toEqual([
            jasmine.stringContaining(PURGE_FAILED),
            jasmine.stringContaining(KAI_FAILED)
          ]);
          const ids = purges().map(line => line.querySelector('p')?.id);
          expect(new Set(ids).size).withContext('each line has its own id').toBe(2);

          await click(purges()[1].querySelector<HTMLButtonElement>('button.member-purge-retry'));
          await drain();

          expect(service.purgeRemoved).toHaveBeenCalledOnceWith('kai', HOUSEHOLD, jasmine.any(Function));
          expect(purges().map(line => line.textContent)).toEqual([jasmine.stringContaining(PURGE_FAILED)]);
          expect(retry()).not.toBeNull();
        });

        it('shows the purge only while the household it was for is shown', async () => {
          service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
          await remove();
          await drain();

          household.set({ ...HOUSEHOLD, id: 'h2', name: 'Flat' });
          render();
          expect(purge()).toBeNull();

          household.set(HOUSEHOLD);
          render();
          expect(retry()).not.toBeNull();
        });
      });
    });
  });

  describe('a confirm and the household it was opened for', () => {
    const OTHER: Household = { ...HOUSEHOLD, id: 'h2', name: 'Flat' };

    it('closes an open confirm once the page shows another household, and asks nothing of the service', async () => {
      viewAs(sam);
      const confirm = holdDialog();
      button('button.household-leave')!.click();
      render();

      household.set(OTHER);
      render();
      await drain();

      expect(confirm.close).toHaveBeenCalled();
      expect(service.leave).not.toHaveBeenCalled();
      expect(notification.success).not.toHaveBeenCalled();
    });

    it('never dissolves another household when a loss moves the page on while a dissolve is being confirmed', async () => {
      const warning = holdDialog();
      button('button.household-dissolve')!.click();
      render();

      household.set(OTHER);
      render();
      await drain();

      expect(warning.close).toHaveBeenCalled();
      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(service.dissolve).not.toHaveBeenCalled();
    });

    it('closes the typed confirmation too, and for another generation of the same household', async () => {
      const typed = new Subject<unknown>();
      const close = jasmine.createSpy('close').and.callFake((value?: unknown) => {
        typed.next(value);
        typed.complete();
      });
      dialog.open.and.returnValues(
        { afterClosed: () => of(true), close: () => undefined } as never,
        { afterClosed: () => typed.asObservable(), close } as never
      );
      button('button.household-dissolve')!.click();
      await drain();
      expect(dialog.open).toHaveBeenCalledTimes(2);

      household.set({ ...HOUSEHOLD, createdAt: Timestamp.fromMillis(1_800_000_000_000) });
      render();
      await drain();

      expect(close).toHaveBeenCalled();
      expect(service.dissolve).not.toHaveBeenCalled();
    });

    it('closes an open remove confirm on a switch, and removes no one', async () => {
      const confirm = holdDialog();
      memberRow('Sam Ito')!.querySelector<HTMLButtonElement>('button.member-remove')!.click();
      render();

      household.set(OTHER);
      render();
      await drain();

      expect(confirm.close).toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    });

    it('hands the service the household it was opened for, even when the page moves on as the confirm is answered', async () => {
      viewAs(sam);
      const confirm = holdDialog();
      button('button.household-leave')!.click();
      render();

      confirm.answer(true);
      household.set(OTHER);
      await drain();

      expect(service.leave).toHaveBeenCalledOnceWith(HOUSEHOLD);
    });

    it('closes an open confirm when the section goes', async () => {
      viewAs(sam);
      const confirm = holdDialog();
      button('button.household-leave')!.click();
      render();

      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve));

      expect(confirm.close).toHaveBeenCalled();
      expect(service.leave).not.toHaveBeenCalled();
    });
  });

  describe('the invite form', () => {
    it('is not offered to a member', () => {
      viewAs(sam);

      expect(emailInput()).toBeNull();
      expect(text()).not.toContain('household.members.inviteTitle');
    });

    it('asks for an email address the browser can fill in', () => {
      const input = emailInput()!;

      expect(text()).toContain('household.members.inviteTitle');
      expect(input.type).toBe('email');
      expect(input.getAttribute('autocomplete')).toBe('email');
      expect(input.closest('mat-form-field')?.querySelector('mat-label')?.textContent).toContain('household.members.emailLabel');
    });

    for (const bad of ['robin', 'robin@', '@example.com', 'robin@@example.com', 'rob in@example.com', `${'r'.repeat(250)}@x.io`]) {
      it(`refuses ${JSON.stringify(bad.length > 40 ? `${bad.slice(0, 12)}…` : bad)} inline, without asking the service`, async () => {
        type(emailInput(), bad);
        await click(sendButton());

        expect(service.invite).not.toHaveBeenCalled();
        expect(element().querySelector('mat-error')?.textContent).toContain('household.errors.email');
        expect(notification.error).not.toHaveBeenCalled();
      });
    }

    it('asks for an address when there is none', async () => {
      await click(sendButton());

      expect(service.invite).not.toHaveBeenCalled();
      expect(element().querySelector('mat-error')?.textContent).toContain('household.members.emailRequired');
    });

    it('invites the trimmed address, and clears the form', async () => {
      type(emailInput(), '  Robin@Example.com ');
      await click(sendButton());

      expect(service.invite).toHaveBeenCalledOnceWith('Robin@Example.com');
      expect(emailInput()!.value).toBe('');
      expect(element().querySelector('mat-error')).withContext('the cleared field is not refused').toBeNull();
      expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'invite' });
    });

    describe('sent with focus still in the field', () => {
      /** Enter's implicit submission: the form submits and focus stays in the field. */
      async function sendByEnter(input: HTMLInputElement, address: string): Promise<void> {
        input.focus();
        type(input, address);
        element().querySelector('form.invite-form')!.dispatchEvent(new Event('submit'));
        render();
        await settle();
      }

      /**
       * Focus moves to another control on the page, the send button standing in
       * for it. Whether that move fires a real blur depends on the headless
       * window having focus, so one is dispatched only when it did not.
       */
      function leave(input: HTMLInputElement): void {
        let blurred = false;
        input.addEventListener('blur', () => (blurred = true), { once: true });
        sendButton().focus();
        expect(document.activeElement).withContext('focus has left the field').toBe(sendButton());
        if (!blurred) input.dispatchEvent(new FocusEvent('blur'));
        render();
      }

      /** A window or tab switch blurs the field while it stays the document's focused element. */
      function switchAway(input: HTMLInputElement): void {
        input.dispatchEvent(new FocusEvent('blur'));
        render();
        expect(document.activeElement).withContext('the field keeps the document focus').toBe(input);
      }

      /** Coming back to the window hands focus back to the field. */
      function switchBack(input: HTMLInputElement): void {
        input.dispatchEvent(new FocusEvent('focus'));
        render();
      }

      it('leaves the cleared field neutral once focus leaves it', async () => {
        const input = emailInput()!;
        await sendByEnter(input, 'robin@example.com');

        expect(service.invite).toHaveBeenCalledOnceWith('robin@example.com');
        expect(input.value).toBe('');
        expect(document.activeElement).toBe(input);

        leave(input);

        expect(element().querySelector('mat-error')).withContext('the emptied field is not refused on leaving it').toBeNull();
        expect(input.closest('mat-form-field')!.classList).not.toContain('mat-form-field-invalid');
      });

      it('stays neutral through a window or tab switch, and when focus leaves it after the return', async () => {
        const input = emailInput()!;
        await sendByEnter(input, 'robin@example.com');

        switchAway(input);

        expect(element().querySelector('mat-error')).withContext('the switch away does not refuse the emptied field').toBeNull();

        switchBack(input);
        leave(input);

        expect(element().querySelector('mat-error')).withContext('leaving it after the return does not refuse it either').toBeNull();
        expect(input.closest('mat-form-field')!.classList).not.toContain('mat-form-field-invalid');
      });

      it('keeps nothing for a later visit once focus has left the field', async () => {
        const input = emailInput()!;
        await sendByEnter(input, 'robin@example.com');
        leave(input);

        input.focus();
        leave(input);

        expect(element().querySelector('mat-error')?.textContent)
          .withContext('an empty field visited and left asks for an address, as on the first visit')
          .toContain('household.members.emailRequired');
      });

      it('still refuses what the owner typed after the send, once they leave it', async () => {
        const input = emailInput()!;
        await sendByEnter(input, 'robin@example.com');

        type(input, 'x');
        leave(input);

        expect(element().querySelector('mat-error')?.textContent).toContain('household.errors.email');
      });

      it('keeps nothing for a later visit when the send moved focus away first', async () => {
        type(emailInput(), 'robin@example.com');
        sendButton().focus();
        await click(sendButton());
        expect(emailInput()!.value).toBe('');

        const input = emailInput()!;
        input.focus();
        leave(input);

        expect(element().querySelector('mat-error')?.textContent)
          .withContext('an empty field visited and left asks for an address, as on the first visit')
          .toContain('household.members.emailRequired');
      });
    });

    it('says the invite was emailed when it was', async () => {
      type(emailInput(), 'robin@example.com');
      await click(sendButton());

      expect(notification.success).toHaveBeenCalledOnceWith(
        `household.members.inviteSent:${JSON.stringify({ email: 'robin@example.com' })}`
      );
    });

    for (const mail of ['failed', 'held'] as const) {
      it(`says the invite is waiting in the app when its mail ${mail === 'held' ? 'was held' : 'failed'}`, async () => {
        service.invite.and.resolveTo({ inviteId: 'h1_robin', mail } satisfies HouseholdInviteResponse);
        type(emailInput(), 'robin@example.com');
        await click(sendButton());

        expect(notification.success).toHaveBeenCalledOnceWith(
          `household.members.inviteWaiting:${JSON.stringify({ email: 'robin@example.com' })}`
        );
        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'invite' });
      });
    }

    it("shows a refusal in the service's words, keeps the address, and counts nothing", async () => {
      service.invite.and.rejectWith(new HouseholdError('household.errors.noAccount'));
      type(emailInput(), 'robin@example.com');
      await click(sendButton());

      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.noAccount');
      expect(notification.success).not.toHaveBeenCalled();
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      expect(emailInput()!.value).toBe('robin@example.com');
    });

    it("shows the service's no-reason default as it came, keeping the address", async () => {
      service.invite.and.rejectWith(new HouseholdError('errors.generic'));
      type(emailInput(), 'robin@example.com');
      await click(sendButton());

      expect(notification.error).toHaveBeenCalledOnceWith('errors.generic');
      expect(notification.success).not.toHaveBeenCalled();
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      expect(emailInput()!.value).toBe('robin@example.com');
    });

    it('shows any other failure as the generic copy', async () => {
      service.invite.and.rejectWith(new Error('User not authenticated'));
      type(emailInput(), 'robin@example.com');
      await click(sendButton());

      expect(notification.error).toHaveBeenCalledOnceWith('errors.generic');
    });

    it('keeps an address typed while the invite was on its way', async () => {
      let finish!: (response: HouseholdInviteResponse) => void;
      service.invite.and.returnValue(new Promise(resolve => (finish = resolve)));
      type(emailInput(), 'robin@example.com');
      sendButton().click();
      render();
      type(emailInput(), 'jo@example.com');

      finish({ inviteId: 'h1_robin', mail: 'sent' });
      await settle();

      expect(service.invite).toHaveBeenCalledOnceWith('robin@example.com');
      expect(emailInput()!.value).toBe('jo@example.com');
      expect(notification.success).toHaveBeenCalledOnceWith(
        `household.members.inviteSent:${JSON.stringify({ email: 'robin@example.com' })}`
      );
    });

    it('does not send a second invite while one is on its way', async () => {
      let finish!: (response: HouseholdInviteResponse) => void;
      service.invite.and.returnValue(new Promise(resolve => (finish = resolve)));
      type(emailInput(), 'robin@example.com');
      sendButton().click();
      render();

      expect(held(sendButton())).toBe(true);
      sendButton().click();
      element().querySelector('form.invite-form')!.dispatchEvent(new Event('submit'));
      render();

      expect(service.invite).toHaveBeenCalledTimes(1);
      finish({ inviteId: 'h1_robin', mail: 'sent' });
      await settle();

      expect(held(sendButton())).toBe(false);
    });
  });

  describe('the pending invites', () => {
    it('are not shown to a member', () => {
      sentInvites.set([sentInvite()]);
      viewAs(sam);

      expect(inviteRows().length).toBe(0);
      expect(text()).not.toContain('household.members.pendingTitle');
    });

    it('say there are none', () => {
      expect(text()).toContain('household.members.pendingTitle');
      expect(text()).toContain('household.members.noPending');
    });

    it('list each invite with its address, its expiry and what became of its mail', () => {
      const emailed = sentInvite();
      sentInvites.set([
        emailed,
        sentInvite({ inviteeUid: 'jo', mail: 'held' }),
        sentInvite({ inviteeUid: 'lee', mail: 'failed' })
      ]);
      render();

      expect(inviteRows().length).toBe(3);
      const [first, second, third] = inviteRows();
      expect(first.querySelector('.invite-email')?.textContent).toContain('robin@example.com');
      expect(first.textContent).toContain(`household.members.expires:${JSON.stringify({ date: 'Oct 2, 2026' })}`);
      expect(formatDate).toHaveBeenCalledWith(emailed.expiresAt);
      expect(first.querySelector('.invite-mail')?.textContent).toContain('household.members.mailSent');
      expect(second.querySelector('.invite-mail')?.textContent).toContain('household.members.mailHeld');
      expect(third.querySelector('.invite-mail')?.textContent).toContain('household.members.mailFailed');
      expect(text()).not.toContain('household.members.noPending');
    });

    it('say when an invite has expired', () => {
      sentInvites.set([sentInvite({ expiresAt: Timestamp.fromMillis(Date.now() - DAY) })]);
      render();

      expect(inviteRows()[0].textContent).toContain(`household.members.expired:${JSON.stringify({ date: 'Oct 2, 2026' })}`);
    });

    it('read a failed invite younger than the mail deadline as still sending', () => {
      sentInvites.set([sentInvite({ mail: 'failed', createdAt: Timestamp.fromMillis(Date.now() - 2_000) })]);
      render();

      const status = inviteRows()[0].querySelector('.invite-mail')?.textContent ?? '';
      expect(status).toContain('household.members.mailSending');
      expect(status).not.toContain('household.members.mailFailed');
    });

    it('allow the mail deadline a margin before calling a failed invite not mailed', () => {
      expect(INVITE_MAIL_DEADLINE_MS).toBe(10_000);
      expect(INVITE_MAIL_MARGIN_MS).toBe(30_000);
      const inside = Date.now() - INVITE_MAIL_DEADLINE_MS - INVITE_MAIL_MARGIN_MS + 5_000;
      sentInvites.set([sentInvite({ mail: 'failed', createdAt: Timestamp.fromMillis(inside) })]);
      render();

      expect(inviteRows()[0].querySelector('.invite-mail')?.textContent).toContain('household.members.mailSending');
    });

    it('stop calling it sending once the deadline and its margin have passed', fakeAsync(() => {
      const sendingWindowMs = INVITE_MAIL_DEADLINE_MS + INVITE_MAIL_MARGIN_MS;
      sentInvites.set([
        sentInvite({ mail: 'failed', createdAt: Timestamp.fromMillis(Date.now() - sendingWindowMs + 3_000) })
      ]);
      render();

      expect(mailStatus()).toContain('household.members.mailSending');

      tick(3_500);
      render();

      expect(mailStatus()).toContain('household.members.mailFailed');
    }));

    for (const [lag, lagMs] of [['a minute', 60_000], ['a month', 30 * DAY]] as const) {
      it(`stop calling it sending one window after it was first seen, on a clock ${lag} behind`, fakeAsync(() => {
        const sendingWindowMs = INVITE_MAIL_DEADLINE_MS + INVITE_MAIL_MARGIN_MS;
        sentInvites.set([sentInvite({ mail: 'failed', createdAt: Timestamp.fromMillis(Date.now() + lagMs) })]);
        render();

        expect(mailStatus()).toContain('household.members.mailSending');

        tick(sendingWindowMs - 1_000);
        render();
        expect(mailStatus()).toContain('household.members.mailSending');

        tick(1_000);
        render();
        expect(mailStatus()).toContain('household.members.mailFailed');
      }));
    }

    it("follow the callable's correction from sending to emailed", () => {
      const young = sentInvite({ mail: 'failed', createdAt: Timestamp.fromMillis(Date.now() - 1_000) });
      sentInvites.set([young]);
      render();
      sentInvites.set([{ ...young, mail: 'sent' }]);
      render();

      expect(mailStatus()).toContain('household.members.mailSent');
    });

    describe("after the callable's own answer", () => {
      const young = (createdAt = Date.now() - 1_000) =>
        sentInvite({ mail: 'failed', createdAt: Timestamp.fromMillis(createdAt) });

      /** Invites robin@example.com; `whileOut` runs while the call is on its way. */
      async function inviteRobin(mail: HouseholdInviteResponse['mail'], whileOut?: () => void): Promise<void> {
        let finish!: (response: HouseholdInviteResponse) => void;
        service.invite.and.returnValue(new Promise(resolve => (finish = resolve)));
        type(emailInput(), 'robin@example.com');
        sendButton().click();
        render();
        whileOut?.();
        finish({ inviteId: 'h1_robin', mail });
        await drain();
      }

      for (const mail of ['failed', 'held', 'sent'] as const) {
        it(`read the invite it wrote as ${mail}, not as sending`, async () => {
          await inviteRobin(mail, () => {
            sentInvites.set([young()]);
            render();
            expect(mailStatus()).toContain('household.members.mailSending');
          });

          const status = mailStatus();
          expect(status).not.toContain('household.members.mailSending');
          expect(status).toContain(
            { failed: 'household.members.mailFailed', held: 'household.members.mailHeld', sent: 'household.members.mailSent' }[mail]
          );
        });
      }

      it('read it so once the list brings the invite after the answer', async () => {
        await inviteRobin('failed');
        sentInvites.set([young()]);
        render();

        expect(mailStatus()).toContain('household.members.mailFailed');
      });

      it('leave the invite standing before a re-invite to its own status until the list brings the new one', async () => {
        const standing = sentInvite({ createdAt: Timestamp.fromMillis(Date.now() - DAY), mail: 'sent' });
        sentInvites.set([standing]);
        render();

        await inviteRobin('failed');
        expect(mailStatus()).withContext('the invite the call replaces').toContain('household.members.mailSent');

        sentInvites.set([young()]);
        render();
        expect(mailStatus()).withContext('the invite the call wrote').toContain('household.members.mailFailed');
      });

      it('read a later invite to the same address by its own clock', async () => {
        await inviteRobin('failed', () => {
          sentInvites.set([young(Date.now() - 2_000)]);
          render();
        });
        expect(mailStatus()).toContain('household.members.mailFailed');

        sentInvites.set([young(Date.now() - 500)]);
        render();

        expect(mailStatus()).toContain('household.members.mailSending');
      });
    });

    it("name each Revoke by its invite's address, and describe it by nothing that repeats the address", () => {
      sentInvites.set([sentInvite()]);
      render();

      const revoke = inviteRows()[0].querySelector('button.invite-revoke');
      expect(revoke?.getAttribute('aria-label'))
        .toBe(`household.members.revokeNamed:${JSON.stringify({ email: 'robin@example.com' })}`);
      expect(revoke?.hasAttribute('aria-describedby')).toBeFalse();
    });

    describe('revoking one', () => {
      beforeEach(() => {
        sentInvites.set([sentInvite()]);
        render();
      });

      const revoke = () => click(inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-revoke'));

      it('withdraws it, says so, and counts it once', async () => {
        await revoke();

        expect(service.revoke).toHaveBeenCalledOnceWith('h1_robin', HOUSEHOLD);
        expect(notification.success).toHaveBeenCalledOnceWith('household.members.revoked');
        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'revoke' });
      });

      it("shows a refusal in the service's words, and nothing else", async () => {
        service.revoke.and.rejectWith(new HouseholdError('household.errors.offline'));
        await revoke();

        expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
        expect(notification.success).not.toHaveBeenCalled();
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it("moves focus to the pending list's heading once the invite's row goes, never to another Revoke", async () => {
        sentInvites.set([sentInvite(), sentInvite({ inviteeUid: 'jo' })]);
        render();
        const target = inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-revoke')!;
        target.focus();
        await click(target);
        expect(document.activeElement).toBe(target);

        sentInvites.set([sentInvite({ inviteeUid: 'jo' })]);
        await settleFocus();

        const heading = element().querySelector<HTMLElement>('#household-pending-title');
        expect(heading?.textContent).toContain('household.members.pendingTitle');
        expect(document.activeElement).toBe(heading);
        expect(heading?.getAttribute('tabindex')).toBe('-1');
      });
    });
  });

  describe('renaming', () => {
    it('is not offered to a member', () => {
      viewAs(sam);

      expect(renameInput()).toBeNull();
    });

    it("offers the owner a field holding the household's name, capped at the rules' length", () => {
      expect(renameInput()!.value).toBe('The Lins');
      expect(renameInput()!.maxLength).toBe(HOUSEHOLD_NAME_MAX_LENGTH);
    });

    it('follows a rename made elsewhere while the field is untouched', () => {
      household.set({ ...HOUSEHOLD, name: 'Flat 4B' });
      render();

      expect(renameInput()!.value).toBe('Flat 4B');
    });

    it('keeps what the owner is typing when the name changes elsewhere', () => {
      type(renameInput(), 'Our flat');
      household.set({ ...HOUSEHOLD, name: 'Flat 4B' });
      render();

      expect(renameInput()!.value).toBe('Our flat');
    });

    it('renames with the trimmed name, says so, and counts it once', async () => {
      type(renameInput(), '  Our flat  ');
      await click(renameButton());

      expect(service.rename).toHaveBeenCalledOnceWith('Our flat', HOUSEHOLD);
      expect(notification.success).toHaveBeenCalledOnceWith('household.members.renamed');
      expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'rename' });
      expect(element().querySelector('mat-error')).toBeNull();
    });

    it('keeps a name typed while the rename was on its way', async () => {
      let finish!: () => void;
      service.rename.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
      type(renameInput(), 'Our flat');
      renameButton().click();
      render();
      type(renameInput(), 'Our flat, 4B');

      finish();
      await settle();

      expect(service.rename).toHaveBeenCalledOnceWith('Our flat', HOUSEHOLD);
      expect(renameInput()!.value).toBe('Our flat, 4B');
      expect(notification.success).toHaveBeenCalledOnceWith('household.members.renamed');
    });

    it('asks nothing of the service for an unchanged name', async () => {
      type(renameInput(), ' The Lins ');
      await click(renameButton());

      expect(service.rename).not.toHaveBeenCalled();
      expect(notification.success).not.toHaveBeenCalled();
    });

    for (const bad of ['   ', 'x'.repeat(HOUSEHOLD_NAME_MAX_LENGTH + 1)]) {
      it(`refuses ${bad.trim() ? 'an over-long' : 'a blank'} name inline, without asking the service`, async () => {
        type(renameInput(), bad);
        await click(renameButton());

        expect(service.rename).not.toHaveBeenCalled();
        expect(element().querySelector('mat-error')?.textContent).toContain(
          `household.errors.name:${JSON.stringify({ max: HOUSEHOLD_NAME_MAX_LENGTH })}`
        );
      });
    }

    it("shows a refusal in the service's words, and keeps the name typed", async () => {
      service.rename.and.rejectWith(new HouseholdError('household.errors.offline'));
      type(renameInput(), 'Our flat');
      await click(renameButton());

      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      expect(renameInput()!.value).toBe('Our flat');
    });
  });

  describe('leaving', () => {
    beforeEach(() => viewAs(sam));

    const leave = () => click(button('button.household-leave'));

    it('is offered to a member, who is offered no dissolve', () => {
      expect(button('button.household-leave')).not.toBeNull();
      expect(button('button.household-dissolve')).toBeNull();
    });

    it('asks first, in a warning', async () => {
      answerDialogs(false);
      await leave();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(dialogData().title).toBe(`household.members.leaveTitle:${JSON.stringify({ name: 'The Lins' })}`);
      expect(dialogData().message).toBe('household.members.leaveMessage');
      expect(dialogData().confirmLabel).toBe('household.members.leaveConfirm');
      expect(dialogData().confirmColor).toBe('warn');
      expect(service.leave).not.toHaveBeenCalled();
    });

    it('hands focus to the page for the setup that replaces this view, and only once it has left', async () => {
      service.leave.and.rejectWith(new HouseholdError('household.errors.offline'));
      await leave();
      expect(afterSwapTo).not.toHaveBeenCalled();

      service.leave.and.resolveTo();
      answerDialogs(true);
      await leave();
      expect(afterSwapTo).toHaveBeenCalledOnceWith('none');
    });

    it('offers no heading of its own for leaving, which sits under the members', () => {
      expect(element().querySelector('.members-end h3')).toBeNull();
    });

    it('leaves on a confirm, says so, and counts it once', async () => {
      await leave();

      expect(service.leave).toHaveBeenCalledOnceWith(HOUSEHOLD);
      expect(notification.success).toHaveBeenCalledOnceWith(`household.members.left:${JSON.stringify({ name: 'The Lins' })}`);
      expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'leave' });
    });

    it('counts a leave whose shared rows are still to be taken out as done, hands focus on, and says what is left', async () => {
      service.leave.and.rejectWith(new HouseholdCleanupError('household.errors.cleanup'));
      await leave();

      expect(afterSwapTo).toHaveBeenCalledOnceWith('none');
      expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'leave' });
      expect(notification.info).toHaveBeenCalledOnceWith(
        `household.members.leftPending:${JSON.stringify({ name: 'The Lins' })}`,
        jasmine.objectContaining({ durationMs: jasmine.any(Number) })
      );
      expect(notification.error).not.toHaveBeenCalled();
      expect(notification.success).not.toHaveBeenCalled();
    });

    it("shows a refusal in the service's words, and nothing else", async () => {
      service.leave.and.rejectWith(new HouseholdError('household.errors.offline'));
      await leave();

      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
      expect(notification.success).not.toHaveBeenCalled();
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
    });

    it('cannot start offline: the offline refusal comes before any question', async () => {
      online.set(false);
      await leave();

      expect(dialog.open).not.toHaveBeenCalled();
      expect(service.leave).not.toHaveBeenCalled();
      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
    });
  });

  describe('dissolving', () => {
    const dissolve = () => click(button('button.household-dissolve'));

    it('is offered to the owner, who is offered no leave', () => {
      expect(button('button.household-dissolve')).not.toBeNull();
      expect(button('button.household-leave')).toBeNull();
    });

    it('is headed on its own, not filed under renaming', () => {
      const headings = Array.from(element().querySelectorAll('h2, h3')).map(h => `${h.tagName}:${h.textContent?.trim()}`);
      expect(headings.at(-1)).toBe('H3:household.members.dissolveHeading');
      expect(headings.at(-2)).toBe('H3:household.members.renameTitle');
      expect(element().querySelector('.members-end h3 + p')?.textContent).toContain('household.members.dissolveDescription');
    });

    it('hands focus to the page for the setup that replaces this view', async () => {
      await dissolve();

      expect(afterSwapTo).toHaveBeenCalledOnceWith('none');
    });

    it('asks twice: a warning, then a typed confirmation', async () => {
      answerDialogs(true, false);
      await dissolve();

      expect(dialog.open).toHaveBeenCalledTimes(2);
      const [first, second] = dialog.open.calls.all().map(call => dialogData(call));
      expect(first.title).toBe(`household.members.dissolveTitle:${JSON.stringify({ name: 'The Lins' })}`);
      expect(first.message).toBe('household.members.dissolveMessage');
      expect(first.confirmColor).toBe('warn');
      expect(first.requireText).toBeUndefined();
      expect(second.title).toBe('household.members.finalTitle');
      expect(second.message).toBe(
        `household.members.dissolveTypeConfirm:${JSON.stringify({ text: 'DELETE', name: 'The Lins' })}`
      );
      expect(second.confirmLabel).toBe('household.members.dissolveConfirm');
      expect(second.confirmColor).toBe('warn');
      expect(second.requireText).toBe('DELETE');
      expect(service.dissolve).not.toHaveBeenCalled();
    });

    it('stops at a dismissed warning, without the typed confirmation', async () => {
      answerDialogs(false);
      await dissolve();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(service.dissolve).not.toHaveBeenCalled();
    });

    it('dissolves after both, says so, and counts it once', async () => {
      await dissolve();

      expect(service.dissolve).toHaveBeenCalledOnceWith(HOUSEHOLD);
      expect(notification.success).toHaveBeenCalledOnceWith('household.members.dissolved');
      expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'dissolve' });
    });

    it('counts a dissolve whose shared rows are still to be taken out as done, hands focus on, and says what is left', async () => {
      service.dissolve.and.rejectWith(new HouseholdCleanupError('household.errors.cleanup'));
      await dissolve();

      expect(afterSwapTo).toHaveBeenCalledOnceWith('none');
      expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'dissolve' });
      expect(notification.info).toHaveBeenCalledOnceWith(
        'household.members.dissolvedPending',
        jasmine.objectContaining({ durationMs: jasmine.any(Number) })
      );
      expect(notification.error).not.toHaveBeenCalled();
      expect(notification.success).not.toHaveBeenCalled();
    });

    it('cannot start offline: the offline refusal comes before either question', async () => {
      online.set(false);
      await dissolve();

      expect(dialog.open).not.toHaveBeenCalled();
      expect(service.dissolve).not.toHaveBeenCalled();
      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
      expect(notification.success).not.toHaveBeenCalled();
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
    });

    it('shows the offline refusal the service gives for a connection lost while the owner was asked', async () => {
      service.dissolve.and.rejectWith(new HouseholdError('household.errors.offline'));
      await dissolve();

      expect(service.dissolve).toHaveBeenCalledTimes(1);
      expect(notification.error).toHaveBeenCalledOnceWith('household.errors.offline');
      expect(notification.success).not.toHaveBeenCalled();
      expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
    });
  });

  describe('while an action is on its way', () => {
    it('holds every other action', async () => {
      sentInvites.set([sentInvite()]);
      render();
      let finish!: () => void;
      service.remove.and.returnValue(new Promise<void>(resolve => (finish = resolve)));
      memberRow('Sam Ito')!.querySelector<HTMLButtonElement>('button.member-remove')!.click();
      await settle();

      const actions = Array.from(element().querySelectorAll<HTMLButtonElement>(
        'button.member-remove, button.invite-send, button.invite-revoke, button.rename-save, button.household-dissolve'
      ));
      expect(actions.length).toBe(6);
      expect(actions.every(action => held(action))).toBe(true);
      actions.forEach(action => action.click());
      render();
      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(service.revoke).not.toHaveBeenCalled();
      expect(service.rename).not.toHaveBeenCalled();

      finish();
      await drain();

      expect(actions.every(action => !held(action) && !action.disabled)).toBe(true);
    });
  });

  describe('each button that acts on one row, in the words a reader sees', () => {
    function renderIn(l: SupportedLocale): void {
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      Object.assign(TestBed.inject(TranslationService), catalogTranslationStub(l));
      fixture = TestBed.createComponent(HouseholdMembersComponent);
      render();
    }

    const shownBy = (control: Element): string =>
      control.querySelector('.mdc-button__label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names each Remove by its member and the words it shows, a member with no name by the catalog's own word, in ${l}`, () => {
        const t = catalogTranslator(l);
        members.set([alex, sam, member('kai', '  ')]);
        renderIn(l);
        const nameless = t('household.unnamedMemberInline');
        const verbLeads = l !== 'ja';
        const removes = Array.from(element().querySelectorAll<HTMLButtonElement>('button.member-remove'));
        expect(removes.length).withContext("Sam's Remove and the nameless member's").toBe(2);

        removes.forEach((remove, i) => {
          const item = ['Sam Ito', nameless][i];
          const name = accessibleName(remove);
          const shown = shownBy(remove);
          expect(shown).withContext(`Remove ${i} shows its word`).toBe(t('household.members.remove'));
          expect(name).withContext(`"${name}" names ${item}`).toContain(item);
          expect(holdsShownWords(name, shown, l)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
          if (verbLeads) {
            expect(name.startsWith(shown)).withContext(`"${name}" opens with "${shown}", as ${l} lets the verb lead`).toBeTrue();
          }
          expect(accessibleDescription(remove)).withContext(`"${name}" is described by nothing that repeats ${item}`).toBe('');
        });
        const strict = catalogTranslator(l, { strict: true });
        expect(removes.map(accessibleName)).toEqual([
          strict('household.members.removeNamed', { name: 'Sam Ito' }),
          strict('household.members.removeNamed', { name: nameless })
        ]);
      });

      it(`gives two members with no name a Remove each that no other shares, in ${l}`, () => {
        members.set([alex, member('kai', '  '), member('lee', '')]);
        renderIn(l);
        const strict = catalogTranslator(l, { strict: true });

        const names = Array.from(element().querySelectorAll<HTMLButtonElement>('button.member-remove')).map(accessibleName);

        expect(names).toEqual([1, 2].map(n =>
          strict('household.members.removeNamed', { name: strict('household.unnamedMemberInlineNumbered', { n }) })));
        expect(new Set(names).size).withContext(names.join(' | ')).toBe(2);
      });

      it(`names Try again by its member and the words it shows, still described by the line it retries, in ${l}`, async () => {
        const t = catalogTranslator(l);
        service.remove.and.rejectWith(new HouseholdPurgeError('household.errors.purge'));
        renderIn(l);
        await click(memberRow('Sam Ito')?.querySelector<HTMLButtonElement>('button.member-remove'));
        await drain();

        const retry = button('button.member-purge-retry');
        expect(retry).withContext('the failed purge offers Try again').not.toBeNull();
        const name = accessibleName(retry!);
        const shown = shownBy(retry!);
        expect(shown).withContext('Try again shows its words').toBe(t('household.members.purgeRetry'));
        expect(name).withContext(`"${name}" names Sam Ito`).toContain('Sam Ito');
        expect(holdsShownWords(name, shown, l)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
        expect(accessibleDescription(retry!))
          .withContext('the line that says what it retries')
          .toBe(t('household.members.purgeFailed', { name: 'Sam Ito' }));
        expect(name).toBe(catalogTranslator(l, { strict: true })('household.members.purgeRetryNamed', { name: 'Sam Ito' }));
      });

      it(`names each Revoke by its invitee and the words it shows, in ${l}`, () => {
        const t = catalogTranslator(l);
        sentInvites.set([sentInvite(), sentInvite({ inviteeUid: 'kai' })]);
        renderIn(l);
        const emails = ['robin@example.com', 'kai@example.com'];
        const revokes = inviteRows().map(row => row.querySelector<HTMLButtonElement>('button.invite-revoke')!);
        expect(revokes.length).withContext("each invite's Revoke").toBe(2);

        revokes.forEach((revoke, i) => {
          const name = accessibleName(revoke);
          const shown = shownBy(revoke);
          expect(shown).withContext(`Revoke ${i} shows its word`).toBe(t('household.members.revoke'));
          expect(name).withContext(`"${name}" names ${emails[i]}`).toContain(emails[i]);
          expect(holdsShownWords(name, shown, l)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
          expect(accessibleDescription(revoke)).withContext(`"${name}" is described by nothing that repeats ${emails[i]}`).toBe('');
        });
        const strict = catalogTranslator(l, { strict: true });
        expect(revokes.map(accessibleName)).toEqual(emails.map(email => strict('household.members.revokeNamed', { email })));
      });
    }
  });

  describe('announcements', () => {
    it('leaves every message to the notifications, and announces nothing itself', async () => {
      sentInvites.set([sentInvite()]);
      render();
      type(emailInput(), 'jo@example.com');
      await click(sendButton());
      await click(inviteRows()[0].querySelector<HTMLButtonElement>('button.invite-revoke'));
      service.remove.and.rejectWith(new HouseholdError('household.errors.offline'));
      await click(memberRow('Kai')?.querySelector<HTMLButtonElement>('button.member-remove'));

      expect(notification.success).toHaveBeenCalledTimes(2);
      expect(notification.error).toHaveBeenCalledTimes(1);
      expect(announcer.announce).not.toHaveBeenCalled();
      const regions = Array.from(element().querySelectorAll('[aria-live], [role="status"], [role="alert"]'))
        .filter(region => !region.closest('mat-form-field'));
      expect(regions.length)
        .withContext("live regions outside a form field, whose own speaks only its inline error, never a notification")
        .toBe(0);
    });
  });

  describe('at a phone width', () => {
    let host: HTMLElement;

    beforeEach(() => {
      host = fixture.nativeElement as HTMLElement;
      host.style.width = '311px';
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
    });

    afterEach(() => host.remove());

    it("starts each member's tags level with their name", () => {
      for (const name of ['Alex Lin', 'Sam Ito']) {
        const row = memberRow(name)!;
        const nameLeft = row.querySelector('app-member-chip .member-name')!.getBoundingClientRect().left;
        const roleLeft = row.querySelector('.member-role')!.getBoundingClientRect().left;
        expect(Math.abs(roleLeft - nameLeft)).withContext(name).toBeLessThanOrEqual(1);
      }
    });

    it('keeps a long name, a long address and every control inside the section', () => {
      const longName = 'W'.repeat(100);
      const longEmail = `${'e'.repeat(64)}@${'d'.repeat(180)}.example`;
      members.set([alex, member('long', longName), sam]);
      household.set({ ...HOUSEHOLD, name: 'N'.repeat(HOUSEHOLD_NAME_MAX_LENGTH) });
      sentInvites.set([
        sentInvite({ inviteeEmail: longEmail, mail: 'held' }),
        sentInvite({ inviteeUid: 'jo', mail: 'failed', createdAt: Timestamp.fromMillis(Date.now() - 1_000) })
      ]);
      render();
      type(emailInput(), longEmail);

      const section = (element().querySelector('.members') as HTMLElement).getBoundingClientRect();
      const parts = Array.from(element().querySelectorAll<HTMLElement>(
        '.members-title, .member, app-member-chip, .member-role, button.member-remove, ' +
        '.members-subtitle, .members-text, mat-form-field, button.invite-send, .invite, .invite-email, ' +
        '.invite-meta, button.invite-revoke, button.rename-save, button.household-dissolve'
      ));
      expect(parts.length).toBe(1 + 3 * 3 + 2 + 4 + 2 + 2 + 2 + 2 * 5 + 1);
      expect(memberRow(longName)?.textContent).withContext('the whole name is shown').toContain(longName);
      expect(inviteRows()[0].textContent).withContext('the whole address is shown').toContain(longEmail);
      for (const part of parts) {
        const label = `${part.tagName.toLowerCase()}.${part.className}`;
        expect(getComputedStyle(part).textOverflow).withContext(`${label} is not cut`).not.toBe('ellipsis');
        const rect = part.getBoundingClientRect();
        expect(rect.left).withContext(`${label} starts inside`).toBeGreaterThanOrEqual(section.left - 0.5);
        expect(rect.right).withContext(`${label} ends inside`).toBeLessThanOrEqual(section.right + 0.5);
      }
      const fields = parts.filter(part => part.tagName === 'MAT-FORM-FIELD');
      for (const part of parts.filter(part => !fields.includes(part))) {
        const label = `${part.tagName.toLowerCase()}.${part.className}`;
        expect(part.scrollWidth).withContext(`nothing overflows ${label}`).toBeLessThanOrEqual(part.clientWidth + 1);
      }
      for (const field of fields) {
        const floating = field.querySelector<HTMLElement>('.mdc-floating-label')!;
        expect(floating.classList).withContext(`${floating.textContent} is floated`).toContain('mdc-floating-label--float-above');
        expect(floating.getBoundingClientRect().right)
          .withContext(`${floating.textContent} is drawn inside its field`)
          .toBeLessThanOrEqual(field.getBoundingClientRect().right + 0.5);
      }
    });
  });
});

describe('the copy an ending shows', () => {
  const copy = en.household.members;
  const endings = {
    removeMessage: copy.removeMessage,
    leaveDescription: copy.leaveDescription,
    leaveMessage: copy.leaveMessage,
    dissolveDescription: copy.dissolveDescription,
    dissolveMessage: copy.dissolveMessage
  };

  it("says each ending takes shared transactions out, not everyone's records", () => {
    for (const [key, text] of Object.entries(endings)) {
      expect(text).withContext(key).toMatch(/shared transactions/);
      expect(text).withContext(key).not.toMatch(/everyone's records|anyone else's/);
    }
  });

  it("keeps everyone's own records theirs", () => {
    for (const [key, text] of Object.entries(endings)) {
      expect(text).withContext(key).toMatch(/own records/);
    }
  });

  it("says dissolving deletes the household's own budgets and goals", () => {
    expect(copy.dissolveDescription).toContain('budgets and goals');
    expect(copy.dissolveMessage).toContain('budgets and goals');
  });

  it('says a leave or a removal leaves the contributions on the goals, left out of them unless the member rejoins', () => {
    const departures = {
      removeMessage: copy.removeMessage,
      leaveDescription: copy.leaveDescription,
      leaveMessage: copy.leaveMessage
    };

    for (const [key, text] of Object.entries(departures)) {
      expect(text).withContext(key).toMatch(/contributions (you|they) recorded on its goals stay with those goals/);
      expect(text).withContext(key).toMatch(/left out of the goals' totals and lists unless (you rejoin|\{\{name\}\} rejoins)/);
      expect(text).withContext(key).not.toMatch(/contributions[^.]*\b(deleted|erased|removed)\b/);
    }
  });

  it("keeps the removed member's name", () => {
    expect(copy.removeMessage).toContain('{{name}}');
  });
});
