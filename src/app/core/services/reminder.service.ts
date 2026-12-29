import { DestroyRef, EffectRef, Injectable, Injector, computed, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type {
  LocalNotificationSchema,
  LocalNotificationsPlugin,
  PendingLocalNotificationSchema,
} from '@capacitor/local-notifications';
import { Subscription, take } from 'rxjs';

import { AuthService } from './auth.service';
import { BudgetService } from './budget.service';
import { CurrencyService } from './currency.service';
import { RecurringService } from './recurring.service';
import { TransactionService, type TransactionMutation } from './transaction.service';
import { TranslationService } from './translation.service';
import { billRoute, budgetRoute, recapRoute } from '../utils/notification-route.utils';
import { fnv1a32 } from '../utils/transaction-aggregation.utils';
import { addDays, dayKey, startOfDay, toDate, wholeDaysBetween } from '../utils/transaction-date.utils';
import {
  composeRecapFigures,
  hasSomethingToSay,
  nextRecapMoment,
  readDismissedRecapWeek,
  recapKeyAnnouncedBy,
  recapWindow,
  weekBeforeWindow,
} from '../utils/weekly-recap.utils';
import {
  BudgetAlert,
  BudgetAlertSeverity,
  MAX_REMINDER_LEAD_DAYS,
  RecurringOccurrence,
  baseCurrencyOf,
  remindersEnabled,
  weeklyRecapEnabled,
} from '../../models';
import { swallowed } from '../utils/swallowed.utils';

/** Where this device records what it has already raised, per account. */
export function reminderSentStorageKey(userId: string): string {
  return `home-account.reminders.sent.${userId}`;
}

/**
 * Where this device records the language its pending reminders were booked
 * in, per account. A reminder is booked with the words of the moment and its
 * key does not name the language, so this is the only thing that can tell a
 * booking in the wrong one.
 */
export function reminderLanguageStorageKey(userId: string): string {
  return `home-account.reminders.language.${userId}`;
}

/**
 * Drop that record — what account deletion erases on this device.
 *
 * Pure and exported rather than a method, so the cascade can clear the log
 * without injecting this service and dragging the sweep effects, the plugin
 * and the budget and recurring graphs into an erasure. The in-memory mirror
 * needs nothing from here: the user-switch effect empties it when the session
 * the deletion ends signs out. A store that refuses removal refuses reads too,
 * so its refusal is let go: nothing is left behind that a later session could
 * act on.
 */
export function clearReminderDeviceState(userId: string): void {
  try {
    localStorage.removeItem(reminderSentStorageKey(userId));
    localStorage.removeItem(reminderLanguageStorageKey(userId));
  } catch (error) {
    swallowed(error, 'a store that refuses removal refuses reads too, so a later session has nothing to act on');
  }
}

/** Shortest gap between two bill sweeps. */
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/** How long a delivered key is remembered before it is pruned. */
const SENT_RETENTION_MS = 60 * 24 * 60 * 60 * 1000;

/** Local hour an ahead-of-time reminder is scheduled for. */
const SCHEDULED_HOUR = 9;

const BUDGET_BODY_KEYS: Record<BudgetAlertSeverity, string> = {
  exceeded: 'budget.alertSnackbarExceeded',
  critical: 'budget.alertSnackbarCritical',
  warning: 'budget.alertSnackbarWarning',
};

interface PreparedReminder {
  /** Dedup key; also the web tag and the seed for the native id. */
  key: string;
  body: string;
  /** The in-app path a tap on it opens, from `notification-route.utils`. */
  route: string;
  /** Ahead-of-time delivery moment; absent means deliver now. */
  at?: Date;
}

/**
 * The stored lead, rounded and bounded to a day a sweep could act on.
 *
 * firestore.rules stops at "a whole number of days, not negative" — no
 * ceiling, deliberately, so restoring a backup written by any build still
 * validates. A foreign client can therefore leave a fraction or a decade
 * here, and a bound alone would let the fraction through to a comparison
 * that silently never matches. Null means the rule asks for no reminder.
 */
function clampReminderLead(stored: number | undefined): number | null {
  if (stored == null || !Number.isFinite(stored)) return null;
  return Math.min(MAX_REMINDER_LEAD_DAYS, Math.max(0, Math.round(stored)));
}

/**
 * Stable per dedup key, so re-scheduling the same reminder replaces it
 * rather than adding a second. Masked to a positive 32-bit integer: the
 * plugin's id must fit a Java int on Android.
 */
function notificationId(key: string): number {
  return parseInt(fnv1a32(key), 16) & 0x7fffffff;
}

/**
 * Local notifications for budget thresholds, bills about to fall due, and the
 * Monday nudge that last week's recap is ready.
 *
 * Named for what it raises, not how: NotificationService is the snackbar
 * wrapper. Delivery is a strict platform split — the installed iOS app has no
 * `Notification` constructor, and on the web the plugin proxy has no native
 * half to call — so neither path may touch the other's API.
 *
 * Everything here is per-device by design. The OS permission and the log of
 * what has already been raised both live on the device, so two devices signed
 * into one account each remind independently.
 */
@Injectable({ providedIn: 'root' })
export class ReminderService {
  private auth = inject(AuthService);
  private budgetService = inject(BudgetService);
  private recurringService = inject(RecurringService);
  private translation = inject(TranslationService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);

  private billSweep: Subscription | null = null;
  /**
   * Settles the pass waiting on `billSweep`. Unsubscribing before the first
   * snapshot fires none of the listener's callbacks, so closing it is what
   * lets that pass settle.
   */
  private settleBillSweep: (() => void) | null = null;
  private lastSweptAt = 0;
  private lastUserId: string | null = null;
  private deliveredThisSession = new Set<string>();

  /**
   * Which pass may still deliver. Every pass and every retirement moves it on,
   * so a pass that wakes from the recap gate's read to find it moved stands
   * down rather than booking beside a later pass, or after a cancel.
   */
  private sweepPass = 0;

  /** That pass's run: what a pass standing down hands its own caller. */
  private currentSweep: Promise<void> = Promise.resolve();

  /** `uid|week` the announced week was last found to have news for. */
  private recapNewsFor: string | null = null;
  private recapNewsRead: { key: string; promise: Promise<boolean> } | null = null;

  /**
   * The account whose announced week the gate last called quiet, while this
   * device's own adds and updates are watched for the expense that would
   * make it news; null once the week has news, or once a write has dropped
   * it (`watchOwnWrites`).
   */
  private recapQuietFor: string | null = null;
  private ownWrites: EffectRef | null = null;

  readonly enabled = computed(() => remindersEnabled(this.auth.currentUser()?.preferences));

  readonly recapEnabled = computed(() => weeklyRecapEnabled(this.auth.currentUser()?.preferences));

  /**
   * A sign-out or a switch cancels what the departing account has booked with
   * the operating system, which would otherwise name its bills on a device
   * nobody is signed into, or fire for the wrong account. Never for the first
   * account of a session: the sent log spares an already-booked key from being
   * scheduled again, so a cancel on the way in would drop what an earlier
   * session booked for good.
   */
  constructor() {
    effect(() => {
      const userId = this.auth.userId();
      const enabled = this.enabled();
      const recapEnabled = this.recapEnabled();

      if (userId !== this.lastUserId) {
        const previous = this.lastUserId;
        this.lastUserId = userId;
        this.lastSweptAt = 0;
        this.deliveredThisSession.clear();
        this.closeBillSweep();
        if (previous !== null) void this.cancelScheduledFor(previous);
      }

      if ((enabled || recapEnabled) && userId) this.maybeSweepBills();
    });

    effect(() => {
      const alerts = this.budgetService.budgetAlerts();
      const userId = this.auth.userId();
      if (!this.enabled() || !userId) return;
      void this.deliverBudgetAlerts(userId, alerts);
    });

    effect(() => {
      this.catalogVersion();
      const userId = this.auth.userId();
      const wanted = this.enabled() || this.recapEnabled();
      const language = this.settledLanguage();
      if (!language || !userId || !wanted || !Capacitor.isNativePlatform()) return;
      if (untracked(() => this.readBookedLanguage(userId)) === language) return;
      untracked(() => void this.sweepBills());
    });

    this.watchVisibility();
  }

  /**
   * Read so an effect re-runs when a catalog has loaded. Guarded the way
   * LocaleFormatService guards its locale, and for the same reason: plenty of
   * specs stub the translation service with `t` alone.
   */
  private catalogVersion(): number {
    const version = this.translation.translationsVersion;
    return typeof version === 'function' ? version() : 0;
  }

  /**
   * The account's language, once the catalog in use is that language's; null
   * while the device's own catalog is still the one loaded, and for a
   * translation service that names no language.
   */
  private settledLanguage(): string | null {
    const current = this.translation.currentLocale;
    if (typeof current !== 'function') return null;
    const language = current();
    return language === this.auth.currentUser()?.preferences?.language ? language : null;
  }

  /** The language the catalog in use speaks, whoever's it is; null where the service names none. */
  private catalogLanguage(): string | null {
    const current = this.translation.currentLocale;
    return typeof current === 'function' ? current() : null;
  }

  private readBookedLanguage(userId: string): string | null {
    try {
      return localStorage.getItem(reminderLanguageStorageKey(userId));
    } catch {
      return null;
    }
  }

  /**
   * Records the language the pending reminders were booked in. A store that refuses the write is let
   * go: it costs a second booking at the next start, in the same words.
   */
  private writeBookedLanguage(userId: string, language: string): void {
    try {
      localStorage.setItem(reminderLanguageStorageKey(userId), language);
    } catch (error) {
      swallowed(error, 'a refused write costs a second booking at the next start, in the same words');
    }
  }

  /**
   * Ask for the operating system's permission.
   *
   * Called from the settings toggle, never from a sweep: iOS shows the system
   * prompt once per install, and spending it on an app open the user did not
   * connect to notifications loses it for good.
   */
  async requestPermission(): Promise<boolean> {
    if (Capacitor.isNativePlatform()) {
      try {
        const status = await this.nativePlugin().requestPermissions();
        return status.display === 'granted';
      } catch {
        return false;
      }
    }

    if (typeof Notification === 'undefined') return false;
    try {
      return (await Notification.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }

  /**
   * One pass, run now: make what the operating system holds match what the
   * preferences ask for.
   *
   * The settings toggles' entry point, and deliberately outside the debounce
   * below: that debounce is there to stop a flap between tabs reopening a
   * listener, and applying it to an explicit user action would make turning a
   * preference on within five minutes of an app-open sweep do nothing at all.
   *
   * A pass with both preferences off retires everything rather than producing
   * an empty set through the sweep, which would otherwise open a listener and
   * book bills for an account that asked for neither.
   *
   * The sweep still stamps `lastSweptAt`, which is what stops the preference
   * this click writes from sweeping a second time when it reaches the effect.
   */
  async sweep(): Promise<void> {
    if (this.enabled() || this.recapEnabled()) {
      await this.sweepBills();
      return;
    }
    this.retireSweeps();
    await this.cancelScheduledFor(this.auth.userId());
  }

  /**
   * Retire every reminder this device has pending.
   *
   * A sweep is the only other caller of the prune and no sweep runs while the
   * preference is off, so without this an opt-out would leave up to a month of
   * scheduled bill reminders firing with no way in the app to stop them.
   *
   * Earlier passes stand down first, as they do for the both-off sweep. The
   * switch cancels before it writes the preference, and the account document
   * moves only once the server acknowledges that write, so a pass waking from
   * the recap gate's read would still find reminders on and book what this
   * retired.
   */
  async cancelScheduled(): Promise<void> {
    this.retireSweeps();
    await this.cancelScheduledFor(this.auth.userId());
  }

  /**
   * The account the retired reminders belong to is passed in rather than read:
   * on a sign-out the auth signal has already moved off it, and dropping the
   * keys under the wrong account would leave the departing one's reminders
   * cancelled and still logged as delivered. Their keys are dropped strictly
   * after the operating system has accepted the cancel: a key dropped for a
   * notification still pending would be scheduled a second time. A plugin
   * absent from this binary, or a call the OS refused, is swallowed: reminders
   * are a convenience and must never surface as a failure.
   */
  private async cancelScheduledFor(userId: string | null): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    try {
      const cancelled = await this.prunePending(new Set());
      if (userId) this.forgetDelivered(userId, cancelled);
    } catch (error) {
      swallowed(error, 'reminders are a convenience: an absent plugin or a refused cancel must never surface');
    }
  }

  private watchVisibility(): void {
    if (typeof document === 'undefined') return;

    const onVisibilityChange = (): void => {
      if (document.hidden) return;
      if ((this.enabled() || this.recapEnabled()) && this.auth.userId()) this.maybeSweepBills();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      this.retireSweeps();
    });
  }

  /**
   * At most one sweep per interval. Every sweep opens and closes a Firestore
   * listener, and a tab switch fires visibilitychange, so an undebounced
   * handler would reopen one on every flap between two tabs.
   */
  private maybeSweepBills(): void {
    const now = this.now().getTime();
    if (now - this.lastSweptAt < SWEEP_INTERVAL_MS) return;
    void this.sweepBills();
  }

  /**
   * Resolves once the pass has delivered, or once the pass that took over
   * from it has, so `sweep()` can be awaited. That holds whether the pass was
   * overtaken while the recap gate read or while its listener waited for a
   * first snapshot.
   *
   * Earlier passes stand down before the recap gate reads, not after: a
   * listener an earlier pass left waiting for its first snapshot would
   * otherwise deliver bills, while this pass waits, for a preference switched
   * off since it opened.
   */
  private sweepBills(): Promise<void> {
    this.lastSweptAt = this.now().getTime();

    const userId = this.auth.userId();
    if (!userId) return Promise.resolve();

    const pass = this.retireSweeps();
    const run = this.runSweep(userId, pass);
    this.currentSweep = run;
    return run;
  }

  /**
   * The bill read takes its first snapshot through take(1), which then closes
   * its listener. It reaches Firestore through getRecurring(), which sets the
   * shared recurringTransactions signal as a side effect, so every sweep
   * refreshes state the UI owns from a background path. No Firestore write
   * hangs off it (unlike the freshenSpent recalculations a getBudgets()
   * subscription would make this service a second writer of), and nothing
   * here may add one.
   */
  private async runSweep(userId: string, pass: number): Promise<void> {
    const nudge = await this.recapNudge(userId);

    if (pass !== this.sweepPass) return this.currentSweep;
    if (this.auth.userId() !== userId) return;

    if (!this.enabled()) return this.deliver(userId, nudge, true);

    /**
     * True when the listener was closed before any snapshot reached it. A
     * delivering pass is released by its delivery settling, never by take(1)'s
     * completion, which comes straight after the emission. Only a later pass
     * or a cancel moves the pass count on as it closes the listener, so only
     * then is there a later run to hand the caller; the account switch's close
     * on a sign-out moves nothing on and has nothing to hand over.
     */
    const closedUnread = await new Promise<boolean>(resolve => {
      let delivering = false;
      this.settleBillSweep = () => {
        if (!delivering) resolve(true);
      };
      this.billSweep = this.recurringService
        .getNextOccurrences(MAX_REMINDER_LEAD_DAYS + 1)
        .pipe(take(1))
        .subscribe({
          next: occurrences => {
            delivering = true;
            void this.deliverBills(userId, occurrences, nudge).then(
              () => resolve(false),
              () => resolve(false)
            );
          },
          error: () => resolve(false),
          complete: () => {
            if (!delivering) resolve(false);
          },
        });
    });
    if (closedUnread && pass !== this.sweepPass) return this.currentSweep;
  }

  private closeBillSweep(): void {
    this.billSweep?.unsubscribe();
    this.billSweep = null;
    const settle = this.settleBillSweep;
    this.settleBillSweep = null;
    settle?.();
  }

  /** Stand every earlier pass down, and number the one starting now. */
  private retireSweeps(): number {
    this.closeBillSweep();
    this.currentSweep = Promise.resolve();
    this.sweepPass += 1;
    return this.sweepPass;
  }

  /**
   * The recap's nudge, or nothing at all.
   *
   * Always ahead of time, never an immediate: it announces a card, and one
   * raised as the app is opened would name a week the user is already looking
   * at. `deliverWeb` skips anything carrying `at`, so the web build produces
   * it and never raises it — the card is what a browser gets.
   */
  private async recapNudge(userId: string): Promise<PreparedReminder[]> {
    if (!this.recapEnabled()) return [];

    const at = nextRecapMoment(this.now());
    const week = recapKeyAnnouncedBy(at);
    if (readDismissedRecapWeek(userId) === week) return [];

    if (Capacitor.isNativePlatform() && !(await this.recapHasNews(userId, week, at))) return [];

    return [
      {
        key: `recap|${dayKey(at)}`,
        body: this.translation.t('reminders.recapReady'),
        route: recapRoute(week),
        at,
      },
    ];
  }

  /**
   * `recapWeekHasNews`, asked at most once at a time per account and week,
   * and not again once it has said yes: within a week a positive answer only
   * changes if every row behind it is deleted, and a nudge for a week that
   * went quiet costs one look at the dashboard. A quiet answer is asked again
   * on every pass, since the next expense makes it news, and while it stands
   * the next add or update this device saves in the fortnight it reads
   * starts that pass at once (`watchOwnWrites`).
   *
   * Fails open. A nudge for a quiet week costs that look; one withheld on a
   * failed read is a recap nobody was told about. The failure is not
   * remembered, so the next pass asks again.
   */
  private recapHasNews(userId: string, week: string, at: Date): Promise<boolean> {
    const key = `${userId}|${week}`;
    if (this.recapNewsFor === key) return Promise.resolve(true);
    if (this.recapNewsRead?.key === key) return this.recapNewsRead.promise;

    const promise = this.recapWeekHasNews(at)
      .then(
        hasNews => {
          if (hasNews) {
            this.recapNewsFor = key;
            this.stopWatchingOwnWrites();
          } else {
            this.watchOwnWrites(userId);
          }
          return hasNews;
        },
        () => true
      )
      .finally(() => {
        if (this.recapNewsRead?.key === key) this.recapNewsRead = null;
      });
    this.recapNewsRead = { key, promise };
    return promise;
  }

  /**
   * Remembers a quiet answer and, while it stands, watches
   * `TransactionService.lastMutation`, resolved here as `recapWeekHasNews`
   * resolves it. The first add or update this device saves after the answer
   * that can give the week news (`mayGiveQuietWeekNews`) drops it and sweeps
   * at once, past the debounce: the expense that makes the week news books
   * the nudge without waiting for the app to come back to the foreground.
   * That sweep asks the gate again, and a quiet answer arms the watch again.
   * Any other write starts nothing, so an import of last month's statement
   * asks the gate nothing however many rows it saves. A delete never makes a
   * quiet week news. Only this device's writes are seen: an expense added on
   * another device, or saved here while the gate is reading, waits for the
   * next sweep, and a closed app runs nothing.
   */
  private watchOwnWrites(userId: string): void {
    this.recapQuietFor = userId;
    if (this.ownWrites) return;
    const lastMutation = this.injector.get(TransactionService).lastMutation;
    let seen = untracked(lastMutation)?.seq ?? 0;
    this.ownWrites = effect(
      () => {
        const mutation = lastMutation();
        if (mutation === null || mutation.seq <= seen) return;
        seen = mutation.seq;
        if (mutation.kind === 'delete' || !untracked(() => this.mayGiveQuietWeekNews(mutation))) return;
        this.recapQuietFor = null;
        untracked(() => void this.sweepBills());
      },
      { injector: this.injector }
    );
  }

  /**
   * Whether a write can change the gate's quiet answer: one saved under the
   * account the answer is for, while that account has the recap on, and
   * dated in the fortnight the gate reads for the week announced now, the
   * week itself and the week before it, both ends included. With the recap
   * off no write starts a pass, whatever reminders are set to: only the
   * nudge reads the answer, and every other door to a pass checks the
   * preferences first. The answer stays for the recap coming back on, whose
   * own pass asks the gate again. The fortnight is worked out from the clock
   * at the write, not kept from the answer, so once Monday 09:00 moves the
   * announced week on, a row in the new week still counts and one in the
   * week it left behind does not. A write whose date is not known still
   * counts. An income row in the week before stays in, though only spending
   * there makes the week news: a mutation does not say which kind of row it
   * saved.
   */
  private mayGiveQuietWeekNews(mutation: TransactionMutation): boolean {
    if (this.recapQuietFor === null || !this.recapEnabled() || this.auth.userId() !== this.recapQuietFor) {
      return false;
    }
    const day = toDate(mutation.date);
    if (day === null) return true;
    const at = nextRecapMoment(this.now());
    return day >= weekBeforeWindow(at).start && day <= recapWindow(at).end;
  }

  /** The week has news: no write of this device's can add to it, so the watch ends. */
  private stopWatchingOwnWrites(): void {
    this.recapQuietFor = null;
    this.ownWrites?.destroy();
    this.ownWrites = null;
  }

  private async deliverBills(
    userId: string,
    occurrences: RecurringOccurrence[],
    nudge: PreparedReminder[]
  ): Promise<void> {
    const today = startOfDay(this.now());
    const reminders: PreparedReminder[] = [];
    const hasDue = new Set<string>();
    const hasUpcoming = new Set<string>();

    const ordered = [...occurrences].sort((a, b) => a.date.getTime() - b.date.getTime());

    for (const occurrence of ordered) {
      const lead = clampReminderLead(occurrence.remindDaysBefore);
      if (lead === null) continue;

      const date = startOfDay(occurrence.date);
      if (date < today) continue;

      const daysUntil = wholeDaysBetween(today, date);
      const key = `bill|${occurrence.recurringId}|${dayKey(occurrence.date)}|${lead}`;

      if (daysUntil <= lead) {
        if (hasDue.has(occurrence.recurringId)) continue;
        hasDue.add(occurrence.recurringId);
        reminders.push({
          key,
          body: this.billBody(occurrence.name, daysUntil),
          route: billRoute(occurrence.recurringId),
        });
        continue;
      }

      if (hasUpcoming.has(occurrence.recurringId)) continue;
      hasUpcoming.add(occurrence.recurringId);
      reminders.push({
        key,
        body: this.billBody(occurrence.name, lead),
        route: billRoute(occurrence.recurringId),
        at: this.reminderMoment(date, lead),
      });
    }

    await this.deliver(userId, [...reminders, ...nudge], true);
  }

  private async deliverBudgetAlerts(userId: string, alerts: BudgetAlert[]): Promise<void> {
    const reminders: PreparedReminder[] = [];

    for (const alert of alerts) {
      if (!alert.spentPeriod) continue;

      reminders.push({
        key: `budget|${alert.budgetId}|${alert.spentPeriod}|${alert.severity}`,
        body: this.translation.t(BUDGET_BODY_KEYS[alert.severity], {
          name: alert.budgetName,
          percent: Math.round(alert.percentUsed),
        }),
        route: budgetRoute(),
      });
    }

    await this.deliver(userId, reminders, false);
  }

  private billBody(name: string, daysUntil: number): string {
    return daysUntil <= 0
      ? this.translation.t('reminders.billDue', { name })
      : this.translation.t('reminders.billDueIn', { name, count: daysUntil });
  }

  /**
   * 09:00 local on the reminder day, built from that day's own local parts so
   * a lead spanning a DST change still lands at 09:00 rather than an hour out.
   */
  private reminderMoment(date: Date, lead: number): Date {
    const day = addDays(date, -lead);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), SCHEDULED_HOUR);
  }

  private async deliver(
    userId: string,
    reminders: PreparedReminder[],
    pruneStale: boolean
  ): Promise<void> {
    if (reminders.length === 0 && !pruneStale) return;

    if (Capacitor.isNativePlatform()) {
      await this.deliverNative(userId, reminders, pruneStale);
    } else {
      await this.deliverWeb(userId, reminders);
    }
  }

  private async deliverWeb(userId: string, reminders: PreparedReminder[]): Promise<void> {
    const title = this.translation.t('app.title');
    const permitted = this.webPermission() === 'granted';

    for (const reminder of reminders) {
      if (reminder.at !== undefined) continue;
      if (this.wasDelivered(userId, reminder.key)) continue;
      if (!permitted) continue;
      if (!(await this.showWebNotification(title, reminder.body, reminder.key, reminder.route))) {
        continue;
      }
      this.markDelivered(userId, reminder.key);
    }
  }

  /**
   * Book what is queued with the operating system and, on a whole sweep,
   * retire what is pending that the sweep did not produce.
   *
   * A whole sweep whose words are the account's own, where the pending
   * reminders were booked in another language or by a build that kept no
   * record, books again what is still ahead, in the one schedule call. The id
   * is the key's, so the operating system replaces each pending request:
   * nothing is cancelled and nothing forgotten. A reminder booked for 09:00 on
   * the day of the sweep is among them, at the moment the pending list holds
   * (`stillPending`). What is not pending, a bill raised when it was due or a
   * budget alert already shown, is never raised again.
   *
   * What is already delivered is filtered out before the permission check,
   * which is a round trip to the native side: the budget effect re-evaluates
   * on change detection, and its steady state, every alert already raised,
   * must cost nothing.
   *
   * A plugin absent from this binary, or a call the OS refused, is swallowed:
   * reminders are a convenience and must never surface as a failure.
   */
  private async deliverNative(
    userId: string,
    reminders: PreparedReminder[],
    pruneStale: boolean
  ): Promise<void> {
    const plugin = this.nativePlugin();
    const title = this.translation.t('app.title');

    const language = untracked(() => this.catalogLanguage());
    const rebook = pruneStale
      && language !== null
      && language === untracked(() => this.settledLanguage())
      && this.readBookedLanguage(userId) !== language;
    const ahead = this.now().getTime();

    const queued = reminders.filter(reminder =>
      !this.wasDelivered(userId, reminder.key)
      || (rebook && reminder.at !== undefined && reminder.at.getTime() > ahead)
    );
    if (queued.length === 0 && !pruneStale) return;

    try {
      const permission = await plugin.checkPermissions();
      const granted = permission.display === 'granted';
      const booking = rebook && granted
        ? [...queued, ...(await this.stillPending(plugin, reminders, queued, ahead))]
        : queued;

      if (granted && booking.length > 0) {
        await plugin.schedule({
          notifications: booking.map<LocalNotificationSchema>(reminder => ({
            id: notificationId(reminder.key),
            title,
            body: reminder.body,
            extra: { route: reminder.route },
            ...(reminder.at ? { schedule: { at: reminder.at } } : {}),
          })),
        });
        for (const reminder of queued) this.markDelivered(userId, reminder.key);
      }

      if (language !== null && (rebook || (granted && queued.some(reminder => reminder.at !== undefined)))) {
        this.writeBookedLanguage(userId, language);
      }

      if (pruneStale) {
        const cancelled = await this.prunePending(
          new Set(reminders.map(reminder => notificationId(reminder.key)))
        );
        this.forgetDelivered(userId, cancelled);
      }
    } catch (error) {
      swallowed(error, 'reminders are a convenience: an absent plugin or a refused call must never surface');
    }
  }

  /**
   * Each reminder the sweep produced with no moment of its own and did not
   * queue, so one already logged, whose request is still pending at a moment
   * after `after`: at that moment, in the words it was produced with.
   *
   * On its reminder day a bill is inside its lead, so the sweep produces its
   * key with no moment while the request booked for 09:00 that day may still
   * be pending, and only the operating system holds that moment. Asked only
   * by a re-booking sweep the permission lets book, so no other sweep reads
   * the pending list a second time. iOS hands `schedule.at` back as an ISO
   * 8601 string although the plugin's typings say Date, so both are read. A
   * moment that has passed is left alone, since iOS raises such a request at
   * once, a second banner. A refused read, or an answer with no list in it,
   * books none of them and leaves the rest of the sweep to go on, and the
   * language is still recorded, so such a request keeps the words it was
   * booked in until it fires and no later sweep tries it again.
   */
  private async stillPending(
    plugin: LocalNotificationsPlugin,
    reminders: PreparedReminder[],
    queued: PreparedReminder[],
    after: number
  ): Promise<PreparedReminder[]> {
    let pending: PendingLocalNotificationSchema[];
    try {
      pending = (await plugin.getPending()).notifications ?? [];
    } catch {
      return [];
    }

    const moments = new Map<number, number>();
    for (const request of pending) {
      const at: Date | string | undefined = request.schedule?.at;
      if (at !== undefined) moments.set(request.id, new Date(at).getTime());
    }

    return reminders.flatMap(reminder => {
      if (reminder.at !== undefined || queued.includes(reminder)) return [];
      const at = moments.get(notificationId(reminder.key));
      return at !== undefined && at > after ? [{ ...reminder, at: new Date(at) }] : [];
    });
  }

  /**
   * Cancel everything pending but the ids in `produced`, reporting back what
   * the operating system accepted a cancel for. Callers own the catch.
   */
  private async prunePending(produced: Set<number>): Promise<Set<number>> {
    const plugin = this.nativePlugin();
    const pending = await plugin.getPending();
    const stale = pending.notifications
      .filter(notification => !produced.has(notification.id))
      .map(notification => ({ id: notification.id }));
    if (stale.length > 0) await plugin.cancel({ notifications: stale });
    return new Set(stale.map(notification => notification.id));
  }

  /**
   * Drop the sent-log entries for the reminders just cancelled.
   *
   * Without this a cancel is one-way: the log would go on reporting them as
   * delivered, so turning reminders back on would never book them again and
   * the reminder day would pass in silence — the same bill, silently missed,
   * for every rule that had been scheduled.
   *
   * Only the cancelled ids, never the whole log. A reminder that actually
   * fired is no longer pending and so is not among them, and its entry is what
   * stops the next sweep raising it a second time.
   */
  private forgetDelivered(userId: string, cancelled: Set<number>): void {
    if (cancelled.size === 0) return;

    for (const key of this.deliveredThisSession) {
      if (cancelled.has(notificationId(key))) this.deliveredThisSession.delete(key);
    }

    const log = this.readSentLog(userId);
    let dropped = false;
    for (const key of Object.keys(log)) {
      if (!cancelled.has(notificationId(key))) continue;
      delete log[key];
      dropped = true;
    }
    if (dropped) this.writeSentLog(userId, log);
  }

  private wasDelivered(userId: string, key: string): boolean {
    if (this.deliveredThisSession.has(key)) return true;
    return key in this.readSentLog(userId);
  }

  private markDelivered(userId: string, key: string): void {
    this.deliveredThisSession.add(key);

    const log = this.readSentLog(userId);
    log[key] = this.now().getTime();
    this.writeSentLog(userId, log);
  }

  /**
   * The log, with everything past the retention window dropped and the shorter
   * log written back.
   *
   * Pruning has to happen here rather than beside the write: a device whose
   * permission was refused, or whose rules have all lapsed, never delivers
   * again and would keep every key it ever recorded.
   */
  private readSentLog(userId: string): Record<string, number> {
    try {
      const raw = localStorage.getItem(reminderSentStorageKey(userId));
      if (!raw) return {};

      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

      const now = this.now().getTime();
      const log: Record<string, number> = {};
      let dropped = false;
      for (const [key, at] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof at === 'number' && Number.isFinite(at) && now - at <= SENT_RETENTION_MS) {
          log[key] = at;
        } else {
          dropped = true;
        }
      }
      if (dropped) this.writeSentLog(userId, log);
      return log;
    } catch {
      return {};
    }
  }

  /**
   * Writes the delivered log. Private-mode Safari and a full quota both throw here, and the throw is
   * let go: the cost is at most one repeat in a later session, never a failed sweep.
   */
  private writeSentLog(userId: string, log: Record<string, number>): void {
    try {
      localStorage.setItem(reminderSentStorageKey(userId), JSON.stringify(log));
    } catch (error) {
      swallowed(error, 'private mode and a full quota throw here, at the cost of at most one repeat in a later session');
    }
  }

  /**
   * The page's notification permission, read once per batch rather than once
   * per reminder — a refusal is for the page, not the message.
   * `'unsupported'` covers the iOS WKWebView, where the global itself does
   * not exist. Nothing outside this method, `showWebNotification`, and
   * `requestPermission()`'s web branch may name `Notification`: the
   * constructor does not exist there either, and a sweep in that WebView
   * must never reach for it and throw.
   */
  protected webPermission(): NotificationPermission | 'unsupported' {
    return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  }

  /**
   * Raise a browser notification through the worker registration Android
   * Chrome and Firefox require, reporting whether it was displayed.
   *
   * The registration is tried first on every platform, not only where the
   * constructor is known to fail: Android's refusal is a `TypeError` raised
   * at construction, which no feature test can see coming, so probing ahead
   * of time would still throw on exactly the platforms this exists to
   * protect.
   *
   * `route` is what a tap should open, and each path hands it over
   * differently. A registration-raised notification carries it in `data`,
   * because `share-target-sw.js`'s `notificationclick` sees only the
   * notification, never this page; the worker's click never reaches a
   * constructor-raised one, so that one's tap is handled here, in the page
   * that raised it.
   *
   * Only a registration with an active worker: until the first worker has
   * activated, `showNotification` rejects, and the constructor can still
   * raise the notification then.
   *
   * `getRegistration()`, never `.ready`: `.ready` never resolves where
   * registration failed, and a sweep must not hang waiting for a worker that
   * is never coming.
   *
   * No `showTrigger`: it ships in no browser (ADR 0092), so an ahead-of-time
   * reminder stays unschedulable on the web regardless of the worker.
   */
  protected async showWebNotification(
    title: string,
    body: string,
    tag: string,
    route: string
  ): Promise<boolean> {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration?.active) {
        await registration.showNotification(title, { body, tag, data: { route } });
      } else {
        const notification = new Notification(title, { body, tag });
        notification.onclick = () => {
          window.focus();
          notification.close();
          void this.router.navigateByUrl(route);
        };
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Whether the week a nudge at `at` announces has a card to show: the card's
   * own test, over that week as it stands so far and the week before it.
   *
   * Both services are resolved here rather than injected, so a harness that
   * stands in for this seam never builds them, and nothing on the startup
   * path that constructs this service has to.
   *
   * The server's answer, never the cache's: a cache that never held those
   * weeks answers with no rows, and a quiet fortnight read from it would
   * retire a nudge the account has news for. Offline it rejects instead, and
   * the caller books the nudge.
   */
  protected async recapWeekHasNews(at: Date): Promise<boolean> {
    const transactions = this.injector.get(TransactionService);
    const currency = this.injector.get(CurrencyService);
    const baseCurrency = baseCurrencyOf(this.auth.currentUser());
    const week = recapWindow(at);
    const before = weekBeforeWindow(at);

    const [weekRows, beforeRows] = await Promise.all([
      transactions.getTransactionsInRangeFromServer(week.start, week.end),
      transactions.getTransactionsInRangeFromServer(before.start, before.end),
    ]);

    return hasSomethingToSay(
      composeRecapFigures(weekRows, beforeRows, transaction =>
        currency.amountInBase(transaction, baseCurrency)
      )
    );
  }

  /** Plugin seam, so specs can observe scheduling without a native binary. */
  protected nativePlugin(): LocalNotificationsPlugin {
    return LocalNotifications;
  }

  protected now(): Date {
    return new Date();
  }
}
