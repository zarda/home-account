import { TestBed } from '@angular/core/testing';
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
import { firstValueFrom } from 'rxjs';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CategoryService } from './category.service';
import { TranslationService } from './translation.service';
import { TransactionWindowService } from './transaction-window.service';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('TransactionWindowService search (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  const BASE = Date.UTC(2026, 5, 30, 12);
  const HOUR = 60 * 60 * 1000;

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: ReturnType<typeof getFirestore>;
  let uid: string;
  let service: TransactionWindowService;

  const txn = (
    id: string,
    overrides: Partial<{
      description: string;
      categoryId: string;
      type: 'expense' | 'income';
      hoursAgo: number;
      location: { name: string; lat?: number; lng?: number };
      note: string;
      tags: string[];
      goalId: string;
      currency: string;
    }>
  ) => ({
    id,
    description: overrides.description ?? 'row',
    categoryId: overrides.categoryId ?? 'cat-transport',
    type: overrides.type ?? 'expense',
    amount: 10,
    currency: overrides.currency ?? 'USD',
    amountInBaseCurrency: 10,
    exchangeRate: 1,
    date: Timestamp.fromMillis(BASE - (overrides.hoursAgo ?? 0) * HOUR),
    isRecurring: false,
    ...(overrides.location ? { location: overrides.location } : {}),
    ...(overrides.note ? { note: overrides.note } : {}),
    ...(overrides.tags ? { tags: overrides.tags } : {}),
    ...(overrides.goalId ? { goalId: overrides.goalId, goalAmount: 10 } : {})
  });

  const SEEDED = [
    txn('txn-espresso', {
      description: 'Morning espresso',
      categoryId: 'cat-coffee',
      hoursAgo: 0,
      tags: ['reimbursable'],
      goalId: 'goal-alpha'
    }),
    txn('txn-bus', {
      description: 'Bus ticket',
      hoursAgo: 1,
      tags: ['reimbursable', 'travel'],
      goalId: 'goal-beta'
    }),
    txn('txn-market', {
      description: 'Fruit',
      hoursAgo: 2,
      currency: 'EUR',
      location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 }
    }),
    txn('txn-salary', { description: 'Salary', categoryId: 'cat-salary', type: 'income', hoursAgo: 3 }),
    txn('txn-toffee', { description: 'Toffee crisps', hoursAgo: 4 }),
    txn('txn-old', {
      description: 'Old espresso machine',
      hoursAgo: 24 * 40,
      tags: ['travel'],
      goalId: 'goal-alpha'
    })
  ];

  const CATEGORIES = [
    { id: 'cat-coffee', name: 'Coffee & Tea', type: 'expense' },
    { id: 'cat-transport', name: 'Getting Around', type: 'expense' },
    { id: 'cat-salary', name: 'Salary', type: 'income' }
  ];

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account'
      },
      `transaction-window-search-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    await Promise.all([
      ...SEEDED.map(({ id, ...data }) =>
        setDoc(doc(firestore, `users/${uid}/transactions/${id}`), { ...data, userId: uid })
      ),
      ...CATEGORIES.map(({ id, ...data }, i) =>
        setDoc(doc(firestore, `users/${uid}/categories/${id}`), {
          ...data,
          userId: uid,
          icon: 'category',
          color: '#FF5722',
          order: i,
          isActive: true,
          isDefault: false
        })
      )
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      ...SEEDED.map(t =>
        deleteDoc(doc(firestore, `users/${uid}/transactions/${t.id}`)).catch(() => undefined)
      ),
      ...CATEGORIES.map(c =>
        deleteDoc(doc(firestore, `users/${uid}/categories/${c.id}`)).catch(() => undefined)
      )
    ]);
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        TransactionWindowService,
        FirestoreService,
        { provide: Firestore, useValue: firestore },
        { provide: AuthService, useValue: { userId: () => uid } },
        { provide: TranslationService, useValue: { t: (key: string) => key } }
      ]
    });
    service = TestBed.inject(TransactionWindowService);
    await firstValueFrom(TestBed.inject(CategoryService).loadCategories());
  });

  it('loads the seeded window', async () => {
    await service.reset();
    expect(service.visibleWindow().map(t => t.id)).toEqual([
      'txn-espresso',
      'txn-bus',
      'txn-market',
      'txn-salary',
      'txn-toffee',
      'txn-old'
    ]);
  });

  it('falls back to typo-tolerant matching when nothing matches exactly', async () => {
    await service.reset({ searchQuery: 'espreso' });
    expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso', 'txn-old']);
  });

  it('suppresses fuzzy near-misses when an exact match exists', async () => {
    await service.reset({ searchQuery: 'toffee' });
    expect(service.visibleWindow().map(t => t.id))
      .withContext('"Coffee & Tea" is one edit from "toffee", and the fuzzy pass runs only when nothing matches exactly')
      .toEqual(['txn-toffee']);
  });

  it('matches transactions by their category display name', async () => {
    await service.reset({ searchQuery: 'coffee' });
    expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso']);
  });

  it('matches transactions by location name', async () => {
    await service.reset({ searchQuery: 'aoyama' });
    expect(service.visibleWindow().map(t => t.id))
      .withContext('a location that carries lat and lng too, matched by its name alone')
      .toEqual(['txn-market']);
  });

  it('narrows the window to transactions carrying a tag', async () => {
    await service.reset({ tags: ['reimbursable'] });
    expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso', 'txn-bus']);
  });

  it('requires every selected tag', async () => {
    await service.reset({ tags: ['reimbursable', 'travel'] });
    expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-bus']);
  });

  it('matches a tag through free-text search too', async () => {
    await service.reset({ searchQuery: 'reimbursable' });
    expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso', 'txn-bus']);
  });

  it('keeps server-side filters constraining the window alongside a tag filter', async () => {
    await service.reset({
      type: 'expense',
      startDate: new Date(BASE - 12 * HOUR),
      endDate: new Date(BASE),
      tags: ['travel']
    });

    expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-bus']);

    const deadline = Date.now() + 5000;
    while (service.totalCount() === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    expect(service.totalCount()).toBe(4);
  });

  describe('goal filter', () => {
    it('narrows to one goal across every date, the goal-card hand-off shape', async () => {
      await service.reset({ goalId: 'goal-alpha' });

      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso', 'txn-old']);
    });

    it('counts the filtered set exactly, because the filter runs server-side', async () => {
      await service.reset({ goalId: 'goal-alpha' });

      const deadline = Date.now() + 5000;
      while (service.totalCount() === null && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      expect(service.totalCount()).toBe(2);
    });

    it('excludes rows linked to another goal and rows linked to none', async () => {
      await service.reset({ goalId: 'goal-beta' });
      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-bus']);
    });

    it('composes with a date range, both constraints server-side', async () => {
      await service.reset({
        goalId: 'goal-alpha',
        startDate: new Date(BASE - 12 * HOUR),
        endDate: new Date(BASE)
      });

      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso']);
    });
  });

  describe('multi-equality filters', () => {
    it('serves a type and currency filter together', async () => {
      await service.reset({ type: 'expense', currency: 'EUR' });
      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-market']);

      const deadline = Date.now() + 5000;
      while (service.totalCount() === null && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      expect(service.totalCount()).toBe(1);
    });

    it('serves the full four-equality composition', async () => {
      await service.reset({
        type: 'expense',
        categoryId: 'cat-coffee',
        currency: 'USD',
        goalId: 'goal-alpha'
      });
      expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso']);
    });
  });

  it('narrows the window to a category inside a date range (chart drill-down shape)', async () => {
    await service.reset({
      categoryId: 'cat-transport',
      type: 'expense',
      startDate: new Date(BASE - 12 * HOUR),
      endDate: new Date(BASE)
    });

    expect(service.visibleWindow().map(t => t.id)).toEqual([
      'txn-bus',
      'txn-market',
      'txn-toffee'
    ]);

    const deadline = Date.now() + 5000;
    while (service.totalCount() === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    expect(service.totalCount()).toBe(3);
  });

  it('keeps server-side filters constraining the window alongside search', async () => {
    await service.reset({
      type: 'expense',
      startDate: new Date(BASE - 12 * HOUR),
      endDate: new Date(BASE),
      searchQuery: 'espresso'
    });

    expect(service.visibleWindow().map(t => t.id)).toEqual(['txn-espresso']);

    const deadline = Date.now() + 5000;
    while (service.totalCount() === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    expect(service.totalCount()).toBe(4);
  });
});
