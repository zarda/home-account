// Import the Firebase SDK through @angular/fire (not the root `firebase/*`
// packages). @angular/fire bundles its own pinned Firebase major, so a
// Firestore instance built from root `firebase/firestore` is incompatible
// with the query calls FirestoreService makes via @angular/fire.
import { TestBed } from '@angular/core/testing';
import { signal, computed } from '@angular/core';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  deleteDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { Capacitor } from '@capacitor/core';
import type { LocalNotificationsPlugin } from '@capacitor/local-notifications';
import { of } from 'rxjs';

import { ReminderService, reminderLanguageStorageKey, reminderSentStorageKey } from './reminder.service';
import { AuthService } from './auth.service';
import { BudgetService } from './budget.service';
import { CurrencyService } from './currency.service';
import { FirestoreService } from './firestore.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { RecurringService } from './recurring.service';
import { StorageService } from './storage.service';
import { TransactionService } from './transaction.service';
import { TranslationService } from './translation.service';
import { createMockUser } from './testing/mock-auth.service';
import { addDays, dayKey, startOfDay } from '../utils/transaction-date.utils';
import {
  clearWeeklyRecapDeviceState,
  nextRecapMoment,
  recapWindow
} from '../utils/weekly-recap.utils';
import {
  BudgetAlert,
  DEFAULT_USER_PREFERENCES,
  Transaction,
  User,
  UserPreferences
} from '../../models';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

/**
 * Integration smoke test for one reminder sweep against the Firestore
 * emulator.
 *
 * The unit suite hands the sweep a hand-built `RecurringOccurrence[]`, so it
 * can prove which reminders the sweep produces from a list but not that the
 * list is the one a real rule walk produces: `remindDaysBefore` reaches the
 * occurrence through a stored document, the horizon is computed from real
 * `Timestamp`s, and a lead that never arrives on the occurrence looks exactly
 * like a rule with no reminder. Only a real read shows the two halves agree.
 *
 * The same holds for the recap nudge's gate: the unit suite answers its two
 * window reads from rows keyed by the day each window opens on, and only the
 * server-only range read shows a stored expense counted in the week the
 * nudge announces.
 *
 * It lives in `test:smoke:dates` because the recap nudge lands on a local
 * Monday at 09:00, which is a different instant in every zone.
 *
 * Runs only under the emulators:
 *   npm run smoke:dates
 * (CI wraps it with `firebase emulators:exec --only auth,storage,firestore`.)
 */
describe('ReminderService sweep (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  /** In its lead window, so the sweep raises it now. */
  const DUE_ID = 'smoke-reminder-due';
  /** Beyond its lead window, so the sweep books 09:00 on its reminder day. */
  const AHEAD_ID = 'smoke-reminder-ahead';
  /** The expense that gives the week the nudge announces something to say. */
  const EXPENSE_ID = 'smoke-reminder-recap-expense';
  /** Seeded by the one case that books it the day before its reminder day. */
  const PENDING_ID = 'smoke-reminder-pending';

  /** The expense a case adds through TransactionService, which names its id; deleted after the case. */
  let addedId: string | null = null;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let recurring: RecurringService;

  interface WebNotification {
    title: string;
    body: string;
    tag: string;
    route: string;
  }

  /**
   * The unit harness's three seams, unchanged: the plugin so scheduling can be
   * observed without a native binary, the web notification so nothing reaches
   * the browser's own, and the clock — a fixed instant, read once and moved
   * only by a case that sets `at`, since jasmine.clock() cannot be installed
   * here (it replaces setTimeout, which the Firestore SDK needs).
   */
  class TestReminderService extends ReminderService {
    readonly webNotifications: WebNotification[] = [];
    readonly plugin = jasmine.createSpyObj<LocalNotificationsPlugin>('LocalNotifications', [
      'schedule',
      'getPending',
      'cancel',
      'checkPermissions',
      'requestPermissions'
    ]);
    /** The instant every assertion in the case is derived from, and the sweep's clock: a case may move it. */
    at = new Date();

    protected override async showWebNotification(
      title: string,
      body: string,
      tag: string,
      route: string
    ): Promise<boolean> {
      this.webNotifications.push({ title, body, tag, route });
      return true;
    }

    protected override webPermission(): NotificationPermission | 'unsupported' {
      return 'granted';
    }

    protected override nativePlugin(): LocalNotificationsPlugin {
      return this.plugin;
    }

    protected override now(): Date {
      return this.at;
    }
  }

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `reminder-sweep-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  // Yearly, so exactly one occurrence of each rule can fall inside the sweep's
  // 31-day horizon and the reminder each produces is the only thing under test.
  /**
   * A stored yearly rule, so exactly one occurrence falls inside the sweep's
   * 31-day horizon. Read back through the real rule walk, which the unit
   * suite's hand-built occurrences cannot stand for: `remindDaysBefore` has to
   * arrive on the occurrence from the stored document, and a lead that never
   * arrives looks exactly like a rule with no reminder.
   */
  const seedRule = (id: string, dueInDays: number, remindDaysBefore: number): Promise<void> => {
    const due = addDays(startOfDay(new Date()), dueInDays);
    return setDoc(doc(firestore, `users/${uid}/recurring/${id}`), {
      userId: uid,
      name: id,
      type: 'expense',
      amount: 42,
      currency: 'USD',
      categoryId: 'housing_rent',
      description: id,
      frequency: { type: 'yearly', interval: 1 },
      startDate: Timestamp.fromDate(due),
      nextOccurrence: Timestamp.fromDate(due),
      remindDaysBefore,
      isActive: true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    });
  };

  /**
   * The first millisecond of the week the next nudge announces. Should the
   * nudge hour pass before the case reads it, the announced week moves on and
   * this lands in the week before it, which the card compares against and
   * which is news as well. The recap gate finds it through the server-only
   * range read, which the unit suite answers from rows keyed by the day each
   * window opens on.
   */
  const seedExpense = (): Promise<void> => {
    const date = recapWindow(nextRecapMoment(new Date())).start;
    // `amountInBaseCurrency` and `exchangeRate` are what firestore.rules asks
    // of a create, and the snapshot is the figure the CurrencyService double
    // folds.
    return setDoc(doc(firestore, `users/${uid}/transactions/${EXPENSE_ID}`), {
      userId: uid,
      type: 'expense',
      amount: 42,
      amountInBaseCurrency: 42,
      exchangeRate: 1,
      currency: 'USD',
      categoryId: 'food',
      description: EXPENSE_ID,
      date: Timestamp.fromDate(date),
      isRecurring: false
    });
  };

  beforeEach(async () => {
    await seedRule(DUE_ID, 3, 7);
    await seedRule(AHEAD_ID, 20, 3);
    await seedExpense();

    localStorage.removeItem(reminderSentStorageKey(uid));
    clearWeeklyRecapDeviceState(uid);
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);

    currentUser = signal<User | null>(null);

    TestBed.configureTestingModule({
      providers: [
        RecurringService,
        TransactionService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        {
          provide: AuthService,
          useValue: {
            currentUser,
            userId: computed(() => currentUser()?.id ?? null)
          }
        },
        // The recurring walk loads rates and budgets on its way; the reminder
        // sweep reads only the alert signal, and neither plays a part in which
        // reminders a rule produces. The recap gate converts each row from its
        // own snapshot, so its answer is the sum of what was seeded.
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            ensureRatesLoaded: () => Promise.resolve(),
            getExchangeRate: () => 1
          }
        },
        {
          provide: BudgetService,
          useValue: {
            budgetAlerts: signal<BudgetAlert[]>([]),
            getBudgets: () => of([]),
            recalculateBudgetsForCategory: () => Promise.resolve()
          }
        },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        // Neither is reachable from the one-shot range read the gate makes.
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } }
      ]
    });
    recurring = TestBed.inject(RecurringService);
  });

  afterEach(async () => {
    localStorage.removeItem(reminderSentStorageKey(uid));
    localStorage.removeItem(reminderLanguageStorageKey(uid));
    clearWeeklyRecapDeviceState(uid);
    await deleteDoc(doc(firestore, `users/${uid}/recurring/${DUE_ID}`)).catch(() => undefined);
    await deleteDoc(doc(firestore, `users/${uid}/recurring/${AHEAD_ID}`)).catch(() => undefined);
    await deleteDoc(doc(firestore, `users/${uid}/recurring/${PENDING_ID}`)).catch(() => undefined);
    await deleteDoc(doc(firestore, `users/${uid}/transactions/${EXPENSE_ID}`)).catch(
      () => undefined
    );
    if (addedId) {
      await deleteDoc(doc(firestore, `users/${uid}/transactions/${addedId}`)).catch(() => undefined);
      addedId = null;
    }
  });

  async function waitFor(predicate: () => boolean, what: string, timeoutMs = 15000): Promise<void> {
    const start = Date.now();
    while (!predicate()) {
      if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }

  /** The account's preferences decide the pass, so they are set before it. */
  const createService = (prefs: Partial<UserPreferences>): TestReminderService => {
    currentUser.set(
      createMockUser(uid, { preferences: { ...DEFAULT_USER_PREFERENCES, ...prefs } })
    );
    const service = TestBed.runInInjectionContext(() => new TestReminderService());
    service.plugin.checkPermissions.and.resolveTo({ display: 'granted' });
    service.plugin.requestPermissions.and.resolveTo({ display: 'granted' });
    service.plugin.schedule.and.resolveTo({ notifications: [] });
    service.plugin.getPending.and.resolveTo({ notifications: [] });
    service.plugin.cancel.and.resolveTo();
    return service;
  };

  const sentKeys = (): string[] =>
    Object.keys(JSON.parse(localStorage.getItem(reminderSentStorageKey(uid)) ?? '{}'));

  it('books both bills and the recap nudge from one walk of the stored rules', async () => {
    const service = createService({ enableReminders: true, enableWeeklyRecap: true });

    await service.sweep();

    // The pass that carries them, rather than the number of passes: the
    // service's own effect may have swept first, and a second pass produces
    // the same set without scheduling what is already booked.
    const [request] = service.plugin.schedule.calls.mostRecent().args;
    expect(request.notifications.length).toBe(3);

    // Due in three days with a seven-day lead: inside the window, so it is
    // raised now rather than booked for a day that has already passed.
    const immediate = request.notifications.filter(n => !n.schedule);
    expect(immediate.length).toBe(1);
    expect(immediate[0].body).toBe('reminders.billDueIn');

    // Due in twenty days with a three-day lead: 09:00 on the seventeenth day.
    const reminderDay = addDays(startOfDay(service.at), 17);
    const ahead = request.notifications.find(
      n => n.schedule && n.body === 'reminders.billDueIn'
    );
    expect(ahead?.schedule?.at as Date).toEqual(
      new Date(reminderDay.getFullYear(), reminderDay.getMonth(), reminderDay.getDate(), 9)
    );

    const nudge = request.notifications.find(n => n.body === 'reminders.recapReady');
    expect(nudge?.schedule?.at as Date).toEqual(nextRecapMoment(service.at));
    expect(sentKeys()).toContain(`recap|${dayKey(nextRecapMoment(service.at))}`);
    expect(service.webNotifications).toEqual([]);
  }, 30000);

  it('books what is still ahead again, from the stored rules, once the account reads another language', async () => {
    // The stub names a language here, as the real service does: the words it
    // answers with carry it, the way a loaded catalog's would.
    const locale = signal('en');
    const version = signal(1);
    const translation = TestBed.inject(TranslationService) as unknown as Record<string, unknown>;
    translation['currentLocale'] = locale;
    translation['translationsVersion'] = version;
    translation['t'] = (key: string) => `${locale()}:${key}`;

    const service = createService({ enableReminders: true, enableWeeklyRecap: true, language: 'en' });
    await service.sweep();
    const [first] = service.plugin.schedule.calls.mostRecent().args;
    const booked = first.notifications.filter(n => n.schedule);
    expect(booked.map(n => n.body).sort()).toEqual(['en:reminders.billDueIn', 'en:reminders.recapReady']);
    expect(localStorage.getItem(reminderLanguageStorageKey(uid))).toBe('en');
    const scheduledBefore = service.plugin.schedule.calls.count();

    // The account turns to Japanese: its preference, then the catalog.
    currentUser.set(createMockUser(uid, {
      preferences: { ...DEFAULT_USER_PREFERENCES, enableReminders: true, enableWeeklyRecap: true, language: 'ja' }
    }));
    version.update(v => v + 1);
    locale.set('ja');
    TestBed.tick();
    await service.sweep();

    const again = service.plugin.schedule.calls.allArgs().slice(scheduledBefore).flatMap(([request]) => request.notifications);
    // The bill due in three days was raised when the first sweep ran and has
    // no moment ahead of it: it is not among them.
    expect(again.map(n => [n.id, n.body]).sort()).toEqual(
      booked.map(n => [n.id, (n.body as string).replace('en:', 'ja:')]).sort()
    );
    expect(again.every(n => n.title === 'ja:app.title')).toBeTrue();
    expect(again.map(n => n.schedule?.at)).toEqual(jasmine.arrayWithExactContents(booked.map(n => n.schedule?.at)));
    expect(service.plugin.cancel).not.toHaveBeenCalled();
    expect(localStorage.getItem(reminderLanguageStorageKey(uid))).toBe('ja');
  }, 30000);

  it('books a stored rule\'s reminder pending for 09:00 today again in the new language', async () => {
    await seedRule(PENDING_ID, 3, 3);
    const locale = signal('en');
    const version = signal(1);
    const translation = TestBed.inject(TranslationService) as unknown as Record<string, unknown>;
    translation['currentLocale'] = locale;
    translation['translationsVersion'] = version;
    translation['t'] = (key: string) => `${locale()}:${key}`;
    const today = startOfDay(new Date());
    const hourOf = (day: Date, hour: number): Date =>
      new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
    const nineToday = hourOf(today, 9);
    const route = (id: string): string => `/dashboard?bill=${id}`;

    const service = createService({ enableReminders: true, language: 'en' });
    service.at = hourOf(addDays(today, -1), 10);
    await service.sweep();
    const booked = service.plugin.schedule.calls.allArgs()
      .flatMap(([request]) => request.notifications)
      .filter(n => n.schedule);
    const pending = booked.find(n => n.extra?.route === route(PENDING_ID));
    const ahead = booked.find(n => n.extra?.route === route(AHEAD_ID));
    expect([pending?.body, pending?.schedule?.at as Date])
      .withContext('booked yesterday at 10:00, four days out with a three-day lead, for 09:00 today')
      .toEqual(['en:reminders.billDueIn', nineToday]);
    expect(ahead).withContext('precondition: the twenty-day rule is booked ahead too').toBeDefined();

    service.plugin.getPending.and.resolveTo({
      notifications: booked.map(n => ({
        id: n.id,
        title: n.title,
        body: n.body,
        extra: n.extra,
        schedule: { at: (n.schedule?.at as Date).toISOString().replace('.000Z', 'Z') as unknown as Date }
      }))
    });
    const scheduledBefore = service.plugin.schedule.calls.count();

    service.at = hourOf(today, 8);
    currentUser.set(createMockUser(uid, {
      preferences: { ...DEFAULT_USER_PREFERENCES, enableReminders: true, language: 'ja' }
    }));
    version.update(v => v + 1);
    locale.set('ja');
    TestBed.tick();
    await service.sweep();

    const passes = service.plugin.schedule.calls.allArgs().slice(scheduledBefore).map(([request]) => request.notifications);
    expect(passes.flat().map(n => [n.id, n.title, n.body, n.schedule?.at]))
      .withContext('the rule pending for 09:00 at its own moment, beside the one still ahead; the due rule raised yesterday is not pending')
      .toEqual(jasmine.arrayWithExactContents([
        [pending?.id, 'ja:app.title', 'ja:reminders.billDueIn', nineToday],
        [ahead?.id, 'ja:app.title', 'ja:reminders.billDueIn', ahead?.schedule?.at]
      ]));
    expect(passes
      .filter(notifications => notifications.some(n => n.id === pending?.id))
      .map(notifications => notifications.map(n => n.id)))
      .withContext('in the one schedule call that books the rest')
      .toEqual([jasmine.arrayWithExactContents([pending?.id, ahead?.id])]);
    expect(service.plugin.cancel).withContext('replaced by its id, never cancelled').not.toHaveBeenCalled();
    expect(localStorage.getItem(reminderLanguageStorageKey(uid))).toBe('ja');
  }, 30000);

  it('books only the nudge, reading no rules at all, when reminders are off', async () => {
    const service = createService({ enableReminders: false, enableWeeklyRecap: true });

    await service.sweep();

    const [request] = service.plugin.schedule.calls.mostRecent().args;
    expect(request.notifications.length).toBe(1);
    expect(request.notifications[0].body).toBe('reminders.recapReady');
    expect(sentKeys()).toEqual([`recap|${dayKey(nextRecapMoment(service.at))}`]);

    // The listener is the point: reaching it would refresh the signal the
    // pages own from a background path, for a pass that produces no bill.
    expect(recurring.recurringTransactions()).toEqual([]);
  }, 30000);

  it('books the nudge for a week with an expense, and retires it once the expense is gone', async () => {
    const service = createService({ enableReminders: false, enableWeeklyRecap: true });

    await service.sweep();

    const [request] = service.plugin.schedule.calls.mostRecent().args;
    const nudge = request.notifications.find(n => n.body === 'reminders.recapReady');
    expect(nudge?.schedule?.at as Date).toEqual(nextRecapMoment(service.at));
    const nudgeId = nudge?.id ?? -1;

    // A later session: the first one trusts its yes for the rest of the week,
    // so only a fresh one asks the server again.
    await deleteDoc(doc(firestore, `users/${uid}/transactions/${EXPENSE_ID}`));
    const later = createService({ enableReminders: false, enableWeeklyRecap: true });
    later.plugin.getPending.and.resolveTo({
      notifications: [{ id: nudgeId, title: 'app.title', body: 'reminders.recapReady' }]
    });

    await later.sweep();

    expect(later.plugin.schedule).not.toHaveBeenCalled();
    expect(later.plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: nudgeId }] });
    // The cancel takes the log entry with it, so a week that has news again
    // is booked again.
    expect(sentKeys()).toEqual([]);
  }, 30000);

  it('books the nudge once an expense this device adds gives a quiet fortnight news', async () => {
    await deleteDoc(doc(firestore, `users/${uid}/transactions/${EXPENSE_ID}`));
    const service = createService({ enableReminders: false, enableWeeklyRecap: true });
    await service.sweep();
    expect(service.plugin.schedule).withContext('a quiet fortnight books nothing').not.toHaveBeenCalled();

    addedId = await TestBed.inject(TransactionService).addTransaction({
      type: 'expense',
      amount: 42,
      currency: 'USD',
      categoryId: 'food',
      description: 'smoke-reminder-recap-added',
      date: recapWindow(nextRecapMoment(new Date())).start
    });
    TestBed.tick();
    await waitFor(() => service.plugin.schedule.calls.count() > 0, 'the nudge the add books, with no sweep asked for');

    const booked = service.plugin.schedule.calls.allArgs().flatMap(([request]) => request.notifications);
    expect(booked.map(n => [n.body, n.schedule?.at])).toEqual([['reminders.recapReady', nextRecapMoment(service.at)]]);
    expect(sentKeys()).toEqual([`recap|${dayKey(nextRecapMoment(service.at))}`]);
  }, 30000);

  it('retires what is pending and books nothing once both preferences are off', async () => {
    const service = createService({ enableReminders: false, enableWeeklyRecap: false });
    service.plugin.getPending.and.resolveTo({
      notifications: [{ id: 4242, title: 'app.title', body: 'reminders.recapReady' }]
    });

    await service.sweep();

    expect(service.plugin.schedule).not.toHaveBeenCalled();
    expect(service.plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 4242 }] });
    expect(recurring.recurringTransactions()).toEqual([]);
  }, 30000);

  it('raises the due bill through the web seam and records its key, booking nothing ahead', async () => {
    (Capacitor.isNativePlatform as jasmine.Spy).and.returnValue(false);
    const service = createService({ enableReminders: true, enableWeeklyRecap: true });

    await service.sweep();

    // Due in three days with a seven-day lead: inside the window, so this is
    // the sweep's only immediate bill; the twenty-day one and the recap nudge
    // both carry an `at` and have nowhere to be scheduled on the web.
    const dueKey = `bill|${DUE_ID}|${dayKey(addDays(startOfDay(service.at), 3))}|7`;
    expect(sentKeys()).toEqual([dueKey]);
    expect(service.plugin.schedule).not.toHaveBeenCalled();
    // Not toEqual: the service's own effect may have swept once already, and
    // deliveredThisSession only stops that pass repeating, not appearing. The
    // route is the stored rule's own id, which is what the dashboard looks up.
    expect(service.webNotifications).toContain(
      jasmine.objectContaining({ tag: dueKey, route: '/dashboard?bill=smoke-reminder-due' })
    );
  }, 30000);
});
