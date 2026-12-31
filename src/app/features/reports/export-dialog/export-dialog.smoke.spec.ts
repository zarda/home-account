import { TestBed } from '@angular/core/testing';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  deleteDoc,
  Firestore
} from '@angular/fire/firestore';

import { ExportDialogComponent } from './export-dialog.component';
import { ExportService, ReportData } from '../../../core/services/export.service';
import { TranslationService } from '../../../core/services/translation.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { FirestoreService } from '../../../core/services/firestore.service';
import { AuthService } from '../../../core/services/auth.service';
import { StorageService } from '../../../core/services/storage.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import { TransactionService } from '../../../core/services/transaction.service';
import { Transaction, Category } from '../../../models';
import { silenceFirebaseWarnings } from '../../../core/services/testing/silence-firebase-warnings';
import { keepTheStorageWhereFound } from '../../../core/services/testing/page-storage';
silenceFirebaseWarnings();

describe('ExportDialogComponent report PDF (emulator smoke test)', () => {
  keepTheStorageWhereFound();

  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  const createdTransactions: string[] = [];

  beforeAll(async () => {
    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `export-dialog-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    await Promise.all(
      createdTransactions.map(id =>
        deleteDoc(doc(firestore, `users/${uid}/transactions/${id}`)).catch(() => undefined)
      )
    );
    await deleteApp(app).catch(() => undefined);
  });

  /**
   * The dialog over the emulator's rows: the real transaction, currency and
   * date-format services, an account whose stored preferences are
   * `preferences`, and the export itself stood in.
   */
  function configure(
    dialogData: unknown,
    exportService: unknown,
    dialogRef: unknown,
    preferences: Record<string, string>
  ): void {
    TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        TransactionService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        {
          provide: AuthService,
          useValue: { userId: () => uid, currentUser: () => ({ preferences }) }
        },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: { invalidateCount: () => undefined } },
        CurrencyService,
        {
          provide: TranslationService,
          useValue: {
            t: (key: string, params?: Record<string, string | number>) =>
              key === 'common.dateRange' ? `${key}:${JSON.stringify(params)}` : key,
            getIntlLocale: () => 'en-US',
          },
        },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: dialogData },
        { provide: ExportService, useValue: exportService },
      ],
    });
  }

  it("prints the stamped snapshots' totals even after the live rate moves", async () => {
    const dialogData: {
      transactions: Transaction[];
      categories: Category[];
      dateRange: { start: Date; end: Date };
      currency: string;
    } = {
      transactions: [],
      categories: [],
      dateRange: { start: new Date(2026, 5, 1), end: new Date(2026, 5, 30) },
      currency: 'USD',
    };

    const dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    const exportService = jasmine.createSpyObj('ExportService', ['exportToPDF', 'pdfPeriod']);
    exportService.exportToPDF.and.returnValue(Promise.resolve(new Blob(['pdf'], { type: 'application/pdf' })));
    exportService.pdfPeriod.and.returnValue('PDF-PERIOD');
    exportService.downloadBlobWithPicker =
      jasmine.createSpy('downloadBlobWithPicker').and.returnValue(Promise.resolve(true));

    configure(dialogData, exportService, dialogRef, { baseCurrency: 'USD' });

    const transactionService = TestBed.inject(TransactionService);
    const currencyService = TestBed.inject(CurrencyService);
    await currencyService.ensureRatesLoaded();
    currencyService.exchangeRates.set(new Map([['USD', 1], ['EUR', 0.5]]));

    const expenseId = await transactionService.addTransaction({
      type: 'expense',
      amount: 100,
      currency: 'EUR',
      categoryId: 'cat-food',
      description: 'Dinner in Lyon',
      date: new Date(2026, 5, 15, 12),
    });
    createdTransactions.push(expenseId);

    const incomeId = await transactionService.addTransaction({
      type: 'income',
      amount: 200,
      currency: 'EUR',
      categoryId: 'cat-salary',
      description: 'Freelance payment',
      date: new Date(2026, 5, 10, 12),
    });
    createdTransactions.push(incomeId);

    const expenseDoc = (await getDoc(doc(firestore, `users/${uid}/transactions/${expenseId}`))).data() as Transaction;
    const incomeDoc = (await getDoc(doc(firestore, `users/${uid}/transactions/${incomeId}`))).data() as Transaction;

    currencyService.exchangeRates.set(new Map([['USD', 1], ['EUR', 0.2]]));

    dialogData.transactions = [
      { ...expenseDoc, id: expenseId },
      { ...incomeDoc, id: incomeId },
    ];

    const fixture = TestBed.createComponent(ExportDialogComponent);
    fixture.componentInstance.selectedFormat = 'pdf';
    await fixture.componentInstance.export();

    const reportData: ReportData = exportService.exportToPDF.calls.mostRecent().args[0];
    expect(reportData.summary.expense).toBe(expenseDoc.amountInBaseCurrency);
    expect(reportData.summary.income).toBe(incomeDoc.amountInBaseCurrency);
    expect(reportData.summary.byCategory).toEqual([
      { categoryId: 'cat-food', total: expenseDoc.amountInBaseCurrency },
    ]);
  }, 20000);

  it("shows the range of a period read from the emulator day first, as the account's stored Date format writes it", async () => {
    const dialogData: {
      transactions: Transaction[];
      categories: Category[];
      dateRange: { start: Date; end: Date };
      currency: string;
    } = {
      transactions: [],
      categories: [],
      dateRange: { start: new Date(), end: new Date() },
      currency: 'USD',
    };
    const exportService = jasmine.createSpyObj('ExportService', ['exportToPDF', 'pdfPeriod']);
    configure(
      dialogData,
      exportService,
      jasmine.createSpyObj('MatDialogRef', ['close']),
      { baseCurrency: 'USD', dateFormat: 'DD/MM/YYYY' }
    );

    const transactionService = TestBed.inject(TransactionService);
    const firstId = await transactionService.addTransaction({
      type: 'expense',
      amount: 18,
      currency: 'USD',
      categoryId: 'cat-food',
      description: 'Market in early August',
      date: new Date(2026, 7, 3, 12),
    });
    createdTransactions.push(firstId);
    const lastId = await transactionService.addTransaction({
      type: 'expense',
      amount: 42,
      currency: 'USD',
      categoryId: 'cat-food',
      description: 'Market in late August',
      date: new Date(2026, 7, 28, 12),
    });
    createdTransactions.push(lastId);

    const read = await transactionService.getTransactionsInRangeOnce(
      new Date(2026, 7, 1), new Date(2026, 7, 31, 23, 59, 59, 999)
    );
    const days = read
      .filter(t => t.id === firstId || t.id === lastId)
      .map(t => t.date.toDate())
      .sort((a, b) => a.getTime() - b.getTime());
    expect(days.length).withContext('both rows, read back from the emulator').toBe(2);
    dialogData.transactions = read;
    dialogData.dateRange = { start: days[0], end: days[days.length - 1] };

    const fixture = TestBed.createComponent(ExportDialogComponent);
    fixture.detectChanges();

    const expected = `common.dateRange:${JSON.stringify({ start: '03/08/2026', end: '28/08/2026' })}`;
    expect(fixture.componentInstance.dateRangeLabel)
      .withContext('both ends day first, as DD/MM/YYYY writes them')
      .toBe(expected);
    expect((fixture.nativeElement as HTMLElement).textContent)
      .withContext('the range the dialog shows')
      .toContain(expected);
  }, 20000);
});
