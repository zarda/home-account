import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, EMPTY } from 'rxjs';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { ImportHistoryComponent } from './import-history.component';
import { AuthService } from '../../../../core/services/auth.service';
import { FirestoreService } from '../../../../core/services/firestore.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { ImportHistory } from '../../../../models';
import { silenceFirebaseWarnings } from '../../../../core/services/testing/silence-firebase-warnings';
import { headingOutline, provideNoMotion } from '../../../../core/services/testing';
import { keepTheStorageWhereFound } from '../../../../core/services/testing/page-storage';

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();

describe('ImportHistoryComponent transaction shortcut (emulator smoke test)', () => {
  keepTheStorageWhereFound();

  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let fixture: ComponentFixture<ImportHistoryComponent>;
  let router: jasmine.SpyObj<Router>;
  let translation: jasmine.SpyObj<TranslationService>;

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `import-history-shortcut-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    const legacy: Omit<ImportHistory, 'id'> = {
      userId: uid,
      importedAt: Timestamp.fromDate(new Date(2026, 4, 3, 9, 5)),
      source: 'csv',
      fileType: 'generic_csv',
      fileName: 'smoke-legacy-statement.csv',
      fileSize: 2048,
      transactionCount: 4,
      successCount: 4,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 200,
      duplicatesSkipped: 0,
      status: 'completed'
    };
    const single: Omit<ImportHistory, 'id'> = {
      userId: uid,
      importedAt: Timestamp.now(),
      source: 'image',
      fileType: 'receipt_image',
      fileName: 'smoke-single-receipt.jpg',
      fileSize: 51200,
      transactionCount: 1,
      successCount: 1,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 12.5,
      duplicatesSkipped: 0,
      status: 'completed',
      transactionIds: ['smoke-shortcut-single']
    };
    const batch: Omit<ImportHistory, 'id'> = {
      userId: uid,
      importedAt: Timestamp.now(),
      source: 'image',
      fileType: 'receipt_image',
      fileName: 'smoke-batch-receipts.jpg',
      fileSize: 153600,
      transactionCount: 3,
      successCount: 3,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 45,
      duplicatesSkipped: 0,
      status: 'completed',
      transactionIds: ['smoke-shortcut-a', 'smoke-shortcut-b', 'smoke-shortcut-c']
    };
    const bareTotals: Omit<ImportHistory, 'id' | 'totalIncome' | 'totalExpenses'> = {
      userId: uid,
      importedAt: Timestamp.now(),
      source: 'csv',
      fileType: 'generic_csv',
      fileName: 'smoke-bare-totals.csv',
      fileSize: 1024,
      transactionCount: 2,
      successCount: 2,
      skippedCount: 0,
      errorCount: 0,
      duplicatesSkipped: 0,
      status: 'completed'
    };
    const failedAttempt: Omit<ImportHistory, 'id'> = {
      userId: uid,
      importedAt: Timestamp.now(),
      source: 'image',
      fileType: 'receipt_image',
      fileName: 'smoke-failed-receipt.jpg',
      fileSize: 40960,
      transactionCount: 0,
      successCount: 0,
      skippedCount: 0,
      errorCount: 1,
      totalIncome: 0,
      totalExpenses: 0,
      status: 'failed',
      duplicatesSkipped: 0,
      errors: [{ message: 'Cloud AI is not reachable.' }],
      door: 'wizard',
      errorType: 'network'
    };
    const wholeImportFailed: Omit<ImportHistory, 'id'> = {
      userId: uid,
      importedAt: Timestamp.now(),
      source: 'csv',
      fileType: 'generic_csv',
      fileName: 'smoke-whole-import-failed.csv',
      fileSize: 2048,
      transactionCount: 0,
      successCount: 0,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 0,
      duplicatesSkipped: 0,
      status: 'failed',
      errors: [{ message: 'Missing or insufficient permissions.', code: 'permission-denied' }]
    };

    const photosOff: Omit<ImportHistory, 'id'> = {
      userId: uid,
      importedAt: Timestamp.now(),
      source: 'image',
      fileType: 'receipt_image',
      fileName: 'smoke-photo-counters.jpg',
      fileSize: 81920,
      transactionCount: 4,
      successCount: 4,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 80,
      duplicatesSkipped: 0,
      status: 'completed',
      receiptsSkipped: 1,
      receiptsFailed: 2,
      typesFlagged: 2,
      typesFlipped: 1
    };

    await Promise.all([
      setDoc(doc(firestore, `users/${uid}/imports/smoke-import-legacy`), legacy),
      setDoc(doc(firestore, `users/${uid}/imports/smoke-import-single`), single),
      setDoc(doc(firestore, `users/${uid}/imports/smoke-import-batch`), batch),
      setDoc(doc(firestore, `users/${uid}/imports/smoke-import-bare-totals`), bareTotals),
      setDoc(doc(firestore, `users/${uid}/imports/smoke-import-failed-attempt`), failedAttempt),
      setDoc(doc(firestore, `users/${uid}/imports/smoke-import-whole-import-failed`), wholeImportFailed),
      setDoc(doc(firestore, `users/${uid}/imports/smoke-import-photo-counters`), photosOff)
    ]);
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    router = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    translation = jasmine.createSpyObj('TranslationService', ['t', 'getIntlLocale']);
    translation.t.and.callFake((key: string) => key);
    translation.getIntlLocale.and.returnValue('en-US');

    await TestBed.configureTestingModule({
      imports: [ImportHistoryComponent],
      providers: [
        provideNoMotion(),
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => ({ preferences: { dateFormat: 'DD/MM/YYYY' } }) } },
        { provide: TranslationService, useValue: translation },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: { openDialogs: [], open: () => ({ afterClosed: () => of(true) }) } },
        { provide: Router, useValue: router }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ImportHistoryComponent);
  });

  async function waitFor(condition: () => boolean, what: string): Promise<void> {
    for (let i = 0; i < 150; i++) {
      fixture.detectChanges();
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(`timed out waiting for ${what}`);
  }

  function cardFor(fileName: string): HTMLElement {
    const cards = Array.from(fixture.nativeElement.querySelectorAll('.history-item')) as HTMLElement[];
    const found = cards.find(card => (card.textContent ?? '').includes(fileName));
    if (!found) throw new Error(`no rendered card for ${fileName}`);
    return found;
  }

  /** The figure on the tile of `card` that `label` names, or undefined when the card draws none. */
  function figureOf(card: HTMLElement, label: string): string | undefined {
    return Array.from(card.querySelectorAll('.stat'))
      .find(tile => tile.querySelector('.label')?.textContent?.trim() === label)
      ?.querySelector('.value')?.textContent?.trim();
  }

  it('a legacy record renders no shortcut', async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-legacy-statement.csv');
    expect(card.querySelectorAll('mat-card-actions button').length).toBe(1);
  }, 20000);

  it("a one-transaction record's button navigates with its stored id", async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-single-receipt.jpg');
    const buttons = Array.from(card.querySelectorAll('mat-card-actions button')) as HTMLButtonElement[];
    expect(buttons.length).toBe(2);
    const viewButton = buttons.find(b => b.textContent?.includes('import.viewTransaction'));
    expect(viewButton).withContext('a view-transaction button').toBeTruthy();

    viewButton!.click();

    expect(router.navigate).toHaveBeenCalledWith(
      ['/transactions'],
      { queryParams: { tx: 'smoke-shortcut-single' } }
    );
  }, 20000);

  it("a batch record's menu holds one entry per stored id", async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-batch-receipts.jpg');
    const buttons = Array.from(card.querySelectorAll('mat-card-actions button')) as HTMLButtonElement[];
    expect(buttons.length).toBe(2);
    const trigger = buttons.find(b => b.textContent?.includes('import.viewTransactions'));
    expect(trigger).withContext('a view-transactions menu trigger').toBeTruthy();

    trigger!.click();
    fixture.detectChanges();

    const items = document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-panel button[mat-menu-item]');
    expect(items.length).toBe(3);

    items[2].click();

    expect(router.navigate).toHaveBeenCalledWith(
      ['/transactions'],
      { queryParams: { tx: 'smoke-shortcut-c' } }
    );
  }, 20000);

  it('a record with neither total renders a zero, not NaN', async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-bare-totals.csv');
    const incomeValue = card.querySelector('.stat.income .value');
    const expenseValue = card.querySelector('.stat.expense .value');

    expect(incomeValue?.textContent).toContain('$0.00');
    expect(expenseValue?.textContent).toContain('$0.00');
    expect(card.textContent).not.toContain('NaN');
  }, 20000);

  it("a stored record's row shows its time in the active language's convention", async () => {
    translation.getIntlLocale.and.returnValue('ja-JP');
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const stored = fixture.componentInstance.importHistory()
      .find(item => item.fileName === 'smoke-legacy-statement.csv');
    const importedAt = stored!.importedAt.toDate();
    const timeOptions: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
    const jaTime = new Intl.DateTimeFormat('ja-JP', timeOptions).format(importedAt);
    const enTime = new Intl.DateTimeFormat('en-US', timeOptions).format(importedAt);
    expect(jaTime)
      .withContext('ja-JP\'s 24-hour time against en-US\'s 12-hour one with its marker, which never agree, so the row\'s time below cannot match with the locale ignored')
      .not.toBe(enTime);

    const subtitle = cardFor('smoke-legacy-statement.csv').querySelector('mat-card-subtitle');
    const shown = subtitle?.textContent?.trim() ?? '';
    expect(shown.slice(shown.lastIndexOf(' ') + 1)).toBe(jaTime);
  }, 20000);

  it("a stored failed attempt's error line comes from the catalog, not the English it stored", async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-failed-receipt.jpg');
    const lines = Array.from(card.querySelectorAll('.errors li'))
      .map(li => li.textContent?.trim());
    expect(lines).toEqual(['import.errorCloudUnavailable']);
    expect(card.textContent).not.toContain('Cloud AI is not reachable.');
  }, 20000);

  it("a stored whole-import failure's error line comes from the catalog, not the English it stored", async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-whole-import-failed.csv');
    const lines = Array.from(card.querySelectorAll('.errors li'))
      .map(li => li.textContent?.trim());
    expect(lines).toEqual(['import.wholeFailedConnection']);
    expect(card.textContent).not.toContain('Missing or insufficient permissions.');
    expect(card.querySelector('.failure-class')).toBeNull();
  }, 20000);

  it('a stored whole-import failure shows no figures it never counted', async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-whole-import-failed.csv');
    expect(Array.from(card.querySelectorAll('.errors li')).map(li => li.textContent?.trim()))
      .toEqual(['import.wholeFailedConnection']);
    expect(card.querySelector('.stats-grid')).toBeNull();
    expect(cardFor('smoke-failed-receipt.jpg').querySelector('.stats-grid')).not.toBeNull();
  }, 20000);

  it("a stored record's photo counters render on their own tiles", async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-photo-counters.jpg');
    expect(figureOf(card, 'import.statPhotosSkipped')).withContext('photos not attached').toBe('1');
    expect(figureOf(card, 'import.statPhotosFailed')).withContext('photos not uploaded').toBe('2');
    expect(cardFor('smoke-single-receipt.jpg').querySelector('.stat.photos'))
      .withContext('a record that kept its photos')
      .toBeNull();
  }, 20000);

  it("a stored record's type counts render on their own tiles", async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-photo-counters.jpg');
    expect(figureOf(card, 'import.statTypeFlagged')).withContext('type flagged').toBe('2');
    expect(figureOf(card, 'import.statTypeFlipped')).withContext('type changed').toBe('1');
    expect(cardFor('smoke-single-receipt.jpg').querySelector('.stat.types'))
      .withContext('a record no reader flagged')
      .toBeNull();
  }, 20000);

  it("reads each stored record's file name as an h2 under the page's h1", async () => {
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const outline = headingOutline(fixture.nativeElement);
    expect(outline[0]).withContext("the page's own heading").toBe('h1 import.history');
    expect(outline.slice(1).sort()).toEqual([
      'h2 smoke-bare-totals.csv',
      'h2 smoke-batch-receipts.jpg',
      'h2 smoke-failed-receipt.jpg',
      'h2 smoke-legacy-statement.csv',
      'h2 smoke-photo-counters.jpg',
      'h2 smoke-single-receipt.jpg',
      'h2 smoke-whole-import-failed.csv',
    ]);
  }, 20000);

  it("a stored record's day reads day first, as the account's stored Date format writes it, on its header and in its buttons' names", async () => {
    translation.t.and.callFake((key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${JSON.stringify(params)}` : key);
    await waitFor(
      () => fixture.componentInstance.importHistory().length === 7,
      'all seven seeded records');

    const card = cardFor('smoke-legacy-statement.csv');
    const subtitle = card.querySelector('mat-card-subtitle')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(subtitle.split(' ')[0])
      .withContext('3 May 2026, stored on the emulator, written DD/MM/YYYY')
      .toBe('03/05/2026');

    const importedAt = new Date(2026, 4, 3, 9, 5);
    const named = `03/05/2026 ${TestBed.inject(LocaleFormatService).formatTime(importedAt)}`;
    const names = Array.from(card.querySelectorAll('mat-card-actions button'))
      .map(button => button.getAttribute('aria-label') ?? '');
    expect(names)
      .withContext("the delete button's name, the day as the header writes it and then the time")
      .toContain(`import.deleteFromHistory:${JSON.stringify({ name: 'smoke-legacy-statement.csv', date: named })}`);
  }, 20000);
});
