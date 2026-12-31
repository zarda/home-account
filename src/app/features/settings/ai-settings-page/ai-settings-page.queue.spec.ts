import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { IDBPDatabase, openDB } from 'idb';

import { AiSettingsPageComponent } from './ai-settings-page.component';
import { AIStrategyService } from '../../../core/services/ai-strategy.service';
import { PwaService } from '../../../core/services/pwa.service';
import { DB_NAME, OfflineQueueService } from '../../../core/services/offline-queue.service';
import { OfflineQueueProcessorService } from '../../../core/services/offline-queue-processor.service';
import { TransactionService } from '../../../core/services/transaction.service';
import { ReceiptAttempt, ReceiptAttemptService } from '../../../core/services/receipt-attempt.service';
import { CategoryService } from '../../../core/services/category.service';
import { CloudLLMProviderService } from '../../../core/services/cloud-llm-provider.service';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryMemoryService } from '../../../core/services/category-memory.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { ProviderKeyService } from '../../../core/services/provider-key.service';
import { ActionNotice, NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { catalogTranslationStub, provideNoMotion } from '../../../core/services/testing';

describe('AiSettingsPageComponent over the real offline queue, on the browser\'s own IndexedDB with nothing reading the receipts unless a case starts the reader', () => {
  const ACCOUNT = 'queue-card-account';
  const CLOSED = 'The queue was closed so another tab could update it. Reload this page to see it again.';
  let fixture: ComponentFixture<AiSettingsPageComponent>;
  let queue: OfflineQueueService;
  let online: WritableSignal<boolean>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let strategy: jasmine.SpyObj<AIStrategyService>;

  async function waitFor(pred: () => boolean, timeout = 3000): Promise<void> {
    const start = Date.now();
    while (!pred()) {
      if (Date.now() - start > timeout) throw new Error('timed out waiting for condition');
      await new Promise((r) => setTimeout(r, 5));
    }
  }

  function receipt(name: string): File {
    return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/jpeg' });
  }

  function button(label: string): HTMLButtonElement {
    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'));
    const found = buttons.find(candidate => candidate.textContent?.trim().endsWith(label));
    if (!found) throw new Error(`no ${label} button`);
    return found;
  }

  /** Whether the button is held, and the words of each element it names as its description, or null. */
  function standing(label: string): { held: boolean; describedBy: string[] | null } {
    fixture.detectChanges();
    const control = button(label);
    const ids = control.getAttribute('aria-describedby');
    return {
      held: control.getAttribute('aria-disabled') === 'true',
      describedBy: ids === null ? null : ids.split(' ').map(id => {
        const lines = (fixture.nativeElement as HTMLElement).querySelectorAll(`[id="${id}"]`);
        expect(lines.length).withContext(`elements with the id ${id}`).toBe(1);
        return lines[0]?.textContent?.trim() ?? '';
      }),
    };
  }

  beforeEach(async () => {
    online = signal(true);
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info', 'withAction']);
    strategy = jasmine.createSpyObj<AIStrategyService>('AIStrategyService', [
      'preferences', 'updatePreferences', 'canUseCloud', 'canUseNative', 'canUseAppleIntelligence',
      'useNativeOCR', 'platform', 'applyProviderKey', 'cloudProvidersReady', 'processReceipt',
    ]);
    strategy.preferences.and.returnValue({ autoSync: true } as ReturnType<AIStrategyService['preferences']>);
    strategy.canUseCloud.and.returnValue(true);
    strategy.canUseNative.and.returnValue(false);
    strategy.canUseAppleIntelligence.and.returnValue(false);
    strategy.useNativeOCR.and.returnValue(false);
    strategy.platform.and.returnValue('web');
    strategy.cloudProvidersReady.and.resolveTo(true);
    const ledger = jasmine.createSpyObj<TransactionService>('TransactionService', ['addTransaction', 'hasTransaction']);
    ledger.hasTransaction.and.resolveTo(false);
    ledger.addTransaction.and.resolveTo('new-id');
    const attempts = jasmine.createSpyObj<ReceiptAttemptService>('ReceiptAttemptService', ['begin']);
    attempts.begin.and.returnValue(
      jasmine.createSpyObj<ReceiptAttempt>('ReceiptAttempt', ['succeeded', 'failed', 'queued']),
    );
    const cloud = jasmine.createSpyObj<CloudLLMProviderService>('CloudLLMProviderService', ['isProviderAvailable']);
    cloud.isProviderAvailable.and.returnValue(false);
    const keys = jasmine.createSpyObj<ProviderKeyService>(
      'ProviderKeyService', ['resolve', 'getKey', 'setKey'], { loadFailed: signal(false), keys: signal(null) },
    );
    keys.resolve.and.resolveTo({});
    const categoryMemory = jasmine.createSpyObj<CategoryMemoryService>(
      'CategoryMemoryService', ['ensureLoaded', 'clear'], { rememberedCount: signal(0) },
    );
    categoryMemory.ensureLoaded.and.resolveTo(undefined);
    const tagMemory = jasmine.createSpyObj<TagMemoryService>(
      'TagMemoryService', ['ensureLoaded', 'clear'], { rememberedCount: signal(0) },
    );
    tagMemory.ensureLoaded.and.resolveTo(undefined);
    const user = {
      id: ACCOUNT,
      preferences: { baseCurrency: 'USD', language: 'en', dateFormat: 'MM/DD/YYYY', theme: 'system', defaultCategories: [] },
    };

    await TestBed.configureTestingModule({
      imports: [AiSettingsPageComponent, RouterTestingModule, HttpClientTestingModule],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: catalogTranslationStub('en') },
        { provide: AIStrategyService, useValue: strategy },
        { provide: TransactionService, useValue: ledger },
        { provide: ReceiptAttemptService, useValue: attempts },
        { provide: CategoryService, useValue: { categoriesOrDefaults: () => [] } },
        { provide: PwaService, useValue: { isOnline: online } },
        { provide: CloudLLMProviderService, useValue: cloud },
        { provide: AuthService, useValue: { userId: signal(ACCOUNT), currentUser: signal(user) } },
        { provide: ProviderKeyService, useValue: keys },
        { provide: CategoryMemoryService, useValue: categoryMemory },
        { provide: TagMemoryService, useValue: tagMemory },
        provideNoMotion(),
      ],
    }).compileComponents();

    queue = TestBed.inject(OfflineQueueService);
    await waitFor(() => queue.isReady());
    await queue.clearAll();
    fixture = TestBed.createComponent(AiSettingsPageComponent);
    fixture.detectChanges();
  });

  /** Clears what a closed queue held, which it cannot clear itself, over a handle of the case's own. */
  async function clearOverOwnHandle(): Promise<void> {
    const own = await openDB(DB_NAME);
    await own.clear('pending-images');
    await own.clear('sync-log');
    own.close();
  }

  afterEach(async () => {
    await (queue.closedForUpgrade() ? clearOverOwnHandle() : queue.clearAll());
    queue.ngOnDestroy();
  });

  /**
   * Holds every write and read of the queue's two stores until the function
   * answered is called, by a transaction of a second connection kept alive
   * request after request: IndexedDB runs transactions over one store in turn,
   * whichever connection they are of. Lets the transaction end and closes its
   * connection, so no handle is left open.
   */
  async function lockQueue(): Promise<() => Promise<void>> {
    const other = await openDB(DB_NAME);
    const lock = other.transaction(['pending-images', 'sync-log'], 'readwrite');
    let held = true;
    const kept = (async () => {
      while (held) await lock.objectStore('sync-log').get('none');
    })();
    return async () => {
      held = false;
      await kept;
      await lock.done;
      other.close();
    };
  }

  /**
   * Tells the queue's own handle that another tab asks for a newer version,
   * the event the browser sends every open handle then. No newer version is
   * asked for: that request waits for every handle on the database, one that
   * another spec left open included, and holds up each open after it.
   */
  function newerVersionAsked(): IDBPDatabase {
    const { db } = queue as unknown as { db: IDBPDatabase };
    (db as unknown as EventTarget).dispatchEvent(
      new IDBVersionChangeEvent('versionchange', { oldVersion: db.version, newVersion: db.version + 1 })
    );
    return db;
  }

  it('holds and describes Sync Now and Clear Queue by what the queue itself holds, through a queue, a sync, a failure and a loss of connection', async () => {
    const COUNT = (figure: number): string[] => [String(figure), 'pending items'];

    expect(standing('Sync Now')).withContext('nothing queued').toEqual({ held: true, describedBy: COUNT(0) });
    expect(standing('Clear Queue')).withContext('nothing queued').toEqual({ held: true, describedBy: COUNT(0) });

    const id = await queue.queueImage(receipt('a.jpg'));

    expect(standing('Sync Now')).withContext('one waiting').toEqual({ held: false, describedBy: null });
    expect(standing('Clear Queue')).withContext('one waiting').toEqual({ held: false, describedBy: null });

    button('Sync Now').click();
    await waitFor(() => queue.readingCount() === 1 && !queue.isSyncing());
    await waitFor(() => notifications.info.calls.any());

    expect(notifications.info.calls.allArgs()).toEqual([['Reading 1 queued receipt.']]);
    expect(standing('Sync Now')).withContext('one being read')
      .toEqual({ held: true, describedBy: [...COUNT(0), '1 being read'] });
    expect(standing('Clear Queue')).withContext('one being read').toEqual({ held: false, describedBy: null });

    await queue.updateImageStatus(id, 'failed', 'Firestore down');

    expect(standing('Sync Now')).withContext('one that could not be imported, which a sync takes again')
      .toEqual({ held: false, describedBy: null });

    online.set(false);

    const offline = standing('Sync Now');
    expect(offline.held).withContext('offline').toBeTrue();
    expect(offline.describedBy?.slice(0, 3)).withContext('offline')
      .toEqual([...COUNT(0), '1 couldn\'t be imported']);
    expect(offline.describedBy?.length).withContext('the count, its label, the failed line and the offline line').toBe(4);
    expect(standing('Clear Queue')).withContext('offline').toEqual({ held: false, describedBy: null });
  });

  it('holds and describes Sync Now by its own sync while the queue is still running it, the receipt that could not be imported left out', async () => {
    await queue.queueImage(receipt('a.jpg'));
    const failed = await queue.queueImage(receipt('b.jpg'));
    await queue.updateImageStatus(failed, 'failed', 'Firestore down');
    expect(standing('Sync Now')).withContext('one waiting, one that could not be imported').toEqual({ held: false, describedBy: null });
    const unlock = await lockQueue();

    try {
      button('Sync Now').click();
      await waitFor(() => queue.isSyncing());

      expect(standing('Sync Now')).withContext('its sync running').toEqual({ held: true, describedBy: ['1', 'pending items'] });
      expect(standing('Clear Queue')).withContext('a sync running').toEqual({ held: false, describedBy: null });
      expect((fixture.nativeElement as HTMLElement).textContent)
        .withContext('the line drawn, and not named').toContain('1 couldn\'t be imported');
      expect(queue.isSyncing()).withContext('the sync, still running').toBeTrue();
    } finally {
      await unlock();
    }

    await waitFor(() => !queue.isSyncing());
    expect(standing('Sync Now')).withContext('both being read')
      .toEqual({ held: true, describedBy: ['0', 'pending items', '2 being read'] });
  });

  it('holds both buttons, and says to reload, once another tab\'s newer version has closed the queue', async () => {
    const warned = spyOn(console, 'warn');
    await queue.queueImage(receipt('a.jpg'));
    expect(standing('Sync Now')).withContext('one waiting').toEqual({ held: false, describedBy: null });

    const handle = newerVersionAsked();

    expect(() => handle.transaction('sync-log')).withContext('a read on the handle the queue let go').toThrowError(/clos/);
    expect(queue.closedForUpgrade()).withContext('the queue, closed').toBeTrue();
    expect(warned).toHaveBeenCalledWith('[OfflineQueue] Closing so a newer version can open');
    const lines = ['1', 'pending items', CLOSED];
    expect(standing('Sync Now')).withContext('closed for an upgrade').toEqual({ held: true, describedBy: lines });
    expect(standing('Clear Queue')).withContext('closed for an upgrade').toEqual({ held: true, describedBy: lines });
  });

  it('says a receipt already out of tries in the singular, from the queue\'s own answer', async () => {
    const id = await queue.queueImage(receipt('a.jpg'));
    for (let i = 0; i < 3; i++) await queue.updateImageStatus(id, 'failed', 'Firestore down');
    fixture.detectChanges();

    button('Sync Now').click();
    await waitFor(() => notifications.error.calls.any());

    expect(notifications.error.calls.allArgs()).toEqual([
      ['1 queued receipt couldn\'t be imported after 3 tries. Scan it again.', { durationMs: 7000 }],
    ]);
    expect(notifications.info).not.toHaveBeenCalled();
  });

  it('says what Sync Now sent before any receipt can answer, so the notice that asks for a second look is the one left standing', async () => {
    const processor = TestBed.inject(OfflineQueueProcessorService);
    try {
      strategy.processReceipt.and.resolveTo({
        transactions: [{
          date: new Date(2026, 5, 15), description: 'Harbour Supplies', amount: 120.5, type: 'income',
          currency: 'USD', confidence: 0.9, source: 'cloud', fieldConfidence: { type: 0.5 },
        }],
        source: 'cloud', confidence: 0.9, processingTimeMs: 1,
      });
      const raised: string[] = [];
      for (const tone of ['success', 'error', 'info'] as const) {
        notifications[tone].and.callFake((message: string) => void raised.push(message));
      }
      const notice = jasmine.createSpyObj<ActionNotice>('ActionNotice', ['onAction', 'afterDismissed', 'onHold', 'dismiss']);
      notifications.withAction.and.callFake((message: string) => {
        raised.push(message);
        return notice;
      });
      await queue.queueImages([receipt('a.jpg'), receipt('b.jpg')]);
      fixture.detectChanges();

      button('Sync Now').click();
      await waitFor(() => notifications.withAction.calls.any());

      expect(raised).withContext('the page\'s notice, then the drain\'s').toEqual([
        'Reading 2 queued receipts.',
        '2 transactions imported. 2 rows need a second look.',
      ]);
    } finally {
      processor.ngOnDestroy();
    }
  });
});
