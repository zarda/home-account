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
silenceFirebaseWarnings();

describe('ExportDialogComponent report PDF (emulator smoke test)', () => {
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

    TestBed.configureTestingModule({
      imports: [ExportDialogComponent],
      providers: [
        TransactionService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        {
          provide: AuthService,
          useValue: { userId: () => uid, currentUser: () => ({ preferences: { baseCurrency: 'USD' } }) }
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
});
