import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  query,
  where,
  getDocs,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  Timestamp,
  Firestore
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';

import { BackupRestoreService } from './backup-restore.service';
import { TransactionService } from './transaction.service';
import { RecurringService, INVALID_FREQUENCY_ERROR } from './recurring.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { TranslationService } from './translation.service';
import { ExportData } from './export.service';
import { isSeed } from '../utils/opaque-id.utils';
import {
  Category,
  CategoryMemoryEntry,
  ImportHistory,
  InsightSnapshot,
  RecurringTransaction,
  SavedSearch,
  SearchRecord,
  TagMemoryEntry,
  Transaction
} from '../../models';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('Backup restore (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const STORAGE_HOST = '127.0.0.1';
  const STORAGE_PORT = 9199;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let service: BackupRestoreService;
  let transactionService: TransactionService;
  let recurringService: RecurringService;

  /** Unique per run, so a crashed run cannot collide with the next. */
  const run = `${Date.now()}`;

  const created: Record<string, string[]> = {
    transactions: [], categories: [], recurring: [], insightSnapshots: [],
    savedSearches: [], searchAnswers: [], categoryMemory: [], tagMemory: [], imports: [],
  };

  const track = (section: keyof typeof created, id: string): string => {
    created[section].push(id);
    return id;
  };

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `backup-restore-smoke-${run}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    storage = getStorage(app);
    connectStorageEmulator(storage, STORAGE_HOST, STORAGE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    await Promise.all(
      Object.entries(created).flatMap(([section, ids]) =>
        ids.map(id =>
          deleteDoc(doc(firestore, `users/${uid}/${section}/${id}`)).catch(() => undefined)
        )
      )
    );
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([]),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: { userId: () => uid, currentUser: () => null } },
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            ensureRatesLoaded: () => Promise.resolve(),
            getExchangeRate: () => 1,
            convert: (amount: number) => amount
          }
        },
        {
          provide: ReceiptQuotaService,
          useValue: {
            canAddImages: () => Promise.resolve(true),
            noteImagesAdded: () => undefined,
            noteImagesRemoved: () => undefined,
            invalidateCount: () => undefined
          }
        },
        { provide: TranslationService, useValue: { t: (key: string) => key } }
      ]
    });
    service = TestBed.inject(BackupRestoreService);
    transactionService = TestBed.inject(TransactionService);
    recurringService = TestBed.inject(RecurringService);
  });

  const emptyBackup = (overrides: Partial<ExportData> = {}): ExportData => ({
    transactions: [], categories: [], budgets: [], recurring: [], goals: [],
    insightSnapshots: [],
    savedSearches: [], searchAnswers: [], categoryMemory: [], tagMemory: [], imports: [],
    exportDate: '2026-08-01T00:00:00.000Z',
    version: '1.5',
    ...overrides,
  });

  const readRaw = async (section: string, id: string): Promise<Record<string, unknown>> => {
    const snapshot = await getDoc(doc(firestore, `users/${uid}/${section}/${id}`));
    return (snapshot.data() ?? {}) as Record<string, unknown>;
  };

  it('keeps the receipts a live row already carries when a backup writes over it', async () => {
    const receipt = new File([new Uint8Array([0xff, 0xd8, 0x42, 0xd9])], 'receipt.jpg', {
      type: 'image/jpeg'
    });
    const id = track('transactions', await transactionService.addTransaction({
      type: 'expense',
      amount: 12.5,
      currency: 'USD',
      categoryId: 'food_groceries',
      description: 'Groceries',
      date: new Date(2026, 5, 15, 12),
      receiptFiles: [receipt]
    }));

    const before = await readRaw('transactions', id);
    expect(before['receiptUrl']).toBeTruthy();
    expect(before['receiptCount']).toBe(1);

    const backedUp = Timestamp.fromDate(new Date(2026, 5, 15, 12));
    const summary = await service.restore(emptyBackup({
      transactions: [{
        id,
        userId: uid,
        type: 'expense',
        amount: 12.5,
        currency: 'USD',
        amountInBaseCurrency: 12.5,
        exchangeRate: 1,
        baseCurrency: 'USD',
        categoryId: 'food_groceries',
        description: 'Groceries',
        date: backedUp,
        createdAt: backedUp,
        updatedAt: backedUp,
        isRecurring: true,
        recurringId: 'rule-7',
      } as Transaction],
    }));

    expect(summary.skipped).toEqual([]);
    expect(summary.transactions).toBe(1);

    const after = await readRaw('transactions', id);
    expect(after['receiptUrl']).toBe(before['receiptUrl']);
    expect(after['receiptUrls']).toEqual(before['receiptUrls']);
    expect(after['receiptCount']).toBe(1);
    expect(after['recurringId']).toBe('rule-7');
    expect((after['createdAt'] as Timestamp).toMillis()).toBe(backedUp.toMillis());

    const withReceipts = await getDocs(query(
      collection(firestore, `users/${uid}/transactions`),
      where('receiptUrl', '>', '')
    ));
    expect(withReceipts.docs.some(d => d.id === id)).toBeTrue();
  }, 30000);

  it('brings a paused rule back paused, and the catch-up still refuses to post it', async () => {
    const paused = track('recurring', `backup-restore-smoke-paused-${run}`);
    const active = track('recurring', `backup-restore-smoke-active-${run}`);

    const rule = (id: string, isActive: boolean): RecurringTransaction => ({
      id,
      userId: uid,
      name: 'Rent',
      type: 'expense',
      amount: 1000,
      currency: 'USD',
      categoryId: 'housing_rent',
      description: 'Rent',
      frequency: { type: 'monthly', interval: 1 },
      startDate: Timestamp.fromDate(new Date(2026, 0, 1, 9)),
      nextOccurrence: Timestamp.fromDate(new Date(2026, 0, 1, 9)),
      isActive,
    } as RecurringTransaction);

    const summary = await service.restore(emptyBackup({
      recurring: [rule(paused, false), rule(active, true)],
    }));

    expect(summary.skipped).toEqual([]);
    expect((await readRaw('recurring', paused))['isActive']).toBeFalse();
    expect((await readRaw('recurring', active))['isActive']).toBeTrue();

    const due = Timestamp.fromDate(new Date(Date.now() - 24 * 60 * 60 * 1000));
    await Promise.all([paused, active].map(id =>
      setDoc(doc(firestore, `users/${uid}/recurring/${id}`),
        { nextOccurrence: due, updatedAt: Timestamp.now() }, { merge: true })
    ));

    const posted = await recurringService.catchUpRecurringTransactions();
    posted.forEach(row => track('transactions', row.id));

    const postedFor = (id: string) => posted.filter(row => row.recurringId === id);
    expect(postedFor(paused)).toEqual([]);
    expect(postedFor(active).length).toBeGreaterThan(0);
  }, 30000);

  it('keeps the salt a file holds, and gives a rule whose file has none a fresh one', async () => {
    const kept = track('recurring', `backup-restore-smoke-salted-${run}`);
    const bare = track('recurring', `backup-restore-smoke-unsalted-${run}`);
    const malformed = track('recurring', `backup-restore-smoke-badsalt-${run}`);
    const FILE_SALT = 'fedcba9876543210fedcba9876543210';

    const rule = (id: string, salt?: string): RecurringTransaction => ({
      id,
      userId: uid,
      name: 'Rent',
      type: 'expense',
      amount: 1000,
      currency: 'USD',
      categoryId: 'housing_rent',
      description: 'Rent',
      frequency: { type: 'monthly', interval: 1 },
      startDate: Timestamp.fromDate(new Date(2026, 0, 1, 9)),
      nextOccurrence: Timestamp.fromDate(new Date(2026, 0, 1, 9)),
      isActive: true,
      ...(salt === undefined ? {} : { salt }),
    } as RecurringTransaction);

    const summary = await service.restore(emptyBackup({
      recurring: [rule(kept, FILE_SALT), rule(bare), rule(malformed, 'NOT-A-SEED')],
    }));

    expect(summary.skipped).toEqual([]);
    expect(summary.recurring).toBe(3);

    expect((await readRaw('recurring', kept))['salt']).toBe(FILE_SALT);

    const fresh = (await readRaw('recurring', bare))['salt'];
    expect(isSeed(fresh)).toBeTrue();

    const replaced = (await readRaw('recurring', malformed))['salt'];
    expect(isSeed(replaced)).toBeTrue();
    expect(replaced).not.toBe('NOT-A-SEED');
    expect(new Set([FILE_SALT, fresh, replaced]).size).toBe(3);
  }, 30000);

  it('skips a rule whose day, month or weekday is out of range and restores the rest', async () => {
    const day = track('recurring', `backup-restore-smoke-r-day-${run}`);
    const month = track('recurring', `backup-restore-smoke-r-month-${run}`);
    const weekday = track('recurring', `backup-restore-smoke-r-dow-${run}`);
    const valid = track('recurring', `backup-restore-smoke-r-ok-${run}`);

    const rule = (id: string, frequency: RecurringTransaction['frequency']): RecurringTransaction => ({
      id,
      userId: uid,
      name: 'Rent',
      type: 'expense',
      amount: 1000,
      currency: 'USD',
      categoryId: 'housing_rent',
      description: 'Rent',
      frequency,
      startDate: Timestamp.fromDate(new Date(2026, 0, 1, 9)),
      nextOccurrence: Timestamp.fromDate(new Date(2026, 0, 1, 9)),
      isActive: true,
    } as RecurringTransaction);

    const summary = await service.restore(emptyBackup({
      recurring: [
        rule(day, { type: 'monthly', interval: 1, dayOfMonth: -60 }),
        rule(valid, { type: 'monthly', interval: 1, dayOfMonth: 15 }),
        rule(month, { type: 'yearly', interval: 1, monthOfYear: -20 }),
        rule(weekday, { type: 'weekly', interval: 1, dayOfWeek: 9 }),
      ],
    }));

    expect(summary.skipped).toEqual([
      { section: 'recurring', id: day, reason: INVALID_FREQUENCY_ERROR },
      { section: 'recurring', id: month, reason: INVALID_FREQUENCY_ERROR },
      { section: 'recurring', id: weekday, reason: INVALID_FREQUENCY_ERROR },
    ]);
    expect(summary.recurring).toBe(1);

    expect((await readRaw('recurring', valid))['frequency'])
      .toEqual({ type: 'monthly', interval: 1, dayOfMonth: 15 });

    for (const id of [day, month, weekday]) {
      expect((await getDoc(doc(firestore, `users/${uid}/recurring/${id}`))).exists())
        .withContext('an owner read past the service: a refusal after the write would still be listed as skipped')
        .toBeFalse();
    }
  }, 30000);

  it('restores the same insight snapshot twice with nothing skipped', async () => {
    const month = '2026-03';
    track('insightSnapshots', month);

    const snapshot: InsightSnapshot = {
      id: month,
      userId: uid,
      monthKey: month,
      detectorVersion: 1,
      schemaVersion: 1,
      status: 'complete',
      fingerprint: { tx: 'x:1', count: 1, timeZone: 'UTC', baseCurrency: 'USD' },
      totals: { income: 0, expense: 10, balance: -10, count: 1 },
      byCategory: [],
      facts: {} as InsightSnapshot['facts'],
      cards: [],
      generatedAt: Timestamp.fromDate(new Date(2026, 3, 1)),
      createdAt: Timestamp.fromDate(new Date(2026, 3, 1)),
      revision: 1,
    };
    const file = emptyBackup({ insightSnapshots: [snapshot] });

    const first = await service.restore(file);
    expect(first.skipped).toEqual([]);
    expect(first.insightSnapshots).toBe(1);
    const afterFirst = await readRaw('insightSnapshots', month);
    expect(afterFirst['revision']).toBe(1);

    const second = await service.restore(file);
    expect(second.skipped).toEqual([]);
    expect(second.insightSnapshots).toBe(1);

    const afterSecond = await readRaw('insightSnapshots', month);
    expect(afterSecond['revision']).toBe(1);
    expect((afterSecond['createdAt'] as Timestamp).toMillis())
      .toBe((afterFirst['createdAt'] as Timestamp).toMillis());
  }, 30000);

  it('yields to a month regenerated since the backup was taken', async () => {
    const month = '2026-04';
    track('insightSnapshots', month);

    const base = {
      userId: uid,
      monthKey: month,
      detectorVersion: 1,
      schemaVersion: 1,
      status: 'complete',
      fingerprint: { tx: 'x:9', count: 9, timeZone: 'UTC', baseCurrency: 'USD' },
      totals: { income: 0, expense: 99, balance: -99, count: 9 },
      byCategory: [],
      facts: {},
      cards: [],
      generatedAt: Timestamp.fromDate(new Date(2026, 4, 20)),
      createdAt: Timestamp.fromDate(new Date(2026, 4, 1)),
    };
    await setDoc(doc(firestore, `users/${uid}/insightSnapshots/${month}`),
      { ...base, revision: 5 });

    const summary = await service.restore(emptyBackup({
      insightSnapshots: [{
        ...base, id: month, revision: 2,
        fingerprint: { tx: 'x:1', count: 1, timeZone: 'UTC', baseCurrency: 'USD' },
      } as unknown as InsightSnapshot],
    }));

    expect(summary.skipped).toEqual([]);
    expect(summary.insightSnapshots).toBe(1);
    const stored = await readRaw('insightSnapshots', month);
    expect(stored['revision']).toBe(5);
    expect((stored['fingerprint'] as { count: number }).count).toBe(9);
  }, 30000);

  describe('the five sections 1.5 added', () => {
    const fileStamp = { seconds: 1_700_000_000, nanoseconds: 0 };

    const fixture = () => {
      const savedSearchId = track('savedSearches', `smoke-search-${run}`);
      const answerId = track('searchAnswers', `smoke-answer-${run}`);
      const merchantKey = track('categoryMemory', `smoke-merchant-${run}`);
      const tagKey = track('tagMemory', `smoke-tags-${run}`);
      const importId = track('imports', `smoke-import-${run}`);

      return {
        savedSearchId, answerId, merchantKey, tagKey, importId,
        data: emptyBackup({
          savedSearches: [{
            id: savedSearchId,
            userId: 'the-account-the-file-came-from',
            query: 'coffee',
            label: 'Coffee runs',
            pinned: true,
            lastUsedAt: fileStamp,
          } as unknown as SavedSearch],
          searchAnswers: [{
            id: answerId,
            userId: 'the-account-the-file-came-from',
            schemaVersion: 2,
            kind: 'aggregate',
            query: 'how much on coffee in August',
            operation: 'sum',
            limit: 3,
            scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
            baseCurrency: 'USD',
            value: 42.5,
            transactionCount: 7,
            computedAt: fileStamp,
            lastUsedAt: fileStamp,
          } as unknown as SearchRecord],
          categoryMemory: [{
            id: merchantKey,
            merchantKey,
            categoryId: 'food_coffee',
            sampleDescription: 'STARBUCKS #123',
            count: 7,
          } as unknown as CategoryMemoryEntry],
          tagMemory: [{
            id: tagKey,
            merchantKey: tagKey,
            tags: ['coffee'],
            suppressed: ['lunch'],
            sampleDescription: 'STARBUCKS #123',
            count: 4,
          } as unknown as TagMemoryEntry],
          imports: [{
            id: importId,
            userId: 'the-account-the-file-came-from',
            importedAt: fileStamp,
            source: 'csv',
            fileType: 'generic_csv',
            fileName: 'statement.csv',
            fileSize: 1024,
            transactionCount: 3,
            successCount: 3,
            skippedCount: 0,
            errorCount: 0,
            totalIncome: 0,
            totalExpenses: 90,
            status: 'completed',
            duplicatesSkipped: 0,
          } as unknown as ImportHistory],
        }),
      };
    };

    it('writes one record of each kind at its own id, stamped for this account', async () => {
      const { savedSearchId, answerId, merchantKey, tagKey, importId, data } = fixture();

      const summary = await service.restore(data);

      expect(summary.skipped).toEqual([]);
      expect(summary.savedSearches).toBe(1);
      expect(summary.searchAnswers).toBe(1);
      expect(summary.categoryMemory).toBe(1);
      expect(summary.tagMemory).toBe(1);
      expect(summary.imports).toBe(1);

      const search = await readRaw('savedSearches', savedSearchId);
      expect(search['query']).toBe('coffee');
      expect(search['userId']).toBe(uid);
      expect('id' in search).toBeFalse();
      expect((search['lastUsedAt'] as Timestamp).toMillis()).toBe(1_700_000_000_000);

      const answer = await readRaw('searchAnswers', answerId);
      expect(answer['value']).toBe(42.5);
      expect(answer['userId']).toBe(uid);
      expect(answer['scope']).toEqual({ startDate: '2026-08-01', endDate: '2026-08-31' });
      expect((answer['computedAt'] as Timestamp).toMillis()).toBe(1_700_000_000_000);

      const memory = await readRaw('categoryMemory', merchantKey);
      expect(memory['count']).toBe(7);
      expect(memory['merchantKey']).toBe(merchantKey);
      expect('userId' in memory).toBeFalse();
      expect('id' in memory).toBeFalse();

      const tags = await readRaw('tagMemory', tagKey);
      expect(tags['suppressed']).toEqual(['lunch']);
      expect(tags['count']).toBe(4);
      expect('userId' in tags).toBeFalse();

      const record = await readRaw('imports', importId);
      expect(record['fileName']).toBe('statement.csv');
      expect(record['userId']).toBe(uid);
      expect((record['importedAt'] as Timestamp).toMillis()).toBe(1_700_000_000_000);
    }, 30000);

    it('restores the same file twice with no duplication and no count drift', async () => {
      const { savedSearchId, merchantKey, tagKey, importId, data } = fixture();

      await service.restore(data);
      const second = await service.restore(data);

      expect(second.skipped).toEqual([]);
      expect(second.savedSearches).toBe(1);
      expect(second.searchAnswers).toBe(1);
      expect(second.categoryMemory).toBe(1);
      expect(second.tagMemory).toBe(1);
      expect(second.imports).toBe(1);

      expect((await readRaw('categoryMemory', merchantKey))['count']).toBe(7);
      expect((await readRaw('tagMemory', tagKey))['count']).toBe(4);
      expect((await readRaw('savedSearches', savedSearchId))['query']).toBe('coffee');
      expect((await readRaw('imports', importId))['successCount']).toBe(3);

      const imports = await getDocs(query(
        collection(firestore, `users/${uid}/imports`),
        where('fileName', '==', 'statement.csv')
      ));
      expect(imports.size).toBe(1);
    }, 30000);
  });

  it('leaves a category deleted before the backup was taken deleted', async () => {
    const id = track('categories', `backup-restore-smoke-cat-${run}`);

    const summary = await service.restore(emptyBackup({
      categories: [{
        id,
        userId: uid,
        name: 'Bouldering',
        icon: 'sports_handball',
        color: '#ff8800',
        type: 'expense',
        order: 5,
        isActive: false,
        isDefault: false,
      } as Category],
    }));

    expect(summary.skipped).toEqual([]);
    expect((await readRaw('categories', id))['isActive']).toBeFalse();
  }, 30000);
});
