/**
 * What a new account's pages say and offer, through the real route
 * configuration against the emulators, each case on a fresh anonymous
 * account with a client of its own that afterEach deletes (docs/testing.md,
 * *Six connections to the emulator*).
 *
 * /transactions tells an account with no row that it has none yet, where a
 * filter that matched nothing is told to adjust its filters (#578): the
 * server is asked for the oldest row as the page opens, and again once a
 * delete has been carried out, after its Undo window. /data's exports, its
 * receipt images and its Delete All, and Reports' Export, are held with a
 * reason beside them while they have nothing to act on, and offered once
 * they have (#589). The budget form, with the client's network off and the
 * app told it is offline, says its save waits for a connection, closes on
 * *Close* with word that the budget will be saved, and the budget reaches
 * the server once the connection is back (#588), with no second notice as it
 * lands. Online, the same form says the budget was created once the write
 * has landed, and a confirmed delete says it was deleted once the budget is
 * gone from the server (#574).
 *
 * No catalog is served here, so every word read is its catalog key.
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  disableNetwork,
  enableNetwork,
  collection,
  addDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from './app.routes';
import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AuthService } from './core/services/auth.service';
import { BudgetFormComponent } from './features/budgets/budget-form/budget-form.component';
import { BudgetService } from './core/services/budget.service';
import { CurrencyService } from './core/services/currency.service';
import { keptDeletesKey } from './core/services/pending-delete-store';
import { PendingDeleteService } from './core/services/pending-delete.service';
import { PwaService } from './core/services/pwa.service';
import { TransactionService } from './core/services/transaction.service';
import {
  MockAuthService,
  closeEveryDialog,
  createMockUser,
  getDocumentAsOwner,
  keepTheThemeWhereFound,
  listDocumentIdsAsOwner,
  pressKey,
  provideNoMotion
} from './core/services/testing';
import { DEFAULT_USER_PREFERENCES, effectiveUndoWindowMs } from './models';
import { silenceFirebaseWarnings } from './core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from './core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe("a new account's pages: none yet, actions held at zero, a save that waits and saves that say so (emulator smoke test)", () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CASE_TIMEOUT = 60000;

  /** The case's own client, deleted after it whether it passed or not. */
  let caseApp: FirebaseApp | undefined;
  /** The case's Firestore, whose network afterEach turns back on if the case left it off. */
  let caseStore: Firestore | undefined;
  /** The case's routed page, destroyed after it whether it passed or not. */
  let harness: RouterTestingHarness | undefined;
  /** The account the case signed in as, whose kept deletes afterEach clears from the device. */
  let caseAccount: string | undefined;
  /** True from the moment a case tells the app it is offline until it, or afterEach, says online again. */
  let toldOffline = false;

  async function waitFor(
    label: string,
    predicate: () => boolean | Promise<boolean>,
    timeoutMs = 15000,
    found?: () => string
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      harness?.detectChanges();
      if (await predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}${found ? `; found ${found()}` : ''}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /**
   * Brings the case's client online against the emulators, signed in
   * anonymously as an account that holds nothing, and sets the TestBed up
   * over it: the real routes, the app's dialog options, and the mock user's
   * id the emulator uid, so `users/{uid}/…` reads pass the isOwner rules.
   * Onboarding is complete, so no welcome dialog opens over the page.
   */
  async function bringOnline(name: string): Promise<{ firestore: Firestore; uid: string }> {
    const app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
      `page-states-${name}-${Date.now()}`
    );
    caseApp = app;
    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    caseStore = firestore;
    const storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    const uid = (await signInAnonymously(auth)).user.uid;
    caseAccount = uid;

    const mockAuth = new MockAuthService();
    mockAuth.setMockUser(createMockUser(uid, {
      preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true }
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        provideAppCharts(),
        provideAppDialogs(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });
    return { firestore, uid };
  }

  /** Opens `url` and waits until its page has drawn `ready` with no spinner left. */
  async function open(url: string, ready: string): Promise<HTMLElement> {
    harness ??= await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const page = harness.routeNativeElement!;
    await waitFor(`${url}: ${ready}`, () => !!page.querySelector(ready) && !page.querySelector('app-loading-spinner'));
    return page;
  }

  /** An expense dated now, written with the raw SDK in the shape TransactionService.addTransaction writes. */
  async function seedRow(firestore: Firestore, uid: string, description: string): Promise<string> {
    const now = Timestamp.now();
    return (
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: 'food',
        date: now,
        createdAt: now,
        updatedAt: now,
        isRecurring: false,
        amount: 6.4,
        currency: 'USD',
        amountInBaseCurrency: 6.4,
        exchangeRate: 1,
        description
      })
    ).id;
  }

  const squeezed = (node: Element | null | undefined): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

  /** The element that describes `control`, or null when nothing does. */
  function describer(control: Element | null | undefined): HTMLElement | null {
    const id = control?.getAttribute('aria-describedby');
    return id ? document.getElementById(id) : null;
  }

  /**
   * `control` is held: disabled to assistive technology yet still a control
   * focus can reach, and described by a line a reader can see, whose words
   * are `reason`.
   */
  function expectHeld(control: HTMLButtonElement | null | undefined, name: string, reason: string): void {
    expect(control).withContext(name).toBeTruthy();
    if (!control) return;
    expect(control.getAttribute('aria-disabled')).withContext(`${name}: aria-disabled`).toBe('true');
    expect(control.disabled).withContext(`${name}: natively disabled, which would take it out of the tab order`).toBeFalse();
    const line = describer(control);
    expect(squeezed(line)).withContext(`${name}: the words of what describes it`).toBe(reason);
    if (!line) return;
    const box = line.getBoundingClientRect();
    expect(box.width > 0 && box.height > 0).withContext(`${name}: its reason is drawn`).toBeTrue();
    expect(getComputedStyle(line).visibility).withContext(`${name}: its reason is visible`).toBe('visible');
  }

  /** `control` is offered: not disabled either way, and described by nothing. */
  function expectOffered(control: HTMLButtonElement | null | undefined, name: string): void {
    expect(control).withContext(name).toBeTruthy();
    if (!control) return;
    expect(control.getAttribute('aria-disabled')).withContext(`${name}: aria-disabled`).not.toBe('true');
    expect(control.disabled).withContext(`${name}: natively disabled`).toBeFalse();
    expect(control.getAttribute('aria-describedby')).withContext(`${name}: what describes it`).toBeNull();
  }

  /** Sets a text or number input's value as typing does. */
  function typeInto(input: HTMLInputElement | null, text: string): void {
    if (!input) throw new Error(`No input to type ${text} into`);
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
  }

  const budgetForm = (): HTMLElement | null => document.querySelector<HTMLElement>('mat-dialog-container app-budget-form');
  const budgetSubmit = (): HTMLButtonElement | null =>
    budgetForm()?.querySelector<HTMLButtonElement>('mat-dialog-actions button[type="submit"]') ?? null;
  const budgetCancel = (): HTMLButtonElement | null =>
    budgetForm()?.querySelector<HTMLButtonElement>('mat-dialog-actions button[type="button"]') ?? null;
  const notice = (): string => squeezed(document.querySelector('.mat-mdc-snack-bar-container'));

  /**
   * Opens the budget form from the open tab's Add Budget and fills it until
   * its submit is enabled: `name`, the first category offered and `amount`.
   */
  async function fillNewBudget(page: HTMLElement, name: string, amount: string): Promise<void> {
    page.querySelector<HTMLElement>('app-budgets .mat-mdc-tab-body-active .tab-header button')?.click();
    await waitFor('the budget form, drawn with its submit', () => squeezed(budgetSubmit()) === 'budget.createBudget');
    const form = budgetForm()!;
    typeInto(form.querySelector<HTMLInputElement>('input[formcontrolname="name"]'), name);
    form.querySelector<HTMLElement>('mat-select[formcontrolname="categoryId"] .mat-mdc-select-trigger')?.click();
    await waitFor('the category options', () => !!document.querySelector('.mat-mdc-select-panel mat-option'));
    document.querySelector<HTMLElement>('.mat-mdc-select-panel mat-option')!.click();
    await waitFor('the category options, closed', () => !document.querySelector('.mat-mdc-select-panel mat-option'));
    typeInto(form.querySelector<HTMLInputElement>('input[formcontrolname="amount"]'), amount);
    await waitFor('the form valid, its submit enabled', () => budgetSubmit()?.disabled === false);
  }

  beforeAll(() => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );
  });

  afterAll(() => {
    localStorage.removeItem(RATES_CACHE_KEY);
  });

  afterEach(async () => {
    const app = caseApp;
    const store = caseStore;
    const page = harness;
    const account = caseAccount;
    caseApp = undefined;
    caseStore = undefined;
    harness = undefined;
    caseAccount = undefined;
    try {
      if (toldOffline) {
        toldOffline = false;
        if (store) await enableNetwork(store).catch(() => undefined);
        window.dispatchEvent(new Event('online'));
      }
      if (page) {
        if (TestBed.inject(MatDialog).openDialogs.length > 0) await closeEveryDialog();
        TestBed.inject(MatSnackBar).dismiss();
        await TestBed.inject(PendingDeleteService).flushBeforeSignOut();
        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));
        page.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    } finally {
      if (app) await deleteApp(app).catch(() => undefined);
      if (account) localStorage.removeItem(keptDeletesKey(account));
      await new Promise(resolve => setTimeout(resolve));
    }
  }, 20000);

  it(
    'tells an account with no row it has none yet, shows a row once one is written, and says none yet again once its delete is past its Undo window',
    async () => {
      const { uid } = await bringOnline('none-yet');
      const windowMs = effectiveUndoWindowMs(TestBed.inject(AuthService).currentUser()?.preferences);
      const page = await open('/transactions', 'app-transaction-list');
      const title = (): string => squeezed(page.querySelector('app-transaction-list app-empty-state h2'));
      const emptyState = (): string => squeezed(page.querySelector('app-transaction-list app-empty-state'));
      const rowIds = (): (string | null)[] =>
        Array.from(page.querySelectorAll('app-transaction-list [data-tx-id]'), row => row.getAttribute('data-tx-id'));
      const state = (): string => `title "${title()}", rows ${JSON.stringify(rowIds())}`;

      await waitFor("the none-yet title, once the server has said the account holds no row", () => title() === 'transactions.noneYet', 15000, state);
      expect(emptyState()).withContext('the sentence under the title').toContain('transactions.noneYetHint');
      expect(emptyState()).withContext('the adjust-filters sentence').not.toContain('transactions.adjustFilters');
      expect(emptyState()).withContext('the not-found title').not.toContain('transactions.noTransactions');
      expect(squeezed(page.querySelector('app-transaction-list app-empty-state button')))
        .withContext("the empty state's action")
        .toContain('transactions.addTransaction');

      const id = await TestBed.inject(TransactionService).addTransaction({
        type: 'expense',
        amount: 6.4,
        currency: 'USD',
        categoryId: 'food',
        description: 'Corner Bakery',
        date: new Date()
      });
      const rowPath = `users/${uid}/transactions/${id}`;
      const menu = (): HTMLButtonElement | null =>
        page.querySelector<HTMLButtonElement>(`app-transaction-list [data-tx-id="${id}"] .row-menu-btn`);
      await waitFor('the written row, listed with its menu', () => rowIds().join() === id && !!menu(), 15000, state);
      expect(page.querySelector('app-transaction-list app-empty-state')).withContext('an empty state beside a row').toBeNull();

      const trigger = menu()!;
      trigger.focus();
      pressKey(trigger, 'Enter', { legacyKeyCode: true });
      await waitFor("the row's menu, open with focus in it", () =>
        trigger.getAttribute('aria-expanded') === 'true' && !!document.activeElement?.closest('.mat-mdc-menu-panel')
      );
      const entry = document.querySelector<HTMLElement>('.mat-mdc-menu-panel .menu-item-destructive');
      if (!entry) throw new Error("No Delete in the row's menu");
      entry.focus();
      pressKey(entry, 'Enter', { legacyKeyCode: true });
      await waitFor('the confirm Delete, open', () => !!document.querySelector('mat-dialog-container mat-dialog-actions button'));
      const answers = Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-container mat-dialog-actions button'));
      expect(answers.map(button => button.textContent?.trim())).withContext("the confirm's two answers").toEqual(['common.cancel', 'common.delete']);
      answers[1].focus();
      pressKey(answers[1], 'Enter', { legacyKeyCode: true });
      const confirmedAt = Date.now();
      await waitFor('the confirm, closed', () => !document.querySelector('mat-dialog-container'));

      const undo = (): Element | null => document.querySelector('.mat-mdc-snack-bar-container .mat-mdc-snack-bar-action');
      await waitFor('the row hidden, and its Undo offered', () => rowIds().length === 0 && !!undo(), 15000, state);
      expect(title())
        .withContext('the title while Undo is offered: the row is still stored, so the account is not told it has none')
        .toBe('transactions.noTransactions');
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, still stored inside its Undo window').not.toBeNull();

      await waitFor(
        'the none-yet title again, once the delete was carried out past its Undo window and the server re-asked',
        () => title() === 'transactions.noneYet',
        windowMs + 10000,
        state
      );
      expect(Date.now() - confirmedAt).withContext('ms since the confirm, past the Undo window').toBeGreaterThanOrEqual(windowMs);
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, once its delete is real').toBeNull();
      expect(emptyState()).withContext('the adjust-filters sentence, once the account is empty again').not.toContain('transactions.adjustFilters');
      expect(undo()).withContext('the Undo, gone with its window').toBeNull();
    },
    CASE_TIMEOUT
  );

  it(
    "holds /data's two exports, its receipt images and Delete All with a reason each at zero, and offers the exports and Delete All once a transaction is stored",
    async () => {
      const { firestore, uid } = await bringOnline('data');
      const controls = (page: HTMLElement) => {
        const exports = page.querySelectorAll<HTMLButtonElement>('app-data-management .export-options button.export-btn');
        return {
          backup: exports[0],
          csv: exports[1],
          images: Array.from(page.querySelectorAll<HTMLButtonElement>('app-data-management button')).find(button =>
            squeezed(button).includes('receiptImages.manage')
          ),
          deleteAll: page.querySelector<HTMLButtonElement>('app-data-management .danger-zone .danger-item button')
        };
      };
      const held = (control: Element | null | undefined): boolean => control?.getAttribute('aria-disabled') === 'true';

      const empty = await open('/data', 'app-data-management .danger-zone');
      await waitFor('every count read, and the four actions held', () => {
        const { backup, csv, images, deleteAll } = controls(empty);
        return [backup, csv, images, deleteAll].every(held);
      });
      const atZero = controls(empty);
      expect(squeezed(atZero.backup)).withContext('the first export').toContain('settings.fullBackup');
      expect(squeezed(atZero.csv)).withContext('the second export').toContain('settings.transactionsCsv');
      expect(squeezed(atZero.deleteAll)).withContext("the Danger Zone's first action").toBe('settings.deleteAll');
      expectHeld(atZero.backup, 'Full Backup at zero', 'settings.nothingToBackUp');
      expectHeld(atZero.csv, 'Transactions CSV at zero', 'settings.noTransactionsToExport');
      expectHeld(atZero.images, 'Manage receipt images at zero', 'receiptImages.noneYet');
      expectHeld(atZero.deleteAll, 'Delete All at zero', 'settings.noTransactionsToDelete');
      atZero.deleteAll?.click();
      harness?.detectChanges();
      expect(TestBed.inject(MatDialog).openDialogs.length).withContext('dialogs a press on the held Delete All opened').toBe(0);

      await seedRow(firestore, uid, 'Blue Bottle Coffee');
      await open('/about', 'app-about');
      const stored = await open('/data', 'app-data-management .danger-zone');
      await waitFor('the counts read again, the transaction among them', () =>
        Array.from(stored.querySelectorAll('.kind-count'), cell => cell.textContent?.trim()).includes('1')
        && !stored.querySelector('.kind-count.is-loading')
        && held(controls(stored).images)
      );
      const withOne = controls(stored);
      expectOffered(withOne.backup, 'Full Backup with a transaction stored');
      expectOffered(withOne.csv, 'Transactions CSV with a transaction stored');
      expectOffered(withOne.deleteAll, 'Delete All with a transaction stored');
      expectHeld(withOne.images, 'Manage receipt images, the account still holding none', 'receiptImages.noneYet');
      expect(stored.querySelectorAll('app-data-management .action-reason').length)
        .withContext('the reasons left on the page: the receipt images’ alone')
        .toBe(1);
    },
    CASE_TIMEOUT
  );

  it(
    "holds Reports' Export with its reason on a month with no row, and offers it once a row dated today arrives",
    async () => {
      const { firestore, uid } = await bringOnline('reports');
      const page = await open('/reports', 'app-page-header .export-btn');
      const exportButton = (): HTMLButtonElement | null => page.querySelector<HTMLButtonElement>('app-page-header .export-btn');

      await waitFor("the period's read answered with no row", () => squeezed(describer(exportButton())) === 'reports.exportNothing');
      expectHeld(exportButton(), 'Export on a month with no row', 'reports.exportNothing');
      exportButton()?.click();
      harness?.detectChanges();
      expect(TestBed.inject(MatDialog).openDialogs.length).withContext('dialogs a press on the held Export opened').toBe(0);

      await seedRow(firestore, uid, 'Tokyo Dinner');
      await waitFor('Export offered once the row reached the open read', () => exportButton()?.getAttribute('aria-disabled') !== 'true');
      expectOffered(exportButton(), 'Export with a row dated today');
      expect(page.querySelector('app-page-header .export-hint')).withContext('the reason, gone with the hold').toBeNull();
      exportButton()?.click();
      await waitFor('the export dialog, opened by the press', () => TestBed.inject(MatDialog).openDialogs.length === 1);
      expect(document.querySelector('mat-dialog-container app-export-dialog')).withContext('the export dialog').not.toBeNull();
    },
    CASE_TIMEOUT
  );

  it(
    'says a budget saved with the network off is waiting, closes on Close with word that it will be saved, and stores it once the connection is back',
    async () => {
      const { firestore, uid } = await bringOnline('pending-save');
      const budgetsPath = `users/${uid}/budgets`;
      const page = await open('/budgets', 'app-budgets .mat-mdc-tab-body-active app-empty-state');
      const pwa = TestBed.inject(PwaService);
      const line = (): string => squeezed(document.querySelector('.main-container > app-offline-line p.offline-line[role="status"]'));
      const words = (): string => squeezed(document.querySelector('.main-container > app-offline-line p.offline-line[role="status"] span'));
      expect(pwa.isOnline()).withContext('the app, online as the case starts').toBeTrue();
      expect(line()).withContext("the shell's offline line while online").toBe('');

      toldOffline = true;
      await disableNetwork(firestore);
      window.dispatchEvent(new Event('offline'));
      await waitFor("the shell's offline line, with the words that promise a save", () => words() === 'shell.offline');
      expect(pwa.isOnline()).withContext('the app, told it is offline by the window event').toBeFalse();

      const opened = spyOn(TestBed.inject(MatSnackBar), 'open').and.callThrough();
      const messages = (): string[] => opened.calls.allArgs().map(args => args[0]);
      await fillNewBudget(page, 'Offline groceries', '120');
      const submit = budgetSubmit;
      const cancel = budgetCancel;
      const saving = TestBed.inject(MatDialog).openDialogs[0].componentInstance as BudgetFormComponent;
      expect(squeezed(cancel())).withContext('Cancel before a save').toBe('common.cancel');
      expect(submit()?.getAttribute('aria-busy')).withContext("the submit's aria-busy before a save").toBe('false');

      submit()!.click();
      await waitFor('the submit saying the save waits', () => squeezed(submit()) === 'common.savingWaiting', 15000, () => `"${squeezed(submit())}"`);
      expect(submit()?.getAttribute('aria-busy')).withContext("the waiting submit's aria-busy").toBe('true');
      expect(submit()?.disabled).withContext('the waiting submit, natively disabled').toBeFalse();
      expect(submit()?.getAttribute('aria-disabled')).withContext("the waiting submit's aria-disabled").not.toBe('true');
      expect(squeezed(cancel())).withContext('Cancel while the save waits').toBe('common.close');
      expect(await listDocumentIdsAsOwner(budgetsPath)).withContext('budgets on the server while the write waits').toEqual([]);

      cancel()!.click();
      await waitFor('the form, closed by Close', () => !document.querySelector('mat-dialog-container'));
      await waitFor('the notice that the budget will be saved', () => notice().includes('budget.savedWhenOnline'));
      expect(messages()).withContext('the notices raised by the time the form has closed').toEqual(['budget.savedWhenOnline']);
      expect(saving.isSubmitting()).withContext("the closed form's save, still waiting on its write").toBeTrue();
      expect(await listDocumentIdsAsOwner(budgetsPath)).withContext('budgets on the server once the form has closed, still offline').toEqual([]);

      await enableNetwork(firestore);
      window.dispatchEvent(new Event('online'));
      toldOffline = false;
      let ids: string[] = [];
      await waitFor('the budget on the server, once the connection is back', async () => {
        ids = await listDocumentIdsAsOwner(budgetsPath);
        return ids.length > 0;
      });
      expect(ids.length).withContext('budgets on the server').toBe(1);
      const stored = await getDocumentAsOwner(`${budgetsPath}/${ids[0]}`);
      expect(stored?.['name']?.['stringValue']).withContext("the stored budget's name").toBe('Offline groceries');
      expect(Number(stored?.['amount']?.['integerValue'] ?? stored?.['amount']?.['doubleValue']))
        .withContext("the stored budget's amount")
        .toBe(120);
      await waitFor("the shell's offline line, empty again", () => line() === '');
      await waitFor("the form's save, settled", () => !TestBed.inject(BudgetService).isLoading());
      await waitFor("the closed form's own save, run to its end past where a save says what it saved", () => !saving.isSubmitting());
      expect(messages())
        .withContext('every notice of the case, once the write has landed with the form closed: the one Close raised, and no second one saying created')
        .toEqual(['budget.savedWhenOnline']);
      expect(notice()).withContext('the notice on screen, if one is still up').not.toContain('budget.created');

      toldOffline = true;
      window.dispatchEvent(new Event('offline'));
      await waitFor("the shell's offline line on /budgets, offline again", () => words() === 'shell.offline');
      await harness!.navigateByUrl('/household');
      await waitFor("the shell's offline line on /household, promising no save", () => words() === 'shell.offlineNoSave');
      await waitFor(
        "the household page's own offline line, holding its own words",
        () => squeezed(document.querySelector('app-household p.household-offline[role="status"] span')) === 'household.offline'
      );
      await harness!.navigateByUrl('/budgets');
      await waitFor("the shell's offline line back on /budgets, with the words that promise a save", () => words() === 'shell.offline');
      window.dispatchEvent(new Event('online'));
      toldOffline = false;
      await waitFor("the shell's offline line, empty once more", () => line() === '');
    },
    CASE_TIMEOUT
  );

  it(
    'says a budget was created once its write has landed, and deleted once a confirmed delete has taken it from the server',
    async () => {
      const { uid } = await bringOnline('budget-notices');
      const budgetsPath = `users/${uid}/budgets`;
      const page = await open('/budgets', 'app-budgets .mat-mdc-tab-body-active app-empty-state');
      const budgets = TestBed.inject(BudgetService);
      const order: string[] = [];
      const snackBar = TestBed.inject(MatSnackBar);
      const raise = snackBar.open.bind(snackBar);
      spyOn(snackBar, 'open').and.callFake((...args: Parameters<MatSnackBar['open']>) => {
        order.push(args[0]);
        return raise(...args);
      });
      const create = budgets.createBudget.bind(budgets);
      spyOn(budgets, 'createBudget').and.callFake(async (...args: Parameters<BudgetService['createBudget']>) => {
        const id = await create(...args);
        order.push('create resolved');
        return id;
      });
      const remove = budgets.deleteBudget.bind(budgets);
      spyOn(budgets, 'deleteBudget').and.callFake(async (...args: Parameters<BudgetService['deleteBudget']>) => {
        await remove(...args);
        order.push('delete resolved');
      });

      await fillNewBudget(page, 'Notice groceries', '80');
      expect(await listDocumentIdsAsOwner(budgetsPath)).withContext('budgets on the server before the save').toEqual([]);
      expect(order).withContext('notices before the save').toEqual([]);
      budgetSubmit()!.click();
      let ids: string[] = [];
      await waitFor('the budget on the server', async () => {
        ids = await listDocumentIdsAsOwner(budgetsPath);
        return ids.length === 1;
      });
      const budgetPath = `${budgetsPath}/${ids[0]}`;
      expect((await getDocumentAsOwner(budgetPath))?.['name']?.['stringValue']).withContext("the stored budget's name").toBe('Notice groceries');
      await waitFor('the notice that the budget was created', () => notice().includes('budget.created'), 15000, notice);
      expect(order).withContext('the write resolved, then its one notice').toEqual(['create resolved', 'budget.created']);
      await waitFor('the form, closed by its save', () => !document.querySelector('mat-dialog-container'));

      const menu = (): HTMLButtonElement | null => page.querySelector<HTMLButtonElement>('app-budget-progress-card .menu-btn');
      await waitFor("the created budget's card, with its menu", () =>
        squeezed(page.querySelector('app-budget-progress-card .budget-name')) === 'Notice groceries' && !!menu()
      );
      const trigger = menu()!;
      trigger.focus();
      pressKey(trigger, 'Enter', { legacyKeyCode: true });
      await waitFor("the card's menu, open with focus in it", () =>
        trigger.getAttribute('aria-expanded') === 'true' && !!document.activeElement?.closest('.mat-mdc-menu-panel')
      );
      const entry = document.querySelector<HTMLElement>('.mat-mdc-menu-panel .menu-item-destructive');
      if (!entry) throw new Error("No Delete in the card's menu");
      entry.focus();
      pressKey(entry, 'Enter', { legacyKeyCode: true });
      await waitFor('the confirm Delete, open', () => !!document.querySelector('mat-dialog-container mat-dialog-actions button'));
      const answers = Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-container mat-dialog-actions button'));
      expect(answers.map(button => button.textContent?.trim())).withContext("the confirm's two answers").toEqual(['common.cancel', 'common.delete']);
      expect(await getDocumentAsOwner(budgetPath)).withContext('the budget, still stored while its delete is unconfirmed').not.toBeNull();
      expect(order).withContext('notices while the delete is unconfirmed').toEqual(['create resolved', 'budget.created']);
      answers[1].focus();
      pressKey(answers[1], 'Enter', { legacyKeyCode: true });

      await waitFor('the budget gone from the server', async () => (await getDocumentAsOwner(budgetPath)) === null);
      await waitFor('the notice that the budget was deleted', () => notice().includes('budget.deleted'), 15000, notice);
      expect(order)
        .withContext('each write resolved, then its one notice')
        .toEqual(['create resolved', 'budget.created', 'delete resolved', 'budget.deleted']);
      expect(await listDocumentIdsAsOwner(budgetsPath)).withContext('budgets on the server once the delete has landed').toEqual([]);
      await waitFor('the empty state again, the card gone', () =>
        !!page.querySelector('app-budgets .mat-mdc-tab-body-active app-empty-state') && !page.querySelector('app-budget-progress-card')
      );
    },
    CASE_TIMEOUT
  );
});
