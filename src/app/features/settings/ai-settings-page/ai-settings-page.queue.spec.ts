import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';

import { AiSettingsPageComponent } from './ai-settings-page.component';
import { AIStrategyService } from '../../../core/services/ai-strategy.service';
import { PwaService } from '../../../core/services/pwa.service';
import { OfflineQueueService } from '../../../core/services/offline-queue.service';
import { CloudLLMProviderService } from '../../../core/services/cloud-llm-provider.service';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryMemoryService } from '../../../core/services/category-memory.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { ProviderKeyService } from '../../../core/services/provider-key.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { catalogTranslationStub, provideNoMotion } from '../../../core/services/testing';

describe('AiSettingsPageComponent over the real offline queue, on the browser\'s own IndexedDB with nothing reading the receipts', () => {
  const ACCOUNT = 'queue-card-account';
  let fixture: ComponentFixture<AiSettingsPageComponent>;
  let queue: OfflineQueueService;
  let online: WritableSignal<boolean>;
  let notifications: jasmine.SpyObj<NotificationService>;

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
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'error', 'info']);
    const strategy = jasmine.createSpyObj<AIStrategyService>('AIStrategyService', [
      'preferences', 'updatePreferences', 'canUseCloud', 'canUseNative', 'canUseAppleIntelligence',
      'useNativeOCR', 'platform', 'applyProviderKey',
    ]);
    strategy.preferences.and.returnValue({ autoSync: true } as ReturnType<AIStrategyService['preferences']>);
    strategy.canUseCloud.and.returnValue(true);
    strategy.canUseNative.and.returnValue(false);
    strategy.canUseAppleIntelligence.and.returnValue(false);
    strategy.useNativeOCR.and.returnValue(false);
    strategy.platform.and.returnValue('web');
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

  afterEach(async () => {
    await queue.clearAll();
    queue.ngOnDestroy();
  });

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
});
