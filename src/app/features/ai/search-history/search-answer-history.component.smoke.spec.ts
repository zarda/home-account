import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { of } from 'rxjs';
import { SearchAnswerHistoryComponent } from './search-answer-history.component';
import { AIStrategyService } from '../../../core/services/ai-strategy.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { AuthService } from '../../../core/services/auth.service';
import { CloudLLMProviderService } from '../../../core/services/cloud-llm-provider.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { FirestoreService } from '../../../core/services/firestore.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PwaService } from '../../../core/services/pwa.service';
import { SearchHistoryService } from '../../../core/services/search-history.service';
import { StorageService } from '../../../core/services/storage.service';
import { TranslationService } from '../../../core/services/translation.service';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { Transaction } from '../../../models';
import { accessibleName, echoTranslation, getDocumentAsOwner } from '../../../core/services/testing';
import { silenceFirebaseWarnings } from '../../../core/services/testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('SearchAnswerHistoryComponent (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: ReturnType<typeof getFirestore>;
  let uid: string;
  let fixture: ComponentFixture<SearchAnswerHistoryComponent>;

  const SEEDED_COMPUTED_AT = Timestamp.fromMillis(Date.UTC(2026, 7, 3, 12));

  const txn = (id: string, amount: number): Record<string, unknown> => ({
    userId: '',
    description: `seed ${id}`,
    categoryId: 'cat-food',
    type: 'expense',
    amount,
    currency: 'USD',
    amountInBaseCurrency: amount,
    exchangeRate: 1,
    date: Timestamp.fromDate(new Date(2026, 7, 10, 12)),
    isRecurring: false,
  });

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `search-answer-page-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    await Promise.all([
      setDoc(doc(firestore, `users/${uid}/transactions/tx-1`), { ...txn('tx-1', 80), userId: uid }),
      setDoc(doc(firestore, `users/${uid}/transactions/tx-2`), { ...txn('tx-2', 20), userId: uid }),
      setDoc(doc(firestore, `users/${uid}/searchAnswers/ans-1`), {
        userId: uid,
        schemaVersion: 2,
        kind: 'aggregate',
        query: 'how much on food in august',
        operation: 'sum',
        limit: 3,
        scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
        baseCurrency: 'USD',
        value: 999,
        currency: 'USD',
        transactionCount: 1,
        computedAt: SEEDED_COMPUTED_AT,
        lastUsedAt: SEEDED_COMPUTED_AT,
      }),
    ]);
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SearchAnswerHistoryComponent],
      providers: [
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        { provide: TranslationService, useValue: { t: echoTranslation } },
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            formatCurrency: (value: number, code: string) => `${code} ${value.toFixed(2)}`,
          },
        },
        {
          provide: DateFormatService,
          useValue: {
            formatDate: (d: Date) => dayKey(d),
            formatRange: (start: Date, end: Date) => `${dayKey(start)} – ${dayKey(end)}`,
          },
        },
        { provide: AIStrategyService, useValue: { canUseCloud: () => false } },
        { provide: CloudLLMProviderService, useValue: {} },
        { provide: PwaService, useValue: { isOnline: () => true } },
        { provide: SearchHistoryService, useValue: { recordRecent: () => Promise.resolve() } },
        {
          provide: AnalyticsService,
          useValue: {
            trackAiAssistUsed: () => undefined,
            trackSearchHistoryUsed: () => undefined,
          },
        },
        { provide: StorageService, useValue: {} },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(true) }) } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SearchAnswerHistoryComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.inject(MatSnackBar).dismiss();
  });

  async function waitFor(condition: () => boolean, what: string): Promise<void> {
    for (let i = 0; i < 150; i++) {
      fixture.detectChanges();
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(`timed out waiting for ${what}`);
  }

  it('renders, reopens, refreshes and deletes a stored answer end to end', async () => {
    await waitFor(
      () => fixture.componentInstance.history.answers().length === 1,
      'the seeded record to arrive');
    let text = fixture.nativeElement.textContent as string;
    expect(text).toContain('how much on food in august');
    expect(text)
      .withContext('the stored figure, stale on purpose: the two seeded August transactions total 100, so Refresh has something to correct')
      .toContain('USD 999.00');

    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    await waitFor(
      () => !!fixture.nativeElement.querySelector('app-nl-answer-card'),
      'the snapshot card');
    text = fixture.nativeElement.textContent as string;
    const seededDate = TestBed.inject(DateFormatService).formatDate(SEEDED_COMPUTED_AT.toDate());
    expect(text).toContain(echoTranslation('aiSearch.historyComputedAt', { date: seededDate }));
    expect(text).toContain('2026-08-03');
    expect(accessibleName(fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement))
      .withContext('Refresh names the saved answer it recomputes by its question and the date its row shows')
      .toBe(echoTranslation('aiSearch.historyRefreshLabel', { query: 'how much on food in august', date: seededDate }));

    (fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement).click();
    await waitFor(
      () => (fixture.nativeElement.textContent as string).includes('USD 100.00'),
      'the refreshed figure');

    const refreshed = (await getDoc(doc(firestore, `users/${uid}/searchAnswers/ans-1`))).data();
    expect(refreshed?.['value']).toBe(100);
    expect(refreshed?.['transactionCount']).toBe(2);
    expect((refreshed?.['computedAt'] as Timestamp).toMillis())
      .toBeGreaterThan(SEEDED_COMPUTED_AT.toMillis());
    expect(refreshed?.['query']).toBe('how much on food in august');
    expect(refreshed?.['scope']).toEqual({ startDate: '2026-08-01', endDate: '2026-08-31' });

    const notifications = TestBed.inject(NotificationService);
    const success = spyOn(notifications, 'success').and.callThrough();
    const error = spyOn(notifications, 'error').and.callThrough();
    (fixture.nativeElement.querySelector('.history-delete') as HTMLButtonElement).click();
    await waitFor(
      () => fixture.componentInstance.history.answers().length === 0,
      'the record to disappear');
    let stored: Awaited<ReturnType<typeof getDocumentAsOwner>> | undefined;
    for (let i = 0; i < 150 && stored !== null; i++) {
      stored = await getDocumentAsOwner(`users/${uid}/searchAnswers/ans-1`);
      if (stored !== null) await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(stored).withContext('the answer on the emulator, read past the client and its rules').toBeNull();
    const remaining = await getDocs(collection(firestore, `users/${uid}/searchAnswers`));
    expect(remaining.size).toBe(0);
    const deletedWords = echoTranslation('aiSearch.historyDeleted', { query: 'how much on food in august' });
    const refreshedWords = echoTranslation('aiSearch.historyRefreshed');
    const raised = (): unknown[] => success.calls.allArgs().map(args => args[0]);
    await waitFor(() => raised().includes(deletedWords), 'the notice that the answer was deleted');
    expect(raised().filter(words => words !== refreshedWords))
      .withContext("the one delete notice, raised once the answer was gone, naming it by its question; the refresh's own notice may land after the spy is set and is not counted")
      .toEqual([deletedWords]);
    expect(error.calls.count()).withContext('failure notices').toBe(0);
    const shown = (): string =>
      document.querySelector('.mat-mdc-snack-bar-container .mat-mdc-simple-snack-bar > .mat-mdc-snack-bar-label')?.textContent?.trim() ?? '';
    await waitFor(
      () => shown() === echoTranslation('aiSearch.historyDeleted', { query: 'how much on food in august' }),
      'the notice on screen, in place of the one Refresh raised');
    expect((fixture.nativeElement.textContent as string)).toContain('aiSearch.historyEmpty');
  }, 30000);
});
