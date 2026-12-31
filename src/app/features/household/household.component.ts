import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  NgZone,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { AnalyticsService } from '../../core/services/analytics.service';
import { ClientGoneService } from '../../core/services/client-gone.service';
import { HouseholdService, HouseholdStatus } from '../../core/services/household.service';
import { HouseholdLedgerService } from '../../core/services/household-ledger.service';
import { HouseholdPlansService } from '../../core/services/household-plans.service';
import type { LedgerShareService } from '../../core/services/ledger-share.service';
import { PwaService } from '../../core/services/pwa.service';
import { StaleReadsService } from '../../core/services/stale-reads.service';
import { TranslationService } from '../../core/services/translation.service';
import { sentenceLead } from '../../core/utils/import-review.utils';
import { focusDropped } from '../../core/utils/focus.utils';
import { addDays, startOfDay } from '../../core/utils/transaction-date.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
  holdsFocus,
} from '../../shared/utils/focus-when-rendered';
import { HouseholdMembersComponent } from './household-members/household-members.component';
import { HouseholdOverviewComponent } from './household-overview/household-overview.component';
import { HouseholdPlansComponent } from './household-plans/household-plans.component';
import { HouseholdSetupComponent } from './household-setup/household-setup.component';
import { HouseholdPageFocus, HouseholdSwap } from './household-focus';
import { routedHouseholdId } from './household-route';
import { SwitchOnChoiceDirective } from './switch-on-choice.directive';

/**
 * What the page's body shows: the setup (no live membership, or the viewer
 * chose to start or join another household), the selected household's member
 * view, the notice that it could not be loaded, the notice that it was never
 * loaded on this device (offline), or the wait for it.
 */
type HouseholdView = 'setup' | 'member' | 'unavailable' | 'notLoaded' | 'loading';

/**
 * Where focus lands when an action, or a read that fails by itself, swaps
 * what the page shows: the first heading of the view that came in, or the
 * failed notice's retry (its sentence, where the client has shut down in the
 * native app and there is no button). The notice
 * that a household is not loaded here has nothing to act on and announces
 * itself, so focus stays where it is (the switcher, after a switch) and the
 * swap waits for the household's own view once the connection brings it.
 */
const SWAP_LANDINGS: Partial<Record<HouseholdView, string>> = {
  member: '#household-overview-title',
  setup: '#household-invites-title',
  unavailable: '.household-unavailable .load-failed-landing'
};

/**
 * Where a Retry's focus lands when the connection it reopened answers that
 * the household is not loaded on this device. It is no entry of
 * SWAP_LANDINGS: a switch that ends there keeps focus on the switcher, and
 * only the swap a Retry armed, whose button left the page, lands here.
 */
const NOT_LOADED_LANDING = '.household-not-loaded app-empty-state';

/**
 * The heading focus stands on while the connection a Retry reopened is out.
 * The wait itself is no landing of a swap: an entry for it in SWAP_LANDINGS
 * would end the swap there, and take focus from the switcher on a change of
 * household, whose wait is the same view.
 */
const PAGE_HEADING = 'h1.page-title';

/** The status a view answers to in a swap: the setup is `none`. */
const VIEW_STATUS: Record<HouseholdView, HouseholdStatus> = {
  setup: 'none',
  member: 'member',
  unavailable: 'unavailable',
  notLoaded: 'notLoaded',
  loading: 'loading'
};

/** The statuses that say the account's index has answered, and the selected household with it. */
const INDEX_ANSWERED: ReadonlySet<HouseholdStatus> = new Set<HouseholdStatus>(['member', 'none', 'unavailable']);

/**
 * The switcher's choice that shows the setup. Firestore reserves ids of the
 * form __.*__, so it is never a household's.
 */
const SETUP_CHOICE = '__setup__';

/** One household the switcher offers. */
interface SwitcherChoice {
  householdId: string;
  name: string;
  owned: boolean;
}

/**
 * The household page (#71): the setup while the account has no live
 * membership, and otherwise the member view of the selected household, with a
 * switcher in the header that moves between the account's households and
 * offers the setup beside them.
 *
 * /household/{hid} names the household shown. A household the account holds
 * no live membership in is replaced, in place, by the one the service would
 * select; /household itself shows that selection as it is. When the selection
 * moves by itself (a household created or joined, lost, or left), an address
 * naming a household follows it, in place. The setup, opened from the
 * switcher, is a view of the page rather than an address of its own: it names
 * no household to link to.
 *
 * The page holds the household listeners for exactly as long as it is on
 * screen (ADR 0009): HouseholdService opens nothing until a page connects.
 *
 * It also provides the one HouseholdLedgerService, fed here with the shown
 * household and its members and read by the overview; the one
 * HouseholdPlansService, fed here with the shown household and the day,
 * read by the plans, which hand the ledger the dates its budgets count, and
 * by the overview, whose goal menu lists the active goals and links the
 * viewer's own copy to one; both closed with the page; and the
 * HouseholdPageFocus its sections hand focus to the page through when an
 * action swaps one view for another.
 *
 * The first household the member view shows in a visit is also the cue for
 * one sweep of the account's shared rows (LedgerShareService.reconcileAll),
 * which checks every live membership, so the copies any household view reads
 * have been checked against their rows at least once a visit.
 */
@Component({
  selector: 'app-household',
  standalone: true,
  imports: [
    EmptyStateComponent,
    HouseholdMembersComponent,
    HouseholdOverviewComponent,
    HouseholdPlansComponent,
    HouseholdSetupComponent,
    LoadingSpinnerComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    PageHeaderComponent,
    SwitchOnChoiceDirective,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HouseholdLedgerService, HouseholdPlansService, HouseholdPageFocus],
  templateUrl: './household.component.html',
  styleUrl: './household.component.scss'
})
export class HouseholdComponent implements OnInit {
  private readonly householdService = inject(HouseholdService);
  /**
   * Whether the Firestore client has shut down, and the reload that helps
   * then (#638): the failed notice offers it in place of a retry, and in the
   * native app says to open the app again.
   */
  readonly client = inject(ClientGoneService);
  private readonly staleReads = inject(StaleReadsService);
  private readonly ledger = inject(HouseholdLedgerService);
  private readonly plans = inject(HouseholdPlansService);
  private readonly pageFocus = inject(HouseholdPageFocus);
  private readonly analytics = inject(AnalyticsService);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: this.injector,
    destroyRef: this.destroyRef
  };
  private readonly switcher = viewChild(MatSelect, { read: ElementRef });

  readonly setupChoice = SETUP_CHOICE;
  readonly status = this.householdService.status;
  readonly lostAccess = this.householdService.lostAccess;
  /**
   * The read of the account's memberships is what failed (#675): the
   * notice says so in words of its own, since "your household" would be
   * wrong to an account that has none.
   */
  readonly membershipsFailed = this.householdService.membershipsFailed;
  private readonly translation = inject(TranslationService);

  /**
   * The failed notice's sentence as it stands before the one that says to
   * open the app again, with the stop the catalog puts between two sentences
   * (sentenceLead): the alert on a gone client in the native app holds both.
   */
  protected readonly unavailableBeforeReopen = computed(() => {
    const t = (key: string, params?: Record<string, string | number>): string => this.translation.t(key, params);
    const said = t(this.membershipsFailed() ? 'household.membershipsUnavailable' : 'household.unavailable');
    return sentenceLead(t, said, t('common.reopenApp'));
  });
  readonly isOnline = inject(PwaService).isOnline;

  /** The viewer chose, in the switcher, to start or join another household. */
  private readonly setupOpen = signal(false);

  /**
   * The households the switcher offers: every live membership but one whose
   * loss this session saw. The one shown goes by its household's own name,
   * which a rename reaches before the index's copy of it.
   */
  readonly choices = computed<SwitcherChoice[]>(() => {
    const lost = this.householdService.lostHouseholds();
    const shown = this.householdService.household();
    return this.householdService
      .liveMemberships()
      .filter(membership => !lost.has(membership.householdId))
      .map(membership => ({
        householdId: membership.householdId,
        name: shown?.id === membership.householdId ? shown.name : membership.name,
        owned: membership.role === 'owner'
      }));
  });

  /**
   * A failed memberships read shows its notice over everything, a setup the
   * viewer opened included: the setup judges the limit by memberships
   * nobody can vouch for then. For the same reason the template offers no
   * switcher while it stands: the index keeps what it last answered, and a
   * choice made from it would open a setup, or ask for a household, behind
   * the notice.
   */
  readonly view = computed<HouseholdView>(() => {
    const status = this.status();
    if (this.membershipsFailed()) return 'unavailable';
    if (status === 'none' || (this.setupOpen() && this.choices().length > 0)) return 'setup';
    if (status === 'member' || status === 'unavailable' || status === 'notLoaded') return status;
    return 'loading';
  });

  readonly switcherValue = computed<string | null>(() =>
    this.view() === 'setup' ? SETUP_CHOICE : this.householdService.selectedHouseholdId()
  );

  /** What the closed switcher reads: the household's name alone, without the role its choice carries. */
  readonly switcherName = computed(() => {
    const value = this.switcherValue();
    return this.choices().find(choice => choice.householdId === value)?.name ?? '';
  });

  /** The household the address names; null at /household. */
  private readonly routedAddress = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => routedHouseholdId(this.router))
    ),
    { initialValue: routedHouseholdId(this.router) }
  );

  /** The address last acted on: its household selected, or the address replaced. Undefined before the first. */
  private appliedAddress: string | null | undefined = undefined;
  /**
   * The address this page last moved to itself, following the selection.
   * Its arrival is not a navigation of the viewer's, so it leaves a setup the
   * viewer opened as it is: followSelection has already decided whether that
   * gives way.
   */
  private followedTo: string | null | undefined = undefined;
  /** The selection last seen, to tell when it moved. */
  private lastSelected: string | null | undefined = undefined;
  /** The household this page selected in place of one whose loss it saw. */
  private replacement: string | null = null;
  /** The view last seen, to tell which one a notice came in place of. Undefined before the first. */
  private lastView: HouseholdView | undefined = undefined;
  /** The losses already moved on from. */
  private lossesSeen: ReadonlySet<string> = new Set();

  /** The households the index was already looked at for: each seen live, or judged by a tidy. */
  private readonly lookedAt = new Set<string>();
  /** This visit has asked for its tidy of the account's index. */
  private indexLookedAt = false;
  /** The lost households whose index entries a tidy was already asked to end. */
  private readonly lossesTidied = new Set<string>();

  /** This visit has started its sweep of the account's shared rows. */
  private sweptThisVisit = false;
  /** Moves the plans on to the next day at local midnight. */
  private dayTimer: ReturnType<typeof setTimeout> | undefined;
  /** The local day, as startOfDay's time, last handed to the plans. */
  private handedDay = Number.NaN;

  constructor() {
    effect(() => this.ledger.setHousehold(this.view() === 'member' ? this.householdService.household() : null));
    effect(() => this.ledger.setMembers(this.view() === 'member' ? this.householdService.members() : []));
    effect(() => this.plans.setHousehold(this.view() === 'member' ? this.householdService.household() : null));

    effect(() => {
      const shown = this.view() === 'member' && this.householdService.household() !== null;
      if (shown) untracked(() => this.sweepOnce());
    });

    effect(() => {
      const status = this.status();
      const lost = this.householdService.lostHouseholds();
      const online = this.isOnline();
      const selected = this.householdService.selectedHouseholdId();
      const failed = this.membershipsFailed();
      untracked(() => this.tidyMemberships(status, lost, online && !failed, selected));
    });

    effect(() => {
      const address = this.routedAddress();
      const choices = this.choices();
      const selected = this.householdService.selectedHouseholdId();
      const status = this.status();
      const unheard = selected === null && this.membershipsFailed();
      untracked(() => this.followAddress(address, choices, selected, unheard ? 'loading' : status));
    });

    effect(() => {
      const selected = this.householdService.selectedHouseholdId();
      const lost = this.householdService.lostHouseholds();
      const status = this.status();
      const unheard = selected === null && this.membershipsFailed();
      untracked(() => this.followSelection(selected, lost, unheard ? 'loading' : status));
    });

    effect(() => {
      const swap = this.pageFocus.awaited();
      const view = this.view();
      const selected = this.householdService.selectedHouseholdId();
      if (swap) untracked(() => this.land(swap, view, selected));
    });

    effect(() => {
      const lost = this.householdService.lostHouseholds();
      untracked(() => this.moveOnFrom(lost));
    });

    this.client.offersWayOut(() => this.view() === 'unavailable');

    effect(() => {
      if (this.client.gone() && !this.client.canReload) untracked(() => this.focusSentenceInPlaceOfRetry());
    });

    effect(() => {
      const view = this.view();
      untracked(() => this.focusNoticeInPlaceOf(view));
    });
  }

  ngOnInit(): void {
    this.householdService.connect();
    this.destroyRef.onDestroy(() => this.householdService.disconnect());
    this.handOverDay(new Date());
    this.armNextDay();
    const onShown = () => {
      if (!this.document.hidden) this.checkDay();
    };
    this.zone.runOutsideAngular(() => this.document.addEventListener('visibilitychange', onShown));
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.dayTimer);
      this.document.removeEventListener('visibilitychange', onShown);
    });
  }

  /**
   * A choice in the switcher. A household is reached through its own
   * address, which selects it; the setup opens beside the membership, which
   * stays selected. Either way the view swaps under the switcher, and focus
   * goes from the switcher to the view that comes in. Reaching another
   * household is a switch; the setup, a return from it to the household
   * still selected, and a navigation that did not go through are not.
   */
  choose(value: string): void {
    const origin = this.switcher()?.nativeElement ?? null;
    const from = this.householdService.selectedHouseholdId();
    this.followedTo = undefined;
    if (value === SETUP_CHOICE) {
      this.setupOpen.set(true);
      this.pageFocus.afterSwitchTo(null, origin);
      return;
    }
    this.setupOpen.set(false);
    this.pageFocus.afterSwitchTo(value, origin);
    void this.router.navigate(['/household', value]).then(moved => {
      if (moved && value !== from) this.analytics.trackHouseholdAction({ action: 'switch' });
    });
  }

  /**
   * Listens afresh; the failed listeners gave up and do not come back on
   * their own. The notice holding this button goes with the retry, and focus
   * stands on the page's heading, without the page scrolling to it, until
   * land() hands it on to whatever replaces the notice. The hold is asked for
   * before the reconnect: a connection that answers at once queues both
   * landings for one render, and they run in the order they were queued.
   * Focus the reader holds anywhere else stays there. The hold is kept with
   * the swap this press waits for (heldOn), so only that swap's landing
   * moves focus on from the heading.
   *
   * Every other read of the app that stopped is opened with them.
   */
  retry(): void {
    const hold = holdFocusWhenRendered(this.focus, PAGE_HEADING, this.heldOn?.hold ?? null);
    this.staleReads.reopenStopped(this.failedHousehold);
    this.pageFocus.afterSwapTo('member', 'none', 'unavailable');
    this.heldOn = { hold, swap: this.pageFocus.awaited() };
  }

  /**
   * The household's listeners as the shell's *Refresh* and *Retry* reach them
   * while the notice stands. Only *Retry* arms a swap, so a household that
   * comes in after a *Refresh* leaves focus where the reader has it.
   */
  private readonly failedHousehold = this.staleReads.registerFailed({
    stands: () => this.view() === 'unavailable',
    reopen: () => {
      this.householdService.disconnect();
      this.householdService.connect();
    }
  });

  /**
   * The hold a Retry made on the page's heading (holdFocusWhenRendered), and
   * the swap that press waits for: null when no Retry is out. A swap armed
   * by anything else, a loss, a leave, a create, is another swap, and its
   * landing moves no focus from the heading, where a reader may stand by
   * arrival. The hold itself tells focus it put on the heading from focus
   * the reader put there.
   */
  private heldOn: { hold: FocusHold; swap: HouseholdSwap | null } | null = null;

  /**
   * Acts on each address once. A household the account is a live member of
   * is selected, and a setup the viewer opened gives way to it, unless the
   * address is the one this page moved to itself (followedTo). Any other is
   * judged only once the account's index has answered, which it has once
   * there is a selection, or a status past loading, and replaced in place by
   * the selection the service makes without it: nothing is shown under an
   * address naming a household the account cannot see. A memberships read
   * that failed with nothing selected is handed in as `loading`, the index
   * unheard: the address stays, so a retry lands on the household asked for.
   */
  private followAddress(
    address: string | null,
    choices: SwitcherChoice[],
    selected: string | null,
    status: HouseholdStatus
  ): void {
    if (address === this.appliedAddress) return;
    if (address === null) {
      this.appliedAddress = null;
      return;
    }
    if (choices.some(choice => choice.householdId === address)) {
      const followed = address === this.followedTo;
      this.followedTo = undefined;
      this.appliedAddress = address;
      if (!followed) this.setupOpen.set(false);
      if (selected !== address) this.householdService.select(address);
      return;
    }
    const indexHeard = selected !== null || (status !== 'idle' && status !== 'loading');
    if (!indexHeard) return;
    this.followedTo = undefined;
    this.appliedAddress = address;
    this.replaceAddress(this.shownSelection(selected, this.householdService.lostHouseholds()));
  }

  /**
   * The selection moved by itself: a household created or joined, one left,
   * lost or tidied away. A setup the viewer opened gives way to it, unless
   * the move is this page's own, away from a loss. An address naming a
   * household follows it, in place; /household already shows the selection.
   *
   * Nothing is selected while the index is unheard, as it is through a
   * retry, which closes every listener, and under a failed memberships
   * read, handed in as `loading`: that is no move, and the address waits
   * for the index's answer.
   */
  private followSelection(selected: string | null, lost: ReadonlySet<string>, status: HouseholdStatus): void {
    if (selected === null && (status === 'idle' || status === 'loading')) return;
    if (selected !== this.lastSelected) {
      const ownMove = selected !== null && selected === this.replacement;
      this.replacement = null;
      if (this.lastSelected !== undefined && !ownMove) this.setupOpen.set(false);
      this.lastSelected = selected;
    }
    const address = this.routedAddress();
    if (address === null || address !== this.appliedAddress) return;
    const shown = this.shownSelection(selected, lost);
    if (shown === address) return;
    this.followedTo = shown;
    this.replaceAddress(shown);
  }

  /** The selection an address may name: none while it is a household whose loss was seen. */
  private shownSelection(selected: string | null, lost: ReadonlySet<string>): string | null {
    return selected !== null && !lost.has(selected) ? selected : null;
  }

  private replaceAddress(householdId: string | null): void {
    void this.router.navigate(householdId ? ['/household', householdId] : ['/household'], { replaceUrl: true });
  }

  /**
   * A loss of the selected household, once seen, moves the selection to
   * another live membership when there is one; the loss is tidied either way
   * (tidyMemberships). The move is asked for as a swap to the setup, which
   * lands on whichever view comes in.
   */
  private moveOnFrom(lost: ReadonlySet<string>): void {
    const fresh = [...lost].some(householdId => !this.lossesSeen.has(householdId));
    this.lossesSeen = lost;
    if (!fresh) return;
    const selected = this.householdService.selectedHouseholdId();
    const next = this.choices()[0];
    if (selected !== null && lost.has(selected) && next) {
      this.replacement = next.householdId;
      this.householdService.select(next.householdId);
    }
    this.pageFocus.afterSwapTo('none');
  }

  /**
   * Moves focus to the view a swap waited for, once it is on screen.
   *
   * - A switch lands on the household it named, or on the setup, and moves
   *   focus from the switcher as well as from the document.
   * - An action lands on a view of a status it named, and moves focus from
   *   the document; a retry's moves it from the page's heading as well,
   *   where that retry stood it meanwhile (heldOn). A retry that ends on
   *   the notice that the household is not loaded on this device lands on
   *   that notice, its button having left the page, and the swap goes on
   *   waiting for the household's own view; no other swap lands there. One
   *   that took a
   *   household away (a leave, a dissolve, a loss) names the setup, and
   *   lands on another household's member view too when that comes in
   *   instead; but only once focus has gone with the view it was taken in,
   *   since until then the member view on screen is that one. The answer
   *   to one can land before the action's own promise settles, so the
   *   view may already be the next household's when it is asked for.
   */
  private land(swap: HouseholdSwap, view: HouseholdView, selected: string | null): void {
    if (view === 'notLoaded' && this.heldOn?.swap === swap) {
      const { hold } = this.heldOn;
      this.heldOn = null;
      focusWhenRendered(this.focus, NOT_LOADED_LANDING, { onlyIfDropped: true, held: hold });
      return;
    }
    const landing = SWAP_LANDINGS[view];
    if (!landing) return;
    if (swap.kind === 'switch') {
      const arrived = swap.switchTo === null ? view === 'setup' : view !== 'setup' && selected === swap.switchTo;
      if (!arrived) return;
      this.pageFocus.clear();
      focusWhenRendered(this.focus, landing, { onlyIfDropped: true, from: swap.origin });
      return;
    }
    const held = this.heldOn?.swap === swap ? this.heldOn.hold : null;
    if (this.heldOn?.swap !== swap) {
      this.heldOn?.hold.release();
      this.heldOn = null;
    }
    if (swap.statuses.includes(VIEW_STATUS[view])) {
      this.pageFocus.clear();
      this.heldOn = null;
      focusWhenRendered(this.focus, landing, { onlyIfDropped: true, held });
      return;
    }
    if (view === 'member' && swap.statuses.includes('none') && focusDropped()) {
      this.pageFocus.clear();
      focusWhenRendered(this.focus, landing, { onlyIfDropped: true });
    }
  }

  /**
   * On a device the client shutting down takes the failed notice's button
   * away, and focus on it goes to the notice's sentence. Where focus stands is
   * read before the button goes: focus on anything else stays. On the web the
   * one button stays, and focus with it.
   */
  private focusSentenceInPlaceOfRetry(): void {
    if (!holdsFocus(this.focus.host.querySelector('.household-retry'))) return;
    focusWhenRendered(this.focus, '.household-unavailable .load-failed-landing', { onlyIfDropped: true });
  }

  /**
   * A read that fails by itself takes the member view or the setup away, and
   * a failed memberships read the switcher in the same render. Focus on a
   * control that leaves goes to the notice, as it does after an action.
   * Where focus stands is read before that render: focus outside the page,
   * or nowhere, moves nothing, and focus on what stays, such as the page
   * heading, is not dropped and stays too. A first load that fails replaces
   * neither view, and nor does a retry, whose swap goes through the wait and
   * is landed by land().
   */
  private focusNoticeInPlaceOf(view: HouseholdView): void {
    const left = this.lastView;
    this.lastView = view;
    const landing = SWAP_LANDINGS.unavailable;
    if (view !== 'unavailable' || (left !== 'member' && left !== 'setup') || !landing) return;
    if (!holdsFocus(this.focus.host)) return;
    focusWhenRendered(this.focus, landing, { onlyIfDropped: true });
  }

  /**
   * An index entry outlives a membership that ended without this account's
   * own hand: the rules let only the account itself delete it, and only a
   * tidy does. No listener hears a removal from, or a dissolve of, a
   * household the page is not showing, and a leave or a dissolve of the
   * account's own cut off after its entry was marked is finished by a tidy
   * too. Left there, such an entry stays in the switcher and among the
   * households a row can be shared into. So each visit asks for one tidy,
   * once the index has answered (the member view, no membership, or the
   * notice that the household could not be loaded) and the connection is
   * up.
   *
   * Beyond that one, the index is looked at again for a household the page
   * finds no membership in without having seen it live or had it judged by
   * a tidy already. The visit's tidy counts as judging only a selected
   * household it found no membership in: it runs at the first view, and a
   * membership it found live can end later in the visit, with no loss seen
   * when the page moves to it and this device never held its member
   * document. A household that could not be loaded is not judged by it
   * either. The viewer's own leave or dissolve of a household the page
   * showed is not taken for such an entry.
   *
   * Each lost household is tidied once while it stays lost, so a second
   * loss is tidied even while the first one's notice still shows; one that
   * leaves the set and is lost again is tidied again.
   *
   * Offline, a tidy would only be refused, so it waits for the connection,
   * and an offline member view does not spend the visit's. A failed
   * memberships read is handed in as offline is (#675): the index did not
   * answer, so nothing is asked and the visit's tidy waits for a read that
   * does.
   */
  private tidyMemberships(
    status: HouseholdStatus,
    lost: ReadonlySet<string>,
    online: boolean,
    selected: string | null
  ): void {
    for (const householdId of [...this.lossesTidied]) {
      if (!lost.has(householdId)) this.lossesTidied.delete(householdId);
    }
    if (status === 'member' && selected !== null) this.lookedAt.add(selected);
    if (!online) return;

    const untidied = [...lost].filter(householdId => !this.lossesTidied.has(householdId));
    if (untidied.length > 0) {
      for (const householdId of untidied) this.lossesTidied.add(householdId);
      this.lookAtIndex();
      return;
    }
    if (!this.indexLookedAt && INDEX_ANSWERED.has(status)) {
      if (status === 'none' && selected !== null) this.lookedAt.add(selected);
      this.askForTidy();
      return;
    }
    if (status === 'none' && selected !== null && !this.lookedAt.has(selected) && !lost.has(selected)) {
      this.lookAtIndex();
    }
  }

  /**
   * The tidy after a loss, or for a household found with no membership: it
   * judges every entry the index lists, so none of them is looked at again
   * by this page. One that ends after it, while another household is shown,
   * is left for the next visit unless the page sees it lost.
   */
  private lookAtIndex(): void {
    for (const membership of this.householdService.memberships()) this.lookedAt.add(membership.householdId);
    this.askForTidy();
  }

  /**
   * Any tidy spends the visit's. One costs a listing of the index and at
   * most two server reads per entry.
   */
  private askForTidy(): void {
    this.indexLookedAt = true;
    this.householdService.tidyEndedMemberships().catch(() => undefined);
  }

  /** Hands the plans the moment their budgets' windows are judged at, and notes its day. */
  private handOverDay(now: Date): void {
    this.handedDay = startOfDay(now).getTime();
    this.plans.setNow(now);
  }

  /**
   * A budget's window is judged against the day, so a page left open past
   * midnight hands the plans the new day then. Rebuilt from local parts at
   * each run, so a daylight-saving change never lands it an hour out.
   *
   * The timer can run late: a device asleep across midnight holds it back
   * for as long as it sleeps. So the day is also compared whenever the page
   * is shown again (checkDay).
   *
   * The wait runs outside Angular: a zone task pending for hours would keep
   * the app from ever reporting itself stable. The new day is handed over
   * inside it, so the views that read it are checked.
   */
  private armNextDay(): void {
    const now = new Date();
    const wait = addDays(startOfDay(now), 1).getTime() - now.getTime();
    this.zone.runOutsideAngular(() => {
      this.dayTimer = setTimeout(() => {
        this.zone.run(() => this.handOverDay(new Date()));
        this.armNextDay();
      }, wait);
    });
  }

  /**
   * The page is shown again, perhaps after a sleep that held the midnight
   * timer back. A day that has changed since is handed over then, and the
   * wait for the next midnight is measured afresh from the real time. The
   * same day hands nothing over: the plans would read the ledger's window
   * again for no change.
   */
  private checkDay(): void {
    const now = new Date();
    if (startOfDay(now).getTime() !== this.handedDay) this.zone.run(() => this.handOverDay(now));
    clearTimeout(this.dayTimer);
    this.armNextDay();
  }

  /**
   * Sweeps the account's shared rows once a visit, when the member view
   * first shows a household. The sweep checks every live membership, so
   * switching households starts no other; a household created or joined
   * during the visit has no shared rows to check yet. The sweep itself does
   * nothing offline or signed out; the app's reconnect sweep covers a visit
   * that began offline. It is maintenance nobody asked for, so a failure is
   * logged, never shown, and the next visit tries again.
   */
  private sweepOnce(): void {
    if (this.sweptThisVisit) return;
    this.sweptThisVisit = true;
    this.ledgerShare()
      .then(sharing => sharing.reconcileAll('page'))
      .catch(error => console.warn('[Household] The shared rows were not checked:', error));
  }

  /**
   * The code that keeps shared rows' copies in step (LedgerShareService),
   * reached only by this dynamic import, so it stays out of the initial
   * bundle.
   */
  private async ledgerShare(): Promise<LedgerShareService> {
    const { LedgerShareService } = await import('../../core/services/ledger-share.service');
    return this.injector.get(LedgerShareService);
  }
}
