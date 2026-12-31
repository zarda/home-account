import {
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  EnvironmentInjector,
  NgZone,
  Signal,
  afterNextRender,
  computed,
  createComponent,
  inject,
  signal
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatListModule } from '@angular/material/list';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { Timestamp } from '@angular/fire/firestore';
import { Subject } from 'rxjs';

import en from '../../../assets/i18n/en.json';
import { HouseholdComponent } from './household.component';
import { HouseholdSetupComponent } from './household-setup/household-setup.component';
import { HouseholdOverviewComponent } from './household-overview/household-overview.component';
import { HouseholdPlansComponent } from './household-plans/household-plans.component';
import { HouseholdMembersComponent } from './household-members/household-members.component';
import {
  HOUSEHOLD_NAME_MAX_LENGTH,
  HouseholdService,
  HouseholdStatus
} from '../../core/services/household.service';
import { HouseholdLedgerService } from '../../core/services/household-ledger.service';
import { HouseholdPlansService } from '../../core/services/household-plans.service';
import { LedgerShareService } from '../../core/services/ledger-share.service';
import { AuthService } from '../../core/services/auth.service';
import { ClientGoneService } from '../../core/services/client-gone.service';
import { CurrencyService } from '../../core/services/currency.service';
import { CollectionWithMetadata, FirestoreService } from '../../core/services/firestore.service';
import { PwaService } from '../../core/services/pwa.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { RecurringService } from '../../core/services/recurring.service';
import { type SupportedLocale, TranslationService } from '../../core/services/translation.service';
import { HeldAnswer, StaleReadsService } from '../../core/services/stale-reads.service';
import {
  PALETTES,
  catalogTranslator,
  createTranslationStub,
  eachOptionState,
  expectPainted,
  inPalette,
  type OptionState,
  pinToggleFace,
  provideNoMotion,
  expectStandsAtShellEdge,
  type TranslationStub,
  type Translator,
} from '../../core/services/testing';
import { planWindow } from '../../core/utils/household-plans.utils';
import { Household, HouseholdBudget, HouseholdMember, HouseholdMembership } from '../../models';
import { HouseholdPageFocus } from './household-focus';

/** The side navigation's kind of list, whose stylesheet colours the words of every list item on the page, an option's too. */
@Component({
  selector: 'app-side-list',
  imports: [MatListModule],
  template: '<mat-nav-list><a mat-list-item href="#">Household</a></mat-nav-list>',
})
class SideListComponent {}

/** The setup state has its own spec; here only its presence, and its first heading, are the question. */
@Component({
  selector: 'app-household-setup',
  standalone: true,
  template: '<h2 id="household-invites-title" tabindex="-1">Invites for you</h2><button type="button" class="stub-create">Create</button>',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubSetupComponent {}

/** The overview has its own spec; here the question is which ledger it is given. */
@Component({
  selector: 'app-household-overview',
  standalone: true,
  template: '<h2 id="household-overview-title" tabindex="-1">Income and spending</h2>',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubOverviewComponent {
  readonly ledger = inject(HouseholdLedgerService);
}

/** The budgets and goals have their own spec; here the questions are where they sit and which plans they read. */
@Component({
  selector: 'app-household-plans',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubPlansComponent {
  readonly plans = inject(HouseholdPlansService);
}

/** The page's one way to the sharing code, a dynamic import. */
interface SharingLoader {
  ledgerShare: () => Promise<LedgerShareService>;
}

/** The members and their management have their own spec; here only where they sit is the question. */
@Component({
  selector: 'app-household-members',
  standalone: true,
  template: '<button type="button" class="stub-leave">Leave</button>',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubMembersComponent {}

const HOUSEHOLD: Household = {
  id: 'h1',
  name: 'The Lins',
  ownerId: 'owner-1',
  createdAt: Timestamp.fromMillis(1_700_000_000_000)
};

const FLAT: Household = {
  id: 'h2',
  name: 'Flat 4B',
  ownerId: 'someone-else',
  createdAt: Timestamp.fromMillis(1_710_000_000_000)
};

const member = (uid: string, displayName: string): HouseholdMember => ({
  uid,
  displayName,
  role: uid === 'owner-1' ? 'owner' : 'member',
  since: HOUSEHOLD.createdAt,
  joinedAt: HOUSEHOLD.createdAt
});

function membership(household: Household, overrides: Partial<HouseholdMembership> = {}): HouseholdMembership {
  return {
    householdId: household.id,
    name: household.name,
    role: household.ownerId === 'owner-1' ? 'owner' : 'member',
    since: household.createdAt,
    joinedAt: household.createdAt,
    ended: false,
    ...overrides
  };
}

/** The same shape as the app's household route, without the page the spec renders itself. */
const ROUTES = [{ path: 'household', children: [{ path: ':hid', children: [] }] }];

describe('HouseholdComponent', () => {
  let fixture: ComponentFixture<HouseholdComponent>;
  let router: Router;
  /**
   * The client-gone seam as the page reads it: `clientGoes()` marks it, and
   * `canReload` is set false for the native app before that. A double, since
   * the page is built before a case can choose its page reload.
   */
  let client: { gone: Signal<boolean>; canReload: boolean; reload: jasmine.Spy; offersWayOut: jasmine.Spy };
  let clientGoes: () => void;
  let status: ReturnType<typeof signal<HouseholdStatus>>;
  /** The memberships read is what failed: the service then reads `unavailable` whatever else it heard. */
  let membershipsFailed: ReturnType<typeof signal<boolean>>;
  let household: ReturnType<typeof signal<Household | null>>;
  let lostHouseholds: ReturnType<typeof signal<ReadonlySet<string>>>;
  let online: ReturnType<typeof signal<boolean>>;
  let members: ReturnType<typeof signal<HouseholdMember[]>>;
  let memberships: ReturnType<typeof signal<HouseholdMembership[]>>;
  let selected: ReturnType<typeof signal<string | null>>;
  let ledger: { setHousehold: jasmine.Spy; setMembers: jasmine.Spy; setPlanWindow: jasmine.Spy };
  /** The plans' listeners, by path, as the page's own HouseholdPlansService opened them. */
  let planListeners: Map<string, Subject<CollectionWithMetadata<unknown>>>;
  let plansHousehold: jasmine.Spy;
  let plansNow: jasmine.Spy;
  let sharing: { reconcileAll: jasmine.Spy };
  let loader: jasmine.Spy;
  let catchUp: jasmine.Spy;
  let analytics: jasmine.SpyObj<Pick<AnalyticsService, 'trackHouseholdAction'>>;
  let service: {
    status: typeof status;
    membershipsFailed: typeof membershipsFailed;
    household: typeof household;
    members: typeof members;
    memberships: typeof memberships;
    liveMemberships: Signal<HouseholdMembership[]>;
    selectedHouseholdId: typeof selected;
    lostHouseholds: typeof lostHouseholds;
    lostAccess: Signal<boolean>;
    select: jasmine.Spy;
    connect: jasmine.Spy;
    disconnect: jasmine.Spy;
    tidyEndedMemberships: jasmine.Spy;
  };

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => element().textContent ?? '';
  const heading = (): string => element().querySelector('h1')?.textContent?.trim() ?? '';
  const header = (): Element | null => element().querySelector('app-page-header');
  const switcher = (): HTMLElement | null => element().querySelector<HTMLElement>('mat-select.household-switcher-select');
  const switcherValue = (): string =>
    switcher()?.querySelector('.mat-mdc-select-value')?.textContent?.trim() ?? '';
  const options = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
  const overviewTitle = (): HTMLElement | null => element().querySelector<HTMLElement>('#household-overview-title');
  const invitesTitle = (): HTMLElement | null => element().querySelector<HTMLElement>('#household-invites-title');

  function render(): void {
    fixture.detectChanges();
  }

  /** Lets afterNextRender run: it fires on the app's own tick, which detectChanges alone does not run. */
  async function settleFocus(): Promise<void> {
    render();
    await fixture.whenStable();
    TestBed.tick();
  }

  /** Lets a navigation the page started finish, and the page answer it. */
  async function settleRoute(): Promise<void> {
    render();
    await fixture.whenStable();
    render();
    await fixture.whenStable();
    render();
  }

  const pageFocus = (): HouseholdPageFocus => fixture.debugElement.injector.get(HouseholdPageFocus);

  /** The account's index lists these; the first is selected and shown. */
  function showMember(shown: Household, list: HouseholdMembership[] = [membership(shown)]): void {
    memberships.set(list);
    selected.set(shown.id);
    household.set(shown);
    status.set('member');
    render();
  }

  /** What the service does once a selected household's view has been heard. */
  function arrive(shown: Household): void {
    household.set(shown);
    status.set('member');
  }

  function openSwitcher(): void {
    switcher()?.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
    render();
  }

  function choose(label: string): void {
    openSwitcher();
    const option = options().find(candidate => candidate.textContent?.includes(label));
    expect(option).withContext(`an option reading ${label}`).toBeDefined();
    option?.click();
    render();
  }

  beforeEach(async () => {
    status = signal<HouseholdStatus>('idle');
    membershipsFailed = signal(false);
    household = signal<Household | null>(null);
    lostHouseholds = signal<ReadonlySet<string>>(new Set());
    online = signal(true);
    members = signal<HouseholdMember[]>([]);
    memberships = signal<HouseholdMembership[]>([]);
    selected = signal<string | null>(null);
    ledger = {
      setHousehold: jasmine.createSpy('setHousehold'),
      setMembers: jasmine.createSpy('setMembers'),
      setPlanWindow: jasmine.createSpy('setPlanWindow')
    };
    planListeners = new Map();
    plansHousehold = spyOn(HouseholdPlansService.prototype, 'setHousehold').and.callThrough();
    plansNow = spyOn(HouseholdPlansService.prototype, 'setNow').and.callThrough();
    sharing = { reconcileAll: jasmine.createSpy('reconcileAll').and.resolveTo() };
    loader = spyOn(HouseholdComponent.prototype as unknown as SharingLoader, 'ledgerShare')
      .and.callFake(async () => sharing as unknown as LedgerShareService);
    catchUp = jasmine.createSpy('catchUpRecurringTransactions').and.resolveTo([]);
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackHouseholdAction']);
    service = {
      status,
      membershipsFailed,
      household,
      members,
      memberships,
      liveMemberships: computed(() => memberships().filter(entry => !entry.ended)),
      selectedHouseholdId: selected,
      lostHouseholds,
      lostAccess: computed(() => lostHouseholds().size > 0),
      select: jasmine.createSpy('select').and.callFake((householdId: string) => {
        const live = memberships().some(entry => entry.householdId === householdId && !entry.ended);
        if (!live || selected() === householdId) return;
        selected.set(householdId);
        household.set(null);
        status.set('loading');
      }),
      connect: jasmine.createSpy('connect').and.callFake(() => {
        if (status() === 'idle') status.set('loading');
      }),
      disconnect: jasmine.createSpy('disconnect'),
      tidyEndedMemberships: jasmine.createSpy('tidyEndedMemberships').and.resolveTo(false)
    };

    const gone = signal(false);
    client = {
      gone: gone.asReadonly(),
      canReload: true,
      reload: jasmine.createSpy('reload'),
      offersWayOut: jasmine.createSpy('offersWayOut')
    };
    clientGoes = () => {
      gone.set(true);
      fixture.detectChanges();
    };

    await TestBed.configureTestingModule({
      imports: [HouseholdComponent],
      providers: [
        provideRouter(ROUTES),
        { provide: HouseholdService, useValue: service },
        { provide: ClientGoneService, useValue: client },
        { provide: PwaService, useValue: { isOnline: online } },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: RecurringService, useValue: { catchUpRecurringTransactions: catchUp } },
        { provide: AnalyticsService, useValue: analytics },
        {
          provide: FirestoreService,
          useValue: {
            subscribeToCollectionWithMetadata: (path: string) => {
              const listener = new Subject<CollectionWithMetadata<unknown>>();
              planListeners.set(path, listener);
              return listener.asObservable();
            }
          }
        },
        { provide: AuthService, useValue: { userId: signal('owner-1'), currentUser: signal(null) } },
        { provide: CurrencyService, useValue: { convert: (amount: number) => amount } },
        { provide: LedgerShareService, useValue: sharing },
        provideNoMotion()
      ]
    })
      .overrideComponent(HouseholdComponent, {
        remove: {
          imports: [HouseholdSetupComponent, HouseholdOverviewComponent, HouseholdPlansComponent, HouseholdMembersComponent],
          providers: [HouseholdLedgerService]
        },
        add: {
          imports: [StubSetupComponent, StubOverviewComponent, StubPlansComponent, StubMembersComponent],
          providers: [{ provide: HouseholdLedgerService, useValue: ledger }]
        }
      })
      .compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(HouseholdComponent);
    render();
  });

  it('stands at the shell\'s left edge, pads nothing inline and caps its width at none', () => {
    expectStandsAtShellEdge(fixture, '.page-container', 'none');
  });

  describe('its connection', () => {
    it('connects once on init', () => {
      expect(service.connect).toHaveBeenCalledTimes(1);
      expect(service.disconnect).not.toHaveBeenCalled();
    });

    it('disconnects once on destroy', () => {
      fixture.destroy();

      expect(service.disconnect).toHaveBeenCalledTimes(1);
    });

    it("leaves the viewer's recurring rules to the pages that show their own records", () => {
      expect(catchUp).not.toHaveBeenCalled();
    });
  });

  describe('where focus goes when an action swaps what the page shows', () => {
    it("moves to the member view's first heading once a create or join lands", async () => {
      status.set('none');
      render();
      pageFocus().afterSwapTo('member');
      await settleFocus();
      expect(document.activeElement).withContext('not before the swap').not.toBe(invitesTitle());

      household.set(HOUSEHOLD);
      status.set('member');
      await settleFocus();

      expect(document.activeElement).toBe(overviewTitle());
      expect(pageFocus().awaited()).withContext('once, not at every later swap').toBeNull();
    });

    it("moves to the setup's first heading once a leave or dissolve lands", async () => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();
      element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();
      pageFocus().afterSwapTo('none');

      household.set(null);
      status.set('none');
      await settleFocus();

      expect(document.activeElement).toBe(invitesTitle());
    });

    it('leaves focus where the viewer moved it while a leave or dissolve was on its way', async () => {
      const elsewhere = document.body.appendChild(document.createElement('button'));
      elsewhere.type = 'button';
      try {
        household.set(HOUSEHOLD);
        status.set('member');
        render();
        element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();
        pageFocus().afterSwapTo('none');
        elsewhere.focus();

        household.set(null);
        status.set('none');
        await settleFocus();

        expect(invitesTitle()).withContext("the setup's first heading").not.toBeNull();
        expect(document.activeElement).toBe(elsewhere);
      } finally {
        elsewhere.remove();
      }
    });

    it("moves to the next household's first heading when a leave or dissolve lands on it", async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();
      pageFocus().afterSwapTo('none');
      await settleFocus();
      expect(document.activeElement)
        .withContext('the view the leave was asked from is still on screen, and focus with it')
        .toBe(element().querySelector('.stub-leave'));

      memberships.set([membership(HOUSEHOLD, { ended: true }), membership(FLAT)]);
      selected.set(FLAT.id);
      household.set(null);
      status.set('loading');
      await settleFocus();
      arrive(FLAT);
      await settleFocus();

      expect(document.activeElement).toBe(overviewTitle());
      expect(pageFocus().awaited()).toBeNull();
    });

    it('moves nothing on a first load, or on a swap nobody here asked for', async () => {
      status.set('none');
      await settleFocus();
      expect(document.activeElement).toBe(document.body);

      household.set(HOUSEHOLD);
      status.set('member');
      await settleFocus();

      expect(document.activeElement).toBe(document.body);
    });

    it('moves into the setup when access is lost with focus on the view that went', async () => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();
      element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();

      household.set(null);
      status.set('none');
      lostHouseholds.set(new Set([HOUSEHOLD.id]));
      await settleFocus();

      expect(document.activeElement).toBe(invitesTitle());
      expect(text()).toContain('household.lostAccess');
    });

    it("leaves focus on the page's heading when access is lost with nobody having pressed Retry", async () => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();
      const heading = element().querySelector<HTMLElement>('h1.page-title')!;
      heading.focus();
      expect(document.activeElement).withContext('focus, before the loss').toBe(heading);

      household.set(null);
      status.set('none');
      lostHouseholds.set(new Set([HOUSEHOLD.id]));
      await settleFocus();

      expect(text()).withContext('the notice').toContain('household.lostAccess');
      expect(document.activeElement).withContext('focus, after the loss').toBe(heading);
    });

    it('moves to what replaces the notice after a retry', async () => {
      service.disconnect.and.callFake(() => status.set('idle'));
      status.set('unavailable');
      render();
      const retry = element().querySelector<HTMLButtonElement>('button.household-retry') as HTMLButtonElement;
      retry.focus();

      retry.click();
      await settleFocus();
      expect(status()).toBe('loading');

      household.set(HOUSEHOLD);
      status.set('member');
      await settleFocus();

      expect(document.activeElement).toBe(overviewTitle());
    });

    it('moves to the retry that came back when a retry fails again', async () => {
      service.disconnect.and.callFake(() => status.set('idle'));
      status.set('unavailable');
      render();
      element().querySelector<HTMLButtonElement>('button.household-retry')?.click();
      await settleFocus();

      status.set('unavailable');
      await settleFocus();

      expect(document.activeElement).toBe(element().querySelector('button.household-retry'));
    });

    it("listens afresh on the shell's Refresh while its notice stands, and moves no focus once the household comes in", async () => {
      const stale = TestBed.inject(StaleReadsService);
      service.connect.calls.reset();
      stale.reopenStopped();
      expect(service.connect).withContext('connections, with no notice up').not.toHaveBeenCalled();
      service.disconnect.and.callFake(() => status.set('idle'));
      status.set('unavailable');
      render();

      stale.reopenStopped();
      await settleFocus();
      expect(service.connect).withContext('connections, with the notice up').toHaveBeenCalledTimes(1);
      household.set(HOUSEHOLD);
      status.set('member');
      await settleFocus();

      expect(overviewTitle()).withContext("the household's first heading").not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(document.body);
    });

    it('opens the reads held stale again on its Retry', () => {
      const refreshed = spyOn(TestBed.inject(StaleReadsService), 'refresh').and.callThrough();
      status.set('unavailable');
      render();
      service.connect.calls.reset();

      element().querySelector<HTMLButtonElement>('button.household-retry')!.click();

      expect(refreshed).toHaveBeenCalledTimes(1);
      expect(service.connect).withContext('connections').toHaveBeenCalledTimes(1);
    });

    describe('while a retry is out', () => {
      const pageTitle = (): HTMLElement | null => element().querySelector<HTMLElement>('h1.page-title');
      const retryButton = (): HTMLButtonElement | null => element().querySelector<HTMLButtonElement>('button.household-retry');

      /** The failed notice on screen, its Retry focused and pressed, and the connection it reopens still out. */
      async function pressRetry(): Promise<void> {
        service.disconnect.and.callFake(() => status.set('idle'));
        status.set('unavailable');
        render();
        const retry = retryButton()!;
        retry.focus();
        retry.click();
        await settleFocus();
        expect(status()).withContext('the status, while the retry is out').toBe('loading');
        expect(retryButton()).withContext('the Retry, while the retry is out').toBeNull();
      }

      it("stands focus on the page's heading, no tab stop, and hands it on to the household that comes in", async () => {
        await pressRetry();

        expect(pageTitle()).withContext("the page's heading").not.toBeNull();
        expect(document.activeElement).withContext('focus, while the retry is out').toBe(pageTitle());
        expect(pageTitle()?.tabIndex).withContext("the heading's tabindex").toBe(-1);

        household.set(HOUSEHOLD);
        status.set('member');
        await settleFocus();

        expect(document.activeElement).withContext('focus, once the household came in').toBe(overviewTitle());
      });

      it("lands as it does alone with a read held stale opened again by the same press, whichever way the household's went", async () => {
        const lined: Subject<HeldAnswer<string>>[] = [];
        const stale = TestBed.inject(StaleReadsService);
        const refresh = stale.refresh.bind(stale);
        spyOn(stale, 'refresh').and.callFake(() => TestBed.inject(NgZone).runOutsideAngular(refresh));
        stale
          .hold('Household', 'rows kept elsewhere', () => {
            const listener = new Subject<HeldAnswer<string>>();
            lined.push(listener);
            return listener;
          })
          .subscribe();
        lined[0].next({ value: 'kept', fromServer: true });
        spyOn(console, 'warn');
        lined[0].error(Object.assign(new Error('stopped'), { code: 'unavailable' }));

        await pressRetry();
        expect(lined.length).withContext('listeners on the stale read').toBe(2);
        lined[1].next({ value: 'newer', fromServer: true });
        await settleFocus();
        expect(document.activeElement).withContext('focus, once the stale read alone answered').toBe(pageTitle());

        status.set('unavailable');
        await settleFocus();
        expect(document.activeElement).withContext('focus, once the retry failed again').toBe(retryButton());

        retryButton()!.click();
        await settleFocus();
        expect(document.activeElement).withContext('focus, while the second retry is out').toBe(pageTitle());
        household.set(HOUSEHOLD);
        status.set('member');
        await settleFocus();
        expect(document.activeElement).withContext('focus, once the household came in').toBe(overviewTitle());
      });

      it("hands focus from the page's heading to the setup when the retry finds no household", async () => {
        await pressRetry();

        status.set('none');
        await settleFocus();

        expect(document.activeElement).toBe(invitesTitle());
      });

      it("hands focus from the page's heading back to Retry when the retry fails again", async () => {
        await pressRetry();
        expect(document.activeElement).withContext('focus, while the retry is out').toBe(pageTitle());

        status.set('unavailable');
        await settleFocus();

        expect(retryButton()).withContext('the Retry, shown again').not.toBeNull();
        expect(document.activeElement).withContext('focus, once the retry failed again').toBe(retryButton());
      });

      it("stands focus on the page's heading without scrolling the page to it", async () => {
        const focus = spyOn(pageTitle()!, 'focus').and.callThrough();

        await pressRetry();

        expect(focus.calls.allArgs()).withContext("the heading's focus").toEqual([[{ preventScroll: true }]]);
      });

      it("leaves focus the reader moved off the page's heading meanwhile", async () => {
        const elsewhere = document.body.appendChild(document.createElement('button'));
        elsewhere.type = 'button';
        try {
          await pressRetry();
          elsewhere.focus();

          household.set(HOUSEHOLD);
          status.set('member');
          await settleFocus();

          expect(document.activeElement).toBe(elsewhere);
        } finally {
          elsewhere.remove();
        }
      });

      it('moves no focus from a Retry pressed while the reader holds focus elsewhere', async () => {
        const elsewhere = document.body.appendChild(document.createElement('button'));
        elsewhere.type = 'button';
        try {
          service.disconnect.and.callFake(() => status.set('idle'));
          status.set('unavailable');
          render();
          elsewhere.focus();

          retryButton()!.click();
          await settleFocus();
          expect(document.activeElement).withContext('focus, while the retry is out').toBe(elsewhere);

          household.set(HOUSEHOLD);
          status.set('member');
          await settleFocus();

          expect(document.activeElement).withContext('focus, once the household came in').toBe(elsewhere);
        } finally {
          elsewhere.remove();
        }
      });
    });

    it('tells the shell the way out is offered here only while its notice stands', () => {
      showMember(HOUSEHOLD);
      render();
      const offered = client.offersWayOut.calls.mostRecent().args[0] as () => boolean;
      expect(offered()).withContext('the household drawn').toBeFalse();

      status.set('unavailable');
      expect(offered()).withContext('the notice').toBeTrue();
    });

    it('moves to the reload when a retry finds the client gone', async () => {
      service.disconnect.and.callFake(() => status.set('idle'));
      status.set('unavailable');
      render();
      element().querySelector<HTMLButtonElement>('button.household-retry')?.click();
      await settleFocus();

      clientGoes();
      status.set('unavailable');
      await settleFocus();

      const reloadButton = element().querySelector<HTMLButtonElement>('button.household-retry');
      expect(reloadButton?.textContent?.trim()).toBe('common.reloadPage');
      expect(document.activeElement).toBe(reloadButton);
    });

    it('moves to the sentence when a retry finds the client gone on a device, where there is no button', async () => {
      client.canReload = false;
      service.disconnect.and.callFake(() => status.set('idle'));
      status.set('unavailable');
      render();
      element().querySelector<HTMLButtonElement>('button.household-retry')?.click();
      await settleFocus();

      clientGoes();
      status.set('unavailable');
      await settleFocus();

      const said = element().querySelector<HTMLElement>('.household-unavailable [role="alert"]');
      expect(element().querySelector('.household-unavailable button')).toBeNull();
      expect(document.activeElement).toBe(said);
    });
  });

  describe('its states', () => {
    it('shows a labelled progress indicator while the household loads', () => {
      const spinner = element().querySelector('mat-spinner');

      expect(spinner).withContext('a progress indicator').not.toBeNull();
      expect(spinner?.getAttribute('aria-label')).toBe('household.loading');
      expect(heading()).toBe('household.title');
      expect(element().querySelector('app-household-setup')).toBeNull();
    });

    it('shows the setup with no live membership', () => {
      status.set('none');
      render();

      expect(element().querySelector('app-household-setup')).not.toBeNull();
      expect(heading()).toBe('household.title');
      expect(header()?.textContent).toContain('household.subtitle');
      expect(switcher()).withContext('nothing to switch between').toBeNull();
      expect(element().querySelector('mat-spinner')).toBeNull();
      expect(element().querySelector('.member-view')).toBeNull();
    });

    it('shows the member view with one, the household named in the page header', async () => {
      showMember(HOUSEHOLD);
      await settleRoute();

      expect(element().querySelector('.member-view')).not.toBeNull();
      expect(heading()).toBe('household.title');
      expect(element().querySelectorAll('h1').length).toBe(1);
      expect(header()?.contains(switcher())).withContext('the switcher sits in the page header').toBeTrue();
      expect(switcherValue()).toBe('The Lins');
      expect(header()?.textContent).toContain('household.memberSubtitle');
      expect(header()?.textContent).not.toContain('household.subtitle');
      expect(element().querySelector('app-household-setup')).toBeNull();
      expect(element().querySelector('mat-spinner')).toBeNull();
    });

    it('shows the members last in the member view, after the budgets and goals', () => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();

      const sections = Array.from(element().querySelectorAll('.member-view > *')).map(node => node.tagName.toLowerCase());
      expect(sections).toEqual(['app-household-overview', 'app-household-plans', 'app-household-members']);
    });

    it('shows no members section outside the member view', () => {
      status.set('none');
      render();

      expect(element().querySelector('app-household-members')).toBeNull();
    });

    it('says a household switched to offline, never loaded on this device, is not loaded, rather than offering the setup', async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      online.set(false);
      choose('Flat 4B');
      await settleRoute();
      status.set('notLoaded');
      render();

      const notice = element().querySelector('.household-not-loaded');
      expect(notice?.textContent).toContain('household.notLoadedTitle');
      expect(notice?.textContent).toContain('household.notLoadedDescription');
      expect(element().querySelector('app-household-setup')).withContext('not the setup').toBeNull();
      expect(element().querySelector('app-loading-spinner')).withContext('not a wait that never ends').toBeNull();
      expect(switcherValue()).toBe('Flat 4B');

      online.set(true);
      arrive(FLAT);
      render();

      expect(element().querySelector('.household-not-loaded')).toBeNull();
      expect(overviewTitle()).not.toBeNull();
    });

    describe('unavailable, once the client has shut down', () => {
      const said = () => element().querySelector<HTMLElement>('.household-unavailable [role="alert"]');
      const button = () => element().querySelector<HTMLButtonElement>('.household-unavailable button');
      const wordsOf = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();

      /** The page, unavailable, in `locale`'s shipped words when one is given. */
      function renderUnavailable(locale?: SupportedLocale): void {
        if (locale) {
          const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
          translation.t = catalogTranslator(locale, { strict: true });
          translation.currentLocale.set(locale);
          translation.translationsVersion.update(version => version + 1);
        }
        status.set('unavailable');
        render();
      }

      it('turns Retry into Reload page in place, which reloads and reconnects nothing', () => {
        renderUnavailable();
        const alert = said();
        expect(wordsOf(button())).toBe('common.retry');
        service.connect.calls.reset();

        clientGoes();

        expect(said()).withContext('the alert is the one that was there').toBe(alert);
        expect(wordsOf(said())).toBe('household.unavailable');
        expect(wordsOf(button())).toBe('common.reloadPage');
        expect(button()?.classList).toContain('load-failed-landing');

        button()!.click();

        expect(client.reload).toHaveBeenCalledTimes(1);
        expect(service.disconnect).not.toHaveBeenCalled();
        expect(service.connect).not.toHaveBeenCalled();
      });

      it('keeps the button the reader is on when the client goes under it, so focus stays and it reads Reload page', () => {
        renderUnavailable();
        const retry = button()!;
        retry.focus();
        expect(document.activeElement).withContext('focus, on Retry').toBe(retry);

        clientGoes();

        expect(button()).withContext('the button is the one that was there').toBe(retry);
        expect(document.activeElement).withContext('focus stays on it').toBe(retry);
        expect(wordsOf(retry)).toBe('common.reloadPage');
      });

      it('draws no button on a device, and says inside the alert to open the app again', () => {
        client.canReload = false;
        renderUnavailable();
        const alert = said();
        expect(wordsOf(button())).withContext('Retry, while the client runs').toBe('common.retry');
        expect(alert?.hasAttribute('tabindex')).toBeFalse();

        clientGoes();

        expect(said()).withContext('the alert is the one that was there').toBe(alert);
        expect(button()).toBeNull();
        expect(wordsOf(said())).withContext('the two sentences, joined by the catalog\'s stop').toBe('household.unavailable. common.reopenApp');
        expect(said()?.getAttribute('tabindex')).toBe('-1');
        expect(said()?.classList).toContain('load-failed-landing');
        expect(client.reload).not.toHaveBeenCalled();
      });

      it('hands focus from the button that leaves to the sentence on a device when the client goes under it', async () => {
        client.canReload = false;
        renderUnavailable();
        const retry = button()!;
        retry.focus();
        expect(document.activeElement).withContext('focus, on Retry').toBe(retry);

        clientGoes();
        await settleFocus();

        expect(button()).toBeNull();
        expect(document.activeElement).withContext('focus, on the sentence').toBe(said());
      });

      for (const device of [false, true]) {
        const where = device ? 'on a device' : 'on the web';

        it(`leaves focus put elsewhere where it is when the client goes, ${where}`, async () => {
          client.canReload = !device;
          renderUnavailable();
          const elsewhere = document.body.appendChild(document.createElement('button'));
          try {
            elsewhere.focus();

            clientGoes();
            await settleFocus();

            expect(document.activeElement).toBe(elsewhere);
          } finally {
            elsewhere.remove();
          }
        });

        it(`moves no focus when the client goes with focus nowhere, ${where}`, async () => {
          client.canReload = !device;
          renderUnavailable();
          expect(document.activeElement).withContext('focus before').toBe(document.body);

          clientGoes();
          await settleFocus();

          expect(document.activeElement).withContext('focus after').toBe(document.body);
        });
      }

      for (const [locale, word, sentence] of [
        ['en', 'Reload page', "Your household couldn't be loaded. Close the app and open it again."],
        ['ja', 'ページを再読み込み', '世帯を読み込めませんでした。アプリを閉じて、もう一度開いてください。'],
        ['tc', '重新載入頁面', '無法載入家庭。請關閉應用程式後再重新開啟。'],
      ] as const) {
        it(`names the reload in the catalog's words: ${locale}`, () => {
          renderUnavailable(locale);
          clientGoes();

          expect(wordsOf(button())).toBe(word);
        });

        it(`says to open the app again in the catalog's words: ${locale}`, () => {
          client.canReload = false;
          renderUnavailable(locale);
          clientGoes();

          expect(wordsOf(said())).toBe(sentence);
        });
      }
    });

    describe('with the memberships read failed', () => {
      const said = () => element().querySelector<HTMLElement>('.household-unavailable [role="alert"]');
      const button = () => element().querySelector<HTMLButtonElement>('.household-unavailable button');
      const wordsOf = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();

      /** What the service reads once its index listener ended on a failed read. */
      function failMemberships(): void {
        membershipsFailed.set(true);
        status.set('unavailable');
      }

      /** What the service's disconnect does to a failed read: every listener closed, nothing known. */
      function retryStartsClean(): void {
        service.disconnect.and.callFake(() => {
          membershipsFailed.set(false);
          memberships.set([]);
          selected.set(null);
          household.set(null);
          status.set('idle');
        });
      }

      function inLocale(locale: SupportedLocale): void {
        const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
        translation.t = catalogTranslator(locale, { strict: true });
        translation.currentLocale.set(locale);
        translation.translationsVersion.update(version => version + 1);
      }

      it('says the households could not be loaded, with a retry, and never offers the setup', () => {
        failMemberships();
        render();

        expect(wordsOf(said())).toBe('household.membershipsUnavailable');
        expect(wordsOf(button())).toBe('common.retry');
        expect(element().querySelector('app-household-setup')).toBeNull();
        expect(element().querySelector('mat-spinner')).toBeNull();
      });

      it('keeps the sentence for one household when that household is what failed', () => {
        memberships.set([membership(HOUSEHOLD)]);
        selected.set(HOUSEHOLD.id);
        status.set('unavailable');
        render();

        expect(wordsOf(said())).toBe('household.unavailable');
      });

      it('shows the notice, not the setup, over a setup the viewer had opened beside a household', () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        choose('household.switcher.setup');
        expect(element().querySelector('app-household-setup')).not.toBeNull();

        failMemberships();
        render();

        expect(element().querySelector('app-household-setup')).toBeNull();
        expect(wordsOf(said())).toBe('household.membershipsUnavailable');
      });

      it('leaves a setup the viewer had opened open through a retried read that fails unheard and a second retry that answers', async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        choose('household.switcher.setup');
        await settleRoute();
        retryStartsClean();

        failMemberships();
        household.set(null);
        await settleRoute();
        button()?.click();
        await settleRoute();
        failMemberships();
        await settleRoute();
        expect(selected()).withContext('nothing is selected under the second failure').toBeNull();
        expect(wordsOf(said())).toBe('household.membershipsUnavailable');

        button()?.click();
        await settleRoute();
        memberships.set([membership(HOUSEHOLD), membership(FLAT)]);
        selected.set(HOUSEHOLD.id);
        arrive(HOUSEHOLD);
        await settleRoute();

        expect(element().querySelector('app-household-setup')).withContext('the setup the viewer opened').not.toBeNull();
        expect(element().querySelector('.member-view')).toBeNull();
      });

      it('offers no switcher while the read stands failed after it answered, so neither another household nor the setup is chosen from memberships nobody can vouch for, and offers it again once the read is heard', () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        expect(switcher()).withContext('before the read fails').not.toBeNull();

        failMemberships();
        household.set(null);
        render();

        expect(wordsOf(said())).toBe('household.membershipsUnavailable');
        expect(switcher()).withContext('while the read stands failed').toBeNull();

        membershipsFailed.set(false);
        arrive(HOUSEHOLD);
        render();

        expect(switcher()).withContext('once the read is heard again').not.toBeNull();
      });

      for (const [locale, sentence, retry, reload, reopen] of [
        ['en', "Your households couldn't be loaded.", 'Retry', 'Reload page', 'Close the app and open it again.'],
        ['ja', '世帯の一覧を読み込めませんでした。', '再試行', 'ページを再読み込み', 'アプリを閉じて、もう一度開いてください。'],
        ['tc', '無法載入家庭清單。', '重試', '重新載入頁面', '請關閉應用程式後再重新開啟。'],
      ] as const) {
        it(`says so in the catalog's words, with Retry and then Reload page: ${locale}`, () => {
          inLocale(locale);
          failMemberships();
          render();

          expect(wordsOf(said())).toBe(sentence);
          expect(wordsOf(button())).toBe(retry);

          clientGoes();

          expect(wordsOf(said())).toBe(sentence);
          expect(wordsOf(button())).toBe(reload);
        });

        it(`goes on to say to open the app again on a device, in the catalog's words: ${locale}`, () => {
          client.canReload = false;
          inLocale(locale);
          failMemberships();
          render();
          clientGoes();

          expect(button()).toBeNull();
          expect(wordsOf(said())).toBe(`${sentence}${locale === 'en' ? ' ' : ''}${reopen}`);
        });
      }

      it('reconnects on Retry, and lands focus on the household that comes in', async () => {
        retryStartsClean();
        failMemberships();
        render();
        const retry = button() as HTMLButtonElement;
        retry.focus();
        service.connect.calls.reset();

        retry.click();
        await settleFocus();

        expect(service.disconnect).toHaveBeenCalledTimes(1);
        expect(service.connect).toHaveBeenCalledTimes(1);
        expect(service.disconnect).toHaveBeenCalledBefore(service.connect);
        expect(status()).toBe('loading');

        showMember(HOUSEHOLD);
        await settleFocus();

        expect(document.activeElement).toBe(overviewTitle());
      });

      it('lands focus on the retry that came back when the memberships read fails again', async () => {
        retryStartsClean();
        failMemberships();
        render();
        button()?.click();
        await settleFocus();
        expect(button()).withContext('the notice went with the retry').toBeNull();

        failMemberships();
        await settleFocus();

        expect(wordsOf(said())).toBe('household.membershipsUnavailable');
        expect(button()?.classList).toContain('load-failed-landing');
        expect(document.activeElement).toBe(button());
      });

      it("hands focus from a control in the member view to the notice's retry when the read fails by itself", async () => {
        showMember(HOUSEHOLD);
        const leave = element().querySelector<HTMLButtonElement>('.stub-leave')!;
        leave.focus();
        expect(document.activeElement).withContext('focus before').toBe(leave);

        failMemberships();
        await settleFocus();

        expect(leave.isConnected).withContext('the control left with its view').toBeFalse();
        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it("hands focus from a control in the setup to the notice's retry when the read fails by itself", async () => {
        status.set('none');
        render();
        const create = element().querySelector<HTMLButtonElement>('.stub-create')!;
        create.focus();
        expect(document.activeElement).withContext('focus before').toBe(create);

        failMemberships();
        await settleFocus();

        expect(create.isConnected).withContext('the control left with its view').toBeFalse();
        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it("hands focus from the switcher, which leaves with the view, to the notice's retry when the read fails by itself", async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        const select = switcher()!;
        select.focus();
        expect(document.activeElement).withContext('focus before').toBe(select);

        failMemberships();
        await settleFocus();

        expect(select.isConnected).withContext('the switcher left').toBeFalse();
        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it("hands focus from the switcher to the notice's retry when the read fails while the household chosen in it still loads", async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        choose('Flat 4B');
        await settleRoute();
        await settleFocus();
        const select = switcher()!;
        expect(status()).withContext('the status, while the household loads').toBe('loading');
        expect(document.activeElement).withContext('focus before').toBe(select);

        failMemberships();
        await settleFocus();

        expect(select.isConnected).withContext('the switcher left').toBeFalse();
        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
        expect(pageFocus().awaited()).withContext('the switch, still waited for').toBeNull();
      });

      it("hands focus from the switcher to the notice's retry when the read fails while a household nobody chose there loads", async () => {
        memberships.set([membership(HOUSEHOLD), membership(FLAT)]);
        selected.set(HOUSEHOLD.id);
        status.set('loading');
        render();
        const select = switcher()!;
        select.focus();
        expect(document.activeElement).withContext('focus before').toBe(select);
        expect(pageFocus().awaited()).withContext('a swap, armed').toBeNull();

        failMemberships();
        await settleFocus();

        expect(select.isConnected).withContext('the switcher left').toBeFalse();
        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it('leaves focus on the switcher, which stays, when the household that loads is what fails', async () => {
        memberships.set([membership(HOUSEHOLD), membership(FLAT)]);
        selected.set(HOUSEHOLD.id);
        status.set('loading');
        render();
        const select = switcher()!;
        select.focus();

        status.set('unavailable');
        await settleFocus();

        expect(button()).withContext('the notice').not.toBeNull();
        expect(document.activeElement).toBe(select);
      });

      it("hands focus from the switcher to the notice's retry when the read fails under a household that had failed already", async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        status.set('unavailable');
        render();
        const select = switcher()!;
        select.focus();
        expect(document.activeElement).withContext('focus before').toBe(select);

        failMemberships();
        await settleFocus();

        expect(select.isConnected).withContext('the switcher left').toBeFalse();
        expect(document.activeElement).toBe(button());
      });

      it("hands focus from the notice that a household is not loaded here to the notice's retry when the read then fails", async () => {
        memberships.set([membership(HOUSEHOLD)]);
        selected.set(HOUSEHOLD.id);
        status.set('notLoaded');
        render();
        const notice = element().querySelector<HTMLElement>('.household-not-loaded app-empty-state')!;
        notice.focus();
        expect(document.activeElement).withContext('focus before').toBe(notice);

        failMemberships();
        await settleFocus();

        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it("hands focus to the notice's sentence on a device whose client has shut down, where there is no button", async () => {
        client.canReload = false;
        showMember(HOUSEHOLD);
        clientGoes();
        element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();

        failMemberships();
        await settleFocus();

        expect(button()).toBeNull();
        expect(document.activeElement).toBe(said());
      });

      it('leaves focus on the page heading, which stays, when the read fails by itself', async () => {
        showMember(HOUSEHOLD);
        const title = element().querySelector<HTMLElement>('h1')!;
        title.focus();
        expect(document.activeElement).withContext('focus before').toBe(title);

        failMemberships();
        await settleFocus();

        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(title);
      });

      it('leaves focus outside the page, or nowhere, as it is when the read fails by itself', async () => {
        const elsewhere = document.body.appendChild(document.createElement('button'));
        try {
          showMember(HOUSEHOLD);
          elsewhere.focus();
          failMemberships();
          await settleFocus();
          expect(button()).not.toBeNull();
          expect(document.activeElement).withContext('focus outside the page').toBe(elsewhere);

          membershipsFailed.set(false);
          showMember(HOUSEHOLD);
          elsewhere.blur();
          expect(document.activeElement).withContext('focus nowhere').toBe(document.body);
          failMemberships();
          await settleFocus();
          expect(button()).not.toBeNull();
          expect(document.activeElement).withContext('focus still nowhere').toBe(document.body);
        } finally {
          elsewhere.remove();
        }
      });

      it('moves nothing when the first load is what fails', async () => {
        expect(document.activeElement).withContext('focus before').toBe(document.body);

        failMemberships();
        await settleFocus();

        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(document.body);
      });

      it('moves nothing when the first load fails with focus inside the page, on its heading', async () => {
        const title = element().querySelector<HTMLElement>('h1')!;
        title.focus();
        expect(document.activeElement).withContext('focus before').toBe(title);

        const focused = spyOn(HTMLElement.prototype, 'focus').and.callThrough();

        failMemberships();
        await settleFocus();
        await settleFocus();

        expect(button()).withContext('the Retry, drawn').not.toBeNull();
        expect(document.activeElement).withContext('focus, where the reader stood').toBe(title);
        expect(focused).withContext('any focus made from code').not.toHaveBeenCalled();
      });

      describe('a retry that ends on not loaded on this device', () => {
        const notLoaded = (): HTMLElement | null => element().querySelector<HTMLElement>('.household-not-loaded app-empty-state');

        async function retryInto(): Promise<void> {
          retryStartsClean();
          failMemberships();
          render();
          const retry = button() as HTMLButtonElement;
          retry.focus();
          retry.click();
          await settleFocus();
          expect(document.activeElement).withContext('focus, while the connection is out').toBe(element().querySelector('h1'));
        }

        it('lands focus on the notice, a region named by its title that is no tab stop', async () => {
          await retryInto();

          status.set('notLoaded');
          await settleFocus();

          expect(notLoaded()).withContext('the notice').not.toBeNull();
          expect(notLoaded()?.getAttribute('tabindex')).toBe('-1');
          expect(notLoaded()?.getAttribute('role')).toBe('region');
          expect(notLoaded()?.getAttribute('aria-label')).toBe('household.notLoadedTitle');
          expect(document.activeElement).toBe(notLoaded());
        });

        it("goes on waiting, and lands on the household's own view once the connection brings it", async () => {
          await retryInto();
          status.set('notLoaded');
          await settleFocus();

          showMember(HOUSEHOLD);
          await settleFocus();

          expect(document.activeElement).toBe(overviewTitle());
        });

        it('leaves a reader who went elsewhere and came back to the heading on it', async () => {
          const elsewhere = document.body.appendChild(document.createElement('button'));
          try {
            await retryInto();
            const title = element().querySelector<HTMLElement>('h1')!;
            elsewhere.focus();
            title.focus();

            status.set('notLoaded');
            await settleFocus();

            expect(document.activeElement).toBe(title);
          } finally {
            elsewhere.remove();
          }
        });

        it('moves nothing for a retry pressed with focus held elsewhere', async () => {
          const elsewhere = document.body.appendChild(document.createElement('button'));
          try {
            retryStartsClean();
            failMemberships();
            render();
            elsewhere.focus();
            button()?.click();
            await settleFocus();

            status.set('notLoaded');
            await settleFocus();

            expect(document.activeElement).toBe(elsewhere);
          } finally {
            elsewhere.remove();
          }
        });

        it('lands nothing there for a switch, which keeps focus on the switcher', async () => {
          showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
          online.set(false);
          choose('Flat 4B');
          await settleRoute();
          const before = document.activeElement;

          status.set('notLoaded');
          await settleFocus();

          expect(notLoaded()).withContext('the notice').not.toBeNull();
          expect(document.activeElement).withContext('focus, where the switch left it').toBe(before);
          expect(document.activeElement).not.toBe(notLoaded());
        });
      });

      it('leaves a reader who went elsewhere and came back to the heading on it when the retried connection brings the household', async () => {
        const elsewhere = document.body.appendChild(document.createElement('button'));
        try {
          retryStartsClean();
          failMemberships();
          render();
          const retry = button() as HTMLButtonElement;
          retry.focus();
          retry.click();
          await settleFocus();
          const title = element().querySelector<HTMLElement>('h1')!;
          expect(document.activeElement).withContext('focus, while the connection is out').toBe(title);
          elsewhere.focus();
          title.focus();

          showMember(HOUSEHOLD);
          await settleFocus();

          expect(document.activeElement).toBe(title);
        } finally {
          elsewhere.remove();
        }
      });

      it('lands once on the retry that came back, when the retry of a read that failed by itself fails again', async () => {
        retryStartsClean();
        showMember(HOUSEHOLD);
        element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();
        failMemberships();
        await settleFocus();
        expect(document.activeElement).withContext('the first failure, handed on').toBe(button());

        button()?.click();
        await settleFocus();
        expect(button()).withContext('the notice went with the retry').toBeNull();
        const focused = spyOn(HTMLElement.prototype, 'focus').and.callThrough();

        failMemberships();
        await settleFocus();
        await settleFocus();

        expect(focused.calls.all().map(call => call.object as HTMLElement)).toEqual([button()!]);
        expect(document.activeElement).toBe(button());
        expect(pageFocus().awaited()).toBeNull();
      });

      it('hands focus on when the read fails after a leave that landed on another household', async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();
        pageFocus().afterSwapTo('none');
        memberships.set([membership(HOUSEHOLD, { ended: true }), membership(FLAT)]);
        selected.set(FLAT.id);
        household.set(null);
        status.set('loading');
        await settleFocus();
        arrive(FLAT);
        await settleFocus();
        expect(document.activeElement).withContext('the leave, landed').toBe(overviewTitle());

        failMemberships();
        await settleFocus();

        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it('hands focus on when the read fails while a leave still waits for its swap', async () => {
        showMember(HOUSEHOLD);
        element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();
        pageFocus().afterSwapTo('none');
        await settleFocus();
        expect(pageFocus().awaited()).withContext('the swap still waited for').not.toBeNull();

        failMemberships();
        await settleFocus();

        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it('reads Reload page on a client that shut down, which reloads and reconnects nothing', () => {
        failMemberships();
        render();
        clientGoes();
        service.connect.calls.reset();

        expect(wordsOf(said())).toBe('household.membershipsUnavailable');
        expect(wordsOf(button())).toBe('common.reloadPage');

        button()!.click();

        expect(client.reload).toHaveBeenCalledTimes(1);
        expect(service.disconnect).not.toHaveBeenCalled();
        expect(service.connect).not.toHaveBeenCalled();
        expect(element().querySelector('app-household-setup')).toBeNull();
      });
    });

    it('says the household could not be loaded, and a retry reconnects', () => {
      status.set('unavailable');
      render();

      expect(text()).toContain('household.unavailable');
      expect(element().querySelector('app-household-setup')).toBeNull();

      const retry = element().querySelector<HTMLButtonElement>('button.household-retry');
      expect(retry).withContext('a retry button').not.toBeNull();
      service.connect.calls.reset();

      retry?.click();

      expect(service.disconnect).toHaveBeenCalledTimes(1);
      expect(service.connect).toHaveBeenCalledTimes(1);
      expect(service.disconnect).toHaveBeenCalledBefore(service.connect);
    });
  });

  describe('the switcher', () => {
    it('is labelled, and names the household shown', async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleRoute();

      const field = switcher()?.closest('mat-form-field');
      expect(field?.querySelector('mat-label')?.textContent?.trim()).toBe('household.switcher.label');
      const labelledBy = (switcher()?.getAttribute('aria-labelledby') ?? '').split(' ');
      expect(labelledBy).withContext('the select is named by its label').toContain(
        field?.querySelector('label')?.id ?? 'no label'
      );
      expect(switcherValue()).toBe('The Lins');
    });

    it('lists only the live memberships, by name, and then the way to start or join another', () => {
      const ended: Household = { ...FLAT, id: 'h3', name: 'Old flat' };
      const lost: Household = { ...FLAT, id: 'h4', name: 'Gone house' };
      showMember(HOUSEHOLD, [
        membership(HOUSEHOLD),
        membership(FLAT),
        membership(ended, { ended: true }),
        membership(lost)
      ]);
      lostHouseholds.set(new Set([lost.id]));
      render();
      openSwitcher();

      const listed = options().map(option => option.textContent?.trim() ?? '');
      expect(listed.length).toBe(3);
      expect(listed[0]).toContain('The Lins');
      expect(listed[1]).toContain('Flat 4B');
      expect(listed[2]).toBe('household.switcher.setup');
      expect(listed.join('|')).not.toContain('Old flat');
      expect(listed.join('|')).not.toContain('Gone house');
    });

    it('says which of them the account owns', () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      openSwitcher();

      expect(options()[0].textContent).toContain('household.members.roleOwner');
      expect(options()[1].textContent).not.toContain('household.members.roleOwner');
    });

    /**
     * Puts every choice of the open switcher through each state Material
     * paints behind it (eachOptionState), in each of the four palettes, as
     * high contrast overrides the role's --text-secondary: first with the
     * household shown, then with the setup shown, so the setup choice is seen
     * chosen as well as the household. `check` is given the choice, its state
     * and the words a failure names it by.
     */
    async function eachChoicePainted(check: (choice: HTMLElement, state: OptionState, where: string) => void): Promise<void> {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleRoute();
      const select = fixture.debugElement.query(By.directive(MatSelect)).injector.get(MatSelect);
      for (const shown of ['household', 'setup'] as const) {
        if (shown === 'setup') {
          choose('household.switcher.setup');
          await settleRoute();
        }
        expect(switcherValue())
          .withContext(`the ${shown} shown`)
          .toBe(shown === 'setup' ? 'household.switcher.setup' : 'The Lins');
        for (const { name, classes } of PALETTES) {
          inPalette(classes, () =>
            eachOptionState(select, render, (option, state) =>
              check(option._getHostElement(), state, `${name}, the ${shown} shown, ${String(option.value)} ${state}`)
            )
          );
        }
      }
    }

    /**
     * Draws the side navigation's kind of list beside the page, by hand:
     * TestBed.createComponent takes the page made before off the document.
     */
    function drawSideList(): void {
      const list = createComponent(SideListComponent, { environmentInjector: TestBed.inject(EnvironmentInjector) });
      document.body.appendChild(list.location.nativeElement);
      list.changeDetectorRef.detectChanges();
      drawn.push(list);
    }

    const drawn: ComponentRef<SideListComponent>[] = [];
    afterEach(() => drawn.splice(0).forEach(list => list.destroy()));

    for (const beside of [false, true]) {
      it(`paints the setup choice in --mat-sys-on-primary-container at 6:1 or better on the open panel, at rest and active, and in the chosen fill's own words at AA once the setup shows, in the four palettes${beside ? ', beside the side navigation too' : ''}`, async () => {
        if (beside) drawSideList();
        const read: string[] = [];
        await eachChoicePainted((choice, state, where) => {
          if (!choice.classList.contains('switcher-setup')) return;
          read.push(where);
          expectPainted(
            choice.querySelector(':scope > .mdc-list-item__primary-text'),
            state === 'selected' ? '--mat-sys-on-secondary-container' : '--mat-sys-on-primary-container',
            `${where}: the setup choice`,
            state === 'selected' ? 4.5 : 6
          );
        });
        expect(read.length).withContext(`the setup choice read at rest and active in each palette, then chosen: ${read.join('; ')}`).toBe(12);
      });
    }

    it("keeps the setup choice's words the colour they rest in while it is hovered and focused, beside the side navigation", async () => {
      drawSideList();
      showMember(HOUSEHOLD, [membership(HOUSEHOLD)]);
      await settleRoute();
      openSwitcher();
      const choice = document.querySelector<HTMLElement>('.switcher-setup')!;
      const probe = choice.appendChild(document.createElement('span'));
      const colour = (token: string): string => {
        probe.style.color = `var(${token}, transparent)`;
        return getComputedStyle(probe).color;
      };

      const resting = getComputedStyle(choice.querySelector(':scope > .mdc-list-item__primary-text')!).color;
      for (const state of ['hover', 'focus']) {
        expect(colour(`--mat-list-list-item-${state}-label-text-color`)).withContext(state).toBe(resting);
      }
      probe.remove();
    });

    it("paints each household choice's name and the owner's role at AA on the open panel, at rest, active and chosen, with a household shown and with the setup shown, in the four palettes", async () => {
      const names: string[] = [];
      const roles: string[] = [];
      await eachChoicePainted((choice, state, where) => {
        if (choice.classList.contains('switcher-setup')) return;
        names.push(where);
        expectPainted(
          choice.querySelector(':scope > .mdc-list-item__primary-text > span:not(.switcher-role)'),
          state === 'selected' ? '--mat-sys-on-secondary-container' : '--mat-sys-on-surface',
          `${where}: its name`
        );
        const role = choice.querySelector('.switcher-role');
        if (!role) return;
        roles.push(where);
        expectPainted(role, '--text-secondary', `${where}: its role`);
      });
      expect(names.length)
        .withContext(`each name, chosen or at rest and active, in each palette with each shown: ${names.join('; ')}`)
        .toBe(28);
      expect(roles.length).withContext(`the owned household's role, in the same states: ${roles.join('; ')}`).toBe(12);
    });

    it('shows with one membership, so starting or joining another stays one choice away', () => {
      showMember(HOUSEHOLD);
      openSwitcher();

      expect(switcher()).not.toBeNull();
      expect(options().map(option => option.textContent?.trim())).toEqual([
        jasmine.stringContaining('The Lins'),
        'household.switcher.setup'
      ]);
    });

    it("moves to the chosen household's own address, which selects it", async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);

      choose('Flat 4B');
      await settleRoute();

      expect(router.url).toBe('/household/h2');
      expect(service.select).toHaveBeenCalledWith('h2');
      expect(selected()).toBe('h2');
      expect(status()).toBe('loading');
      expect(header()?.textContent).withContext('the header reads the same while it loads').toContain('household.memberSubtitle');
    });

    it("moves focus from the switcher to the chosen household's first heading once it shows", async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);

      choose('Flat 4B');
      expect(document.activeElement).withContext('the list hands focus back to the switcher').toBe(switcher());
      await settleRoute();
      await settleFocus();
      expect(document.activeElement).withContext('not before it shows').not.toBe(overviewTitle());

      arrive(FLAT);
      await settleFocus();

      expect(document.activeElement).toBe(overviewTitle());
      expect(pageFocus().awaited()).toBeNull();
    });

    it("keeps focus on the switcher, not on the page's heading, while the household switched to loads", async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);

      choose('Flat 4B');
      await settleRoute();
      await settleFocus();

      expect(status()).withContext('the status, while the household loads').toBe('loading');
      expect(switcher()).withContext('the switcher, while the household loads').not.toBeNull();
      expect(document.activeElement).withContext('focus, while the household loads').toBe(switcher());
      expect(pageFocus().awaited()).withContext('the switch, still waited for').not.toBeNull();
    });

    it('leaves focus where the viewer put it while the household loaded', async () => {
      const elsewhere = document.createElement('button');
      document.body.appendChild(elsewhere);
      try {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        choose('Flat 4B');
        await settleRoute();
        elsewhere.focus();

        arrive(FLAT);
        await settleFocus();

        expect(document.activeElement).toBe(elsewhere);
      } finally {
        elsewhere.remove();
      }
    });

    it('opens its list on an arrow key rather than switching household by household', async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      const select = switcher() as HTMLElement;
      select.focus();
      const keydown = (key: string, keyCode: number): KeyboardEvent => {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        Object.defineProperty(event, 'keyCode', { get: () => keyCode });
        return event;
      };

      for (const [key, keyCode] of [['ArrowDown', 40], ['ArrowUp', 38], ['End', 35], ['f', 70]] as const) {
        select.dispatchEvent(keydown(key, keyCode));
        render();
        await settleRoute();
        expect(service.select).withContext(key).not.toHaveBeenCalled();
        expect(switcherValue()).withContext(key).toBe('The Lins');
        expect(options().length).withContext(`${key} opens the list`).toBe(3);

        select.dispatchEvent(keydown('Escape', 27));
        await settleRoute();
        expect(options().length).withContext('closed again').toBe(0);
      }
      expect(router.url).toBe('/');
    });

    describe('starting or joining another household', () => {
      beforeEach(() => showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]));

      it('shows the setup without leaving the membership', async () => {
        choose('household.switcher.setup');
        await settleRoute();

        expect(element().querySelector('app-household-setup')).not.toBeNull();
        expect(element().querySelector('.member-view')).toBeNull();
        expect(switcher()).withContext('the switcher stays').not.toBeNull();
        expect(switcherValue()).toBe('household.switcher.setup');
        expect(header()?.textContent).toContain('household.subtitle');
        expect(service.select).not.toHaveBeenCalled();
        expect(selected()).toBe('h1');
        expect(router.url).toBe('/');
      });

      it("moves focus to the setup's first heading", async () => {
        choose('household.switcher.setup');
        await settleFocus();

        expect(document.activeElement).toBe(invitesTitle());
      });

      it('goes back to a household chosen in the switcher, and focus with it', async () => {
        choose('household.switcher.setup');
        await settleFocus();

        choose('The Lins');
        await settleRoute();
        await settleFocus();

        expect(element().querySelector('app-household-setup')).toBeNull();
        expect(element().querySelector('.member-view')).not.toBeNull();
        expect(switcherValue()).toBe('The Lins');
        expect(document.activeElement).toBe(overviewTitle());
      });

      it('gives way to the household the account creates or joins from it', async () => {
        choose('household.switcher.setup');
        await settleFocus();
        const made: Household = { ...FLAT, id: 'h-new', name: 'New home', ownerId: 'owner-1' };

        memberships.set([membership(HOUSEHOLD), membership(FLAT), membership(made)]);
        selected.set(made.id);
        household.set(null);
        status.set('loading');
        render();
        arrive(made);
        await settleRoute();

        expect(element().querySelector('app-household-setup')).toBeNull();
        expect(element().querySelector('.member-view')).not.toBeNull();
        expect(switcherValue()).toBe('New home');
      });
    });

    describe('household_action', () => {
      beforeEach(async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        await settleRoute();
      });

      it('reports one switch when the viewer picks another household', async () => {
        choose('Flat 4B');
        await settleRoute();

        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'switch' });
      });

      it('reports nothing for the household the page opens on', () => {
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('reports nothing for opening the setup, or for going back from it to the same household', async () => {
        choose('household.switcher.setup');
        await settleFocus();
        choose('The Lins');
        await settleRoute();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('reports nothing when the move to the chosen household does not go through', async () => {
        spyOn(router, 'navigate').and.resolveTo(false);

        choose('Flat 4B');
        await settleRoute();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });
    });
  });

  describe('its address', () => {
    let navigate: jasmine.Spy;

    beforeEach(() => {
      navigate = spyOn(router, 'navigate').and.callThrough();
    });

    it('selects the household /household/{hid} names', async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);

      await router.navigateByUrl('/household/h2');
      await settleRoute();

      expect(service.select).toHaveBeenCalledWith('h2');
      expect(router.url).toBe('/household/h2');
    });

    it('falls back to the selection the account would have, in place, for a household it is not in', async () => {
      await router.navigateByUrl('/household/unknown');
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleRoute();

      expect(service.select).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/household', 'h1'], jasmine.objectContaining({ replaceUrl: true }));
      expect(router.url).toBe('/household/h1');
    });

    it('falls back the same way for a membership that has ended', async () => {
      await router.navigateByUrl('/household/h2');
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT, { ended: true })]);
      await settleRoute();

      expect(service.select).not.toHaveBeenCalledWith('h2');
      expect(router.url).toBe('/household/h1');
    });

    it('waits for the account’s index before judging a household', async () => {
      await router.navigateByUrl('/household/h2');
      await settleRoute();

      expect(status()).toBe('loading');
      expect(navigate).not.toHaveBeenCalled();
      expect(router.url).toBe('/household/h2');

      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleRoute();

      expect(service.select).toHaveBeenCalledWith('h2');
      expect(router.url).toBe('/household/h2');
    });

    it('falls back to /household, in place, with no live membership at all', async () => {
      await router.navigateByUrl('/household/unknown');
      status.set('none');
      await settleRoute();

      expect(navigate).toHaveBeenCalledWith(['/household'], jasmine.objectContaining({ replaceUrl: true }));
      expect(router.url).toBe('/household');
      expect(element().querySelector('app-household-setup')).not.toBeNull();
    });

    it('leaves /household as it is, showing the selection', async () => {
      await router.navigateByUrl('/household');
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleRoute();

      expect(navigate).not.toHaveBeenCalled();
      expect(router.url).toBe('/household');
    });

    it('follows the selection, in place, when it moves to a household the account creates or joins', async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await router.navigateByUrl('/household/h1');
      await settleRoute();

      const made: Household = { ...FLAT, id: 'h-new', name: 'New home', ownerId: 'owner-1' };
      memberships.set([membership(HOUSEHOLD), membership(FLAT), membership(made)]);
      selected.set(made.id);
      await settleRoute();

      expect(navigate).toHaveBeenCalledWith(['/household', 'h-new'], jasmine.objectContaining({ replaceUrl: true }));
      expect(router.url).toBe('/household/h-new');
    });

    describe('with the memberships read failed before it answered', () => {
      beforeEach(async () => {
        await router.navigateByUrl('/household/h2');
        membershipsFailed.set(true);
        status.set('unavailable');
        await settleRoute();
        service.disconnect.and.callFake(() => {
          membershipsFailed.set(false);
          status.set('idle');
        });
      });

      it('keeps the address: an index never heard says nothing against the household asked for', () => {
        expect(element().querySelector('.household-unavailable')).not.toBeNull();
        expect(navigate).not.toHaveBeenCalled();
        expect(router.url).toBe('/household/h2');
      });

      it('lands a retry on the household the address asked for', async () => {
        element().querySelector<HTMLButtonElement>('button.household-retry')?.click();
        await settleRoute();
        expect(status()).toBe('loading');
        expect(router.url).toBe('/household/h2');

        memberships.set([membership(HOUSEHOLD), membership(FLAT)]);
        selected.set(HOUSEHOLD.id);
        arrive(HOUSEHOLD);
        await settleRoute();

        expect(service.select).toHaveBeenCalledWith('h2');
        expect(navigate).not.toHaveBeenCalled();
        expect(router.url).toBe('/household/h2');
      });

      it('falls back to /household only once a retried index answers without that household', async () => {
        element().querySelector<HTMLButtonElement>('button.household-retry')?.click();
        await settleRoute();

        status.set('none');
        await settleRoute();

        expect(navigate).toHaveBeenCalledWith(['/household'], jasmine.objectContaining({ replaceUrl: true }));
        expect(router.url).toBe('/household');
      });
    });

    it('leaves the address alone when the memberships read fails after it answered: the selection still stands, as it did before a failed read was told from an empty index', async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await router.navigateByUrl('/household/h2');
      await settleRoute();
      arrive(FLAT);
      await settleRoute();
      navigate.calls.reset();

      membershipsFailed.set(true);
      status.set('unavailable');
      household.set(null);
      await settleRoute();

      expect(navigate).not.toHaveBeenCalled();
      expect(router.url).toBe('/household/h2');
    });

    describe('the line under the title while the page is unavailable', () => {
      it('is the general one once the memberships read failed after it answered, no household being named above it', async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);

        membershipsFailed.set(true);
        status.set('unavailable');
        household.set(null);
        await settleRoute();

        expect(element().querySelector('.household-unavailable')).not.toBeNull();
        expect(switcher()).withContext('no switcher names a household').toBeNull();
        expect(header()?.textContent).toContain('household.subtitle');
        expect(header()?.textContent).not.toContain('household.memberSubtitle');
      });

      it('is the general one when the memberships read failed before any answer (pin)', async () => {
        membershipsFailed.set(true);
        status.set('unavailable');
        await settleRoute();

        expect(element().querySelector('.household-unavailable')).not.toBeNull();
        expect(header()?.textContent).toContain('household.subtitle');
        expect(header()?.textContent).not.toContain('household.memberSubtitle');
      });

      it("stays the member's when one household's own read failed and the switcher still names it (pin)", async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);

        status.set('unavailable');
        household.set(null);
        await settleRoute();

        expect(element().querySelector('.household-unavailable')).not.toBeNull();
        expect(switcher()).not.toBeNull();
        expect(header()?.textContent).toContain('household.memberSubtitle');
      });

      it("is the member's again once the memberships are heard", async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        membershipsFailed.set(true);
        status.set('unavailable');
        household.set(null);
        await settleRoute();

        membershipsFailed.set(false);
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        await settleRoute();

        expect(element().querySelector('.member-view')).not.toBeNull();
        expect(header()?.textContent).toContain('household.memberSubtitle');
      });
    });

    describe('through a retry', () => {
      beforeEach(async () => {
        showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
        await router.navigateByUrl('/household/h1');
        await settleRoute();
        status.set('unavailable');
        render();
        service.disconnect.and.callFake(() => {
          memberships.set([]);
          selected.set(null);
          household.set(null);
          status.set('idle');
        });
        navigate.calls.reset();

        element().querySelector<HTMLButtonElement>('button.household-retry')?.click();
        await settleRoute();
      });

      it('keeps the address while the index is heard again', async () => {
        expect(status()).toBe('loading');
        expect(navigate).not.toHaveBeenCalled();
        expect(router.url).toBe('/household/h1');

        memberships.set([membership(HOUSEHOLD), membership(FLAT)]);
        selected.set(HOUSEHOLD.id);
        arrive(HOUSEHOLD);
        await settleRoute();

        expect(navigate).not.toHaveBeenCalled();
        expect(router.url).toBe('/household/h1');
        expect(element().querySelector('.member-view')).not.toBeNull();
      });

      it('keeps the address when the retried memberships read fails before it answers: nothing selected under a failed read is no move', async () => {
        membershipsFailed.set(true);
        status.set('unavailable');
        await settleRoute();

        expect(element().querySelector('.household-unavailable')).not.toBeNull();
        expect(navigate).not.toHaveBeenCalled();
        expect(router.url).toBe('/household/h1');
      });

      it('falls back to /household, in place, when the index heard again lists no membership', async () => {
        status.set('none');
        await settleRoute();

        expect(navigate).toHaveBeenCalledWith(['/household'], jasmine.objectContaining({ replaceUrl: true }));
        expect(router.url).toBe('/household');
        expect(element().querySelector('app-household-setup')).not.toBeNull();
      });
    });
  });

  describe('the ledger', () => {
    const overview = (): StubOverviewComponent | null => {
      const host = fixture.debugElement.query(debug => debug.name === 'app-household-overview');
      return host ? (host.componentInstance as StubOverviewComponent) : null;
    };

    it('is the one the member view\'s overview reads', () => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();

      expect(element().querySelector('.member-view app-household-overview')).not.toBeNull();
      expect(overview()?.ledger).toBe(ledger as unknown as HouseholdLedgerService);
    });

    it('has the budgets and goals shown after the overview', () => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();

      const sections = Array.from(element().querySelectorAll('.member-view > *')).map(node => node.tagName.toLowerCase());
      expect(sections.indexOf('app-household-plans'))
        .withContext('after the overview')
        .toBe(sections.indexOf('app-household-overview') + 1);
    });

    it('is given no household and nobody outside the member view', () => {
      status.set('none');
      render();

      expect(ledger.setHousehold).toHaveBeenCalled();
      expect(ledger.setHousehold.calls.mostRecent().args[0]).toBeNull();
      expect(ledger.setMembers).toHaveBeenCalled();
      expect(ledger.setMembers.calls.mostRecent().args[0]).toEqual([]);
      expect(overview()).toBeNull();
      expect(element().querySelector('app-household-plans')).toBeNull();
    });

    it('is given the household shown, and each household switched to', () => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();

      expect(ledger.setHousehold.calls.mostRecent().args[0]).toEqual(HOUSEHOLD);

      household.set(FLAT);
      render();

      expect(ledger.setHousehold.calls.mostRecent().args[0]).toEqual(FLAT);
    });

    it('is given every member, and each change to them', () => {
      const owner = member('owner-1', 'Alex');
      const peer = member('peer-1', 'Sam');
      household.set(HOUSEHOLD);
      status.set('member');
      members.set([owner, peer]);
      render();

      expect(ledger.setMembers.calls.mostRecent().args[0]).toEqual([owner, peer]);

      members.set([owner]);
      render();

      expect(ledger.setMembers.calls.mostRecent().args[0]).toEqual([owner]);
    });

    it('is given no household and nobody while the setup is open beside a live membership, and both again after', async () => {
      const owner = member('owner-1', 'Alex');
      members.set([owner]);
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      expect(ledger.setHousehold.calls.mostRecent().args[0]).toEqual(HOUSEHOLD);

      choose('household.switcher.setup');
      await settleRoute();

      expect(overview()).toBeNull();
      expect(ledger.setHousehold.calls.mostRecent().args[0])
        .withContext('no listener behind the setup, and no purge judged there')
        .toBeNull();
      expect(ledger.setMembers.calls.mostRecent().args[0]).toEqual([]);

      choose('The Lins');
      await settleRoute();

      expect(overview()).not.toBeNull();
      expect(ledger.setHousehold.calls.mostRecent().args[0]).toEqual(HOUSEHOLD);
      expect(ledger.setMembers.calls.mostRecent().args[0]).toEqual([owner]);
    });

    it('lets the household and its members go when the membership ends', () => {
      const owner = member('owner-1', 'Alex');
      household.set(HOUSEHOLD);
      status.set('member');
      members.set([owner]);
      render();

      household.set(null);
      status.set('none');
      members.set([]);
      render();

      expect(ledger.setHousehold.calls.mostRecent().args[0]).toBeNull();
      expect(ledger.setMembers.calls.mostRecent().args[0]).toEqual([]);
    });
  });

  describe('the plans', () => {
    const plansSection = (): StubPlansComponent | null => {
      const host = fixture.debugElement.query(debug => debug.name === 'app-household-plans');
      return host ? (host.componentInstance as StubPlansComponent) : null;
    };

    const budget: HouseholdBudget = {
      id: 'b1',
      gen: HOUSEHOLD.createdAt,
      name: 'Groceries',
      categoryIds: ['food'],
      amount: 400,
      currency: 'USD',
      period: 'monthly',
      startDate: Timestamp.fromDate(new Date(2026, 0, 1)),
      isActive: true,
      createdBy: 'owner-1',
      createdAt: HOUSEHOLD.createdAt,
      updatedAt: HOUSEHOLD.createdAt
    };

    it("are the page's own, the ones its plans section reads", () => {
      showMember(HOUSEHOLD);

      expect(plansSection()?.plans).toBe(fixture.debugElement.injector.get(HouseholdPlansService));
    });

    it('are given the household shown, each household switched to, and none outside the member view', async () => {
      status.set('none');
      render();
      expect(plansHousehold).toHaveBeenCalled();
      expect(plansHousehold.calls.mostRecent().args[0]).toBeNull();

      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      expect(plansHousehold.calls.mostRecent().args[0]).toEqual(HOUSEHOLD);

      choose('household.switcher.setup');
      await settleRoute();
      expect(plansHousehold.calls.mostRecent().args[0])
        .withContext('no listener behind the setup')
        .toBeNull();

      choose('Flat 4B');
      await settleRoute();
      arrive(FLAT);
      render();
      expect(plansHousehold.calls.mostRecent().args[0]).toEqual(FLAT);

      household.set(null);
      status.set('none');
      render();
      expect(plansHousehold.calls.mostRecent().args[0]).toBeNull();
    });

    it("hand the page's ledger the dates their active budgets count", () => {
      showMember(HOUSEHOLD);
      const budgets = planListeners.get('households/h1/budgets');
      expect(budgets).withContext('the budgets are listened to').toBeDefined();

      budgets!.next({ docs: [budget], fromCache: false, hasPendingWrites: false });

      const now = plansNow.calls.mostRecent().args[0] as Date;
      const window = planWindow([budget], now);
      expect(window).not.toBeNull();
      expect(ledger.setPlanWindow.calls.mostRecent().args[0]).toEqual(window);
    });

    describe('across midnight', () => {
      beforeEach(() => {
        fixture.destroy();
        plansNow.calls.reset();
        jasmine.clock().install();
        jasmine.clock().mockDate(new Date(2026, 8, 27, 23, 59, 30));
        fixture = TestBed.createComponent(HouseholdComponent);
        render();
      });

      afterEach(() => jasmine.clock().uninstall());

      it('are told the day the page opened on, and each new day while it stays open', () => {
        expect(plansNow).toHaveBeenCalledTimes(1);
        expect(plansNow.calls.mostRecent().args[0]).toEqual(new Date(2026, 8, 27, 23, 59, 30));

        jasmine.clock().tick(29_000);
        expect(plansNow).withContext('not before midnight').toHaveBeenCalledTimes(1);

        jasmine.clock().tick(1_000);
        expect(plansNow).toHaveBeenCalledTimes(2);
        expect((plansNow.calls.mostRecent().args[0] as Date).getDate()).toBe(28);

        jasmine.clock().tick(24 * 60 * 60 * 1000);
        expect(plansNow).toHaveBeenCalledTimes(3);
        expect((plansNow.calls.mostRecent().args[0] as Date).getDate()).toBe(29);
      });

      it('are told the day the device wakes on when the page is shown again, however long its sleep held the timer back', () => {
        jasmine.clock().mockDate(new Date(2026, 8, 28, 7, 0, 0));
        document.dispatchEvent(new Event('visibilitychange'));

        expect(plansNow).toHaveBeenCalledTimes(2);
        expect(plansNow.calls.mostRecent().args[0]).toEqual(new Date(2026, 8, 28, 7, 0, 0));

        jasmine.clock().tick(60_000);
        expect(plansNow).withContext("the night's timer does not run as well").toHaveBeenCalledTimes(2);
        jasmine.clock().tick(17 * 60 * 60 * 1000);
        expect(plansNow).toHaveBeenCalledTimes(3);
        expect((plansNow.calls.mostRecent().args[0] as Date).getDate()).toBe(29);
      });

      it('are told nothing when the page is shown again on the same day', () => {
        document.dispatchEvent(new Event('visibilitychange'));
        expect(plansNow).toHaveBeenCalledTimes(1);

        jasmine.clock().tick(30_000);
        expect(plansNow).withContext('midnight still comes').toHaveBeenCalledTimes(2);
      });

      it('are not told another day once the page has gone', () => {
        fixture.destroy();

        jasmine.clock().tick(2 * 24 * 60 * 60 * 1000);
        document.dispatchEvent(new Event('visibilitychange'));

        expect(plansNow).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("the account's shared rows", () => {
    /** Lets the sweep's loader and the sweep it starts run out. */
    async function settleSweep(): Promise<void> {
      for (let i = 0; i < 3; i++) await new Promise(resolve => setTimeout(resolve));
    }

    it('are checked once when the member view opens, and not again for the same household', async () => {
      showMember(HOUSEHOLD);
      await settleSweep();

      expect(sharing.reconcileAll).toHaveBeenCalledOnceWith('page');

      members.set([member('owner-1', 'Alex')]);
      household.set({ ...HOUSEHOLD, name: 'The Lins at home' });
      render();
      await settleSweep();

      expect(sharing.reconcileAll).toHaveBeenCalledTimes(1);
    });

    it('are checked once in a visit, however many households it shows: the sweep covers every membership', async () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleSweep();
      expect(sharing.reconcileAll).toHaveBeenCalledTimes(1);

      choose('Flat 4B');
      await settleRoute();
      arrive(FLAT);
      render();
      await settleSweep();

      choose('The Lins');
      await settleRoute();
      arrive(HOUSEHOLD);
      render();
      await settleSweep();

      expect(sharing.reconcileAll).toHaveBeenCalledOnceWith('page');
    });

    it('are checked when a visit that opened on the setup first shows a household', async () => {
      status.set('none');
      render();
      await settleSweep();
      expect(sharing.reconcileAll).not.toHaveBeenCalled();

      showMember(HOUSEHOLD);
      await settleSweep();

      expect(sharing.reconcileAll).toHaveBeenCalledOnceWith('page');
    });

    it('are not checked outside the member view', async () => {
      status.set('none');
      render();
      await settleSweep();

      status.set('unavailable');
      render();
      await settleSweep();

      expect(loader).not.toHaveBeenCalled();
      expect(sharing.reconcileAll).not.toHaveBeenCalled();
    });

    it('are checked again on the next visit', async () => {
      showMember(HOUSEHOLD);
      await settleSweep();
      fixture.destroy();

      fixture = TestBed.createComponent(HouseholdComponent);
      render();
      await settleSweep();

      expect(sharing.reconcileAll).toHaveBeenCalledTimes(2);
      expect(sharing.reconcileAll.calls.allArgs()).toEqual([['page'], ['page']]);
    });

    it('stay unchecked until the next visit, with a warning and nothing thrown, when the sharing code does not load', async () => {
      const warn = spyOn(console, 'warn');
      loader.and.rejectWith(new Error('chunk failed'));
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleSweep();

      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.calls.mostRecent().args[0])).toMatch(/^\[Household\]/);

      loader.and.callFake(async () => sharing as unknown as LedgerShareService);
      choose('Flat 4B');
      await settleRoute();
      arrive(FLAT);
      render();
      await settleSweep();

      expect(sharing.reconcileAll).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('stay unchecked, with a warning and nothing thrown, when the sweep fails', async () => {
      const warn = spyOn(console, 'warn');
      sharing.reconcileAll.and.rejectWith(new Error('boom'));
      showMember(HOUSEHOLD);
      await settleSweep();

      expect(sharing.reconcileAll).toHaveBeenCalledOnceWith('page');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.calls.mostRecent().args[0])).toMatch(/^\[Household\]/);
    });

    it('are reached through the dynamic import of the sharing code', async () => {
      loader.and.callThrough();
      showMember(HOUSEHOLD);

      const start = Date.now();
      while (sharing.reconcileAll.calls.count() === 0 && Date.now() - start < 5000) await settleSweep();

      expect(sharing.reconcileAll).toHaveBeenCalledOnceWith('page');
    });
  });

  describe('losing access', () => {
    function loseAccess(): void {
      household.set(null);
      status.set('none');
      lostHouseholds.set(new Set([HOUSEHOLD.id]));
      render();
    }

    beforeEach(() => {
      household.set(HOUSEHOLD);
      status.set('member');
      render();
      service.tidyEndedMemberships.calls.reset();
    });

    it('shows the notice', () => {
      expect(text()).not.toContain('household.lostAccess');

      loseAccess();

      expect(text()).toContain('household.lostAccess');
      expect(element().querySelector('app-household-setup')).not.toBeNull();
    });

    it('tidies the ended membership once', () => {
      loseAccess();
      render();
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it('tidies again after a later loss', () => {
      loseAccess();

      lostHouseholds.set(new Set());
      household.set(HOUSEHOLD);
      status.set('member');
      render();
      loseAccess();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(2);
    });

    it('tidies again when a second household is lost while the first loss still shows', () => {
      loseAccess();
      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);

      household.set(HOUSEHOLD);
      status.set('member');
      render();
      household.set(null);
      status.set('none');
      lostHouseholds.set(new Set([HOUSEHOLD.id, 'h2']));
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(2);
    });

    it('tidies a household lost again after its first loss was lifted', () => {
      lostHouseholds.set(new Set([HOUSEHOLD.id, 'h2']));
      status.set('none');
      render();
      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);

      lostHouseholds.set(new Set(['h2']));
      render();
      lostHouseholds.set(new Set([HOUSEHOLD.id, 'h2']));
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(2);
    });

    it('waits for the connection before tidying', () => {
      online.set(false);
      loseAccess();

      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();

      online.set(true);
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it('does not report the membership the page leaves itself', () => {
      household.set(null);
      status.set('none');
      render();

      expect(text()).not.toContain('household.lostAccess');
      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();
    });

    describe('with another household to go to', () => {
      beforeEach(() => showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]));

      it('moves to it, still saying why, and tidies the one it lost', () => {
        loseAccess();

        expect(service.select).toHaveBeenCalledOnceWith('h2');
        expect(text()).toContain('household.lostAccess');
        expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
        expect(element().querySelector('app-household-setup')).withContext('not the setup').toBeNull();
      });

      it('reports no switch for the move the page makes itself', async () => {
        await router.navigateByUrl('/household/h1');
        await settleRoute();

        loseAccess();
        await settleRoute();

        expect(router.url).toBe('/household/h2');
        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it("moves focus to its first heading when focus went with the view that was lost", async () => {
        element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();
        loseAccess();
        await settleFocus();

        arrive(FLAT);
        await settleFocus();

        expect(document.activeElement).toBe(overviewTitle());
      });

      it('leaves focus a render hook moved after the household was lost, before its heading rendered', async () => {
        const elsewhere = document.body.appendChild(document.createElement('button'));
        elsewhere.type = 'button';
        try {
          const leave = element().querySelector<HTMLButtonElement>('.stub-leave');
          leave?.focus();
          expect(document.activeElement).withContext('on the view about to be lost').toBe(leave);
          loseAccess();
          await settleFocus();
          expect(document.activeElement).withContext('focus went with the view that was lost').toBe(document.body);

          arrive(FLAT);
          let seen: { active: Element | null; heading: boolean } | undefined;
          afterNextRender(
            {
              earlyRead: () => {
                seen = { active: document.activeElement, heading: !!overviewTitle() };
                elsewhere.focus();
              },
            },
            { injector: TestBed.inject(EnvironmentInjector) }
          );
          await settleFocus();

          expect(seen)
            .withContext('the hook ran once the heading rendered, before the landing looked')
            .toEqual({ active: document.body, heading: true });
          expect(overviewTitle()).withContext("the next household's first heading").not.toBeNull();
          expect(pageFocus().awaited())
            .withContext('the landing was asked for, focus having dropped when it was')
            .toBeNull();
          expect(document.activeElement).toBe(elsewhere);
        } finally {
          elsewhere.remove();
        }
      });

      it("leaves the lost household's address for the next one's, in place", async () => {
        await router.navigateByUrl('/household/h1');
        await settleRoute();

        loseAccess();
        await settleRoute();

        expect(router.url).toBe('/household/h2');
      });

      it("moves focus to its first heading from the lost household's address too", async () => {
        await router.navigateByUrl('/household/h1');
        await settleRoute();
        element().querySelector<HTMLButtonElement>('.stub-leave')?.focus();

        loseAccess();
        await settleRoute();
        await settleFocus();
        arrive(FLAT);
        await settleRoute();
        await settleFocus();

        expect(router.url).toBe('/household/h2');
        expect(document.activeElement).toBe(overviewTitle());
      });

      it('keeps a setup the viewer opened, moving on only under it', async () => {
        choose('household.switcher.setup');
        await settleFocus();

        loseAccess();
        arrive(FLAT);
        await settleRoute();

        expect(service.select).toHaveBeenCalledOnceWith('h2');
        expect(element().querySelector('app-household-setup')).withContext('the setup stays').not.toBeNull();
        expect(switcherValue()).toBe('household.switcher.setup');
        expect(text()).toContain('household.lostAccess');
      });

      it("keeps it at the lost household's address too, and the focus in it, while the address moves on", async () => {
        await router.navigateByUrl('/household/h1');
        await settleRoute();
        choose('household.switcher.setup');
        await settleFocus();
        const create = element().querySelector<HTMLButtonElement>('.stub-create') as HTMLButtonElement;
        create.focus();

        loseAccess();
        arrive(FLAT);
        await settleRoute();
        await settleFocus();

        expect(router.url).toBe('/household/h2');
        expect(element().querySelector('app-household-setup')).withContext('the setup stays').not.toBeNull();
        expect(switcherValue()).toBe('household.switcher.setup');
        expect(document.activeElement).withContext('the same control, never taken off the page').toBe(create);
      });

      it('still closes the setup for an address the viewer goes to', async () => {
        await router.navigateByUrl('/household/h1');
        await settleRoute();
        choose('household.switcher.setup');
        await settleFocus();

        await router.navigateByUrl('/household/h2');
        await settleRoute();

        expect(element().querySelector('app-household-setup')).toBeNull();
        expect(selected()).toBe('h2');
      });

      it('lists only the households still to go to', () => {
        loseAccess();
        arrive(FLAT);
        render();
        openSwitcher();

        expect(options().map(option => option.textContent?.trim())).toEqual([
          jasmine.stringContaining('Flat 4B'),
          'household.switcher.setup'
        ]);
      });
    });
  });

  describe('an index entry left from before', () => {
    const TRIP = membership({ ...FLAT, id: 'h3', name: 'Trip' }, { ended: true });

    it('is tidied quietly the first time the page finds no membership', () => {
      status.set('none');
      render();
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
      expect(text()).not.toContain('household.lostAccess');
    });

    it('is not looked for while the household is still loading', () => {
      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();
    });

    it('is tidied once per visit while another household is shown', () => {
      showMember(FLAT, [membership(HOUSEHOLD), membership(FLAT), TRIP]);

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
      expect(text()).not.toContain('household.lostAccess');

      for (const next of ['loading', 'unavailable', 'member', 'none', 'member'] as const) {
        status.set(next);
        render();
      }

      expect(service.tidyEndedMemberships).withContext('once in the visit').toHaveBeenCalledTimes(1);
    });

    it('is tidied once for the visit when the household shown could not be loaded', () => {
      memberships.set([membership(HOUSEHOLD)]);
      selected.set(HOUSEHOLD.id);
      status.set('unavailable');
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it("is not looked for on a failed memberships read, which does not spend the visit's tidy: it runs once a retried read answers", () => {
      membershipsFailed.set(true);
      status.set('unavailable');
      render();
      render();

      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();

      membershipsFailed.set(false);
      status.set('loading');
      render();
      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();

      showMember(HOUSEHOLD);

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it('is not looked for when the memberships read fails after a household was shown offline, nor for a loss seen before it', () => {
      online.set(false);
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      lostHouseholds.set(new Set([FLAT.id]));
      render();
      membershipsFailed.set(true);
      status.set('unavailable');
      online.set(true);
      render();

      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();
    });

    it("waits for the connection before an offline member view spends the visit's tidy", () => {
      online.set(false);
      showMember(FLAT, [membership(HOUSEHOLD), membership(FLAT)]);
      render();

      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();

      online.set(true);
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it('is tidied once more for a household listed after the visit tidied, which reads as no membership, never seen live', () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD)]);
      expect(service.tidyEndedMemberships).withContext("the visit's").toHaveBeenCalledTimes(1);

      memberships.set([membership(HOUSEHOLD), membership(FLAT)]);
      service.select(FLAT.id);
      render();
      status.set('none');
      render();
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(2);
      expect(text()).not.toContain('household.lostAccess');

      status.set('loading');
      render();
      status.set('none');
      render();

      expect(service.tidyEndedMemberships).withContext('once for that household').toHaveBeenCalledTimes(2);
    });

    it("is tidied once more for a household the visit's tidy found live, which reads as no membership when moved to", () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      expect(service.tidyEndedMemberships).withContext("the visit's").toHaveBeenCalledTimes(1);

      service.select(FLAT.id);
      render();
      status.set('none');
      render();
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(2);
      expect(text()).not.toContain('household.lostAccess');

      status.set('loading');
      render();
      status.set('none');
      render();

      expect(service.tidyEndedMemberships).withContext('once for that household').toHaveBeenCalledTimes(2);
    });

    it('is tidied once more when the household the visit could not load then reads as no membership', () => {
      memberships.set([membership(HOUSEHOLD)]);
      selected.set(HOUSEHOLD.id);
      status.set('unavailable');
      render();
      expect(service.tidyEndedMemberships).withContext("the visit's").toHaveBeenCalledTimes(1);

      status.set('none');
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(2);

      status.set('loading');
      render();
      status.set('none');
      render();

      expect(service.tidyEndedMemberships).withContext('once for that household').toHaveBeenCalledTimes(2);
    });

    it('is not tidied again for the household the visit found no membership in', () => {
      memberships.set([membership(HOUSEHOLD)]);
      selected.set(HOUSEHOLD.id);
      status.set('none');
      render();
      expect(service.tidyEndedMemberships).withContext("the visit's").toHaveBeenCalledTimes(1);

      status.set('loading');
      render();
      status.set('none');
      render();

      expect(service.tidyEndedMemberships).withContext('that tidy judged it').toHaveBeenCalledTimes(1);
    });

    it("is not looked for again when the household shown is left: the visit's tidy stands", () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      household.set(null);
      status.set('none');
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it("is not looked for again when the last household shown is left: the visit's tidy stands", () => {
      showMember(HOUSEHOLD);
      memberships.set([]);
      selected.set(null);
      household.set(null);
      status.set('none');
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it('is not looked for again when the household moved to from a loss reads as no membership', () => {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      household.set(null);
      status.set('none');
      lostHouseholds.set(new Set([HOUSEHOLD.id]));
      render();
      expect(service.tidyEndedMemberships).withContext("the visit's, then the loss").toHaveBeenCalledTimes(2);
      expect(selected()).toBe(FLAT.id);

      status.set('none');
      render();

      expect(service.tidyEndedMemberships).withContext('those tidies judged every entry').toHaveBeenCalledTimes(2);
    });

    it('is looked for once the connection returns, not while offline', () => {
      online.set(false);
      status.set('none');
      render();

      expect(service.tidyEndedMemberships).not.toHaveBeenCalled();

      online.set(true);
      render();

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
    });

    it('lets a failed tidy pass without a word', async () => {
      const zoneErrors: unknown[] = [];
      const subscription = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));
      const consoleError = spyOn(console, 'error');
      const inAngularZone: boolean[] = [];
      service.tidyEndedMemberships.and.callFake(() => {
        inAngularZone.push(NgZone.isInAngularZone());
        return Promise.reject(new Error('permission-denied'));
      });

      try {
        status.set('none');
        render();
        await new Promise(resolve => setTimeout(resolve));
      } finally {
        subscription.unsubscribe();
      }

      expect(service.tidyEndedMemberships).toHaveBeenCalledTimes(1);
      expect(inAngularZone).withContext('the tidy ran in the zone onError reports for').toEqual([true]);
      expect(zoneErrors).toEqual([]);
      expect(consoleError).not.toHaveBeenCalled();
      expect(text()).not.toContain('errors.generic');
    });
  });

  describe('the offline note', () => {
    const note = (): Element | null => element().querySelector('.household-offline');

    it('is absent online', () => {
      status.set('none');
      render();

      expect(note()).toBeNull();
    });

    it('shows in the setup', () => {
      online.set(false);
      status.set('none');
      render();

      expect(note()?.textContent).toContain('household.offline');
    });

    it('shows in the member view', () => {
      online.set(false);
      household.set(HOUSEHOLD);
      status.set('member');
      render();

      expect(note()?.textContent).toContain('household.offline');
    });

    describe("in the catalogs' words, under the shell's line that says the app is offline (#641)", () => {
      const OPENING: Record<SupportedLocale, string> = { en: "You're offline", ja: 'オフライン', tc: '離線' };
      const WORDS: Record<SupportedLocale, string> = {
        en: 'Household changes need a connection.',
        ja: '世帯の変更には接続が必要です。',
        tc: '變更家庭需要網路連線。',
      };
      const SAVED: Record<SupportedLocale, string> = { en: 'saved', ja: '保存', tc: '儲存' };

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`says only that household changes need a connection, without saying offline again or promising a save: ${locale}`, () => {
          const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
          translation.t = catalogTranslator(locale, { strict: true });
          online.set(false);
          household.set(HOUSEHOLD);
          status.set('member');
          render();

          const said = note()?.querySelector('span')?.textContent?.trim();
          expect(said).toBe(WORDS[locale]);
          expect(said).withContext("the shell's opening, said twice").not.toContain(OPENING[locale]);
          expect(said).withContext('a save promised').not.toContain(SAVED[locale]);
          expect(catalogTranslator(locale, { strict: true })('shell.offlineNoSave'))
            .withContext("the shell's line on this page, promising a save")
            .not.toContain(SAVED[locale]);
        });

        it(`refuses a change in the page line's own words, without saying the reader is offline: ${locale}`, () => {
          const t = catalogTranslator(locale, { strict: true });
          const refused = t('household.errors.offline');

          expect(refused).withContext('a refused write is no proof that the connection is gone').not.toContain(OPENING[locale]);
          expect(refused).toBe(t('household.offline'));
        });
      }
    });
  });

  describe('at a phone width', () => {
    let host: HTMLElement;

    beforeEach(() => {
      host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = '343px';
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
    });

    afterEach(() => host.remove());

    it('keeps the switcher, and a household name of the longest length, inside the page', async () => {
      const longName = 'N'.repeat(HOUSEHOLD_NAME_MAX_LENGTH);
      const long: Household = { ...HOUSEHOLD, name: longName };
      showMember(long, [membership(long), membership(FLAT)]);
      await settleRoute();

      const page = element().querySelector('.page-container') as HTMLElement;
      const left = page.getBoundingClientRect().left;
      const right = page.getBoundingClientRect().right;
      expect(right - left).withContext('the header is 343px wide').toBeCloseTo(343, 0);

      const field = element().querySelector('mat-form-field.household-switcher') as HTMLElement;
      const valueBox = switcher()?.querySelector('.mat-mdc-select-value') as HTMLElement;
      const value = switcher()?.querySelector('.mat-mdc-select-value-text') as HTMLElement;
      expect(value.textContent).withContext('the whole name is shown').toContain(longName);
      const parts = [field, switcher() as HTMLElement, valueBox, value, element().querySelector('h1') as HTMLElement];
      for (const part of parts) {
        const label = `${part.tagName.toLowerCase()}.${part.className}`;
        const rect = part.getBoundingClientRect();
        expect(rect.left).withContext(`${label} starts inside`).toBeGreaterThanOrEqual(left - 0.5);
        expect(rect.right).withContext(`${label} ends inside`).toBeLessThanOrEqual(right + 0.5);
      }
      for (const part of [valueBox, value]) {
        expect(getComputedStyle(part).whiteSpace).withContext(`${part.className} wraps`).not.toBe('nowrap');
        expect(part.scrollWidth).withContext(`nothing overflows ${part.className}`).toBeLessThanOrEqual(part.clientWidth + 1);
      }
      expect(value.getBoundingClientRect().height)
        .withContext('the name wraps onto more than one line')
        .toBeGreaterThan(parseFloat(getComputedStyle(value).lineHeight) * 1.5);
      expect(switcher()?.getBoundingClientRect().height)
        .withContext('a 40px target at least')
        .toBeGreaterThanOrEqual(40);
      const floating = field.querySelector<HTMLElement>('.mdc-floating-label') as HTMLElement;
      expect(floating.classList).toContain('mdc-floating-label--float-above');
      expect(floating.getBoundingClientRect().right).toBeLessThanOrEqual(field.getBoundingClientRect().right + 0.5);
    });

    it('keeps every choice in the open list inside the phone, the long name whole', () => {
      const longName = 'N'.repeat(HOUSEHOLD_NAME_MAX_LENGTH);
      const long: Household = { ...HOUSEHOLD, name: longName };
      showMember(long, [membership(long), membership(FLAT)]);
      openSwitcher();
      const screenLeft = host.getBoundingClientRect().left - 16;
      const screenRight = screenLeft + 375;

      expect(options()[0].textContent).toContain(longName);
      for (const option of options()) {
        const rect = option.getBoundingClientRect();
        expect(rect.left).withContext(option.textContent ?? '').toBeGreaterThanOrEqual(screenLeft - 0.5);
        expect(rect.right).withContext(option.textContent ?? '').toBeLessThanOrEqual(screenRight + 0.5);
        expect(rect.height).withContext('a 40px target at least').toBeGreaterThanOrEqual(40);
        expect(option.scrollWidth).withContext('nothing overflows the choice').toBeLessThanOrEqual(option.clientWidth + 1);
      }
    });
  });

  describe("the switcher against its column, in each language's own words", () => {
    /**
     * Three column widths, the ones the audit read in a 320px, a 375px and a
     * 1024px window. Since ADR 0212 those windows give the page 280, 335 and
     * 712px, and the rule held here is the same at any of them. The
     * switcher stands in the page header's text block, which takes the row's
     * free width (#611), so the field is as wide as the column the cards
     * under it fill, up to its 28rem cap, whatever the header's own words
     * measure. In en those words already made the field as wide as a phone's
     * column, so en's cases hold what it had; in ja and tc the field was as
     * wide as its own value, or as the subtitle.
     */
    const COLUMNS = [248, 303, 688];
    let host: HTMLElement;

    beforeEach(() => {
      host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      pinToggleFace(host);
      document.body.appendChild(host);
    });

    afterEach(() => host.remove());

    /** Has the page say everything again in `locale`'s shipped words, as a language switch does. */
    function speak(locale: SupportedLocale): Translator {
      const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
      translation.t = catalogTranslator(locale, { strict: true });
      translation.currentLocale.set(locale);
      translation.translationsVersion.update(version => version + 1);
      host.lang = locale === 'tc' ? 'zh-Hant' : locale;
      return translation.t;
    }

    /** A household's own page, or the setup opened from the switcher beside two live memberships. */
    async function show(view: 'setup' | 'member', t: Translator): Promise<void> {
      showMember(HOUSEHOLD, [membership(HOUSEHOLD), membership(FLAT)]);
      await settleRoute();
      if (view === 'setup') {
        choose(t('household.switcher.setup'));
        await settleRoute();
      }
      expect(switcherValue())
        .withContext(`the switcher's value in the ${view} view`)
        .toBe(view === 'setup' ? t('household.switcher.setup') : HOUSEHOLD.name);
      expect(heading()).withContext("the page's title").toBe(t('household.title'));
    }

    /** The column, the switcher's field, and the room between its value's last word and its arrow. */
    function read(): { column: DOMRect; field: DOMRect; clear: number } {
      const column = (element().querySelector('.page-container') as HTMLElement).getBoundingClientRect();
      const field = (element().querySelector('mat-form-field.household-switcher') as HTMLElement).getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(switcher()?.querySelector('.mat-mdc-select-value-text') as HTMLElement);
      const arrow = (switcher()?.querySelector('.mat-mdc-select-arrow') as HTMLElement).getBoundingClientRect();
      return { column, field, clear: arrow.left - words.getBoundingClientRect().right };
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const view of ['setup', 'member'] as const) {
        it(`is as wide as its column, or 28rem in a wider one, in ${locale} in the ${view} view, its value ending clear of the arrow`, async () => {
          await show(view, speak(locale));
          const cap = 28 * parseFloat(getComputedStyle(document.documentElement).fontSize);

          for (const width of COLUMNS) {
            host.style.width = `${width}px`;
            render();
            const { column, field, clear } = read();
            const where = `${locale}, the ${view} view, a ${width}px column`;

            expect(column.width).withContext(`${where}: the column`).toBeCloseTo(width, 0);
            if (view === 'member') {
              expect((element().querySelector('.member-view') as HTMLElement).getBoundingClientRect().width)
                .withContext(`${where}: the sections under the header fill the column`)
                .toBeCloseTo(column.width, 0);
            }
            expect(field.width)
              .withContext(`${where}: the switcher, against its column or its 28rem cap`)
              .toBeCloseTo(Math.min(column.width, cap), 0);
            expect(field.left).withContext(`${where}: the switcher starts where its column does`).toBeCloseTo(column.left, 0);
            expect(clear).withContext(`${where}: the room between the value's last word and the arrow, px`).toBeGreaterThan(0);
          }
        });
      }
    }
  });
});

describe('the copy the household pages show', () => {
  const copy = en.household;

  it('offers to share chosen transactions, never whole finances', () => {
    for (const [key, text] of Object.entries({
      subtitle: copy.subtitle,
      memberSubtitle: copy.memberSubtitle,
      cardDescription: copy.cardDescription
    })) {
      expect(text).withContext(key).toMatch(/shar/i);
      expect(text).withContext(key).not.toMatch(/finances/i);
    }
  });

  it('titles the overview list as the shared transactions', () => {
    expect(copy.overview.transactionsTitle).toBe('Shared transactions');
  });

  it("says the plans are the household's own", () => {
    expect(copy.plans.empty).toBe('This household has no budgets or goals yet.');
  });
});
