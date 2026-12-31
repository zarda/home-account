import { EnvironmentInjector, NgZone, Provider, createEnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { MediaMatcher } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject } from 'rxjs';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import {
  getAuth,
  connectAuthEmulator,
  signInAnonymously,
  signInWithCustomToken,
  signOut,
  Auth
} from '@angular/fire/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  connectFirestoreEmulator,
  disableNetwork,
  terminate,
  clearIndexedDbPersistence,
  collection,
  addDoc,
  deleteDoc,
  doc,
  setDoc,
  getDoc,
  getDocFromCache,
  getCountFromServer,
  query,
  where,
  writeBatch,
  DocumentData,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { armPendingDeleteResume, pendingDeleteResumeHooks } from '../../app.config';
import { routes } from '../../app.routes';
import { provideAppCharts } from '../../core/config/chart.config';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppDialogs } from '../../core/config/dialog.config';
import { AccessibilityService } from '../../core/services/accessibility.service';
import { AuthService } from '../../core/services/auth.service';
import { BudgetService } from '../../core/services/budget.service';
import { ClientGoneService } from '../../core/services/client-gone.service';
import { CurrencyService } from '../../core/services/currency.service';
import { FirestoreService } from '../../core/services/firestore.service';
import { HouseholdService } from '../../core/services/household.service';
import { LedgerShareService } from '../../core/services/ledger-share.service';
import { NotificationService } from '../../core/services/notification.service';
import { PAGE_RELOAD } from '../../core/services/page-reload';
import { PendingDeleteResume } from '../../core/services/pending-delete-resume';
import { keptDeletesKey, pendingDeleteLockName } from '../../core/services/pending-delete-store';
import { PendingDeleteService } from '../../core/services/pending-delete.service';
import { PeriodTotalsService } from '../../core/services/period-totals.service';
import { PwaService } from '../../core/services/pwa.service';
import { ReceiptQuotaService } from '../../core/services/receipt-quota.service';
import { SecurityLogService } from '../../core/services/security-log.service';
import { StorageService } from '../../core/services/storage.service';
import { ThemeService } from '../../core/services/theme.service';
import { TransactionService } from '../../core/services/transaction.service';
import { BATCH_SIZE, MAX_WINDOW, TransactionWindowService } from '../../core/services/transaction-window.service';
import { TranslationService } from '../../core/services/translation.service';
import { UndoWindowService } from '../../core/services/undo-window.service';
import { matchesTransactionWhere } from '../../core/utils/transaction-query.utils';
import { Transaction, UNDO_WINDOW_SECONDS, effectiveUndoWindowMs } from '../../models';
import { ledgerCopyPath } from '../../models/household-ledger.model';
import {
  FakeMediaMatcher,
  FakeNotice,
  MockAuthService,
  catalogTranslator,
  createMockUser,
  createTranslationStub,
  emulatorCustomToken,
  getDocumentAsOwner,
  keepTheThemeWhereFound,
  listDocumentIdsAsOwner,
  pinToggleFace,
  pressKey,
  provideNoMotion,
  textLines
} from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe('Delete, Undo and focus on the transactions page (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const SPEC_TIMEOUT = 60000;

  /**
   * How long past the end of its window a case reads a delete that a dialog held: past the timer
   * that would have ended it, with room for the delete that timer would have started to reach the
   * emulator.
   */
  const PAST_THE_WINDOW_MS = 1500;

  let caseApp: FirebaseApp | undefined;
  let harness: RouterTestingHarness | undefined;
  /**
   * The case's deferred deletes. afterEach makes any still waiting real while the case's client is
   * online, so no window's timer outlives the client, and caps that wait as a sign-out does.
   */
  let pendingDelete: PendingDeleteService | undefined;
  /** The account bringOnline signed the case in as, whose kept deletes afterEach clears from the device. */
  let caseAccount: string | undefined;

  /**
   * Polls until `predicate` holds, flushing the page between polls:
   * Firestore callbacks arrive outside the harness's knowledge. Past
   * `timeoutMs` it throws with what `found` reads, which ends the case at
   * the first step that went wrong. Kept short: a wait that ran on would
   * outlast the Undo window, and Karma gives up on a case that sends
   * nothing for 30 s.
   */
  async function waitFor(
    label: string,
    predicate: () => boolean | Promise<boolean>,
    found?: () => string,
    timeoutMs = 5000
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

  /** What holds focus, for a failure: the element, and the row it sits in. */
  function focused(): string {
    const active = document.activeElement;
    if (!active || active === document.body) return 'focus on the document';
    const row = active.closest('[data-tx-id]')?.getAttribute('data-tx-id');
    return `focus on ${active.tagName.toLowerCase()}.${Array.from(active.classList).join('.')}${row ? ` in row ${row}` : ''}`;
  }

  /** The rows the list shows, by id, top to bottom. */
  function rowIds(): (string | null)[] {
    return Array.from(document.querySelectorAll('app-transaction-list [data-tx-id]'), row =>
      row.getAttribute('data-tx-id')
    );
  }

  /** Row `id`'s menu button, in the phone list Karma's 756px window shows. */
  function menuButton(id: string): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>(`app-transaction-list [data-tx-id="${id}"] .row-menu-btn`);
  }

  /** The open notice's Undo. */
  function undoButton(): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>('.mat-mdc-snack-bar-container .mat-mdc-snack-bar-action');
  }

  /**
   * A key pressed on `target`, which must hold focus: pressKey, with the
   * legacy key code the menu's trigger and its key manager read.
   */
  function press(target: Element, key: 'Enter' | 'End'): void {
    expect(document.activeElement).withContext(`focus, on what ${key} is pressed on`).toBe(target);
    pressKey(target, key, { legacyKeyCode: true });
  }

  /**
   * A key or a chord pressed on whatever holds focus, as the browser delivers its keydown: it
   * bubbles to the document's own listeners and can be cancelled. `keyCode` is the legacy code
   * Chrome sends with it, which a dialog reads to close on Escape. Hands back the keydown, whose
   * defaultPrevented says whether a listener claimed it.
   */
  function pressWhereFocused(init: Pick<KeyboardEventInit, 'key' | 'ctrlKey'>, keyCode?: number): KeyboardEvent {
    const keydown = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    if (keyCode !== undefined) Object.defineProperty(keydown, 'keyCode', { value: keyCode });
    (document.activeElement ?? document.body).dispatchEvent(keydown);
    return keydown;
  }

  /**
   * Deletes row `id` by keyboard: Enter on its menu button opens the menu
   * on its first entry, End moves to Delete, Enter opens the real confirm,
   * and Enter on the confirm's Delete closes it. A synthetic Tab moves no
   * focus, so the one move a reader makes with Tab, onto the confirm's
   * Delete, is a focus call. `answers` are the confirm's two buttons as the
   * page words them: the catalog's keys, which this run renders, unless a
   * case reads the page in a catalog's words.
   */
  async function deleteByKeyboard(
    id: string,
    answers: readonly [string, string] = ['common.cancel', 'common.delete']
  ): Promise<void> {
    const trigger = menuButton(id);
    if (!trigger) throw new Error(`No menu button on row ${id}`);
    trigger.focus();
    press(trigger, 'Enter');
    await waitFor(`row ${id}'s menu, open with focus on its first entry`, () =>
      trigger.getAttribute('aria-expanded') === 'true' && !!document.activeElement?.closest('.mat-mdc-menu-panel'),
      focused
    );

    press(document.activeElement!, 'End');
    const entry = document.querySelector('.mat-mdc-menu-panel .menu-item-destructive');
    await waitFor("focus on the menu's Delete, its last entry", () => !!entry && document.activeElement === entry, focused);
    press(entry!, 'Enter');

    await waitFor('the confirm Delete opened, with focus in it', () =>
      !!document.activeElement?.closest('mat-dialog-container'),
      focused
    );
    const confirm = document.activeElement!.closest('mat-dialog-container')!;
    const buttons = Array.from(confirm.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'));
    expect(buttons.map(button => button.textContent?.trim()))
      .withContext("the confirm's two answers")
      .toEqual([...answers]);
    const yes = buttons[1];
    if (!yes) throw new Error("No Delete in the confirm");
    yes.focus();
    press(yes, 'Enter');
    await waitFor('the confirm, closed', () => !document.querySelector('mat-dialog-container'));
  }

  /** A row a case seeds: its type and category, and how many minutes before the seed it is dated. */
  interface SeedRow {
    readonly type: 'expense' | 'income';
    readonly categoryId: string;
    readonly minutesAgo: number;
    readonly description: string;
  }

  /**
   * Brings a client of the case's own online against the emulators, signed in anonymously, and sets
   * the TestBed up as the first case does: the real routes, the app's own dialogs, and the mock user's
   * id the emulator uid, so users/{uid}/… reads pass the isOwner rules. The module is kept alive after
   * the case, since a Firestore timer that fires into a torn-down injector crashes with NG0205;
   * afterEach makes any waiting delete real and deletes the client. `extra` are providers a case
   * adds of its own, a window's width among them.
   */
  async function bringOnline(name: string, extra: Provider[] = []): Promise<{ firestore: Firestore; uid: string }> {
    const app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `${name}-${Date.now()}`
    );
    caseApp = app;
    const auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    const uid = (await signInAnonymously(auth)).user.uid;
    caseAccount = uid;

    const mockAuth = new MockAuthService();
    mockAuth.setMockUser(createMockUser(uid));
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
        { provide: AuthService, useValue: mockAuth },
        ...extra
      ],
      teardown: { destroyAfterEach: false }
    });
    pendingDelete = TestBed.inject(PendingDeleteService);
    return { firestore, uid };
  }

  /** Adds a category of `type` named `name` to the account, with the fields the first case's category has. */
  async function addCategory(
    firestore: Firestore,
    uid: string,
    name: string,
    type: 'expense' | 'income',
    order: number
  ): Promise<string> {
    return (
      await addDoc(collection(firestore, `users/${uid}/categories`), {
        userId: uid,
        name,
        icon: 'sell',
        color: '#FF9800',
        type,
        order,
        isActive: true,
        isDefault: false
      })
    ).id;
  }

  /**
   * Writes `rows` to the account in one commit, each shaped as TransactionService.addTransaction
   * writes a row, and hands back their ids in the order given.
   */
  async function seedRows(firestore: Firestore, uid: string, rows: readonly SeedRow[]): Promise<string[]> {
    const now = Timestamp.now();
    const batch = writeBatch(firestore);
    const ids = rows.map(row => {
      const ref = doc(collection(firestore, `users/${uid}/transactions`));
      batch.set(ref, {
        userId: uid,
        type: row.type,
        categoryId: row.categoryId,
        date: Timestamp.fromMillis(now.toMillis() - row.minutesAgo * 60_000),
        createdAt: now,
        updatedAt: now,
        isRecurring: false,
        amount: 6.4,
        currency: 'USD',
        amountInBaseCurrency: 6.4,
        exchangeRate: 1,
        description: row.description
      });
      return ref.id;
    });
    await batch.commit();
    return ids;
  }

  /** The header's count as the page shows it, brackets and all, e.g. "(59)". */
  function headerCount(): string {
    return document.querySelector('app-transactions .transaction-count')?.textContent?.trim() ?? '';
  }

  /** The window the page reads its rows and its count from, which TransactionsComponent provides itself. */
  function pageWindow(page: RouterTestingHarness): TransactionWindowService {
    return page.fixture.debugElement.query(By.css('app-transactions')).injector.get(TransactionWindowService);
  }

  /** The ids the page hides: its own PeriodTotalsService's exclude set, which the page keeps to them. */
  function pageHidden(page: RouterTestingHarness): PeriodTotalsService['exclude'] {
    return page.fixture.debugElement.query(By.css('app-transactions')).injector.get(PeriodTotalsService).exclude;
  }

  /**
   * Picks `option` in the filter panel's select labelled `label` by pointer, as a reader does: the
   * panel's toggle opens the panel when it is shut, the select's trigger opens its options, and the
   * option is clicked. Resolves once the options have closed.
   */
  async function choose(label: 'transactions.type' | 'transactions.category', option: string): Promise<void> {
    const field = (): Element | undefined =>
      Array.from(document.querySelectorAll('app-transaction-filters .filter-grid mat-form-field')).find(
        candidate => candidate.querySelector('mat-label')?.textContent?.trim() === label
      );
    if (!field()) {
      document.querySelector<HTMLElement>('app-transaction-filters .filter-toggle')?.click();
      await waitFor(`the filter panel with its ${label} select`, () => !!field());
    }
    const trigger = field()?.querySelector<HTMLElement>('.mat-mdc-select-trigger');
    if (!trigger) throw new Error(`No ${label} select in the filter panel`);
    trigger.click();
    const named = (): HTMLElement | undefined =>
      Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-select-panel mat-option')).find(
        candidate => candidate.textContent?.trim() === option
      );
    await waitFor(`the ${label} option ${option}`, () => !!named(), () =>
      `options ${JSON.stringify(Array.from(document.querySelectorAll('.mat-mdc-select-panel mat-option'), o => o.textContent?.trim()))}`
    );
    named()!.click();
    await waitFor(`the ${label} options, closed`, () => !document.querySelector('.mat-mdc-select-panel mat-option'));
  }

  /**
   * Reads the header's count on every animation frame until the function handed back is called or
   * the case's page goes, the page brought up to date in each frame first, so a figure the header
   * shows for a single frame is among those read. The function hands back what was read, in order.
   */
  function sampleHeaderEachFrame(): () => string[] {
    const samples: string[] = [];
    const page = harness;
    let sampling = true;
    const frame = (): void => {
      if (!sampling || harness !== page) return;
      page?.detectChanges();
      samples.push(headerCount());
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    return () => {
      sampling = false;
      return samples;
    };
  }

  afterEach(async () => {
    const app = caseApp;
    const page = harness;
    const deletes = pendingDelete;
    const account = caseAccount;
    caseApp = undefined;
    harness = undefined;
    pendingDelete = undefined;
    caseAccount = undefined;
    try {
      await deletes?.flushBeforeSignOut();
      if (page) {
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
    "hides a deleted row with focus on the row now in its place, brings both back on Undo, and deletes the row and its household copy once the delete is real",
    async () => {
      const app = initializeApp(
        {
          apiKey: 'fake-api-key',
          projectId: 'demo-home-account',
          storageBucket: 'demo-home-account.appspot.com'
        },
        `delete-undo-smoke-${Date.now()}`
      );
      caseApp = app;
      const auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      const firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
      const storage = getStorage(app);
      connectStorageEmulator(storage, '127.0.0.1', 9199);
      const uid = (await signInAnonymously(auth)).user.uid;

      const mockAuth = new MockAuthService();
      mockAuth.setMockUser(createMockUser(uid));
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
      pendingDelete = TestBed.inject(PendingDeleteService);

      const now = Timestamp.now();
      const categoryRef = await addDoc(collection(firestore, `users/${uid}/categories`), {
        userId: uid,
        name: 'Groceries',
        icon: 'shopping_cart',
        color: '#FF9800',
        type: 'expense',
        order: 0,
        isActive: true,
        isDefault: false
      });
      const addRow = async (description: string, minutesAgo: number): Promise<string> =>
        (await addDoc(collection(firestore, `users/${uid}/transactions`), {
          userId: uid,
          type: 'expense',
          categoryId: categoryRef.id,
          date: Timestamp.fromMillis(now.toMillis() - minutesAgo * 60_000),
          createdAt: now,
          updatedAt: now,
          isRecurring: false,
          amount: 6.4,
          currency: 'USD',
          amountInBaseCurrency: 6.4,
          exchangeRate: 1,
          description
        })).id;
      const newerId = await addRow('Blue Bottle Coffee', 1);
      /**
       * The case's own row, seeded a minute apart between two others in the shape
       * TransactionService.addTransaction writes, so the row that takes its place is the one after
       * it, not the one before.
       */
      const ownId = await addRow('Corner Bakery', 2);
      const olderId = await addRow('Tokyo Dinner', 3);

      await setDoc(doc(firestore, `users/${uid}`), {
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: now,
        lastLoginAt: now,
        preferences: { baseCurrency: 'USD', language: 'en' }
      });
      const householdId = await TestBed.inject(HouseholdService).create('Home');
      await TestBed.inject(LedgerShareService).share([ownId], householdId);
      const rowPath = `users/${uid}/transactions/${ownId}`;
      const copyPath = ledgerCopyPath(householdId, uid, ownId);
      await waitFor("the row's household copy", async () => (await getDocumentAsOwner(copyPath)) !== null);

      const routed = await RouterTestingHarness.create();
      harness = routed;
      await routed.navigateByUrl('/transactions?showAll=true');
      const rows = (): string => `rows ${JSON.stringify(rowIds())}`;
      await waitFor(
        'the three rows, newest first',
        () => rowIds().join() === [newerId, ownId, olderId].join() && !!menuButton(ownId),
        rows,
        15000
      );

      await deleteByKeyboard(ownId);
      await waitFor('the row gone', () => !rowIds().includes(ownId), rows);
      expect(rowIds()).withContext('the rows once the confirm has closed').toEqual([newerId, olderId]);
      await waitFor(
        'focus on the menu button of the row now in the place of the one deleted',
        () => document.activeElement === menuButton(olderId),
        focused
      );
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, still stored while Undo is offered').not.toBeNull();
      expect(await getDocumentAsOwner(copyPath)).withContext('its household copy, still stored').not.toBeNull();

      await waitFor("the notice's Undo", () => !!undoButton());
      const undo = undoButton()!;
      expect(undo.textContent?.trim()).withContext("the notice's Undo").toBe('common.undo');
      undo.focus();
      press(undo, 'Enter');
      await waitFor('the row back', () => rowIds().join() === [newerId, ownId, olderId].join(), rows);
      await waitFor(
        "focus back on the restored row's menu button",
        () => document.activeElement === menuButton(ownId),
        focused
      );
      await TestBed.inject(NgZone).run(() => pendingDelete!.flush());
      await waitFor('the notice, taken down by Undo', () => !undoButton());
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, after Undo and a flush').not.toBeNull();
      expect(await getDocumentAsOwner(copyPath))
        .withContext('its household copy, after Undo and a flush')
        .not.toBeNull();

      await deleteByKeyboard(ownId);
      await waitFor('the row gone again', () => !rowIds().includes(ownId), rows);
      await waitFor(
        'focus on the menu button of the row now in its place, the second time',
        () => document.activeElement === menuButton(olderId),
        focused
      );
      await TestBed.inject(NgZone).run(() => pendingDelete!.flush());
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, once its delete is real').toBeNull();
      expect(await getDocumentAsOwner(copyPath)).withContext('its household copy, gone with it').toBeNull();
      await waitFor('the notice, taken down by the flush', () => !undoButton());
      const hidden = routed.fixture.debugElement
        .query(By.css('app-transactions'))
        .injector.get(PeriodTotalsService).exclude;
      await waitFor(
        'the hidden row let go, once the window no longer holds it',
        () => hidden().size === 0,
        () => `hidden ${JSON.stringify([...hidden()])}`
      );
      expect(rowIds()).withContext('the rows of the refreshed window').toEqual([newerId, olderId]);
    },
    SPEC_TIMEOUT
  );

  it(
    'header equals the filtered server count less the waiting row after a filter change inside the window',
    async () => {
      const { firestore, uid } = await bringOnline('delete-undo-filter-count');
      const coffee = await addCategory(firestore, uid, 'Coffee', 'expense', 0);
      const bakery = await addCategory(firestore, uid, 'Bakery', 'expense', 1);
      const salary = await addCategory(firestore, uid, 'Salary', 'income', 2);
      const newerExpenses = Array.from({ length: 55 }, (_, i): SeedRow => ({
        type: 'expense',
        categoryId: coffee,
        minutesAgo: i + 1,
        description: `Blue Bottle Coffee ${i}`
      }));
      const incomes = Array.from({ length: 3 }, (_, i): SeedRow => ({
        type: 'income',
        categoryId: salary,
        minutesAgo: 60 + i,
        description: `Salary ${i}`
      }));
      const [ownId, olderBakeryId] = await seedRows(firestore, uid, [
        { type: 'expense', categoryId: bakery, minutesAgo: 100, description: 'Corner Bakery' },
        { type: 'expense', categoryId: bakery, minutesAgo: 101, description: 'Tokyo Bakery' },
        ...newerExpenses,
        ...incomes
      ]);
      const transactionsPath = `users/${uid}/transactions`;
      expect((await listDocumentIdsAsOwner(transactionsPath)).length).withContext('the rows seeded').toBe(60);

      const routed = await RouterTestingHarness.create();
      harness = routed;
      await routed.navigateByUrl('/transactions?showAll=true');
      const source = pageWindow(routed);
      const rows = (): string => `rows ${JSON.stringify(rowIds())}, header ${headerCount()}`;
      await waitFor('the 60 rows counted', () => headerCount() === '(60)', rows, 15000);

      await choose('transactions.type', 'common.expense');
      await choose('transactions.category', 'Bakery');
      await waitFor(
        'the two bakery rows, newest first, and counted',
        () => rowIds().join() === [ownId, olderBakeryId].join() && headerCount() === '(2)' && !!menuButton(ownId),
        rows
      );

      await deleteByKeyboard(ownId);
      await waitFor('the row gone, and the header one lower', () => !rowIds().includes(ownId) && headerCount() === '(1)', rows);

      const readsBefore = source.countReadsStarted();
      await choose('transactions.category', 'transactions.all');
      await waitFor(
        'the count read for every expense row, started by the change, landed',
        () => (source.countBasis()?.seq ?? 0) > readsBefore && !source.countBasis()?.filters.categoryId,
        () => `basis ${JSON.stringify(source.countBasis())}`
      );
      routed.detectChanges();
      const shown = headerCount();
      const counted = source.countBasis()?.filters;
      const windowRows = source.window();
      const filtered = (
        await getCountFromServer(query(collection(firestore, transactionsPath), where('type', '==', 'expense')))
      ).data().count;
      const stored = await listDocumentIdsAsOwner(transactionsPath);

      expect(counted).withContext('the filters the count was read under').toEqual({ type: 'expense' });
      expect(windowRows.length).withContext('the rows of the first page, all the window holds').toBe(50);
      expect(windowRows.some(row => row.id === ownId))
        .withContext('the waiting row, beyond the first page under every expense row')
        .toBeFalse();
      expect(stored).withContext('the waiting row, still stored once the header was read').toContain(ownId);
      expect(filtered).withContext('the expense rows the server counts, the waiting row among them').toBe(57);
      expect(shown)
        .withContext(`the header, against the ${filtered} expense rows the server counts with the delete still waiting`)
        .toBe(`(${filtered - 1})`);
      expect(undoButton()).withContext("the waiting delete's Undo, still offered").not.toBeNull();

      const returned = windowRows[0];
      expect(matchesTransactionWhere(returned, { startDate: returned.date.toDate(), endDate: returned.date.toDate() }))
        .withContext("a row the SDK returned, under the date clauses of a range from its own moment to that day's end")
        .toBeTrue();
      expect(matchesTransactionWhere(returned, { startDate: new Date(returned.date.toMillis() + 1) }))
        .withContext('the same row, under a range that starts a millisecond after it')
        .toBeFalse();

      const readsBeforeIncome = source.countReadsStarted();
      await choose('transactions.type', 'common.income');
      await waitFor(
        'the count read for every income row, started by the change, landed',
        () => (source.countBasis()?.seq ?? 0) > readsBeforeIncome && source.countBasis()?.filters.type === 'income',
        () => `basis ${JSON.stringify(source.countBasis())}`
      );
      routed.detectChanges();
      const shownIncome = headerCount();
      const countedIncome = source.countBasis()?.filters;
      const incomeCount = (
        await getCountFromServer(query(collection(firestore, transactionsPath), where('type', '==', 'income')))
      ).data().count;
      const storedAfterIncome = await listDocumentIdsAsOwner(transactionsPath);

      expect(countedIncome).withContext('the filters the income count was read under').toEqual({ type: 'income' });
      expect(storedAfterIncome)
        .withContext('the waiting row, still stored once the income header was read')
        .toContain(ownId);
      expect(incomeCount).withContext('the income rows the server counts, the waiting expense row not among them').toBe(3);
      expect(shownIncome)
        .withContext(`the header, against the ${incomeCount} income rows the server counts: nothing taken off for a waiting row they lack`)
        .toBe(`(${incomeCount})`);
      expect(undoButton()).withContext("the waiting delete's Undo, still offered after the income count").not.toBeNull();
    },
    SPEC_TIMEOUT
  );

  it(
    "holds the header steady from confirm through the delete's refresh, with the row trimmed by a scroll",
    async () => {
      const { firestore, uid } = await bringOnline('delete-undo-trimmed-count');
      const groceries = await addCategory(firestore, uid, 'Groceries', 'expense', 0);
      const seeded = MAX_WINDOW + BATCH_SIZE + 5;
      const ids = await seedRows(
        firestore,
        uid,
        Array.from({ length: seeded }, (_, i): SeedRow => ({
          type: 'expense',
          categoryId: groceries,
          minutesAgo: i + 1,
          description: `Blue Bottle Coffee ${i}`
        }))
      );
      const ownId = ids[1];
      const transactionsPath = `users/${uid}/transactions`;
      const rowPath = `${transactionsPath}/${ownId}`;

      const routed = await RouterTestingHarness.create();
      harness = routed;
      await routed.navigateByUrl('/transactions?showAll=true');
      const source = pageWindow(routed);
      const hidden = pageHidden(routed);
      const state = (): string =>
        `header ${headerCount()}, window of ${source.window().length} from ${source.window()[0]?.id}, ` +
        `basis ${JSON.stringify(source.countBasis()?.seq)}, hidden ${JSON.stringify([...hidden()])}`;
      await waitFor(
        `the ${seeded} rows counted, the row listed`,
        () => headerCount() === `(${seeded})` && !!menuButton(ownId),
        state,
        15000
      );

      await deleteByKeyboard(ownId);
      await waitFor(
        'the row gone, and the header one lower',
        () => !rowIds().includes(ownId) && headerCount() === `(${seeded - 1})`,
        state
      );
      const stop = sampleHeaderEachFrame();
      const basis = source.countBasis();
      expect(basis).withContext('the basis of the count the header shows').not.toBeNull();

      const container = document.querySelector<HTMLElement>('.main-container');
      if (!container) throw new Error('No .main-container to scroll');
      await waitFor(
        'the waiting row trimmed from the window by scrolling to the end of the list',
        () => {
          container.scrollTop = container.scrollHeight;
          return !source.window().some(row => row.id === ownId);
        },
        state,
        15000
      );
      expect(source.countBasis()).withContext('the count basis, which no scroll page moves').toBe(basis);
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, still stored while its delete waits').not.toBeNull();

      await TestBed.inject(NgZone).run(() => pendingDelete!.flush());
      routed.detectChanges();
      expect(source.countBasis())
        .withContext('the count basis the moment the delete is real, before any read its refresh started lands')
        .toBe(basis);
      expect(headerCount())
        .withContext('the header the moment the delete is real, under a count read before it')
        .toBe(`(${seeded - 1})`);
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, once its delete is real').toBeNull();
      await waitFor(
        "the row let go once the count read by the delete's refresh has landed",
        () => hidden().size === 0 && (source.countBasis()?.seq ?? 0) > basis!.seq,
        state
      );
      const seen = stop();
      const stored = await listDocumentIdsAsOwner(transactionsPath);

      expect(stored.length).withContext('the rows the server holds once the delete is real').toBe(seeded - 1);
      expect(source.totalCount()).withContext("the count of the delete's refresh").toBe(stored.length);
      expect(seen.length).withContext('the frames sampled').toBeGreaterThan(0);
      expect([...new Set(seen)])
        .withContext(`the header on each of the ${seen.length} frames from the row leaving through its delete's refresh`)
        .toEqual([`(${stored.length})`]);
    },
    SPEC_TIMEOUT
  );

  it(
    'keeps the row stored while the palette covers the notice past the window',
    async () => {
      const { firestore, uid } = await bringOnline('delete-undo-palette-hold');
      const windowMs = effectiveUndoWindowMs(TestBed.inject(AuthService).currentUser()?.preferences);
      expect(windowMs)
        .withContext("the account's window: the shortest it can choose, which the case waits out in real time")
        .toBe(Math.min(...UNDO_WINDOW_SECONDS.filter(seconds => seconds > 0)) * 1000);
      const groceries = await addCategory(firestore, uid, 'Groceries', 'expense', 0);
      const [newerId, ownId, olderId] = await seedRows(firestore, uid, [
        { type: 'expense', categoryId: groceries, minutesAgo: 1, description: 'Blue Bottle Coffee' },
        { type: 'expense', categoryId: groceries, minutesAgo: 2, description: 'Corner Bakery' },
        { type: 'expense', categoryId: groceries, minutesAgo: 3, description: 'Tokyo Dinner' }
      ]);
      const rowPath = `users/${uid}/transactions/${ownId}`;

      const routed = await RouterTestingHarness.create();
      harness = routed;
      await routed.navigateByUrl('/transactions?showAll=true');
      const rows = (): string => `rows ${JSON.stringify(rowIds())}`;
      await waitFor(
        'the three rows, newest first',
        () => rowIds().join() === [newerId, ownId, olderId].join() && !!menuButton(ownId),
        rows,
        15000
      );

      await deleteByKeyboard(ownId);
      await waitFor('the row gone, and its Undo offered', () => !rowIds().includes(ownId) && !!undoButton(), rows);
      const windowEndsBy = Date.now() + windowMs;

      const dialogs = TestBed.inject(MatDialog);
      const open = (): string => `${dialogs.openDialogs.length} dialogs open, ${focused()}`;
      pressWhereFocused({ key: 'k', ctrlKey: true });
      await waitFor(
        'the palette, opened by Ctrl+K over the notice, with focus in it',
        () => dialogs.openDialogs.length === 1 && !!document.activeElement?.closest('app-command-palette'),
        open
      );
      expect(Date.now()).withContext('the palette, open before the window would have run out').toBeLessThan(windowEndsBy);

      await waitFor(
        'the end of the window the delete was asked with, passed under the palette',
        () => Date.now() > windowEndsBy + PAST_THE_WINDOW_MS,
        open,
        windowMs + PAST_THE_WINDOW_MS + 5000
      );
      expect(dialogs.openDialogs.length).withContext('the palette, still open past the window').toBe(1);
      expect(undoButton()).withContext("the notice's Undo, still offered under the palette").not.toBeNull();
      expect(await getDocumentAsOwner(rowPath))
        .withContext('the row, still stored past the end of the window the palette covered')
        .not.toBeNull();

      pressWhereFocused({ key: 'Escape' }, 27);
      await waitFor(
        'the palette, closed by Escape and gone from the page',
        () => dialogs.openDialogs.length === 0 && !document.querySelector('app-command-palette'),
        open
      );
      expect(undoButton()).withContext("the notice's Undo, still offered once the palette has gone").not.toBeNull();
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, still stored once the palette has gone').not.toBeNull();

      undoButton()!.click();
      await waitFor('the row back', () => rowIds().join() === [newerId, ownId, olderId].join(), rows);
      await waitFor('the notice, taken down by Undo', () => !undoButton());
      await TestBed.inject(NgZone).run(() => pendingDelete!.flush());
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, after Undo and a flush').not.toBeNull();
    },
    SPEC_TIMEOUT
  );

  it(
    'brings the row back by Ctrl+Z pressed from the list, with no focus set by script',
    async () => {
      const { firestore, uid } = await bringOnline('delete-undo-ctrl-z');
      const groceries = await addCategory(firestore, uid, 'Groceries', 'expense', 0);
      const [newerId, ownId, olderId] = await seedRows(firestore, uid, [
        { type: 'expense', categoryId: groceries, minutesAgo: 1, description: 'Blue Bottle Coffee' },
        { type: 'expense', categoryId: groceries, minutesAgo: 2, description: 'Corner Bakery' },
        { type: 'expense', categoryId: groceries, minutesAgo: 3, description: 'Tokyo Dinner' }
      ]);
      const rowPath = `users/${uid}/transactions/${ownId}`;

      const routed = await RouterTestingHarness.create();
      harness = routed;
      await routed.navigateByUrl('/transactions?showAll=true');
      const rows = (): string => `rows ${JSON.stringify(rowIds())}`;
      await waitFor(
        'the three rows, newest first',
        () => rowIds().join() === [newerId, ownId, olderId].join() && !!menuButton(ownId),
        rows,
        15000
      );

      await deleteByKeyboard(ownId);
      await waitFor('the row gone, and its Undo offered', () => !rowIds().includes(ownId) && !!undoButton(), rows);
      await waitFor(
        'focus, handed by the list to the menu button of the row now in the place of the one deleted',
        () => document.activeElement === menuButton(olderId),
        focused
      );
      await waitFor(
        "the row's menu and the confirm, gone from the page",
        () => !document.querySelector('.cdk-overlay-backdrop, .mat-mdc-menu-panel, mat-dialog-container')
      );
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, still stored while its delete waits').not.toBeNull();

      const pressed = pressWhereFocused({ key: 'z', ctrlKey: true });
      expect(pressed.defaultPrevented).withContext('Ctrl+Z, claimed by the delete it took back').toBeTrue();
      await waitFor('the row back', () => rowIds().join() === [newerId, ownId, olderId].join(), rows);
      await waitFor('the notice, taken down by Ctrl+Z', () => !undoButton());
      await TestBed.inject(NgZone).run(() => pendingDelete!.flush());
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, after Ctrl+Z and a flush').not.toBeNull();
      expect(localStorage.getItem(keptDeletesKey(uid)))
        .withContext('the kept delete, forgotten once taken back')
        .toBeNull();

      const again = pressWhereFocused({ key: 'z', ctrlKey: true });
      expect(again.defaultPrevented)
        .withContext('a second Ctrl+Z, with no delete waiting, left to the browser')
        .toBeFalse();
    },
    SPEC_TIMEOUT
  );

  /** The name of the long row: a URL whose longest unbroken piece no line of a 320px window's notice holds. */
  const LONG_URL = 'https://example.com/billing/invoices/2026-11/receipt-000184.pdf';

  /** An element as a failure names it: its tag and its classes. */
  const nameOf = (node: Element | null): string =>
    node ? `${node.tagName.toLowerCase()}${[...node.classList].map(each => `.${each}`).join('')}` : 'nothing';

  it(
    "keeps the notice for a deleted row named by a long URL, and its Undo, inside a 320px window on a phone's page, where a tap where Undo stands brings the row back",
    async () => {
      const { firestore, uid } = await bringOnline('delete-undo-long-notice', [
        { provide: MediaMatcher, useValue: new FakeMediaMatcher(new BehaviorSubject<number>(320)) }
      ]);
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));
      const groceries = await addCategory(firestore, uid, 'Groceries', 'expense', 0);
      const [newerId, ownId] = await seedRows(firestore, uid, [
        { type: 'expense', categoryId: groceries, minutesAgo: 1, description: 'Blue Bottle Coffee' },
        { type: 'expense', categoryId: groceries, minutesAgo: 2, description: LONG_URL }
      ]);
      const rowPath = `users/${uid}/transactions/${ownId}`;

      const routed = await RouterTestingHarness.create();
      harness = routed;
      await routed.navigateByUrl('/transactions?showAll=true');
      const rows = (): string => `rows ${JSON.stringify(rowIds())}`;
      await waitFor(
        'the two rows, newest first',
        () => rowIds().join() === [newerId, ownId].join() && !!menuButton(ownId),
        rows,
        15000
      );
      expect(document.body.classList.contains('bottom-nav-shown'))
        .withContext("the shell, with a phone's bar under the page")
        .toBeTrue();

      await deleteByKeyboard(ownId, ['Cancel', 'Delete']);
      await waitFor('the row gone, and its Undo offered', () => !rowIds().includes(ownId) && !!undoButton(), rows);
      const undo = undoButton()!;
      const container = undo.closest<HTMLElement>('.mat-mdc-snack-bar-container')!;
      const pane = container.closest<HTMLElement>('.cdk-overlay-pane');
      const wrapper = container.closest<HTMLElement>('.cdk-global-overlay-wrapper');
      const label = container.querySelector<HTMLElement>('.mdc-snackbar__label');
      if (!pane || !wrapper || !label) throw new Error("The notice has no pane, no overlay wrapper or no label");
      expect(label.textContent)
        .withContext("the notice's words, which name the row by its URL")
        .toContain(LONG_URL);
      expect(pane.classList.contains('mat-mdc-snack-bar-handset'))
        .withContext("the notice's pane, which Material marks as a handset's at a phone's width")
        .toBeTrue();

      wrapper.style.width = '320px';
      wrapper.style.overflow = 'hidden';
      pinToggleFace(wrapper);
      routed.detectChanges();

      const edge = wrapper.getBoundingClientRect();
      const box = container.getBoundingClientRect();
      const action = undo.getBoundingClientRect();
      expect(edge.width).withContext("the window's width, as the wrapper holds it").toBe(320);
      expect(textLines(label)).withContext("the lines the notice's words take").toBeGreaterThan(1);
      expect(box.left).withContext("the notice's left edge, inside the window's").toBeGreaterThanOrEqual(edge.left);
      expect(box.right).withContext("the notice's right edge, inside the window's").toBeLessThanOrEqual(edge.right);
      expect(action.left).withContext("Undo's left edge, inside the notice's").toBeGreaterThanOrEqual(box.left);
      expect(action.right).withContext("Undo's right edge, inside the window's").toBeLessThanOrEqual(edge.right);
      expect(action.width).withContext("Undo's width, px").toBeGreaterThan(0);

      const landsOn = document.elementFromPoint(action.left + action.width / 2, action.top + action.height / 2);
      expect(!!landsOn && undo.contains(landsOn))
        .withContext(`a tap at the centre of Undo, which lands on ${nameOf(landsOn)}`)
        .toBeTrue();
      expect(await getDocumentAsOwner(rowPath)).withContext('the row, still stored while Undo is offered').not.toBeNull();
      (landsOn as HTMLElement | null)?.click();

      await waitFor('the row back', () => rowIds().join() === [newerId, ownId].join(), rows);
      await TestBed.inject(NgZone).run(() => pendingDelete!.flush());
      await waitFor('the notice, taken down by Undo', () => !undoButton());
      expect(await getDocumentAsOwner(rowPath))
        .withContext('the row in the emulator, after the tap on Undo and a flush')
        .not.toBeNull();
    },
    SPEC_TIMEOUT
  );

  describe('a delete finished at a later start', () => {
    /**
     * A port Chrome refuses to open (10080 is on its restricted list), so a Firestore pointed at it
     * reaches no server, whatever else runs on the machine.
     */
    const UNREACHABLE_PORT = 10080;

    /** Rates that stand still at 1:1 and read each row's own snapshot, as the receipts and goal-link suites stub them. */
    const STILL_RATES = {
      ensureRatesLoaded: async () => undefined,
      getExchangeRate: () => 1,
      amountInBase: (row: Transaction) => row.amountInBaseCurrency ?? row.amount,
      convert: (amount: number) => amount
    };

    /** A client of the case's own against the emulators: its app, its SDK session and its two stores. */
    interface Client {
      readonly app: FirebaseApp;
      readonly auth: Auth;
      readonly firestore: Firestore;
      readonly storage: Storage;
    }

    /** The notices a page opens, as the case reads them: each Undo notice a FakeNotice, and each error's and each neutral one's message. */
    class Notices {
      readonly undo: FakeNotice[] = [];
      readonly errors: string[] = [];
      readonly infos: string[] = [];

      withAction(message: string, action: string): FakeNotice {
        const notice = new FakeNotice(message, action);
        this.undo.push(notice);
        return notice;
      }

      error(message: string): void {
        this.errors.push(message);
      }

      info(message: string): void {
        this.infos.push(message);
      }
    }

    const injectors = new Set<EnvironmentInjector>();
    const apps = new Set<FirebaseApp>();
    const disks: Firestore[] = [];
    const accounts = new Set<string>();

    /**
     * Brings up a client named `name`, signed in as `uid` through an emulator token. On 'disk' its
     * Firestore keeps a persistent cache under the app's name, one tab's and taken over at once, which
     * a later client of the same name opens again, the writes queued in it included, as the app's own
     * cache is opened again by its next page. On 'offline' it keeps that cache too and has no server:
     * its Firestore points at UNREACHABLE_PORT with its network off before its first read, so it
     * answers reads from the cache and queues every write, as a device with no connection does.
     */
    async function connect(name: string, uid: string, cache: 'memory' | 'disk' | 'offline' = 'memory'): Promise<Client> {
      const app = initializeApp(
        {
          apiKey: 'fake-api-key',
          projectId: 'demo-home-account',
          storageBucket: 'demo-home-account.appspot.com'
        },
        name
      );
      apps.add(app);
      accounts.add(uid);
      const auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      const firestore =
        cache === 'memory'
          ? getFirestore(app)
          : initializeFirestore(app, {
              localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({ forceOwnership: true }) })
            });
      connectFirestoreEmulator(firestore, '127.0.0.1', cache === 'offline' ? UNREACHABLE_PORT : 8080);
      if (cache !== 'memory') disks.push(firestore);
      if (cache === 'offline') await disableNetwork(firestore);
      const storage = getStorage(app);
      connectStorageEmulator(storage, '127.0.0.1', 9199);
      await signInWithCustomToken(auth, emulatorCustomToken(uid));
      return { app, auth, firestore, storage };
    }

    /**
     * A fresh injector over `client`, as a page or a start of the app has its own: the services a
     * delete and its finish reach, each made anew over the client's stores, with `account` as the
     * session they read, rates standing still and copy that echoes its keys.
     */
    function injectorOver(client: Client, account: Provider[], notices = new Notices()): EnvironmentInjector {
      const injector = createEnvironmentInjector(
        [
          PendingDeleteResume,
          PendingDeleteService,
          UndoWindowService,
          TransactionService,
          FirestoreService,
          ClientGoneService,
          StorageService,
          BudgetService,
          ReceiptQuotaService,
          { provide: Firestore, useValue: client.firestore },
          { provide: Storage, useValue: client.storage },
          { provide: Auth, useValue: client.auth },
          { provide: CurrencyService, useValue: STILL_RATES },
          {
            provide: TranslationService,
            useValue: { ...createTranslationStub(), syncFromDatabase: () => undefined, detectedBrowserLocale: 'en' }
          },
          { provide: NotificationService, useValue: notices },
          ...account
        ],
        TestBed.inject(EnvironmentInjector)
      );
      injectors.add(injector);
      return injector;
    }

    function signedInAs(uid: string): MockAuthService {
      const account = new MockAuthService();
      account.setMockUser(createMockUser(uid));
      return account;
    }

    /** The account's next signed-in start on this device: a fresh injector over `client`, signed in as `uid` and online. */
    function startOn(client: Client, uid: string): EnvironmentInjector {
      return injectorOver(client, [
        { provide: AuthService, useValue: signedInAs(uid) },
        { provide: PwaService, useValue: { isOnline: signal(true) } }
      ]);
    }

    /**
     * Ends `page` and its client as a tab closed, or an app swiped away, inside the Undo window ends
     * them, as far as Karma can play it: Karma can neither close a tab nor reload one. The page's
     * injector is destroyed, which lets its row locks go as the browser lets a closed page's go, and
     * its client is deleted, so nothing of the page is left to finish the delete; what it wrote to the
     * device stays. Resolves once the browser reports `lock` neither held nor asked for.
     */
    async function kill(page: EnvironmentInjector, app: FirebaseApp, lock: string): Promise<void> {
      injectors.delete(page);
      page.destroy();
      await waitFor(`the lock ${lock}, let go with the page`, async () => !(await lockAsked(lock)));
      apps.delete(app);
      if (caseApp === app) caseApp = undefined;
      await deleteApp(app);
    }

    async function lockHeld(name: string): Promise<boolean> {
      return ((await navigator.locks.query()).held ?? []).some(lock => lock.name === name);
    }

    async function lockAsked(name: string): Promise<boolean> {
      const { held = [], pending = [] } = await navigator.locks.query();
      return [...held, ...pending].some(lock => lock.name === name);
    }

    /** The account's kept deletes as the device holds them, parsed from its key, or null for none. */
    function keptOnDevice(uid: string): unknown {
      const text = localStorage.getItem(keptDeletesKey(uid));
      return text === null ? null : JSON.parse(text);
    }

    /** A number field of the document at `path`, read as owner past the rules; null when it has none. */
    async function storedNumber(path: string, field: string): Promise<number | null> {
      const value = (await getDocumentAsOwner(path))?.[field];
      return value ? Number(value['doubleValue'] ?? value['integerValue']) : null;
    }

    /** What reading a receipt slot's object answers: 'stored', or the Storage error's code. */
    async function receiptObject(receipts: StorageService, uid: string, id: string, slot: number): Promise<string> {
      try {
        await receipts.downloadReceipt(uid, id, slot);
        return 'stored';
      } catch (error) {
        return (error as { code?: string }).code ?? String(error);
      }
    }

    /**
     * Seeds, through `page`'s own services, an expense category with a monthly budget, a 12.50 row in
     * it holding `images` receipt images and a 4.00 row beside it; the budget has counted both. Hands
     * back the first row's id, its category and the budget's path.
     */
    async function seedBudgetedRow(
      page: EnvironmentInjector,
      client: Client,
      uid: string,
      images: number
    ): Promise<{ rowId: string; categoryId: string; budgetPath: string }> {
      const categoryId = await addCategory(client.firestore, uid, 'Groceries', 'expense', 0);
      const budgetId = await page.get(BudgetService).createBudget({
        categoryId,
        name: 'Groceries',
        amount: 100,
        currency: 'USD',
        period: 'monthly'
      });
      const expense = (amount: number, description: string, receiptFiles: File[]) => ({
        type: 'expense' as const,
        amount,
        currency: 'USD',
        categoryId,
        description,
        date: new Date(),
        ...(receiptFiles.length > 0 ? { receiptFiles } : {})
      });
      const receipts = Array.from(
        { length: images },
        (_, slot) => new File([new Uint8Array([0xff, 0xd8, 0x50 + slot, 0xd9])], `receipt-${slot}.jpg`, { type: 'image/jpeg' })
      );
      const transactions = page.get(TransactionService);
      const rowId = await transactions.addTransaction(expense(12.5, 'Corner Bakery', receipts));
      await transactions.addTransaction(expense(4, 'Blue Bottle Coffee', []));
      return { rowId, categoryId, budgetPath: `users/${uid}/budgets/${budgetId}` };
    }

    /**
     * Deletes, on the real transactions page, the 12.50 expense of a seeded budget, with that page's
     * budget service refusing the recalculation the delete's commit is followed by, and lets the Undo
     * window run out by itself. Resolves once the row has gone from the server and from the page, with
     * nothing said to the reader and the delete kept on the device as one whose commit landed. Hands
     * back what a finish on a start of its own needs, `start` among it, and the row as it was stored.
     */
    async function landWithItsBudgetOwed(name: string): Promise<{
      uid: string;
      firestore: Firestore;
      rowPath: string;
      budgetPath: string;
      row: DocumentData;
      start: () => EnvironmentInjector;
    }> {
      const { firestore, uid } = await bringOnline(name);
      const client: Client = { app: caseApp!, auth: TestBed.inject(Auth), firestore, storage: TestBed.inject(Storage) };
      const seeder = injectorOver(client, [{ provide: AuthService, useValue: signedInAs(uid) }]);
      const { rowId, categoryId, budgetPath } = await seedBudgetedRow(seeder, client, uid, 0);
      const rowPath = `users/${uid}/transactions/${rowId}`;
      expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, counting both rows').toBe(16.5);
      const row = (await getDoc(doc(firestore, rowPath))).data();
      if (!row) throw new Error('The seeded row did not read back');

      const recalculation = spyOn(TestBed.inject(BudgetService), 'recalculateBudgetsForCategory').and.rejectWith(
        new Error('The budget could not be recalculated')
      );
      const errorNotice = spyOn(TestBed.inject(NotificationService), 'error').and.callThrough();
      spyOn(console, 'warn');
      const routed = await RouterTestingHarness.create();
      harness = routed;
      await routed.navigateByUrl('/transactions?showAll=true');
      const shown = (): string => `rows ${JSON.stringify(rowIds())}, kept ${JSON.stringify(keptOnDevice(uid))}`;
      await waitFor('the two rows', () => rowIds().length === 2 && !!menuButton(rowId), shown, 15000);

      await deleteByKeyboard(rowId);
      await waitFor('the row gone, and its Undo offered', () => !rowIds().includes(rowId) && !!undoButton(), shown);
      const kept = { id: rowId, slots: [], type: 'expense', categoryId };
      expect(keptOnDevice(uid)).withContext('the delete, kept while Undo is offered').toEqual([kept]);
      const windowMs = effectiveUndoWindowMs(TestBed.inject(AuthService).currentUser()?.preferences);
      await waitFor(
        'the delete, settled once its window has run out',
        () => !pendingDelete!.holds(rowId),
        shown,
        windowMs + 5000
      );
      await waitFor(
        "the hidden row let go, once the page's rows no longer hold it",
        () => pageHidden(routed)().size === 0,
        shown
      );

      expect(recalculation).withContext("the recalculation the page's budget service refused").toHaveBeenCalledOnceWith(categoryId);
      expect(await getDocumentAsOwner(rowPath)).withContext('the row on the server').toBeNull();
      expect(rowIds()).withContext('the rows the page draws').not.toContain(rowId);
      expect(errorNotice).withContext('the error notices').not.toHaveBeenCalled();
      expect(document.querySelector('.mat-mdc-snack-bar-container')).withContext('a notice on the page').toBeNull();
      expect(keptOnDevice(uid)).withContext('the delete on the device, marked landed').toEqual([{ ...kept, landed: true }]);
      expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, still counting the row').toBe(16.5);
      return { uid, firestore, rowPath, budgetPath, row, start: () => startOn(client, uid) };
    }

    afterEach(async () => {
      for (const injector of injectors) injector.destroy();
      injectors.clear();
      for (const app of apps) await deleteApp(app).catch(() => undefined);
      apps.clear();
      for (const firestore of disks.splice(0)) await clearIndexedDbPersistence(firestore).catch(() => undefined);
      for (const uid of accounts) localStorage.removeItem(keptDeletesKey(uid));
      accounts.clear();
      await new Promise(resolve => setTimeout(resolve));
    }, 20000);

    describe('one its page did not live to settle', () => {
      it(
        'makes, at the next start, a delete a killed page kept',
        async () => {
          const { firestore, uid } = await bringOnline('kept-delete-killed-page');
          accounts.add(uid);
          const groceries = await addCategory(firestore, uid, 'Groceries', 'expense', 0);
          const [rowId] = await seedRows(firestore, uid, [
            { type: 'expense', categoryId: groceries, minutesAgo: 1, description: 'Corner Bakery' }
          ]);
          const now = Timestamp.now();
          await setDoc(doc(firestore, `users/${uid}`), {
            email: 'test@example.com',
            displayName: 'Test User',
            createdAt: now,
            lastLoginAt: now,
            preferences: { baseCurrency: 'USD', language: 'en' }
          });
          const householdId = await TestBed.inject(HouseholdService).create('Home');
          await TestBed.inject(LedgerShareService).share([rowId], householdId);
          const rowPath = `users/${uid}/transactions/${rowId}`;
          const copyPath = ledgerCopyPath(householdId, uid, rowId);
          await waitFor("the row's household copy", async () => (await getDocumentAsOwner(copyPath)) !== null);
          const row = await TestBed.inject(FirestoreService).getDocument<Transaction>(rowPath);
          if (!row) throw new Error('The seeded row did not read back');
          const kept = [{ id: rowId, slots: [], type: 'expense', categoryId: groceries }];

          const notices = new Notices();
          const page = createEnvironmentInjector(
            [PendingDeleteService, { provide: NotificationService, useValue: notices }],
            TestBed.inject(EnvironmentInjector)
          );
          injectors.add(page);
          void page.get(PendingDeleteService).defer(row);
          notices.undo[0].hold(true);
          const lock = pendingDeleteLockName(uid, rowId);
          expect(keptOnDevice(uid)).withContext("the delete, kept under its account's key once confirmed").toEqual(kept);
          await waitFor("the row's lock, held by the page that confirmed its delete", () => lockHeld(lock));

          await kill(page, caseApp!, lock);
          expect(keptOnDevice(uid)).withContext('the kept delete, still on the device once its page is gone').toEqual(kept);
          expect(await getDocumentAsOwner(rowPath)).withContext('the row, which its page did not live to delete').not.toBeNull();
          expect(await getDocumentAsOwner(copyPath)).withContext('its household copy, still stored').not.toBeNull();

          const next = startOn(await connect(`kept-delete-next-start-${Date.now()}`, uid), uid);
          armPendingDeleteResume(pendingDeleteResumeHooks(next), next);
          TestBed.tick();
          await waitFor(
            "the kept delete, finished by the start's own arming once the browser is idle",
            () => keptOnDevice(uid) === null,
            () => JSON.stringify(keptOnDevice(uid)),
            15000
          );

          expect(await getDocumentAsOwner(rowPath)).withContext('the row, once the next start has finished its delete').toBeNull();
          expect(await getDocumentAsOwner(copyPath)).withContext('its household copy, gone in the same commit').toBeNull();
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once made').toBeNull();
        },
        SPEC_TIMEOUT
      );

      it(
        'sweeps the receipts and recalculates the budget of a kept delete whose commit landed',
        async () => {
          TestBed.configureTestingModule({ teardown: { destroyAfterEach: false } });
          const stamp = Date.now();
          const uid = `kept-landed-${stamp}`;
          const client = await connect(`kept-landed-${stamp}`, uid);
          const seeder = injectorOver(client, [{ provide: AuthService, useValue: signedInAs(uid) }]);
          const { rowId, categoryId, budgetPath } = await seedBudgetedRow(seeder, client, uid, 2);
          const rowPath = `users/${uid}/transactions/${rowId}`;
          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, counting both rows').toBe(16.5);
          const row = await seeder.get(FirestoreService).getDocument<Transaction>(rowPath);
          if (!row) throw new Error('The seeded row did not read back');

          const page = injectorOver(client, [
            { provide: AuthService, useValue: signedInAs(uid) },
            { provide: StorageService, useValue: { deleteReceiptSlots: () => new Promise<void>(() => undefined) } }
          ]);
          const deletes = page.get(PendingDeleteService);
          void deletes.defer(row);
          const kept = [{ id: rowId, slots: [0, 1], type: 'expense', categoryId }];
          expect(keptOnDevice(uid)).withContext('the delete, kept with the slots that hold its receipts').toEqual(kept);
          void deletes.flush();
          await waitFor(
            "the row, deleted on the server by its page's own flush, whose chain stops at the receipt sweep",
            async () => (await getDocumentAsOwner(rowPath)) === null
          );
          const uploaded = seeder.get(StorageService);
          expect(await receiptObject(uploaded, uid, rowId, 0)).withContext('its first receipt, which its page did not live to sweep').toBe('stored');
          expect(await receiptObject(uploaded, uid, rowId, 1)).withContext('its second receipt').toBe('stored');
          injectors.delete(seeder);
          seeder.destroy();

          await kill(page, client.app, pendingDeleteLockName(uid, rowId));
          expect(keptOnDevice(uid)).withContext('the kept delete, still on the device once its page is gone').toEqual(kept);
          expect(await storedNumber(budgetPath, 'spent'))
            .withContext('the budget, still counting the row its commit took')
            .toBe(16.5);

          const next = startOn(await connect(`kept-landed-next-${stamp}`, uid), uid);
          const quota = next.get(ReceiptQuotaService);
          await quota.refreshCount();
          expect(quota.imageCount()).withContext('the receipt count the next start holds before the finish').toBe(0);
          await next.get(PendingDeleteResume).finishKeptDeletes(uid);

          const receipts = next.get(StorageService);
          expect(await receiptObject(receipts, uid, rowId, 0)).withContext('its first receipt, swept').toBe('storage/object-not-found');
          expect(await receiptObject(receipts, uid, rowId, 1)).withContext('its second receipt, swept').toBe('storage/object-not-found');
          expect(quota.imageCount()).withContext('the cached receipt count, dropped').toBeNull();
          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, recalculated from the row left').toBe(4);
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once finished').toBeNull();
        },
        SPEC_TIMEOUT
      );

      it(
        'finishes at the next sign-in a delete queued offline at sign-out',
        async () => {
          TestBed.configureTestingModule({ teardown: { destroyAfterEach: false } });
          const stamp = Date.now();
          const uid = `kept-offline-${stamp}`;
          const name = `kept-offline-${stamp}`;
          const online = await connect(name, uid, 'disk');
          const seeder = injectorOver(online, [{ provide: AuthService, useValue: signedInAs(uid) }]);
          const { rowId, categoryId, budgetPath } = await seedBudgetedRow(seeder, online, uid, 1);
          const rowPath = `users/${uid}/transactions/${rowId}`;
          expect(await seeder.get(FirestoreService).getDocument<Transaction>(rowPath))
            .withContext('the row, read online so the disk cache holds it')
            .not.toBeNull();
          injectors.delete(seeder);
          seeder.destroy();
          apps.delete(online.app);
          await deleteApp(online.app);

          await expectAsync(fetch(`http://127.0.0.1:${UNREACHABLE_PORT}/`, { mode: 'no-cors' }))
            .withContext('the port the offline client is pointed at, which the browser will not open')
            .toBeRejected();
          const offline = await connect(name, uid, 'offline');
          const account = signedInAs(uid);
          const page = injectorOver(offline, [{ provide: AuthService, useValue: account }]);
          const row = await page.get(FirestoreService).getDocument<Transaction>(rowPath);
          if (!row) throw new Error('The row did not read back from the disk cache with no connection');
          const deletes = page.get(PendingDeleteService);
          const outcome = deletes.defer(row);
          await deletes.flushBeforeSignOut();
          expect((await getDocFromCache(doc(offline.firestore, rowPath))).exists())
            .withContext('the row on the device, its delete queued there')
            .toBeFalse();
          expect(await Promise.race([outcome, Promise.resolve('still running')]))
            .withContext('the delete, still waiting on the server when the sign-out goes ahead')
            .toBe('still running');
          await signOut(offline.auth);
          await account.signOut();

          await kill(page, offline.app, pendingDeleteLockName(uid, rowId));
          expect(keptOnDevice(uid))
            .withContext('the kept delete, still on the device once its page is gone')
            .toEqual([{ id: rowId, slots: [0], type: 'expense', categoryId }]);
          expect(await getDocumentAsOwner(rowPath)).withContext('the row on the server, its delete never sent').not.toBeNull();
          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, still counting the row').toBe(16.5);

          const next = startOn(await connect(name, uid, 'disk'), uid);
          await next.get(PendingDeleteResume).finishKeptDeletes(uid);
          await waitFor(
            'the delete queued at sign-out, sent once the account signed in again',
            async () => (await getDocumentAsOwner(rowPath)) === null
          );
          expect(await receiptObject(next.get(StorageService), uid, rowId, 0))
            .withContext('its receipt, swept')
            .toBe('storage/object-not-found');
          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, recalculated from the row left').toBe(4);
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once finished').toBeNull();
        },
        SPEC_TIMEOUT
      );

      it(
        'keeps a delete its shut-down client refuses, says it finishes after a reload, and makes it at the next start (#675)',
        async () => {
          TestBed.configureTestingModule({ teardown: { destroyAfterEach: false } });
          const stamp = Date.now();
          const uid = `kept-gone-${stamp}`;
          const client = await connect(`kept-gone-${stamp}`, uid);
          const notices = new Notices();
          const page = injectorOver(
            client,
            [
              { provide: AuthService, useValue: signedInAs(uid) },
              { provide: PwaService, useValue: { isOnline: signal(true) } },
              { provide: PAGE_RELOAD, useValue: () => undefined }
            ],
            notices
          );
          const groceries = await addCategory(client.firestore, uid, 'Groceries', 'expense', 0);
          const [rowId] = await seedRows(client.firestore, uid, [
            { type: 'expense', categoryId: groceries, minutesAgo: 1, description: 'Corner Bakery' }
          ]);
          const rowPath = `users/${uid}/transactions/${rowId}`;
          const reads = page.get(FirestoreService);
          const row = await reads.getDocument<Transaction>(rowPath);
          if (!row) throw new Error('The seeded row did not read back');
          const deletes = page.get(PendingDeleteService);
          const outcome = deletes.defer(row);
          const lock = pendingDeleteLockName(uid, rowId);
          await waitFor("the row's lock, held by the page that confirmed its delete", () => lockHeld(lock));

          reads.subscribeToDocument(rowPath).subscribe({ error: () => undefined });
          await terminate(client.firestore);
          await waitFor('the shutdown, learned from the listener it ended', () => reads.clientGone());
          await deletes.flush();

          expect(await outcome).withContext('the delete, refused by the client').toBe('kept');
          await waitFor('the notice', () => notices.infos.length > 0);
          expect(notices.infos).withContext('the neutral notices').toEqual(['transactions.deleteKeptReload:{"description":"Corner Bakery"}']);
          expect(notices.errors).withContext('the error notices').toEqual([]);
          expect(await getDocumentAsOwner(rowPath)).withContext('the row, still on the server').not.toBeNull();
          expect(keptOnDevice(uid))
            .withContext('the kept delete, left for the next start')
            .toEqual([{ id: rowId, slots: [], type: 'expense', categoryId: groceries }]);

          await kill(page, client.app, lock);
          const next = startOn(await connect(`kept-gone-next-${stamp}`, uid), uid);
          await next.get(PendingDeleteResume).finishKeptDeletes(uid);

          expect(await getDocumentAsOwner(rowPath)).withContext('the row, deleted at the next start').toBeNull();
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once made').toBeNull();
        },
        SPEC_TIMEOUT
      );

      it(
        'keeps a waiting delete through a sign-out the page did not start, sends nothing, and makes it at the next sign-in',
        async () => {
          TestBed.configureTestingModule({ teardown: { destroyAfterEach: false } });
          const stamp = Date.now();
          const uid = `kept-foreign-${stamp}`;
          const client = await connect(`kept-foreign-${stamp}`, uid);
          const reload = jasmine.createSpy('reload');
          const notices = new Notices();
          const page = injectorOver(
            client,
            [
              AuthService,
              { provide: ThemeService, useValue: { init: () => undefined } },
              { provide: AccessibilityService, useValue: { init: () => undefined } },
              { provide: SecurityLogService, useValue: { record: async () => undefined } },
              { provide: PwaService, useValue: { isOnline: signal(false) } },
              { provide: PAGE_RELOAD, useValue: reload }
            ],
            notices
          );
          const account = page.get(AuthService);
          await waitFor("the page's account, its profile loaded", () => account.userId() === uid);
          const groceries = await addCategory(client.firestore, uid, 'Groceries', 'expense', 0);
          const [rowId] = await seedRows(client.firestore, uid, [
            { type: 'expense', categoryId: groceries, minutesAgo: 1, description: 'Corner Bakery' }
          ]);
          const rowPath = `users/${uid}/transactions/${rowId}`;
          const row = await page.get(FirestoreService).getDocument<Transaction>(rowPath);
          if (!row) throw new Error('The seeded row did not read back');
          const deletes = page.get(PendingDeleteService);
          const outcome = deletes.defer(row);
          const lock = pendingDeleteLockName(uid, rowId);
          await waitFor("the row's lock, held by the page that confirmed its delete", () => lockHeld(lock));

          await signOut(client.auth);
          expect(reload).withContext('the reload a page asks for on a sign-out it did not start').toHaveBeenCalledTimes(1);
          expect(account.userId()).withContext("the page's account, left as it was until the reload").toBe(uid);
          expect(account.stillSignedInAs(uid)).withContext("the SDK's session, gone from that account").toBeFalse();

          await deletes.flush();
          expect(await outcome).withContext("the waiting delete, ended by the flush of a page going away").toBe('signed-out');
          expect(notices.errors).withContext('the error notices').toEqual([]);
          expect(await getDocumentAsOwner(rowPath))
            .withContext('the row, never sent for under the session that replaced its account')
            .not.toBeNull();
          expect(keptOnDevice(uid))
            .withContext("the kept delete, left for the account's next sign-in")
            .toEqual([{ id: rowId, slots: [], type: 'expense', categoryId: groceries }]);
          await waitFor("the row's lock, let go once its delete settled", async () => !(await lockAsked(lock)));

          await kill(page, client.app, lock);
          const next = startOn(await connect(`kept-foreign-next-${stamp}`, uid), uid);
          await next.get(PendingDeleteResume).finishKeptDeletes(uid);

          expect(await getDocumentAsOwner(rowPath)).withContext('the row, deleted at the next sign-in').toBeNull();
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once made').toBeNull();
        },
        SPEC_TIMEOUT
      );

      it(
        'leaves a row restored under the id of a kept delete stored, once a start that found the row gone could not recalculate its budget',
        async () => {
          const stamp = Date.now();
          const uid = `kept-gone-restored-${stamp}`;
          const client = await connect(`kept-gone-restored-${stamp}`, uid);
          const seeder = injectorOver(client, [{ provide: AuthService, useValue: signedInAs(uid) }]);
          const { rowId, categoryId, budgetPath } = await seedBudgetedRow(seeder, client, uid, 0);
          const rowRef = doc(client.firestore, `users/${uid}/transactions/${rowId}`);
          const row = (await getDoc(rowRef)).data();
          if (!row) throw new Error('The seeded row did not read back');
          const kept = { id: rowId, slots: [], type: 'expense', categoryId };
          localStorage.setItem(keptDeletesKey(uid), JSON.stringify([kept]));
          await deleteDoc(rowRef);
          expect(await getDocumentAsOwner(rowRef.path)).withContext('the row, gone from the server').toBeNull();
          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, still counting the row').toBe(16.5);

          const start = startOn(client, uid);
          spyOn(start.get(BudgetService), 'recalculateBudgetsForCategory').and.rejectWith(
            new Error('The budget could not be recalculated')
          );
          spyOn(console, 'warn');
          await start.get(PendingDeleteResume).finishKeptDeletes(uid);
          expect(keptOnDevice(uid)).withContext('the delete on the device, marked landed').toEqual([{ ...kept, landed: true }]);

          await setDoc(rowRef, { ...row, amount: 20, amountInBaseCurrency: 20 });
          await startOn(client, uid).get(PendingDeleteResume).finishKeptDeletes(uid);

          expect(await storedNumber(rowRef.path, 'amount')).withContext('the row written back, still stored').toBe(20);
          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, counting the row written back').toBe(24);
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once its budget is right').toBeNull();
        },
        SPEC_TIMEOUT
      );
    });

    describe('one whose commit landed with its budget still owed, on a page that did settle it', () => {
      it(
        "says nothing of a delete whose budget could not be recalculated after its commit, and takes the row out of the budget at the next start",
        async () => {
          const { uid, rowPath, budgetPath, start } = await landWithItsBudgetOwed('delete-landed-owed');

          await start().get(PendingDeleteResume).finishKeptDeletes(uid);

          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, recalculated from the row left').toBe(4);
          expect(await getDocumentAsOwner(rowPath)).withContext('the row, still gone').toBeNull();
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once its budget is right').toBeNull();
        },
        SPEC_TIMEOUT
      );

      it(
        "finishes a landed delete from a second client of the account, another tab's on this device, which shares nothing of the page's but the record (#693)",
        async () => {
          const { uid, rowPath, budgetPath } = await landWithItsBudgetOwed('delete-landed-second-client');
          const second = await connect(`delete-landed-second-client-tab-${Date.now()}`, uid);
          expect(second.app).withContext("the second client's app, not the page's").not.toBe(caseApp!);
          expect(second.firestore).withContext("the second client's Firestore, not the page's").not.toBe(TestBed.inject(Firestore));
          const tab = startOn(second, uid);
          const sweep = spyOn(tab.get(StorageService), 'deleteReceiptSlots').and.callThrough();

          await tab.get(PendingDeleteResume).finishKeptDeletes(uid);

          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, recalculated by the second client from the row left').toBe(4);
          expect(await getDocumentAsOwner(rowPath)).withContext('the row, still gone').toBeNull();
          expect(sweep).withContext('receipt slots swept for a delete that had landed').not.toHaveBeenCalled();
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once its budget is right').toBeNull();
        },
        SPEC_TIMEOUT
      );

      it(
        'leaves a row restored under the id of a landed delete stored, and counts it in the budget at the next start',
        async () => {
          const { uid, firestore, rowPath, budgetPath, row, start } = await landWithItsBudgetOwed('delete-landed-restored');
          await setDoc(doc(firestore, rowPath), { ...row, amount: 20, amountInBaseCurrency: 20 });
          expect(await storedNumber(rowPath, 'amount')).withContext('the row a backup wrote back, on the server').toBe(20);

          await start().get(PendingDeleteResume).finishKeptDeletes(uid);

          expect(await storedNumber(rowPath, 'amount')).withContext('the row written back, still stored').toBe(20);
          expect(await storedNumber(budgetPath, 'spent')).withContext('the budget, counting the row written back').toBe(24);
          expect(keptOnDevice(uid)).withContext('the kept delete, forgotten once its budget is right').toBeNull();
        },
        SPEC_TIMEOUT
      );
    });
  });
});
