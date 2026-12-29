import { signal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AnalyticsService } from './analytics.service';
import { AnalyticsEventName } from '../config/analytics-events';
import { AnalyticsParams, AnalyticsTransport } from './analytics-transport';
import { ScreenView } from './analytics-screen-view';
import { AuthService } from './auth.service';
import { User } from '../../models';

class FakeTransport implements AnalyticsTransport {
  enabledCalls: boolean[] = [];
  events: { name: string; params: AnalyticsParams }[] = [];
  screens: ScreenView[] = [];
  /** Set to make setEnabled(true) suspend, so the consent race is reachable. */
  enablePending: Promise<void> | null = null;

  async setEnabled(enabled: boolean): Promise<void> {
    if (enabled && this.enablePending) {
      await this.enablePending;
    }
    this.enabledCalls.push(enabled);
  }

  async logEvent(name: string, params: AnalyticsParams): Promise<void> {
    this.events.push({ name, params });
  }

  async logScreenView(screen: ScreenView): Promise<void> {
    this.screens.push(screen);
  }
}

/** Exposes the protected seams the way a taxonomy method would use them. */
class TestAnalyticsService extends AnalyticsService {
  constructor(private readonly fake: AnalyticsTransport) {
    super();
  }

  protected override createTransport(): AnalyticsTransport {
    return this.fake;
  }

  track(name: AnalyticsEventName, params: Record<string, unknown> = {}): void {
    this.send(name, params);
  }
}

describe('AnalyticsService', () => {
  let transport: FakeTransport;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let isLoading: ReturnType<typeof signal<boolean>>;
  let routerEvents: { subscribe: jasmine.Spy };

  /**
   * Premium, because that is the only tier whose preference is consulted. The
   * free tier ignores it, so a free user cannot express "off" and is useless
   * for exercising the consent lifecycle.
   */
  const premiumUser = (granted: boolean | undefined): User =>
    ({
      id: 'user-1',
      subscription: { tier: 'premium' },
      preferences: granted === undefined ? {} : { enableUsageAnalytics: granted },
    }) as unknown as User;

  /** No subscription record: the free tier, where collection is included. */
  const freeUser = (): User => ({ id: 'user-1', preferences: {} }) as unknown as User;

  function build(): TestAnalyticsService {
    return TestBed.runInInjectionContext(() => new TestAnalyticsService(transport));
  }

  beforeEach(() => {
    transport = new FakeTransport();
    currentUser = signal<User | null>(null);
    isLoading = signal<boolean>(false);
    routerEvents = { subscribe: jasmine.createSpy('subscribe') };

    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { currentUser, isLoading },
        },
        {
          provide: Router,
          useValue: {
            navigated: true,
            events: { pipe: () => routerEvents },
            routerState: { snapshot: { root: { firstChild: null, pathFromRoot: [] } } },
          },
        },
      ],
    });
  });

  describe('consent gate', () => {
    it('should stay off while no account is signed in', fakeAsync(() => {
      const service = build();
      TestBed.tick();
      tick();

      expect(service.collectionEnabled()).toBeFalse();
      expect(transport.enabledCalls).toEqual([false]);
    }));

    it('should stay off when a premium account has not answered', fakeAsync(() => {
      currentUser.set(premiumUser(undefined));
      build();
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([false]);
    }));

    it('should collect on the free tier without any stored preference', fakeAsync(() => {
      currentUser.set(freeUser());
      build();
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([true]);
    }));

    it('should ignore a stored opt-out on the free tier', fakeAsync(() => {
      currentUser.set({
        id: 'user-1',
        preferences: { enableUsageAnalytics: false },
      } as unknown as User);
      build();
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([true]);
    }));

    it('should enable collection once the account opts in', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      build();
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([true]);
    }));

    it('should follow the toggle without a reload', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      build();
      TestBed.tick();
      tick();

      currentUser.set(premiumUser(false));
      TestBed.tick();
      tick();

      currentUser.set(premiumUser(true));
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([true, false, true]);
    }));

    it('should wait for the auth state to settle before pushing', fakeAsync(() => {
      isLoading.set(true);
      build();
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([]);

      isLoading.set(false);
      currentUser.set(premiumUser(true));
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([true]);
    }));

    it('should not finish enabling when consent is revoked mid-flight', fakeAsync(() => {
      let releaseEnable!: () => void;
      transport.enablePending = new Promise<void>(resolve => {
        releaseEnable = resolve;
      });

      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      expect(transport.enabledCalls).toEqual([]);

      currentUser.set(premiumUser(false));
      TestBed.tick();
      tick();

      releaseEnable();
      tick();

      expect(service.collectionEnabled()).toBeFalse();
      expect(transport.enabledCalls.at(-1)).toBeFalse();
      expect(transport.screens).toEqual([]);
    }));
  });

  describe('search_history_used', () => {
    it('sends each action through the typed wrapper', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      service.trackSearchHistoryUsed({ action: 'reopen' });
      service.trackSearchHistoryUsed({ action: 'refresh' });
      service.trackSearchHistoryUsed({ action: 'apply' });
      tick();

      expect(transport.events).toEqual([
        { name: 'search_history_used', params: { action: 'reopen' } },
        { name: 'search_history_used', params: { action: 'refresh' } },
        { name: 'search_history_used', params: { action: 'apply' } },
      ]);
    }));

    it('carries no trace of the question itself', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      service.trackSearchHistoryUsed({ action: 'reopen' });
      tick();

      expect(Object.keys(transport.events[0].params ?? {})).toEqual(['action']);
    }));
  });

  describe('receipt_confirm', () => {
    it('sends a confirm\'s four dimensions through the typed wrapper', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      service.trackReceiptConfirm({
        path: 'camera', engine: 'cloud_after_native', type_flagged: 'several', type_flipped: 'one',
      });
      tick();

      expect(transport.events).toEqual([{
        name: 'receipt_confirm',
        params: { path: 'camera', engine: 'cloud_after_native', type_flagged: 'several', type_flipped: 'one' },
      }]);
    }));

    it('carries the four dimensions alone', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      service.trackReceiptConfirm({ path: 'wizard', engine: 'none', type_flagged: 'none', type_flipped: 'none' });
      tick();

      expect(transport.events.length).withContext('one event sent').toBe(1);
      expect(Object.keys(transport.events[0]?.params ?? {}))
        .toEqual(['path', 'engine', 'type_flagged', 'type_flipped']);
    }));
  });

  describe('household_action', () => {
    const ACTIONS = [
      'create', 'invite', 'revoke', 'accept', 'decline', 'leave', 'remove', 'dissolve', 'rename',
      'share', 'unshare', 'switch', 'plan_create', 'plan_delete', 'goal_link', 'contribute'
    ] as const;

    it('sends each action through the typed wrapper', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      for (const action of ACTIONS) service.trackHouseholdAction({ action });
      tick();

      expect(transport.events).toEqual(ACTIONS.map(action => ({ name: 'household_action', params: { action } })));
    }));

    it('carries the action alone', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      service.trackHouseholdAction({ action: 'invite' });
      tick();

      expect(Object.keys(transport.events[0].params ?? {})).toEqual(['action']);
    }));

    it('drops an action outside the taxonomy', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();
      const warn = spyOn(console, 'warn');

      service.track('household_action', { action: 'transfer' });
      tick();

      expect(transport.events).toEqual([]);
      expect(warn).toHaveBeenCalled();
    }));
  });

  describe('event dispatch', () => {
    it('should drop events while consent is off', fakeAsync(() => {
      const service = build();
      TestBed.tick();
      tick();

      service.track('budget_create');
      tick();

      expect(transport.events).toEqual([]);
    }));

    it('should send events once consent is granted', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      service.track('transaction_add', {
        method: 'manual',
        type: 'expense',
        has_tags: 'false',
        has_location: 'false',
        receipt_image_count: '0',
      });
      tick();

      expect(transport.events).toEqual([
        {
          name: 'transaction_add',
          params: {
            method: 'manual',
            type: 'expense',
            has_tags: 'false',
            has_location: 'false',
            receipt_image_count: '0',
          },
        },
      ]);
    }));

    it('should stop sending as soon as consent is withdrawn', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      currentUser.set(premiumUser(false));
      TestBed.tick();
      tick();

      service.track('budget_create');
      tick();

      expect(transport.events).toEqual([]);
    }));

    it('should drop an event carrying an undeclared parameter', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();
      spyOn(console, 'warn');

      service.track('transaction_add', {
        method: 'manual',
        type: 'expense',
        has_tags: 'false',
        has_location: 'false',
        receipt_image_count: '0',
        merchant: 'Blue Bottle Coffee',
      });
      tick();

      expect(transport.events).toEqual([]);
    }));

    it('should drop an event whose value is outside the taxonomy', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();
      spyOn(console, 'warn');

      service.track('receipt_import', { outcome: 'a receipt from Blue Bottle' });
      tick();

      expect(transport.events).toEqual([]);
    }));

    it('should not log the offending value when dropping an event', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();
      const warn = spyOn(console, 'warn');

      service.track('settings_change', { setting: 'note: bought coffee at Blue Bottle' });
      tick();

      const logged = warn.calls.allArgs().flat().join(' ');
      expect(logged)
        .withContext('a value that must not be sent stays out of the log too')
        .not.toContain('Blue Bottle');
      expect(logged).toContain('settings_change');
    }));

    it('holds a sign-up reported before collection is on, and sends it once it is', fakeAsync(() => {
      let release: () => void = () => undefined;
      transport.enablePending = new Promise<void>(resolve => (release = resolve));
      currentUser.set(freeUser());
      const service = build();
      TestBed.tick();
      tick();

      service.trackSignUp();
      tick();
      expect(transport.events).toEqual([]);

      release();
      tick();
      expect(transport.events).toEqual([{ name: 'sign_up', params: {} }]);
    }));

    it('sends a sign-up at once when collection is already on, and only the once', fakeAsync(() => {
      currentUser.set(freeUser());
      const service = build();
      TestBed.tick();
      tick();

      service.trackSignUp();
      tick();
      currentUser.set({ ...freeUser(), preferences: { language: 'ja' } } as unknown as User);
      TestBed.tick();
      tick();

      expect(transport.events).toEqual([{ name: 'sign_up', params: {} }]);
    }));

    it('forgets a held sign-up when collection comes on for another account', fakeAsync(() => {
      let release: () => void = () => undefined;
      transport.enablePending = new Promise<void>(resolve => (release = resolve));
      currentUser.set(freeUser());
      const service = build();
      TestBed.tick();
      tick();

      service.trackSignUp();
      currentUser.set({ id: 'user-2', preferences: {} } as unknown as User);
      TestBed.tick();
      release();
      tick();

      expect(transport.events).toEqual([]);
    }));

    it('forgets a sign-up reported with no account signed in', fakeAsync(() => {
      const service = build();
      TestBed.tick();
      tick();

      service.trackSignUp();
      currentUser.set(freeUser());
      TestBed.tick();
      tick();

      expect(transport.events).toEqual([]);
    }));

    it('should send through the typed wrappers', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      service.trackBudgetCreate();
      service.trackReportView({ report_type: 'insights' });
      service.trackTransactionAdd({
        method: 'manual',
        type: 'expense',
        has_tags: true,
        has_location: false,
        receipt_image_count: 2,
      });
      tick();

      expect(transport.events).toEqual([
        { name: 'budget_create', params: {} },
        { name: 'report_view', params: { report_type: 'insights' } },
        {
          name: 'transaction_add',
          params: {
            method: 'manual',
            type: 'expense',
            has_tags: 'true',
            has_location: 'false',
            receipt_image_count: '2',
          },
        },
      ]);
    }));

    it('should never throw when the transport fails', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      const service = build();
      TestBed.tick();
      tick();

      spyOn(console, 'warn');
      spyOn(transport, 'logEvent').and.rejectWith(new Error('blocked'));

      expect(() => {
        service.track('budget_create');
        tick();
      }).not.toThrow();
    }));
  });

  describe('screen tracking', () => {
    it('should not subscribe to the router while consent is off', fakeAsync(() => {
      build();
      TestBed.tick();
      tick();

      expect(routerEvents.subscribe).not.toHaveBeenCalled();
    }));

    it('should subscribe once consent is granted', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      build();
      TestBed.tick();
      tick();

      expect(routerEvents.subscribe).toHaveBeenCalledTimes(1);
    }));

    it('should not report a screen before anything is activated', fakeAsync(() => {
      currentUser.set(premiumUser(true));
      build();
      TestBed.tick();
      tick();

      expect(transport.screens).toEqual([]);
    }));
  });
});
