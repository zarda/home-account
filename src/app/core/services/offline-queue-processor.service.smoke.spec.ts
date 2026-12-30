import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signOut, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, Firestore, Timestamp } from '@angular/fire/firestore';
import {
  getStorage,
  connectStorageEmulator,
  getBytes,
  getMetadata,
  listAll,
  ref,
  Storage,
} from '@angular/fire/storage';

import { MAX_RETRY_COUNT, OfflineQueueService, queueRowTxId } from './offline-queue.service';
import { OfflineQueueProcessorService } from './offline-queue-processor.service';
import { FirestoreService } from './firestore.service';
import { TransactionService } from './transaction.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { StorageService } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { AIPreferences, AIStrategyService } from './ai-strategy.service';
import { PwaService } from './pwa.service';
import { ProviderKeyService } from './provider-key.service';
import { ActionNotice, NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
import { TranslationService } from './translation.service';
import { AnalyticsService } from './analytics.service';
import { CloudLLMProviderService } from './cloud-llm-provider.service';
import { ParsedReceipt } from './llm-provider.interface';
import { MODEL_INCOME_GRADE } from '../utils/receipt-extraction.utils';
import { catalogTranslator } from './testing';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('OfflineQueueProcessorService (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const STORAGE_HOST = '127.0.0.1';
  const STORAGE_PORT = 9199;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: ReturnType<typeof getFirestore>;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  /** A signal, as the real session is, so the queue's count can follow it. */
  const signedInAs = signal<string | null>(null);

  let queue: OfflineQueueService;
  let processor: OfflineQueueProcessorService;
  let firestoreService: FirestoreService;
  /**
   * The strategy's stub: reading a photo reaches a cloud or native provider
   * with no local emulator, while the ledger, storage and Import History
   * writes after it run for real, under the real rules.
   */
  let ai: jasmine.SpyObj<AIStrategyService>;

  function receiptFile(name = 'receipt.jpg'): File {
    return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/jpeg' });
  }

  /** Payload whose third byte identifies it, so an uploaded object can be traced back. */
  function markedFile(marker: number, name = 'receipt.jpg'): File {
    return new File([new Uint8Array([0xff, 0xd8, marker, 0xd9])], name, { type: 'image/jpeg' });
  }

  /** One income row, so the write path skips budget recalculation. */
  function reads(amount: number, description: string, currency = 'USD'): void {
    ai.processReceipt.and.resolveTo({
      transactions: [{
        date: new Date(2026, 5, 15),
        description,
        amount,
        type: 'income',
        currency,
        confidence: 0.9,
        source: 'cloud',
        suggestedCategoryId: 'salary',
      }],
      source: 'cloud',
      confidence: 0.9,
      processingTimeMs: 1,
    });
  }

  /**
   * Gives the strategy's stub the preferences the queue reads as the device comes online, Auto-sync
   * standing at `autoSync`, and hands back the switch. Every other case leaves the stub without them.
   */
  function autoSyncSwitch(autoSync: boolean): (on: boolean) => void {
    const preferences = signal({ autoSync } as AIPreferences);
    Object.assign(ai, { preferences: preferences.asReadonly() });
    return on => preferences.update(current => ({ ...current, autoSync: on }));
  }

  /** Has the drain's notices read in English from the next one on, and hands back the double they reach. */
  function noticesInEnglish(): jasmine.SpyObj<NotificationService> {
    (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(
      catalogTranslator('en', { strict: true }),
    );
    return TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
  }

  /** The queue's three counts, as the card on /ai reads them. */
  function counts(): { waiting: number; reading: number; failed: number } {
    return { waiting: queue.waitingCount(), reading: queue.readingCount(), failed: queue.failedCount() };
  }

  async function storedStatus(id: string): Promise<string | undefined> {
    return (await queue.peekQueuedImage(id))?.status;
  }

  async function waitFor(pred: () => boolean | Promise<boolean>, timeout = 10000): Promise<void> {
    const start = Date.now();
    while (!(await pred())) {
      if (Date.now() - start > timeout) throw new Error('timed out waiting for condition');
      await new Promise((r) => setTimeout(r, 25));
    }
  }

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com',
      },
      `offline-queue-smoke-${Date.now()}`,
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
    await deleteApp(app).catch(() => undefined);
  });

  /**
   * The cloud provider under the real strategy, answering as the import
   * wizard's smoke stubs it (stubReceiptSeams there): the only thing on that
   * path with no local emulator. The strategy's constructor and its account
   * effect each bring the providers up, and a bring-up sets both models
   * first, so both setters are on it.
   */
  function cloudProvider(parsed?: ParsedReceipt): jasmine.SpyObj<CloudLLMProviderService> {
    const cloud = jasmine.createSpyObj<CloudLLMProviderService>('CloudLLMProviderService', [
      'hasAnyCloudProvider',
      'parseReceipt',
      'initializeProviders',
      'resetProviders',
      'setOpenAIModel',
      'setClaudeModel',
      'setOpenRouterModel',
      'availableProviders',
      'providerStatus',
      'resolveProvider',
    ]);
    cloud.hasAnyCloudProvider.and.returnValue(true);
    if (parsed) {
      cloud.parseReceipt.and.resolveTo(parsed);
    }
    cloud.initializeProviders.and.resolveTo({ keyReadFailed: false });
    cloud.resetProviders.and.resolveTo(undefined);
    cloud.availableProviders.and.returnValue([]);
    cloud.providerStatus.and.returnValue({ gemini: false, openai: false, claude: false, openrouter: false });
    cloud.resolveProvider.and.returnValue(null);
    return cloud;
  }

  /**
   * Build the TestBed and take fresh instances.
   *
   * Extracted so a test can relaunch the app over the same IndexedDB: both
   * services are `providedIn: 'root'`, so re-injecting after ngOnDestroy hands
   * back the same closed instance. Only a module reset gives a new one.
   *
   * `strategy: 'real'` puts the real AIStrategyService in place of the stub,
   * over a cloud provider answering `parsed`, and holds its providers up.
   *
   * The translator answers each key with the key, as the real service does
   * before a catalog loads. The drain counts the sentences of the notice it
   * raises, so a translator that answers nothing would leave it unraised.
   */
  async function configure(options: { strategy?: 'real'; parsed?: ParsedReceipt } = {}): Promise<void> {
    const pwa = jasmine.createSpyObj('PwaService', ['isOnline']);
    pwa.isOnline.and.returnValue(true);

    const authMock = {
      userId: signedInAs,
      currentUser: () => ({ id: signedInAs(), preferences: { baseCurrency: 'USD' } }),
    };
    const translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);
    const notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info', 'withAction']);
    notifications.withAction.and.returnValue(
      jasmine.createSpyObj<ActionNotice>('ActionNotice', ['onAction', 'afterDismissed', 'onHold', 'dismiss']),
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        OfflineQueueService,
        OfflineQueueProcessorService,
        FirestoreService,
        TransactionService,
        { provide: Firestore, useValue: firestore },
        { provide: PwaService, useValue: pwa },
        { provide: AuthService, useValue: authMock },
        {
          provide: CurrencyService,
          useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
        },
        StorageService,
        { provide: Storage, useValue: storage },
        {
          provide: ReceiptQuotaService,
          useValue: {
            canAddImages: async () => true,
            noteImagesAdded: () => undefined,
            noteImagesRemoved: () => undefined,
            invalidateCount: () => undefined,
          },
        },
        options.strategy === 'real'
          ? { provide: CloudLLMProviderService, useValue: cloudProvider(options.parsed) }
          : { provide: AIStrategyService, useValue: ai },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackReceiptImport']) },
      ],
    });

    queue = TestBed.inject(OfflineQueueService);
    processor = TestBed.inject(OfflineQueueProcessorService);
    firestoreService = TestBed.inject(FirestoreService);
    if (options.strategy === 'real') {
      spyOn(TestBed.inject(AIStrategyService), 'cloudProvidersReady').and.resolveTo(true);
    }

    await waitFor(() => queue.isReady());
  }

  beforeEach(async () => {
    signedInAs.set(uid);
    ai = jasmine.createSpyObj<AIStrategyService>('AIStrategyService', ['processReceipt', 'cloudProvidersReady']);
    ai.cloudProvidersReady.and.resolveTo(true);
    await configure();
    await queue.clearAll();
  });

  afterEach(() => {
    processor.ngOnDestroy();
    queue.ngOnDestroy();
  });

  it('persists what a queued receipt produced before marking it completed', async () => {
    reads(123.45, 'Smoke salary');
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));

    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{ amount: number; type: string }>(
      `users/${uid}/transactions`,
    );
    expect(stored.find((t) => t.amount === 123.45 && t.type === 'income')).toBeDefined();
  }, 20000);

  it('does not write another account\'s queued receipt into the signed-in ledger', async () => {
    reads(777.77, 'Smoke leak check');
    const id = await queue.queueImage(receiptFile());
    await queue.updateImageStatus(id, 'processing');

    const other = `${uid}-other`;
    signedInAs.set(other);

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));

    await waitFor(async () => (await queue.peekQueuedImage(id))?.status === 'pending');
    expect(ai.processReceipt)
      .withContext('polled through the owner-blind peek: an owner-scoped poll would flip the account each tick and open a window past the re-check after the wait')
      .not.toHaveBeenCalled();

    signedInAs.set(uid);
    const own = await firestoreService.getCollection<{ amount: number }>(
      `users/${uid}/transactions`,
    );
    expect(own.find((t) => t.amount === 777.77)).toBeUndefined();
    expect((await queue.getPendingImages()).map((i) => i.id))
      .withContext('pending again, out of the processing status syncQueue leaves it in; the rules keep the other ledger unreadable, so this is what shows no write ran')
      .toContain(id);
  }, 30000);

  it('drains a row stranded mid-sync once the next launch reclaims it', async () => {
    reads(246.8, 'Smoke stranded');
    const id = await queue.queueImage(receiptFile());

    await queue.updateImageStatus(id, 'processing');
    expect(await queue.getPendingImages()).toEqual([]);

    processor.ngOnDestroy();
    queue.ngOnDestroy();
    await configure();

    const [reclaimed] = await queue.getPendingImages();
    expect(reclaimed?.id).toBe(id);

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));

    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{ amount: number }>(
      `users/${uid}/transactions`,
    );
    expect(stored.find((t) => t.amount === 246.8)).toBeDefined();
  }, 30000);

  it('posts a reclaimed receipt once even when its rows already landed', async () => {
    const amount = 531.97;
    const description = 'Smoke replay once';
    const matching = async (): Promise<unknown[]> => {
      const stored = await firestoreService.getCollection<{ amount: number; description: string }>(
        `users/${uid}/transactions`,
      );
      return stored.filter((t) => t.amount === amount && t.description === description);
    };

    reads(amount, description);
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);
    expect((await matching()).length).toBe(1);

    await queue.updateImageStatus(id, 'processing');

    processor.ngOnDestroy();
    queue.ngOnDestroy();
    await configure();

    const [reclaimed] = await queue.getPendingImages();
    expect(reclaimed?.id).toBe(id);

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    expect((await matching()).length).toBe(1);
  }, 45000);

  it('a failed drain leaves the queue\'s pending count at 1, and a reload counts it again once signed in', async () => {
    /**
     * The real key service; the venue holds no secrets document, so the keys
     * read as none set. The bring-up the drain waits for is what reads them
     * (#487, #490), and with the strategy stubbed its readiness makes that read,
     * so the drain fails online knowing no provider is set, not guessing it.
     */
    const providerKeys = TestBed.inject(ProviderKeyService);
    expect(providerKeys.keys()).toBeNull();
    ai.cloudProvidersReady.and.callFake(() => providerKeys.resolve().then(() => true));

    ai.processReceipt.and.rejectWith(new Error('AI_CLOUD_UNAVAILABLE'));
    const id = await queue.queueImage(receiptFile('unread.jpg'));
    expect(queue.pendingCount()).toBe(1);

    await queue.syncQueue();
    await waitFor(async () => (await queue.peekQueuedImage(id))?.status === 'failed');
    const [failed] = await queue.getPendingImages();
    expect([failed?.id, failed?.retryCount, failed?.lastError]).toEqual([id, 1, 'AI_CLOUD_UNAVAILABLE']);
    await waitFor(() => queue.pendingCount() === 1);

    await waitFor(async () => {
      const imports = await firestoreService.getCollection<{ door?: string; errorType?: string; fileName: string }>(
        `users/${uid}/imports`,
      );
      return imports.some((i) => i.fileName === 'unread.jpg' && i.door === 'queue' && i.errorType === 'no_provider');
    });
    expect([providerKeys.keys(), providerKeys.loadFailed()]).toEqual([{}, false]);

    processor.ngOnDestroy();
    queue.ngOnDestroy();
    signedInAs.set(null);
    await configure();
    expect(queue.pendingCount()).toBe(0);

    signedInAs.set(uid);
    TestBed.tick();
    await waitFor(() => queue.pendingCount() === 1, 3000).catch(() => undefined);
    expect(queue.pendingCount())
      .withContext('the count once signed in again, read even when the wait for it ran out')
      .toBe(1);
  }, 30000);

  it('says a queued receipt its provider refused was not imported and counts it failed, not waiting, and says it is given up on the try that spends the last', async () => {
    const notices = noticesInEnglish();
    ai.processReceipt.and.rejectWith(new Error('AI_CLOUD_UNAVAILABLE'));
    const id = await queue.queueImage(receiptFile('refused.jpg'));
    expect(counts()).withContext('the counts before the first try').toEqual({ waiting: 1, reading: 0, failed: 0 });

    for (let tries = 1; tries <= MAX_RETRY_COUNT; tries++) {
      notices.error.calls.reset();
      expect(await queue.syncQueue()).withContext(`what sync ${tries} handed over`).toEqual({ sent: 1, failed: 0, brokeOff: false });
      await waitFor(() => notices.error.calls.any());

      expect(notices.error.calls.allArgs().map(([message]) => message))
        .withContext(`the error notices of try ${tries} of ${MAX_RETRY_COUNT}`)
        .toEqual([
          tries < MAX_RETRY_COUNT
            ? "1 queued receipt couldn't be imported. It stays in the queue for another try."
            : `1 queued receipt couldn't be imported after ${MAX_RETRY_COUNT} tries. Scan it again.`,
        ]);
      const entry = await queue.peekQueuedImage(id);
      expect([entry?.status, entry?.retryCount]).withContext(`the stored entry after try ${tries}`).toEqual(['failed', tries]);
      expect(counts()).withContext(`the counts after try ${tries}`).toEqual({ waiting: 0, reading: 0, failed: 1 });
    }
    expect(notices.success).withContext('a success notice for a receipt that never landed').not.toHaveBeenCalled();
    expect(notices.info).withContext('an info notice for a receipt that never landed').not.toHaveBeenCalled();
  }, 30000);

  it('raises one notice when one drain lands one receipt and fails another, saying both, and counts only the failed one', async () => {
    const notices = noticesInEnglish();
    reads(639.41, 'Smoke landed beside a failure');
    const landing = await ai.processReceipt(receiptFile());
    ai.processReceipt.and.callFake(async (file) => {
      if (file.name === 'refused.jpg') throw new Error('AI_CLOUD_UNAVAILABLE');
      return landing;
    });
    const [landedId, refusedId] = await queue.queueImages([receiptFile('lands.jpg'), receiptFile('refused.jpg')]);
    expect(counts()).withContext('the counts before the drain').toEqual({ waiting: 2, reading: 0, failed: 0 });

    expect(await queue.syncQueue()).withContext('what the one sync handed over').toEqual({ sent: 2, failed: 0, brokeOff: false });
    await waitFor(() => notices.error.calls.any());

    expect(notices.error.calls.allArgs())
      .withContext('the one notice of the drain, up for its three sentences')
      .toEqual([[
        "1 transaction imported. 1 queued receipt couldn't be imported. It stays in the queue for another try.",
        { durationMs: NOTIFICATION_DURATION_MS.error + 2 * NOTICE_MS_PER_EXTRA_SENTENCE },
      ]]);
    expect(notices.success).withContext('a notice of its own for the receipt that landed').not.toHaveBeenCalled();
    expect([await storedStatus(landedId), await storedStatus(refusedId)])
      .withContext('the two entries in the queue\'s own store')
      .toEqual(['completed', 'failed']);
    await waitFor(() => counts().reading === 0);
    expect(counts()).withContext('the counts after the drain').toEqual({ waiting: 0, reading: 0, failed: 1 });
    const stored = await firestoreService.getCollection<{ amount: number }>(`users/${uid}/transactions`);
    expect(stored.filter((t) => t.amount === 639.41).length).withContext('the rows the landed receipt wrote').toBe(1);
  }, 30000);

  it('counts a landed row that needs a second look in the one error notice of a drain in which another receipt failed, with nothing to press', async () => {
    const notices = noticesInEnglish();
    ai.processReceipt.and.callFake(async (file) => {
      if (file.name === 'refused.jpg') throw new Error('AI_CLOUD_UNAVAILABLE');
      return {
        transactions: [{
          date: new Date(2026, 5, 15), description: 'Smoke doubted beside a failure', amount: 640.42, type: 'income',
          currency: 'USD', confidence: 0.9, source: 'cloud', suggestedCategoryId: 'salary',
          fieldConfidence: { amount: 0.3, date: 0.9 },
        }],
        source: 'cloud', confidence: 0.9, processingTimeMs: 1,
      };
    });
    const [landedId, refusedId] = await queue.queueImages([receiptFile('doubted.jpg'), receiptFile('refused.jpg')]);

    await queue.syncQueue();
    await waitFor(() => notices.error.calls.any());

    expect(notices.error.calls.allArgs()).toEqual([[
      "1 transaction imported. 1 row needs a second look. 1 queued receipt couldn't be imported. It stays in the queue for another try.",
      { durationMs: NOTIFICATION_DURATION_MS.error + 3 * NOTICE_MS_PER_EXTRA_SENTENCE },
    ]]);
    expect(notices.withAction).withContext('a notice with View').not.toHaveBeenCalled();
    expect(notices.success).not.toHaveBeenCalled();
    expect(notices.info).not.toHaveBeenCalled();
    expect([await storedStatus(landedId), await storedStatus(refusedId)]).toEqual(['completed', 'failed']);
    const stored = await firestoreService.getCollection<{ amount: number }>(`users/${uid}/transactions`);
    expect(stored.filter((t) => t.amount === 640.42).length).withContext('the doubted row in the ledger').toBe(1);
  }, 30000);

  it('raises one notice when a drain lands two receipts, one with a doubted type, and its View opens the doubted row by the id the ledger holds', async () => {
    const notices = noticesInEnglish();
    const row = (amount: number, description: string, type?: number) => ({
      date: new Date(2026, 5, 15), description, amount, type: 'income' as const,
      currency: 'USD', confidence: 0.9, source: 'cloud' as const, suggestedCategoryId: 'salary',
      ...(type === undefined ? {} : { fieldConfidence: { type } }),
    });
    ai.processReceipt.and.callFake(async (file) => ({
      transactions: [file.name === 'doubted.jpg' ? row(641.43, 'Smoke doubted of two', 0.5) : row(641.44, 'Smoke sure of two')],
      source: 'cloud', confidence: 0.9, processingTimeMs: 1,
    }));
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    await queue.queueImages([receiptFile('sure.jpg'), receiptFile('doubted.jpg')]);

    await queue.syncQueue();
    await waitFor(() => notices.withAction.calls.any());

    expect(notices.withAction.calls.allArgs().map(([message, action]) => [message, action]))
      .toEqual([['2 transactions imported. 1 row needs a second look.', 'View']]);
    expect(notices.success).not.toHaveBeenCalled();
    expect(notices.info).not.toHaveBeenCalled();
    expect(notices.error).not.toHaveBeenCalled();

    const notice = notices.withAction.calls.mostRecent().returnValue as jasmine.SpyObj<ActionNotice>;
    notice.onAction.calls.mostRecent().args[0]();
    const stored = await firestoreService.getCollection<{ id: string; amount: number }>(`users/${uid}/transactions`);
    const doubted = stored.find((t) => t.amount === 641.43);
    expect(doubted).toBeDefined();
    expect(navigate).toHaveBeenCalledOnceWith(['/transactions'], { queryParams: { tx: doubted?.id } });
  }, 30000);

  it('a drain whose providers are not up leaves the scan pending, its retries unspent', async () => {
    reads(864.2, 'Smoke providers not up');
    const id = await queue.queueImage(receiptFile('waiting.jpg'));
    await queue.updateImageStatus(id, 'processing');

    ai.cloudProvidersReady.and.resolveTo(false);
    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));

    await waitFor(async () => (await queue.peekQueuedImage(id))?.status === 'pending');
    const entry = await queue.peekQueuedImage(id);
    expect(entry?.retryCount)
      .withContext('handed back out of the processing status syncQueue leaves it in, so the poll saw a real change, with no retry spent')
      .toBe(0);
    expect(entry?.lastError).toBeUndefined();
    expect(ai.cloudProvidersReady).toHaveBeenCalled();
    expect(ai.processReceipt).not.toHaveBeenCalled();

    const imports = await firestoreService.getCollection<{ fileName: string }>(`users/${uid}/imports`);
    expect(imports.some((i) => i.fileName === 'waiting.jpg')).toBeFalse();
  }, 20000);

  it('leaves a failed Import History record when a queued receipt reads nothing', async () => {
    ai.processReceipt.and.resolveTo({ transactions: [], source: 'cloud', confidence: 0, processingTimeMs: 1 });
    const id = await queue.queueImage(receiptFile('blank.jpg'));

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.peekQueuedImage(id))?.status === 'failed');

    await waitFor(async () => {
      const imports = await firestoreService.getCollection<{ door?: string; errorType?: string; fileName: string }>(
        `users/${uid}/imports`,
      );
      return imports.some((i) => i.fileName === 'blank.jpg' && i.door === 'queue' && i.errorType === 'nothing_extracted');
    });
    expect(TestBed.inject(AnalyticsService).trackReceiptImport).not.toHaveBeenCalled();
  }, 20000);

  it('stores the location a queued receipt printed, through the one mapper', async () => {
    ai.processReceipt.and.resolveTo({
      transactions: [{
        date: new Date(2026, 5, 15), description: 'Smoke located', amount: 88.8, type: 'income',
        currency: 'USD', confidence: 0.9, source: 'cloud', suggestedCategoryId: 'salary',
        location: { name: 'Shibuya 1-2-3', country: 'JP' }, tags: ['trip'],
      }],
      source: 'cloud', confidence: 0.9, processingTimeMs: 1,
    });
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{
      amount: number; location?: { name: string; country?: string }; tags?: string[]; period?: unknown;
    }>(`users/${uid}/transactions`);
    const row = stored.find((t) => t.amount === 88.8);
    expect(row?.location).toEqual({ name: 'Shibuya 1-2-3', country: 'JP' });
    expect(row?.tags).toEqual(['trip']);
    expect(row && 'period' in row).toBeFalse();
  }, 20000);

  it('stores a queued on-device refund as income on the income catch-all, its grades unwritten', async () => {
    ai.processReceipt.and.resolveTo({
      transactions: [{
        date: new Date(2026, 5, 15), description: 'Smoke on-device refund', amount: 14.03, type: 'income',
        currency: 'USD', confidence: 0.9, source: 'native', categoryAttempted: false,
        fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 },
      }],
      source: 'native', confidence: 0.9, processingTimeMs: 1,
    });
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{
      description: string; amount: number; type: string; categoryId: string;
    }>(`users/${uid}/transactions`);
    const row = stored.find((t) => t.description === 'Smoke on-device refund');
    expect(row).toBeDefined();
    expect(row && [row.type, row.categoryId, row.amount])
      .withContext('the regex lane\'s refund, no category tried and its type doubted, graded against the shipped catalogue as a launch\'s drain is')
      .toEqual(['income', 'other_income', 14.03]);
    expect(row && 'fieldConfidence' in row).toBeFalse();
  }, 20000);

  it('drains a refund the cloud read off one photo as income through the real strategy, its type grade unwritten', async () => {
    processor.ngOnDestroy();
    queue.ngOnDestroy();
    await configure({
      strategy: 'real',
      parsed: {
        merchant: 'Smoke cloud refund',
        amount: 14.03,
        type: 'income',
        currency: 'USD',
        date: new Date(2026, 5, 15),
        suggestedCategory: 'food_groceries',
        confidence: 0.85,
        fieldConfidence: { amount: 0.9, date: 0.9, type: MODEL_INCOME_GRADE },
      },
    });
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{
      description: string; amount: number; type: string; categoryId: string;
    }>(`users/${uid}/transactions`);
    const row = stored.find((t) => t.description === 'Smoke cloud refund');
    expect(row).toBeDefined();
    expect(row && [row.type, row.categoryId, row.amount])
      .withContext('the single-photo reader\'s refund: income, its type graded for review, named for the expense side as a refund of groceries is')
      .toEqual(['income', 'other_income', 14.03]);
    expect(row && 'fieldConfidence' in row).toBeFalse();
  }, 20000);

  it('a drained refund\'s one notice says it landed and needs a second look, and the row is stored as income with no grades', async () => {
    processor.ngOnDestroy();
    queue.ngOnDestroy();
    await configure({
      strategy: 'real',
      parsed: {
        merchant: 'Smoke asked refund',
        amount: 27.6,
        type: 'income',
        currency: 'USD',
        date: new Date(2026, 5, 15),
        suggestedCategory: 'food_groceries',
        confidence: 0.85,
        fieldConfidence: { amount: 0.9, date: 0.9, type: MODEL_INCOME_GRADE },
      },
    });
    (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(
      catalogTranslator('en', { strict: true }),
    );
    const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
    const raised = (): number =>
      notifications.withAction.calls.count() + notifications.info.calls.count() + notifications.success.calls.count() + notifications.error.calls.count();
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0 && raised() > 0);

    expect(notifications.withAction)
      .withContext('one notice of two sentences, up for the second: the imported count, then how many rows need a second look')
      .toHaveBeenCalledOnceWith('1 transaction imported. 1 row needs a second look.', 'View', {
        durationMs: NOTIFICATION_DURATION_MS.info + NOTICE_MS_PER_EXTRA_SENTENCE,
        announcement: '1 transaction imported. 1 row needs a second look. View opens it.',
      });
    expect(raised()).withContext('and no other notice for the receipt').toBe(1);

    const stored = await firestoreService.getCollection<{
      description: string; amount: number; type: string; categoryId: string;
    }>(`users/${uid}/transactions`);
    const row = stored.find((t) => t.description === 'Smoke asked refund');
    expect(row).toBeDefined();
    expect(row && [row.type, row.categoryId, row.amount])
      .withContext('written unreviewed, as income on the income catch-all')
      .toEqual(['income', 'other_income', 27.6]);
    expect(row && 'fieldConfidence' in row).withContext('the doubt is said, not stored').toBeFalse();
  }, 20000);

  it('drains a queued receipt whose engine doubted the date into a transaction dated at drain time', async () => {
    const testStart = Date.now();
    ai.processReceipt.and.resolveTo({
      transactions: [{
        date: new Date(2020, 0, 1), description: 'Smoke doubted date', amount: 64.19, type: 'income',
        currency: 'USD', confidence: 0.9, source: 'cloud', suggestedCategoryId: 'salary',
        fieldConfidence: { date: 0.3 },
      }],
      source: 'cloud', confidence: 0.9, processingTimeMs: 1,
    });
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{ amount: number; date: Timestamp }>(
      `users/${uid}/transactions`,
    );
    const row = stored.find((t) => t.amount === 64.19);
    expect(row?.date.toMillis())
      .withContext('no clock is mocked beside the Firebase SDK\'s timers, so the stored date is held to the drain\'s start, never the doubted reading')
      .toBeGreaterThanOrEqual(testStart);
  }, 20000);

  it('drains a confident queued date into the transaction unchanged', async () => {
    const original = new Date(2026, 5, 15);
    ai.processReceipt.and.resolveTo({
      transactions: [{
        date: original, description: 'Smoke confident date', amount: 73.28, type: 'income',
        currency: 'USD', confidence: 0.9, source: 'cloud', suggestedCategoryId: 'salary',
        fieldConfidence: { date: 0.9 },
      }],
      source: 'cloud', confidence: 0.9, processingTimeMs: 1,
    });
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{ amount: number; date: Timestamp }>(
      `users/${uid}/transactions`,
    );
    const row = stored.find((t) => t.amount === 73.28);
    expect(row?.date.toMillis()).toBe(original.getTime());
  }, 20000);

  it('writes a queued yen fraction whole', async () => {
    reads(179.4, 'Queued yen', 'JPY');
    const id = await queue.queueImage(receiptFile());

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{
      amount: number; currency: string; description: string;
    }>(`users/${uid}/transactions`);
    const row = stored.find((t) => t.description === 'Queued yen');
    expect(row?.amount).toBe(179);
    expect(row?.currency).toBe('JPY');
  }, 20000);

  it('a drained receipt lands with its photo attached', async () => {
    reads(311.11, 'Smoke queued photo');
    const photo = markedFile(0x41);
    const id = await queue.queueImage(photo);

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    const stored = await firestoreService.getCollection<{
      amount: number; receiptUrls?: string[]; receiptCount?: number;
    }>(`users/${uid}/transactions`);
    const row = stored.find((t) => t.amount === 311.11);
    expect(row?.receiptUrls?.length).toBe(1);
    expect(row?.receiptCount).toBe(1);

    const rowId = await queueRowTxId({ id, rowSeed: (await queue.peekQueuedImage(id))?.rowSeed }, 0);
    expect(rowId).toMatch(/^[0-9a-f]{32}$/);
    await expectAsync(getMetadata(ref(storage, `users/${uid}/receipts/${rowId}`))).toBeResolved();
    const uploaded = await getBytes(ref(storage, `users/${uid}/receipts/${rowId}`));
    expect([...new Uint8Array(uploaded)]).toEqual([...new Uint8Array(await photo.arrayBuffer())]);
  }, 30000);

  it('re-uploads into the same slot on a replay', async () => {
    reads(412.12, 'Smoke replay slot');
    const id = await queue.queueImage(markedFile(0x42));
    const rowId = await queueRowTxId({ id, rowSeed: (await queue.peekQueuedImage(id))?.rowSeed }, 0);
    const objectsForRow = async (): Promise<string[]> => {
      const listed = await listAll(ref(storage, `users/${uid}/receipts`));
      return listed.items.map((i) => i.name).filter((name) => name.startsWith(rowId));
    };

    spyOn(firestoreService, 'setDocument').and.rejectWith(new Error('Interrupted'));
    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.peekQueuedImage(id))?.status === 'failed');
    expect(await objectsForRow()).toEqual([rowId]);

    await queue.updateImageStatus(id, 'processing');
    processor.ngOnDestroy();
    queue.ngOnDestroy();
    await configure();

    const [reclaimed] = await queue.getPendingImages();
    expect(reclaimed?.id).toBe(id);

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.getPendingImages()).length === 0);

    expect(await objectsForRow()).toEqual([rowId]);
    const stored = await firestoreService.getCollection<{
      amount: number; receiptUrls?: string[];
    }>(`users/${uid}/transactions`);
    expect(stored.find((t) => t.amount === 412.12)?.receiptUrls?.length).toBe(1);
  }, 45000);

  it('one refused row does not fail the image, and its photo lands on the next row', async () => {
    const row = (description: string, amount: number, currency = 'USD') => ({
      date: new Date(2026, 5, 15),
      description,
      amount,
      type: 'income' as const,
      currency,
      confidence: 0.9,
      source: 'cloud' as const,
      suggestedCategoryId: 'salary',
    });
    ai.processReceipt.and.resolveTo({
      transactions: [
        row('Smoke refused first', 0.4, 'JPY'),
        row('Smoke refused second', 55.55),
        row('Smoke refused last', 66.66),
      ],
      source: 'cloud', confidence: 0.9, processingTimeMs: 1,
    });
    const id = await queue.queueImage(markedFile(0x44));

    window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
    await waitFor(async () => (await queue.peekQueuedImage(id))?.status === 'completed');

    const stored = await firestoreService.getCollection<{
      description: string; receiptUrls?: string[];
    }>(`users/${uid}/transactions`);
    const drained = stored.filter((t) => t.description.startsWith('Smoke refused'));
    expect(drained.map((t) => t.description).sort()).toEqual([
      'Smoke refused last', 'Smoke refused second',
    ]);
    expect(
      drained.filter((t) => t.receiptUrls?.length === 1).map((t) => t.description),
    ).toEqual(['Smoke refused second']);
  }, 30000);

  it('leaves a queued receipt pending when the device comes online with Auto-sync off, until a sync is asked for by hand', async () => {
    autoSyncSwitch(false);
    reads(918.27, 'Smoke Auto-sync off');
    const id = await queue.queueImage(receiptFile('auto-sync-off.jpg'));
    await waitFor(() => queue.hasPendingItems());

    window.dispatchEvent(new Event('online'));
    expect(queue.isSyncing()).withContext('a sync, which the event would have started as it was heard').toBeFalse();
    expect(await storedStatus(id))
      .withContext('the receipt in the queue\'s own store, after the event')
      .toBe('pending');
    expect(ai.processReceipt).withContext('the reading of the photo, not asked for').not.toHaveBeenCalled();

    await queue.syncQueue();
    await waitFor(async () => (await storedStatus(id)) === 'completed');
    const stored = await firestoreService.getCollection<{ amount: number }>(`users/${uid}/transactions`);
    expect(stored.filter((t) => t.amount === 918.27).length)
      .withContext('the rows the sync by hand wrote, the switch still off')
      .toBe(1);
  }, 30000);

  it('drains a queued receipt when the device comes online with Auto-sync on, as the switch stands at that moment', async () => {
    const setAutoSync = autoSyncSwitch(false);
    reads(827.19, 'Smoke Auto-sync on');
    const id = await queue.queueImage(receiptFile('auto-sync-on.jpg'));
    await waitFor(() => queue.hasPendingItems());

    setAutoSync(true);
    window.dispatchEvent(new Event('online'));
    await waitFor(async () => (await storedStatus(id)) === 'completed');
    const stored = await firestoreService.getCollection<{ amount: number }>(`users/${uid}/transactions`);
    expect(stored.filter((t) => t.amount === 827.19).length)
      .withContext('the rows the event\'s own drain wrote')
      .toBe(1);
  }, 30000);

  it('says how many of a queued receipt\'s transactions are in when a later row does not land, finds the landed row in the ledger on the next try instead of writing it again, and says both are in once the rest lands', async () => {
    const notices = noticesInEnglish();
    const row = (amount: number, description: string) => ({
      date: new Date(2026, 5, 15),
      description,
      amount,
      type: 'income' as const,
      currency: 'USD',
      confidence: 0.9,
      source: 'cloud' as const,
      suggestedCategoryId: 'salary',
    });
    ai.processReceipt.and.resolveTo({
      transactions: [row(451.11, 'Smoke half landed, first'), row(451.22, 'Smoke half landed, second')],
      source: 'cloud',
      confidence: 0.9,
      processingTimeMs: 1,
    });
    const ledger = TestBed.inject(TransactionService);
    const write = ledger.addTransaction.bind(ledger);
    let refusing = true;
    const writes = spyOn(ledger, 'addTransaction').and.callFake((dto, options) =>
      refusing && dto.description === 'Smoke half landed, second'
        ? Promise.reject(new Error('Firestore down'))
        : write(dto, options),
    );
    const stored = async (amount: number): Promise<number> =>
      (await firestoreService.getCollection<{ amount: number }>(`users/${uid}/transactions`))
        .filter((t) => t.amount === amount).length;
    const HALF = '1 queued receipt was partly imported and couldn\'t be finished. It stays in the queue for another try.';
    const THREE_SENTENCES = { durationMs: NOTIFICATION_DURATION_MS.error + 2 * NOTICE_MS_PER_EXTRA_SENTENCE };
    const TWO_SENTENCES = { durationMs: NOTIFICATION_DURATION_MS.error + NOTICE_MS_PER_EXTRA_SENTENCE };
    const id = await queue.queueImage(receiptFile('half.jpg'));

    for (const tries of [1, 2]) {
      notices.error.calls.reset();
      await queue.syncQueue();
      await waitFor(() => notices.error.calls.any());

      expect(notices.error.calls.allArgs()).withContext(`the error notices of try ${tries}`).toEqual([tries === 1
        ? [`1 transaction imported. ${HALF}`, THREE_SENTENCES]
        : [HALF, TWO_SENTENCES]]);
      const entry = await queue.peekQueuedImage(id);
      expect([entry?.status, entry?.retryCount]).withContext(`the stored entry after try ${tries}`).toEqual(['failed', tries]);
      expect([await stored(451.11), await stored(451.22)]).withContext(`the two rows in the ledger after try ${tries}`).toEqual([1, 0]);
    }
    expect(writes.calls.allArgs().filter(([dto]) => dto.description === 'Smoke half landed, first').length)
      .withContext('writes of the row that landed on the first try, over both tries')
      .toBe(1);
    expect(notices.success).withContext('a notice that the receipt was imported, while half of it was not').not.toHaveBeenCalled();

    refusing = false;
    await queue.syncQueue();
    await waitFor(() => notices.success.calls.any());

    expect(notices.success.calls.allArgs()).withContext('the notice once the rest landed').toEqual([['2 transactions imported.']]);
    expect(await storedStatus(id)).withContext('the entry in the queue\'s own store').toBe('completed');
    expect([await stored(451.11), await stored(451.22)]).withContext('the two rows in the ledger, each once').toEqual([1, 1]);
  }, 45000);

  it('remembers in the queue\'s own store that a row landed, so a last try whose read throws says to check it and not to scan again, and the next sync counts the receipt as partly in', async () => {
    const notices = noticesInEnglish();
    const row = (amount: number, description: string) => ({
      date: new Date(2026, 5, 15),
      description,
      amount,
      type: 'income' as const,
      currency: 'USD',
      confidence: 0.9,
      source: 'cloud' as const,
      suggestedCategoryId: 'salary',
    });
    ai.processReceipt.and.resolveTo({
      transactions: [row(452.11, 'Smoke remembered, first'), row(452.22, 'Smoke remembered, second')],
      source: 'cloud',
      confidence: 0.9,
      processingTimeMs: 1,
    });
    const ledger = TestBed.inject(TransactionService);
    const write = ledger.addTransaction.bind(ledger);
    spyOn(ledger, 'addTransaction').and.callFake((dto, options) =>
      dto.description === 'Smoke remembered, second' ? Promise.reject(new Error('Firestore down')) : write(dto, options),
    );
    const TWO_SENTENCES = { durationMs: NOTIFICATION_DURATION_MS.error + NOTICE_MS_PER_EXTRA_SENTENCE };
    const id = await queue.queueImage(receiptFile('remembered.jpg'));

    await queue.syncQueue();
    await waitFor(() => notices.error.calls.any());
    const first = await queue.peekQueuedImage(id);
    expect([first?.status, first?.retryCount, first?.landed]).withContext('the stored entry after the try that landed a row').toEqual(['failed', 1, 1]);

    ai.processReceipt.and.rejectWith(new Error('AI_CLOUD_UNAVAILABLE'));
    for (let tries = 2; tries <= MAX_RETRY_COUNT; tries++) {
      notices.error.calls.reset();
      await queue.syncQueue();
      await waitFor(() => notices.error.calls.any());
    }

    expect(notices.error.calls.allArgs()).withContext('the notice of the try that spent the last').toEqual([[
      `1 queued receipt was partly imported and couldn't be finished after ${MAX_RETRY_COUNT} tries. Check its transactions against the receipt and add what is missing.`,
      TWO_SENTENCES,
    ]]);
    const last = await queue.peekQueuedImage(id);
    expect([last?.status, last?.retryCount, last?.landed]).withContext('the stored entry out of tries').toEqual(['failed', MAX_RETRY_COUNT, 1]);
    expect(await queue.syncQueue()).withContext('the next sync').toEqual({ sent: 0, failed: 1, brokeOff: false, partly: 1 });
  }, 45000);

  it('says a receipt whose last try the launch sweep charged is out of tries when the device comes online, before the receipt handed over beside it has been read', async () => {
    autoSyncSwitch(true);
    const spent = await queue.queueImage(receiptFile('spent.jpg'));
    for (let tries = 1; tries < MAX_RETRY_COUNT; tries++) await queue.updateImageStatus(spent, 'failed', 'AI_CLOUD_UNAVAILABLE');
    await queue.updateImageStatus(spent, 'processing');
    processor.ngOnDestroy();
    queue.ngOnDestroy();
    await configure();
    const swept = await queue.peekQueuedImage(spent);
    expect([swept?.status, swept?.retryCount]).withContext('the entry the launch found half read').toEqual(['pending', MAX_RETRY_COUNT]);

    const notices = noticesInEnglish();
    let answer: (read: Awaited<ReturnType<AIStrategyService['processReceipt']>>) => void = () => undefined;
    ai.processReceipt.and.returnValue(new Promise(resolve => (answer = resolve)));
    const fresh = await queue.queueImage(receiptFile('fresh.jpg'));
    await waitFor(() => queue.hasPendingItems());

    window.dispatchEvent(new Event('online'));
    await waitFor(() => notices.error.calls.any());

    expect(notices.error.calls.allArgs())
      .withContext('the reconnect\'s notice')
      .toEqual([[
        `1 queued receipt couldn't be imported after ${MAX_RETRY_COUNT} tries. Scan it again.`,
        { durationMs: NOTIFICATION_DURATION_MS.error + NOTICE_MS_PER_EXTRA_SENTENCE },
      ]]);
    expect(notices.info).withContext('a notice of how many went to the reader, which nobody asked for').not.toHaveBeenCalled();
    expect(notices.success).withContext('a receipt\'s own notice, with its read still out').not.toHaveBeenCalled();
    expect(await storedStatus(fresh)).withContext('the receipt handed over beside it').toBe('processing');
    await waitFor(() => counts().failed === 1);
    expect(counts()).withContext('the card\'s counts while the read is out').toEqual({ waiting: 0, reading: 1, failed: 1 });

    answer({
      transactions: [{
        date: new Date(2026, 5, 15),
        description: 'Smoke read after the reconnect notice',
        amount: 733.19,
        type: 'income',
        currency: 'USD',
        confidence: 0.9,
        source: 'cloud',
        suggestedCategoryId: 'salary',
      }],
      source: 'cloud',
      confidence: 0.9,
      processingTimeMs: 1,
    });
    await waitFor(() => notices.success.calls.any());

    expect(notices.success.calls.allArgs()).withContext('the read receipt\'s own notice, after it').toEqual([['1 transaction imported.']]);
    expect(await storedStatus(spent)).withContext('the receipt out of tries, which no read was asked for').toBe('failed');
    expect(ai.processReceipt).withContext('reads asked for').toHaveBeenCalledTimes(1);
  }, 45000);

  describe('a second account signing in while a receipt is being read', () => {
    /**
     * The session itself moves, on the Auth emulator, so the rules would take
     * the second account's writes: the case runs on a client of its own, put
     * in place of the suite's for the services it builds, and afterEach hands
     * the suite's back and deletes it.
     */
    let caseApp: FirebaseApp | undefined;
    let suiteFirestore: typeof firestore;
    let suiteStorage: typeof storage;

    beforeEach(() => {
      suiteFirestore = firestore;
      suiteStorage = storage;
    });

    afterEach(async () => {
      firestore = suiteFirestore;
      storage = suiteStorage;
      signedInAs.set(uid);
      const closing = caseApp;
      caseApp = undefined;
      if (closing) await deleteApp(closing).catch(() => undefined);
    });

    it('writes no row and no photo under the account that signed in on the Auth emulator while the stand-in provider was answering, raises no notice, and leaves the receipt pending for its owner', async () => {
      processor.ngOnDestroy();
      queue.ngOnDestroy();
      caseApp = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' },
        `offline-queue-smoke-switch-${Date.now()}`,
      );
      const caseAuth = getAuth(caseApp);
      connectAuthEmulator(caseAuth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(caseApp);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      storage = getStorage(caseApp);
      connectStorageEmulator(storage, STORAGE_HOST, STORAGE_PORT);
      const owner = (await signInAnonymously(caseAuth)).user.uid;
      signedInAs.set(owner);

      let answer: (read: Awaited<ReturnType<AIStrategyService['processReceipt']>>) => void = () => undefined;
      ai.processReceipt.and.returnValue(new Promise(resolve => (answer = resolve)));
      await configure();
      await queue.clearAll();
      const notices = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;

      const id = await queue.queueImage(markedFile(0x51, 'switched.jpg'));
      const rowId = await queueRowTxId({ id, rowSeed: (await queue.peekQueuedImage(id))?.rowSeed }, 0);
      window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
      await waitFor(() => ai.processReceipt.calls.count() === 1);

      await signOut(caseAuth);
      const second = (await signInAnonymously(caseAuth)).user.uid;
      expect(second).withContext('the account that signed in, which is not the receipt\'s').not.toBe(owner);
      signedInAs.set(second);

      answer({
        transactions: [{
          date: new Date(2026, 5, 15),
          description: 'Smoke switched account',
          amount: 642.42,
          type: 'income',
          currency: 'USD',
          confidence: 0.9,
          source: 'cloud',
          suggestedCategoryId: 'salary',
        }],
        source: 'cloud',
        confidence: 0.9,
        processingTimeMs: 1,
      });
      await waitFor(async () => (await storedStatus(id)) !== 'processing');
      await new Promise(resolve => setTimeout(resolve, 500));

      expect(await storedStatus(id)).withContext('the receipt in the queue\'s own store').toBe('pending');
      expect((await queue.peekQueuedImage(id))?.userId).withContext('whose receipt it still is').toBe(owner);
      expect((await queue.peekQueuedImage(id))?.retryCount ?? 0).withContext('tries spent').toBe(0);
      const landed = await firestoreService.getCollection<{ amount: number }>(`users/${second}/transactions`);
      expect(landed).withContext('rows in the ledger of the account that signed in, which the rules let it read').toEqual([]);
      const photos = await listAll(ref(storage, `users/${second}/receipts`));
      expect(photos.items.map(item => item.name))
        .withContext(`photos under the account that signed in, where the row ${rowId} would have put one`)
        .toEqual([]);
      expect(notices.success).withContext('a notice that the receipt was imported').not.toHaveBeenCalled();
      expect(notices.info).withContext('a notice asking about a type').not.toHaveBeenCalled();
      expect(notices.error).withContext('a notice that the receipt was not imported').not.toHaveBeenCalled();
    }, 45000);
  });
});
