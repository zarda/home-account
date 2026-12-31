import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, EnvironmentInjector, WritableSignal, createComponent, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatSelect, MatSelectChange } from '@angular/material/select';
import { By } from '@angular/platform-browser';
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
import { AnnouncerService } from '../../../core/services/announcer.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  expectBusyArcRecorded,
  expectBusyControl,
  accessibleName,
  afterTwoFrames,
  catalogTranslator,
  channels,
  computedAs,
  echoKey,
  headingOutline,
  holdsShownWords,
  provideNoMotion,
  ratio,
  runAxe,
  settleAnimations,
  shownRuns,
  summarizeViolations,
  withTheme,
  expectStandsAtShellEdge,
  PALETTES,
  inPalette,
  paintedBackground,
  tokenValue,
  withAppCascade,
} from '../../../core/services/testing';
import { DEFAULT_LLM_PROVIDER_PREFERENCES, ProviderSecrets } from '../../../models';
import { LLM_PROVIDERS } from '../../../core/config/llm-providers';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { OpenRouterConnectService } from '../../../core/services/openrouter-connect.service';
import { PageArrivalService } from '../../../core/services/page-arrival.service';
import { saveFailed } from '../../../core/services/testing/save-failed';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';

@Component({
  standalone: true,
  imports: [MatCardModule],
  template: '<mat-card><mat-card-header><h3 mat-card-title>A plain card</h3></mat-card-header></mat-card>',
})
class PlainCardHostComponent {}


describe('AiSettingsPageComponent', () => {
  let component: AiSettingsPageComponent;
  let fixture: ComponentFixture<AiSettingsPageComponent>;
  let strategyServiceMock: jasmine.SpyObj<AIStrategyService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let pwaServiceMock: jasmine.SpyObj<PwaService>;
  let offlineQueueServiceMock: jasmine.SpyObj<OfflineQueueService>;
  let cloudLLMProviderMock: jasmine.SpyObj<CloudLLMProviderService>;
  let authServiceMock: jasmine.SpyObj<AuthService>;
  let providerKeysMock: jasmine.SpyObj<ProviderKeyService>;
  let categoryMemoryMock: jasmine.SpyObj<CategoryMemoryService>;
  let tagMemoryMock: jasmine.SpyObj<TagMemoryService>;
  let rememberedCategories: WritableSignal<number>;
  let rememberedTags: WritableSignal<number>;
  let providerKeysLoadFailed: ReturnType<typeof signal<boolean>>;
  let providerKeysStored: ReturnType<typeof signal<ProviderSecrets | null>>;
  let announcerMock: jasmine.SpyObj<AnnouncerService>;

  beforeEach(async () => {
    strategyServiceMock = jasmine.createSpyObj('AIStrategyService', [
      'preferences',
      'updatePreferences',
      'canUseCloud',
      'canUseNative',
      'canUseAppleIntelligence',
      'useNativeOCR',
      'platform',
      'applyProviderKey',
    ]);
    strategyServiceMock.applyProviderKey.and.resolveTo(undefined);
    strategyServiceMock.preferences.and.returnValue({
      autoSync: true,
    });
    strategyServiceMock.canUseCloud.and.returnValue(true);
    strategyServiceMock.canUseNative.and.returnValue(false);
    strategyServiceMock.canUseAppleIntelligence.and.returnValue(false);
    strategyServiceMock.useNativeOCR.and.returnValue(false);
    strategyServiceMock.platform.and.returnValue('web');

    pwaServiceMock = jasmine.createSpyObj('PwaService', ['isOnline']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    pwaServiceMock.isOnline.and.returnValue(true);

    offlineQueueServiceMock = jasmine.createSpyObj('OfflineQueueService', [
      'pendingCount',
      'waitingCount',
      'readingCount',
      'failedCount',
      'closedForUpgrade',
      'isSyncing',
      'syncQueue',
      'clearAll',
    ]);
    offlineQueueServiceMock.pendingCount.and.returnValue(0);
    offlineQueueServiceMock.waitingCount.and.returnValue(0);
    offlineQueueServiceMock.readingCount.and.returnValue(0);
    offlineQueueServiceMock.failedCount.and.returnValue(0);
    offlineQueueServiceMock.closedForUpgrade.and.returnValue(false);
    offlineQueueServiceMock.isSyncing.and.returnValue(false);
    offlineQueueServiceMock.syncQueue.and.returnValue(Promise.resolve({ sent: 0, failed: 0, brokeOff: false }));
    offlineQueueServiceMock.clearAll.and.returnValue(Promise.resolve());

    cloudLLMProviderMock = jasmine.createSpyObj('CloudLLMProviderService', [
      'isProviderAvailable',
      'updateProviderApiKey',
    ]);
    cloudLLMProviderMock.isProviderAvailable.and.returnValue(false);

    providerKeysLoadFailed = signal(false);
    providerKeysStored = signal<ProviderSecrets | null>(null);
    providerKeysMock = jasmine.createSpyObj<ProviderKeyService>(
      'ProviderKeyService',
      ['resolve', 'getKey', 'setKey'],
      { loadFailed: providerKeysLoadFailed, keys: providerKeysStored }
    );
    providerKeysMock.resolve.and.resolveTo({});
    providerKeysMock.getKey.and.resolveTo(undefined);
    providerKeysMock.setKey.and.resolveTo(undefined);

    rememberedCategories = signal(0);
    categoryMemoryMock = jasmine.createSpyObj<CategoryMemoryService>(
      'CategoryMemoryService',
      ['ensureLoaded', 'clear'],
      { rememberedCount: rememberedCategories }
    );
    categoryMemoryMock.ensureLoaded.and.resolveTo(undefined);
    categoryMemoryMock.clear.and.resolveTo(undefined);

    rememberedTags = signal(0);
    tagMemoryMock = jasmine.createSpyObj<TagMemoryService>(
      'TagMemoryService',
      ['ensureLoaded', 'clear'],
      { rememberedCount: rememberedTags }
    );
    tagMemoryMock.ensureLoaded.and.resolveTo(undefined);
    tagMemoryMock.clear.and.resolveTo(undefined);

    authServiceMock = jasmine.createSpyObj('AuthService', ['currentUser', 'updateUserPreferences', 'updatePreferenceFields']);
    authServiceMock.currentUser.and.returnValue({
      preferences: {
        baseCurrency: 'USD',
        language: 'en',
        dateFormat: 'MM/DD/YYYY',
        theme: 'system',
        defaultCategories: [],
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a partial user: the page reads only its preferences
    } as any);
    authServiceMock.updateUserPreferences.and.returnValue(Promise.resolve());
    authServiceMock.updatePreferenceFields.and.returnValue(Promise.resolve());

    announcerMock = jasmine.createSpyObj('AnnouncerService', ['announce']);

    await TestBed.configureTestingModule({
      imports: [
        AiSettingsPageComponent,
        RouterTestingModule,
        HttpClientTestingModule,
      ],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: AIStrategyService, useValue: strategyServiceMock },
        { provide: PwaService, useValue: pwaServiceMock },
        { provide: OfflineQueueService, useValue: offlineQueueServiceMock },
        { provide: CloudLLMProviderService, useValue: cloudLLMProviderMock },
        { provide: AuthService, useValue: authServiceMock },
        { provide: AnnouncerService, useValue: announcerMock },
        { provide: ProviderKeyService, useValue: providerKeysMock },
        { provide: CategoryMemoryService, useValue: categoryMemoryMock },
        { provide: TagMemoryService, useValue: tagMemoryMock },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AiSettingsPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('stands at the shell\'s left edge, pads nothing inline and caps its width at 800px', () => {
    expectStandsAtShellEdge(fixture, '.ai-settings-page', '800px');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initial state', () => {
    it('should load preferences on init', () => {
      expect(strategyServiceMock.preferences).toHaveBeenCalled();
    });

    it('should have default autoSync enabled', () => {
      expect(component.autoSync()).toBeTrue();
    });
  });

  describe('auto sync toggle', () => {
    it('should update autoSync when toggled', () => {
      component.onAutoSyncChange(false);

      expect(component.autoSync()).toBeFalse();
      expect(strategyServiceMock.updatePreferences).toHaveBeenCalledWith({ autoSync: false });
    });
  });

  describe('the Auto sync switch (real template)', () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`is named by the words beside it, in ${locale}`, async () => {
        const translator = catalogTranslator(locale);
        const translation = TestBed.inject(TranslationService);
        spyOn(translation, 't').and.callFake(translator);
        translation.currentLocale.set(locale);
        translation.translationsVersion.update(version => version + 1);
        fixture.detectChanges();

        const row = (fixture.nativeElement as HTMLElement).querySelector('.auto-sync-row');
        const toggle = row?.querySelector('button[role="switch"]') ?? null;
        expect(toggle).withContext('the switch').not.toBeNull();
        if (!row || !toggle) return;
        expect(accessibleName(toggle)).toBe(catalogTranslator(locale, { strict: true })('aiPage.autoSync'));
        const violations = summarizeViolations(await runAxe(row));
        expect(violations.filter(line => line.startsWith('button-name'))).withContext(locale).toEqual([]);
      });
    }
  });

  describe('its edges under high contrast (real template)', () => {
    it("draws a provider card's border and the auto-sync row's rule at 3:1 in both high-contrast palettes", () => {
      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelectorAll('.info-row').length).withContext('the info rows are there').toBeGreaterThan(0);
      expect(page.querySelectorAll('.info-row:not(:last-child)').length)
        .withContext("each info row is its card's only row, so none draws the rule a row above another draws")
        .toBe(0);
      const edges = [
        ['a provider card', '.provider-card', 'border-top-color', '--border-primary'],
        ["the auto-sync row's rule", '.auto-sync-row', 'border-top-color', '--mat-sys-outline-variant'],
      ] as const;
      withAppCascade(() => {
        for (const { name, classes } of PALETTES.filter(palette => palette.classes.includes('high-contrast'))) {
          inPalette(classes, () => {
            settleAnimations(document);
            for (const [label, selector, property, token] of edges) {
              const node = page.querySelector<HTMLElement>(selector);
              expect(node).withContext(`${name}: ${label}`).not.toBeNull();
              if (!node) continue;
              const painted = getComputedStyle(node).getPropertyValue(property);
              expect(painted).withContext(`${name}: ${label} in the palette's own ${token}, settled`).toBe(tokenValue(token));
              const edge = channels(painted);
              expect(edge.alpha).withContext(`${name}: ${label} is opaque`).toBe(1);
              expect(ratio(edge.rgb, paintedBackground(node)))
                .withContext(`${name}: ${label} against the surface under it`)
                .toBeGreaterThanOrEqual(3);
            }
          });
        }
      });
    });
  });

  describe('RAG insights level', () => {
    function setPreferences(preferences: Record<string, unknown>): void {
      authServiceMock.currentUser.and.returnValue({
        preferences: {
          baseCurrency: 'USD',
          language: 'en',
          dateFormat: 'MM/DD/YYYY',
          theme: 'system',
          defaultCategories: [],
          ...preferences,
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a partial user: the page reads only its preferences
      } as any);
      component.ngOnInit();
    }

    it('loads off when the user has no RAG preferences', () => {
      expect(component.ragInsightsLevel()).toBe('off');
    });

    it('loads standard for the legacy boolean', () => {
      setPreferences({ enableRagInsights: true });
      expect(component.ragInsightsLevel()).toBe('standard');
    });

    it('loads an explicitly stored level', () => {
      setPreferences({ ragInsightsLevel: 'deep' });
      expect(component.ragInsightsLevel()).toBe('deep');
    });

    it('dual-writes the level and the legacy boolean on change', async () => {
      await component.onRagLevelChange({ value: 'light' } as MatSelectChange);

      expect(component.ragInsightsLevel()).toBe('light');
      expect(authServiceMock.updateUserPreferences).toHaveBeenCalledWith(
        jasmine.objectContaining({ ragInsightsLevel: 'light', enableRagInsights: true }));
    });

    it('maps off to a disabled legacy boolean', async () => {
      await component.onRagLevelChange({ value: 'off' } as MatSelectChange);

      expect(authServiceMock.updateUserPreferences).toHaveBeenCalledWith(
        jasmine.objectContaining({ ragInsightsLevel: 'off', enableRagInsights: false }));
    });

    it('ignores unknown levels without saving', async () => {
      await component.onRagLevelChange({ value: 'bogus' } as MatSelectChange);

      expect(authServiceMock.updateUserPreferences).not.toHaveBeenCalled();
      expect(component.ragInsightsLevel()).toBe('off');
    });
  });

  describe('storage card', () => {
    function findStorageCard(): HTMLElement {
      const cards = Array.from(
        fixture.nativeElement.querySelectorAll('mat-card')
      ) as HTMLElement[];
      const card = cards.find(
        (c) =>
          c.querySelector('.storage-icon') &&
          c.querySelector('.mat-mdc-card-title')?.textContent?.trim() === 'aiPage.storageInfo'
      );
      if (!card) throw new Error('Storage Info card not found');
      return card;
    }

    it('shows only the platform row once the cache row is removed', () => {
      const rows = findStorageCard().querySelectorAll('.info-row');

      expect(rows.length).toBe(1);
      expect(rows[0].querySelector('.info-label')!.textContent!.trim()).toBe('aiPage.platform');
      expect(fixture.nativeElement.textContent).not.toContain('aiPage.totalCache');
    });
  });

  describe('its headings (real template)', () => {
    it('titles each card one level under what heads it: each provider h3 under Cloud AI Providers, every other card h2 under the page', () => {
      cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);
      const configured = TestBed.createComponent(AiSettingsPageComponent);
      configured.detectChanges();
      const page = configured.nativeElement as HTMLElement;

      expect(headingOutline(page)).toEqual([
        'h1 aiPage.title',
        'h2 settings.cloudAiProviders',
        'h3 OpenRouter',
        'h3 Google Gemini',
        'h3 OpenAI (ChatGPT)',
        'h3 Anthropic Claude',
        'h2 settings.providerPreferences',
        'h2 aiPage.insightsSettings',
        'h2 aiPage.offlineQueue',
        'h2 aiPage.categoryMemoryTitle',
        'h2 aiPage.tagMemoryTitle',
        'h2 aiPage.storageInfo',
      ]);
      expect(Array.from(page.querySelectorAll('.mat-mdc-card-title'), title => title.tagName))
        .withContext("every card's own title is one of those headings, Provider preferences shown as two providers are set")
        .toEqual(['H3', 'H3', 'H3', 'H3', 'H2', 'H2', 'H2', 'H2', 'H2', 'H2']);
    });
  });

  describe('its title (real template)', () => {
    const host = () => fixture.nativeElement as HTMLElement;

    beforeEach(() => document.body.appendChild(host()));

    afterEach(() => host().remove());

    it("is the page header's h1, in the size, weight and colour every page's title has", () => {
      const title = host().querySelector<HTMLElement>('app-page-header h1.page-title');
      expect(title).withContext('the page header title').not.toBeNull();
      expect(host().querySelectorAll('h1').length).withContext('one h1 on the page').toBe(1);
      if (!title) return;
      const style = getComputedStyle(title);
      expect(style.fontSize).withContext('size').toBe(computedAs('var(--text-2xl)', 'font-size'));
      expect(style.fontWeight).withContext('weight').toBe('700');
      expect(style.color).withContext('colour').toBe(computedAs('var(--text-primary)'));
      expect(title.textContent?.trim()).toBe('aiPage.title');
    });

    it('puts the back button in the header ahead of the title, named as before, and paints no band behind them', () => {
      const back = host().querySelector<HTMLButtonElement>('app-page-header button[header-leading]');
      const title = host().querySelector<HTMLElement>('app-page-header h1');
      const page = host().querySelector<HTMLElement>('.ai-settings-page');
      expect(back && title && page).withContext('the back button, the title and the page').toBeTruthy();
      if (!back || !title || !page) return;
      expect(accessibleName(back)).toBe('common.back');
      expect(back.getBoundingClientRect().left).withContext("the back button stands at the page's start edge").toBeCloseTo(page.getBoundingClientRect().left, 0);
      expect(back.getBoundingClientRect().right).withContext('ahead of the title').toBeLessThanOrEqual(title.getBoundingClientRect().left);
      const header = host().querySelector<HTMLElement>('app-page-header .page-header');
      expect(getComputedStyle(header as HTMLElement).backgroundImage).withContext('no gradient band').toBe('none');
    });

    it('sets the subtitle under the title, at the title\'s start edge', () => {
      const title = host().querySelector<HTMLElement>('app-page-header h1');
      const subtitle = host().querySelector<HTMLElement>('app-page-header .page-subtitle');
      expect(subtitle?.textContent?.trim()).toBe('aiPage.subtitle');
      if (!title || !subtitle) return;
      expect(subtitle.getBoundingClientRect().top).toBeGreaterThanOrEqual(title.getBoundingClientRect().bottom - 0.5);
      expect(subtitle.getBoundingClientRect().left).toBeCloseTo(title.getBoundingClientRect().left, 0);
    });

    it('sets its first card and every section straight under the page, with no wrapper of no class between them and the header', () => {
      const page = host().querySelector<HTMLElement>('.ai-settings-page');
      const header = page?.querySelector(':scope > app-page-header');
      expect(header).withContext('the page header, a child of the page').not.toBeNull();
      expect(header?.nextElementSibling?.classList.contains('status-card'))
        .withContext('the status card, the block after the header')
        .toBeTrue();
      const bare = Array.from(page?.children ?? []).filter(child => child.tagName === 'DIV' && child.classList.length === 0);
      expect(bare.length).withContext('children of the page that are a div of no class').toBe(0);
      expect(page?.querySelectorAll(':scope > section.settings-section').length)
        .withContext('the sections, children of the page')
        .toBeGreaterThan(0);
    });

    it("computes a card title's line height as a plain card's does", () => {
      const slot = document.createElement('div');
      document.body.appendChild(slot);
      const plain = createComponent(PlainCardHostComponent, {
        environmentInjector: TestBed.inject(EnvironmentInjector),
        hostElement: slot,
      });
      plain.changeDetectorRef.detectChanges();
      try {
        const expected = getComputedStyle(slot.querySelector('.mat-mdc-card-title') as HTMLElement).lineHeight;
        expect(expected).withContext("a plain card's title").not.toBe('normal');
        expect(expected).withContext("a plain card's title is Material's").toBe('28px');
        const titles = Array.from(host().querySelectorAll<HTMLElement>('.mat-mdc-card-title'));
        expect(titles.length).withContext('the cards titled').toBeGreaterThan(0);
        withAppCascade(() => {
          for (const title of titles) {
            expect(getComputedStyle(title).lineHeight)
              .withContext(`"${title.textContent?.trim()}", with the global sheet where the app has it`)
              .toBe(expected);
          }
        });
      } finally {
        plain.destroy();
        slot.remove();
      }
    });
  });

  describe('navigation', () => {
    it('should have goBack method', () => {
      expect(component.goBack).toBeDefined();
    });
  });

  describe('queue operations', () => {
    it('should sync queue', async () => {
      offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 1, failed: 0, brokeOff: false });
      await renderWithQueue(3, false).componentInstance.syncQueue();
      expect(offlineQueueServiceMock.syncQueue).toHaveBeenCalled();
      expect(notifications.info).toHaveBeenCalledWith('aiPage.queueSent');
    });

    it('should clear queue', async () => {
      await renderWithQueue(3, false).componentInstance.clearQueue();
      expect(offlineQueueServiceMock.clearAll).toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledWith('aiPage.queueCleared');
    });

    it('should announce sync failures assertively with a translated message', async () => {
      offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 0, failed: 0, brokeOff: true });
      await renderWithQueue(3, false).componentInstance.syncQueue();
      expect(notifications.error).toHaveBeenCalledWith('aiPage.queueSyncFailed');
    });

    it('should announce clear failures assertively with a translated message', async () => {
      offlineQueueServiceMock.clearAll.and.returnValue(Promise.reject(new Error('offline')));
      await renderWithQueue(3, false).componentInstance.clearQueue();
      expect(notifications.error).toHaveBeenCalledWith('aiPage.queueClearFailed');
    });

    /**
     * A fresh page whose queue holds `pendingCount` items, since Sync is
     * disabled at zero: the mock's pendingCount is a plain spy, not a signal,
     * so the computed that reads it never reads it again.
     */
    function renderWithQueue(pendingCount: number, closedForUpgrade: boolean): ComponentFixture<AiSettingsPageComponent> {
      offlineQueueServiceMock.pendingCount.and.returnValue(pendingCount);
      offlineQueueServiceMock.waitingCount.and.returnValue(pendingCount);
      offlineQueueServiceMock.closedForUpgrade.and.returnValue(closedForUpgrade);
      const localFixture = TestBed.createComponent(AiSettingsPageComponent);
      localFixture.detectChanges();
      return localFixture;
    }

    function expectNoNotice(): void {
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    }

    function findSyncButton(localFixture: ComponentFixture<AiSettingsPageComponent>): HTMLButtonElement {
      const buttons: HTMLButtonElement[] = Array.from(localFixture.nativeElement.querySelectorAll('button'));
      const syncButton = buttons.find(b => b.textContent?.includes('aiPage.syncNow'));
      if (!syncButton) throw new Error('sync button not found');
      return syncButton;
    }

    function findClearButton(localFixture: ComponentFixture<AiSettingsPageComponent>): HTMLButtonElement {
      const buttons: HTMLButtonElement[] = Array.from(localFixture.nativeElement.querySelectorAll('button'));
      const clearButton = buttons.find(b => b.textContent?.includes('aiPage.clearQueue'));
      if (!clearButton) throw new Error('clear button not found');
      return clearButton;
    }

    it('asks for a reload and disables Sync when the queue closed for an upgrade', () => {
      const localFixture = renderWithQueue(3, true);
      const note: HTMLElement | null = localFixture.nativeElement.querySelector('.queue-note');
      expect(note?.textContent).toContain('aiPage.queueClosedReload');
      expect(findSyncButton(localFixture).getAttribute('aria-disabled')).toBe('true');
    });

    it('shows no note and leaves Sync enabled while the queue is open', () => {
      const localFixture = renderWithQueue(3, false);
      expect(localFixture.nativeElement.querySelector('.queue-note')).toBeNull();
      expect(findSyncButton(localFixture).getAttribute('aria-disabled')).not.toBe('true');
    });

    it('leaves Sync enabled while a key save is still in flight', async () => {
      const f = renderWithQueue(3, false);
      await f.whenStable();
      let release: () => void = () => undefined;
      strategyServiceMock.applyProviderKey.and.returnValue(new Promise<void>(resolve => { release = resolve; }));
      try {
        const input: HTMLInputElement = f.nativeElement.querySelector('.provider-card input');
        input.dispatchEvent(new Event('blur'));

        expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledWith('gemini', undefined);
        f.detectChanges();
        expect(findSyncButton(f).getAttribute('aria-disabled'))
          .withContext('Sync, read after detectChanges: a zone-mode fixture detects nothing by itself, and the template from before the save would pass')
          .not.toBe('true');
      } finally {
        release();
      }
    });

    it('disables Sync while a sync is already running', () => {
      offlineQueueServiceMock.isSyncing.and.returnValue(true);
      const localFixture = renderWithQueue(3, false);
      expect(findSyncButton(localFixture).getAttribute('aria-disabled')).toBe('true');
    });

    it('does not report a sync it did not run while one is already running', async () => {
      const syncing = signal(true);
      offlineQueueServiceMock.isSyncing.and.callFake(syncing);
      offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 0, brokeOff: false });
      const page = renderWithQueue(3, false).componentInstance;

      await page.syncQueue();

      expect(offlineQueueServiceMock.syncQueue).not.toHaveBeenCalled();
      expectNoNotice();

      syncing.set(false);
      await page.syncQueue();

      expect(offlineQueueServiceMock.syncQueue).toHaveBeenCalledTimes(1);
      expect(notifications.info).toHaveBeenCalledOnceWith('aiPage.queueSent');
    });

    describe("a held button, described by the card's own lines", () => {
      interface Standing {
        waiting?: number;
        reading?: number;
        failed?: number;
        closed?: boolean;
        syncing?: boolean;
        offline?: boolean;
      }

      /** A fresh page over a queue standing so, `pendingCount` being waiting and failed. */
      function renderStanding(standing: Standing): ComponentFixture<AiSettingsPageComponent> {
        const { waiting = 0, reading = 0, failed = 0, closed = false, syncing = false, offline = false } = standing;
        offlineQueueServiceMock.pendingCount.and.returnValue(waiting + failed);
        offlineQueueServiceMock.waitingCount.and.returnValue(waiting);
        offlineQueueServiceMock.readingCount.and.returnValue(reading);
        offlineQueueServiceMock.failedCount.and.returnValue(failed);
        offlineQueueServiceMock.closedForUpgrade.and.returnValue(closed);
        offlineQueueServiceMock.isSyncing.and.returnValue(syncing);
        pwaServiceMock.isOnline.and.returnValue(!offline);
        const localFixture = TestBed.createComponent(AiSettingsPageComponent);
        localFixture.detectChanges();
        return localFixture;
      }

      /**
       * The words of each element the button names as its description, in the
       * order named, or null when it names none. An id the page does not hold
       * fails the case. Each is looked for inside its own page: the test bed
       * takes an earlier fixture's root off the document as it mounts the next.
       */
      function describedBy(page: ComponentFixture<AiSettingsPageComponent>, button: HTMLButtonElement): string[] | null {
        const ids = button.getAttribute('aria-describedby');
        if (ids === null) return null;
        return ids.split(' ').map(id => {
          const lines = (page.nativeElement as HTMLElement).querySelectorAll(`[id="${id}"]`);
          expect(lines.length).withContext(`elements with the id ${id}`).toBe(1);
          return lines[0]?.textContent?.trim() ?? '';
        });
      }

      const COUNT = (figure: number): string[] => [String(figure), 'aiPage.pendingItems'];
      const READING = 'aiPage.queueBeingRead';
      const FAILED = 'aiPage.queueNotImported';
      const CLOSED = 'aiPage.queueClosedReload';
      const OFFLINE = 'aiPage.offlineWarning';

      const HOLDS: readonly { when: string; standing: Standing; sync: string[] | null; clear: string[] | null }[] = [
        { when: 'nothing is queued', standing: {}, sync: COUNT(0), clear: COUNT(0) },
        { when: 'receipts wait and the device is online', standing: { waiting: 3 }, sync: null, clear: null },
        {
          when: 'receipts wait and the device is offline',
          standing: { waiting: 3, offline: true },
          sync: [...COUNT(3), OFFLINE],
          clear: null,
        },
        {
          when: 'the queue closed for an upgrade',
          standing: { waiting: 3, closed: true },
          sync: [...COUNT(3), CLOSED],
          clear: [...COUNT(3), CLOSED],
        },
        {
          when: 'a sync is running',
          standing: { waiting: 1, reading: 2, syncing: true },
          sync: [...COUNT(1), READING],
          clear: null,
        },
        {
          when: 'its own sync is running beside a receipt that could not be imported, which is not what holds it',
          standing: { waiting: 1, reading: 2, failed: 1, syncing: true },
          sync: [...COUNT(1), READING],
          clear: null,
        },
        {
          when: 'nothing waits while receipts are being read',
          standing: { reading: 2 },
          sync: [...COUNT(0), READING],
          clear: null,
        },
        {
          when: 'every line is drawn, offline, on a closed queue',
          standing: { waiting: 3, reading: 2, failed: 1, closed: true, offline: true },
          sync: [...COUNT(3), READING, FAILED, CLOSED, OFFLINE],
          clear: [...COUNT(3), READING, FAILED, CLOSED],
        },
        {
          when: 'only receipts that could not be imported are left',
          standing: { failed: 1 },
          sync: null,
          clear: null,
        },
      ];

      for (const { when, standing, sync, clear } of HOLDS) {
        it(`names ${sync ? 'the lines drawn' : 'nothing'} for Sync Now and ${clear ? 'the lines drawn' : 'nothing'} for Clear Queue when ${when}`, () => {
          const localFixture = renderStanding(standing);
          const syncButton = findSyncButton(localFixture);
          const clearButton = findClearButton(localFixture);

          expect(syncButton.getAttribute('aria-disabled') === 'true').withContext('Sync Now, held').toBe(sync !== null);
          expect(clearButton.getAttribute('aria-disabled') === 'true').withContext('Clear Queue, held').toBe(clear !== null);
          expect(describedBy(localFixture, syncButton)).withContext("Sync Now's description").toEqual(sync);
          expect(describedBy(localFixture, clearButton)).withContext("Clear Queue's description").toEqual(clear);
        });
      }

      it('gives two pages on one document ids of their own', () => {
        const first = renderStanding({});
        const second = renderStanding({});

        const ids = [first, second].map(page => findSyncButton(page).getAttribute('aria-describedby'));

        expect(ids[0]).not.toBe(ids[1]);
        expect(describedBy(first, findSyncButton(first))).toEqual(COUNT(0));
        expect(describedBy(second, findSyncButton(second))).toEqual(COUNT(0));
      });
    });

    describe('as the Auto-sync switch is turned', () => {
      /** A page whose switch stands off, over a queue that holds `pendingCount` items. */
      function renderSwitchedOff(pendingCount: number, closedForUpgrade = false): ComponentFixture<AiSettingsPageComponent> {
        strategyServiceMock.preferences.and.returnValue({ autoSync: false });
        return renderWithQueue(pendingCount, closedForUpgrade);
      }

      async function pressSwitch(localFixture: ComponentFixture<AiSettingsPageComponent>): Promise<void> {
        const toggle = (localFixture.nativeElement as HTMLElement)
          .querySelector<HTMLButtonElement>('.auto-sync-row button[role="switch"]');
        if (!toggle) throw new Error('switch not found');
        toggle.click();
        await localFixture.whenStable();
      }

      it('drains the waiting receipts once when it is turned on online, and says so', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 0, brokeOff: false });
        const localFixture = renderSwitchedOff(3);

        await pressSwitch(localFixture);

        expect(strategyServiceMock.updatePreferences).toHaveBeenCalledOnceWith({ autoSync: true });
        expect(offlineQueueServiceMock.syncQueue).toHaveBeenCalledTimes(1);
        expect(notifications.info).toHaveBeenCalledOnceWith('aiPage.queueSent');
      });

      const holds: [string, () => ComponentFixture<AiSettingsPageComponent>][] = [
        ['offline', () => {
          pwaServiceMock.isOnline.and.returnValue(false);
          return renderSwitchedOff(3);
        }],
        ['with no receipt waiting', () => renderSwitchedOff(0)],
        ['while a sync is running', () => {
          offlineQueueServiceMock.isSyncing.and.returnValue(true);
          return renderSwitchedOff(3);
        }],
        ['once the queue closed for an upgrade', () => renderSwitchedOff(3, true)],
      ];
      for (const [when, render] of holds) {
        it(`drains nothing and says nothing when it is turned on ${when}`, async () => {
          const localFixture = render();

          await pressSwitch(localFixture);

          expect(strategyServiceMock.updatePreferences).toHaveBeenCalledOnceWith({ autoSync: true });
          expect(offlineQueueServiceMock.syncQueue).not.toHaveBeenCalled();
          expectNoNotice();
        });
      }

      it('drains nothing when it is turned off', async () => {
        const localFixture = renderWithQueue(3, false);

        await pressSwitch(localFixture);

        expect(strategyServiceMock.updatePreferences).toHaveBeenCalledOnceWith({ autoSync: false });
        expect(offlineQueueServiceMock.syncQueue).not.toHaveBeenCalled();
      });

      it('leaves Sync Now working while it is off', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 0, brokeOff: false });
        const localFixture = renderSwitchedOff(3);
        const sync = findSyncButton(localFixture);
        expect(sync.getAttribute('aria-disabled')).not.toBe('true');

        sync.click();
        await localFixture.whenStable();

        expect(offlineQueueServiceMock.syncQueue).toHaveBeenCalledTimes(1);
        expect(notifications.info).toHaveBeenCalledOnceWith('aiPage.queueSent');
      });
    });

    describe('saying what a sync sent', () => {
      beforeEach(() => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en', { strict: true }));
      });

      const outOfTries = "2 queued receipts couldn't be imported after 3 tries. Scan them again.";

      const counts: [number, string][] = [
        [1, 'Reading 1 queued receipt.'],
        [3, 'Reading 3 queued receipts.'],
      ];
      for (const [sent, words] of counts) {
        it(`says how many receipts were sent: ${words}`, async () => {
          offlineQueueServiceMock.syncQueue.and.resolveTo({ sent, failed: 0, brokeOff: false });

          await renderWithQueue(3, false).componentInstance.syncQueue();

          expect(notifications.info).toHaveBeenCalledOnceWith(words);
          expect(notifications.success).not.toHaveBeenCalled();
          expect(notifications.error).not.toHaveBeenCalled();
        });
      }

      it('raises no notice of any kind when nothing was sent and nothing is out of tries', async () => {
        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(offlineQueueServiceMock.syncQueue).toHaveBeenCalledTimes(1);
        expectNoNotice();
      });

      it('says one receipt out of tries in the English singular', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 0, failed: 1, brokeOff: false });

        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(notifications.error).toHaveBeenCalledOnceWith(
          "1 queued receipt couldn't be imported after 3 tries. Scan it again.", { durationMs: 7000 },
        );
      });

      it('says the out-of-tries sentences alone as an error, timed for both', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 0, failed: 2, brokeOff: false });

        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(notifications.error).toHaveBeenCalledOnceWith(outOfTries, { durationMs: 7000 });
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it('joins both in one error notice timed for its three sentences', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 2, brokeOff: false });

        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(notifications.error).toHaveBeenCalledOnceWith(
          `Reading 3 queued receipts. ${outOfTries}`, { durationMs: 9000 },
        );
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it('says a sync that broke off with nothing sent failed, alone, as an error', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 0, failed: 0, brokeOff: true });

        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(notifications.error).toHaveBeenCalledOnceWith('Failed to sync queue.');
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it('says what a sync sent before it broke off, then that it failed, in one error notice', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 0, brokeOff: true });

        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(notifications.error).toHaveBeenCalledOnceWith(
          'Reading 3 queued receipts. Failed to sync queue.', { durationMs: 7000 },
        );
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it('says sent, out of tries and failed in that order, timed for all their sentences', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 2, brokeOff: true });

        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(notifications.error).toHaveBeenCalledOnceWith(
          `Reading 3 queued receipts. ${outOfTries} Failed to sync queue.`, { durationMs: 11000 },
        );
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it('raises no failure sentence for a sync that ran clean', async () => {
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 0, brokeOff: false });

        await renderWithQueue(3, false).componentInstance.syncQueue();

        expect(notifications.info).toHaveBeenCalledOnceWith('Reading 3 queued receipts.');
        expect(notifications.error).not.toHaveBeenCalled();
      });

      it('says the sync failed when turning Auto-sync on over a queue whose sync breaks off', async () => {
        strategyServiceMock.preferences.and.returnValue({ autoSync: false });
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 0, failed: 0, brokeOff: true });
        const localFixture = renderWithQueue(3, false);

        localFixture.componentInstance.onAutoSyncChange(true);
        await localFixture.whenStable();

        expect(notifications.error).toHaveBeenCalledOnceWith('Failed to sync queue.');
      });

      it('says what it sent when turning Auto-sync on over a waiting queue', async () => {
        strategyServiceMock.preferences.and.returnValue({ autoSync: false });
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 0, brokeOff: false });
        const localFixture = renderWithQueue(3, false);

        localFixture.componentInstance.onAutoSyncChange(true);
        await localFixture.whenStable();

        expect(notifications.info).toHaveBeenCalledOnceWith('Reading 3 queued receipts.');
      });
    });

    describe('the card\'s counts', () => {
      interface QueueCounts {
        waiting?: number;
        reading?: number;
        failed?: number;
      }

      /** A fresh page over a queue standing at `counts`, `pendingCount` being waiting and failed. */
      function renderCounts({ waiting = 0, reading = 0, failed = 0 }: QueueCounts): ComponentFixture<AiSettingsPageComponent> {
        offlineQueueServiceMock.pendingCount.and.returnValue(waiting + failed);
        offlineQueueServiceMock.waitingCount.and.returnValue(waiting);
        offlineQueueServiceMock.readingCount.and.returnValue(reading);
        offlineQueueServiceMock.failedCount.and.returnValue(failed);
        const localFixture = TestBed.createComponent(AiSettingsPageComponent);
        localFixture.detectChanges();
        return localFixture;
      }

      function queueWords(localFixture: ComponentFixture<AiSettingsPageComponent>): { figure: string; lines: string[] } {
        const page = localFixture.nativeElement as HTMLElement;
        return {
          figure: page.querySelector('.queue-count')!.textContent!.trim(),
          lines: Array.from(page.querySelectorAll('.queue-state'), line => line.textContent!.trim()),
        };
      }

      const words = {
        en: { reading: '2 being read', failed: "1 couldn't be imported" },
        ja: { reading: '2件を読み取り中', failed: '1件は取り込めませんでした' },
        tc: { reading: '2 張讀取中', failed: '1 張無法匯入' },
      } as const;

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`counts what waits in the figure, and draws being read and couldn't be imported only while there are any, in ${locale}`, () => {
          const translation = TestBed.inject(TranslationService);
          spyOn(translation, 't').and.callFake(catalogTranslator(locale, { strict: true }));
          translation.currentLocale.set(locale);
          const { reading, failed } = words[locale];

          expect(queueWords(renderCounts({ waiting: 3 }))).toEqual({ figure: '3', lines: [] });
          expect(queueWords(renderCounts({ waiting: 3, reading: 2 }))).toEqual({ figure: '3', lines: [reading] });
          expect(queueWords(renderCounts({ failed: 1 }))).toEqual({ figure: '0', lines: [failed] });
          expect(queueWords(renderCounts({ waiting: 3, reading: 2, failed: 1 })))
            .toEqual({ figure: '3', lines: [reading, failed] });
        });
      }

      it('leaves Sync Now enabled with only failed entries (pin)', () => {
        expect(findSyncButton(renderCounts({ failed: 1 })).getAttribute('aria-disabled')).not.toBe('true');
      });

      it('leaves Clear Queue enabled with only a receipt being read, so a read that hangs has a way out', () => {
        const localFixture = renderCounts({ reading: 1 });
        expect(findClearButton(localFixture).getAttribute('aria-disabled')).not.toBe('true');
        expect(findSyncButton(localFixture).getAttribute('aria-disabled')).toBe('true');
      });

      it('disables Clear Queue over an empty queue', () => {
        expect(findClearButton(renderCounts({})).getAttribute('aria-disabled')).toBe('true');
      });
    });

    it('disables Clear when the queue closed for an upgrade', () => {
      const localFixture = renderWithQueue(3, true);
      expect(findClearButton(localFixture).getAttribute('aria-disabled')).toBe('true');
    });

    it('leaves Clear enabled while the queue is open', () => {
      const localFixture = renderWithQueue(3, false);
      expect(findClearButton(localFixture).getAttribute('aria-disabled')).not.toBe('true');
    });

    it('does not report a queue it cannot reach as cleared', async () => {
      const closed = renderWithQueue(3, true).componentInstance;

      await closed.clearQueue();

      expect(offlineQueueServiceMock.clearAll).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
    });

    describe('a press that holds its own button', () => {
      /** A page over a queue whose waiting receipts the returned signal counts, so a press can empty it. */
      function renderWaiting(count: number): {
        localFixture: ComponentFixture<AiSettingsPageComponent>;
        waiting: WritableSignal<number>;
      } {
        const waiting = signal(count);
        offlineQueueServiceMock.pendingCount.and.callFake(waiting);
        offlineQueueServiceMock.waitingCount.and.callFake(waiting);
        const localFixture = TestBed.createComponent(AiSettingsPageComponent);
        localFixture.detectChanges();
        return { localFixture, waiting };
      }

      /** Presses `button` and waits for a rendered frame, since Chrome takes focus off a disabled button only as it renders. */
      async function press(
        localFixture: ComponentFixture<AiSettingsPageComponent>,
        button: HTMLButtonElement,
      ): Promise<void> {
        button.click();
        await localFixture.whenStable();
        localFixture.detectChanges();
        await afterTwoFrames();
      }

      function expectHeld(button: HTMLButtonElement): void {
        expect(button.getAttribute('aria-disabled')).withContext('aria-disabled').toBe('true');
        expect(button.hasAttribute('disabled')).withContext('the native attribute').toBeFalse();
      }

      it('keeps focus on Sync Now when the sync leaves nothing waiting', async () => {
        const { localFixture, waiting } = renderWaiting(3);
        offlineQueueServiceMock.syncQueue.and.callFake(async () => {
          waiting.set(0);
          return { sent: 3, failed: 0, brokeOff: false };
        });
        const sync = findSyncButton(localFixture);
        sync.focus();
        expect(document.activeElement).withContext('before the press').toBe(sync);

        await press(localFixture, sync);

        expect(offlineQueueServiceMock.syncQueue).toHaveBeenCalledTimes(1);
        expectHeld(sync);
        expect(document.activeElement).withContext('after the press').toBe(sync);
      });

      it('keeps focus on Clear Queue when the clear leaves nothing queued', async () => {
        const { localFixture, waiting } = renderWaiting(3);
        offlineQueueServiceMock.clearAll.and.callFake(async () => waiting.set(0));
        const clear = findClearButton(localFixture);
        clear.focus();
        expect(document.activeElement).withContext('before the press').toBe(clear);

        await press(localFixture, clear);

        expect(offlineQueueServiceMock.clearAll).toHaveBeenCalledTimes(1);
        expectHeld(clear);
        expect(document.activeElement).withContext('after the press').toBe(clear);
      });

      it('asks the queue for no sync and says nothing when a held Sync Now is pressed', async () => {
        const { localFixture } = renderWaiting(0);
        offlineQueueServiceMock.syncQueue.and.resolveTo({ sent: 3, failed: 0, brokeOff: false });
        const sync = findSyncButton(localFixture);
        expectHeld(sync);

        await press(localFixture, sync);

        expect(offlineQueueServiceMock.syncQueue).not.toHaveBeenCalled();
        expectNoNotice();
      });

      it('clears nothing and says nothing when a held Clear Queue is pressed', async () => {
        const { localFixture } = renderWaiting(0);
        const clear = findClearButton(localFixture);
        expectHeld(clear);

        await press(localFixture, clear);

        expect(offlineQueueServiceMock.clearAll).not.toHaveBeenCalled();
        expectNoNotice();
      });
    });
  });

  describe('model selection', () => {
    it('should announce a translated confirmation when the text model changes', () => {
      const modelId = component.textModels[0].id;
      component.onTextModelChange(modelId);
      expect(strategyServiceMock.updatePreferences).toHaveBeenCalledWith({ textModel: modelId });
      expect(notifications.success).toHaveBeenCalledWith('aiPage.textModelUpdated');
    });

    it('should announce a translated confirmation when the vision model changes', () => {
      const modelId = component.visionModels[0].id;
      component.onVisionModelChange(modelId);
      expect(strategyServiceMock.updatePreferences).toHaveBeenCalledWith({ visionModel: modelId });
      expect(notifications.success).toHaveBeenCalledWith('aiPage.visionModelUpdated');
    });

    it('should announce a translated error for an invalid model selection', () => {
      component.onTextModelChange('not-a-real-model');
      expect(notifications.error).toHaveBeenCalledWith('aiPage.invalidModelSelection');
      expect(strategyServiceMock.updatePreferences).not.toHaveBeenCalledWith(
        jasmine.objectContaining({ textModel: 'not-a-real-model' })
      );
    });
  });

  describe('platform detection', () => {
    it('should detect web platform', () => {
      expect(component.platform()).toBe('web');
    });

    it('should show cloud AI available', () => {
      expect(component.canUseCloud()).toBeTrue();
    });

    it('should not show native AI on web', () => {
      expect(component.canUseNative()).toBeFalse();
    });
  });

  describe('provider API keys', () => {
    it('hides the test-button spinner from the accessibility tree', () => {
      component.isTestingGemini.set(true);
      fixture.detectChanges();

      const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
      const button = buttons.find((b) => b.querySelector('mat-spinner')) as HTMLButtonElement;

      expect(button.querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('names the test button by its provider while busy and while idle alike', () => {
      const translation = TestBed.inject(TranslationService);
      spyOn(translation, 't').and.callFake(catalogTranslator('en'));
      translation.translationsVersion.update(version => version + 1);
      const providers: {
        flag: 'isTestingGemini' | 'isTestingOpenai' | 'isTestingClaude';
        cardIndex: number;
        name: string;
      }[] = [
        { flag: 'isTestingGemini', cardIndex: 0, name: 'Test Key for Gemini' },
        { flag: 'isTestingOpenai', cardIndex: 1, name: 'Test Key for OpenAI' },
        { flag: 'isTestingClaude', cardIndex: 2, name: 'Test Key for Claude' },
      ];

      for (const { flag, cardIndex, name } of providers) {
        const card = fixture.nativeElement.querySelectorAll('.provider-card:not(.openrouter-card)')[cardIndex] as HTMLElement;
        const button = card.querySelector('mat-card-actions button') as HTMLButtonElement;

        component[flag].set(true);
        fixture.detectChanges();
        expect(button.getAttribute('aria-busy')).withContext(flag).toBe('true');
        expect(button.getAttribute('aria-label')).withContext(`${flag} busy`).toBe(name);

        component[flag].set(false);
        fixture.detectChanges();
        expect(button.getAttribute('aria-busy')).withContext(flag).not.toBe('true');
        expect(button.getAttribute('aria-label')).withContext(`${flag} idle`).toBe(name);
      }
    });

    it("says each card's test button is busy while its key is tested, its spinner taking no focus", async () => {
      const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('.provider-card:not(.openrouter-card)');
      const translation = TestBed.inject(TranslationService);
      spyOn(translation, 't').and.callFake(catalogTranslator('en'));
      translation.translationsVersion.update(version => version + 1);
      fixture.detectChanges();

      for (const [index, flag, name] of [
        [0, 'isTestingGemini', 'Test Key for Gemini'],
        [1, 'isTestingOpenai', 'Test Key for OpenAI'],
        [2, 'isTestingClaude', 'Test Key for Claude'],
      ] as const) {
        const button = cards[index].querySelector('mat-card-actions button');
        expect(button?.getAttribute('aria-busy')).withContext(`${name}, at rest`).not.toBe('true');

        component[flag].set(true);
        fixture.detectChanges();

        await expectBusyControl(button, name, `the ${name} button`);
      }
    }, 3 * BUSY_CONTROL_TIMEOUT_MS);

    it("draws each test button's arc on the disabled fill at the contrast recorded for it", () => {
      const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('.provider-card:not(.openrouter-card)');
      for (const [index, flag] of (['isTestingGemini', 'isTestingOpenai', 'isTestingClaude'] as const).entries()) {
        component[flag].set(true);
        fixture.detectChanges();

        expectBusyArcRecorded(
          TestBed.inject(ThemeService),
          cards[index].querySelector('mat-card-actions button') as HTMLButtonElement,
          () => fixture.detectChanges(),
          flag,
          { light: 4.82, dark: 8.17 }
        );
      }
    });

    describe('each card names its provider (real template)', () => {
      const PROVIDERS = ['Gemini', 'OpenAI', 'Claude'];
      /** The providers whose card holds one model select. */
      const MODEL_PROVIDERS = ['OpenRouter', 'OpenAI', 'Claude'];
      const pinned = {
        en: {
          remove: ['Remove the Gemini API key', 'Remove the OpenAI API key', 'Remove the Claude API key'],
          field: ['Gemini API key', 'OpenAI API key', 'Claude API key'],
          link: ['Get API Key for Gemini', 'Get API Key for OpenAI', 'Get API Key for Claude'],
          test: ['Test Key for Gemini', 'Test Key for OpenAI', 'Test Key for Claude'],
          model: ['OpenRouter model', 'OpenAI model', 'Claude model'],
        },
        ja: {
          remove: ['GeminiのAPIキーを削除', 'OpenAIのAPIキーを削除', 'ClaudeのAPIキーを削除'],
          field: ['Gemini APIキー', 'OpenAI APIキー', 'Claude APIキー'],
          link: ['GeminiのAPIキーを取得', 'OpenAIのAPIキーを取得', 'ClaudeのAPIキーを取得'],
          test: ['Geminiのキーをテスト', 'OpenAIのキーをテスト', 'Claudeのキーをテスト'],
          model: ['OpenRouter モデル', 'OpenAI モデル', 'Claude モデル'],
        },
        tc: {
          remove: ['移除 Gemini API 金鑰', '移除 OpenAI API 金鑰', '移除 Claude API 金鑰'],
          field: ['Gemini API 金鑰', 'OpenAI API 金鑰', 'Claude API 金鑰'],
          link: ['前往 Gemini 取得 API 金鑰', '前往 OpenAI 取得 API 金鑰', '前往 Claude 取得 API 金鑰'],
          test: ['測試金鑰：Gemini', '測試金鑰：OpenAI', '測試金鑰：Claude'],
          model: ['OpenRouter 模型', 'OpenAI 模型', 'Claude 模型'],
        },
      } as const;

      /** Renders `locale`'s words, with a key set for every provider. */
      function speak(locale: 'en' | 'ja' | 'tc'): HTMLElement[] {
        const translation = TestBed.inject(TranslationService);
        spyOn(translation, 't').and.callFake(catalogTranslator(locale));
        translation.currentLocale.set(locale);
        translation.translationsVersion.update(version => version + 1);
        component.geminiApiKey.set('g-key');
        component.openaiApiKey.set('o-key');
        component.claudeApiKey.set('c-key');
        fixture.detectChanges();
        const cards = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.provider-card:not(.openrouter-card)'));
        expect(cards.length).withContext('the cards that take a typed key').toBe(PROVIDERS.length);
        return cards;
      }

      /** The words a control shows: its label's text, an icon's ligature left out. */
      const shownBy = (control: Element) =>
        (control.querySelector('.mdc-button__label') ?? control).textContent!.replace(/\s+/g, ' ').trim();

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`names each key's remove by its provider, in ${locale}`, () => {
          const cards = speak(locale);
          const removes = cards.map(card => card.querySelector('.api-key-field button'));
          expect(removes.every(remove => remove !== null)).withContext('a remove on every card').toBeTrue();
          const names = removes.map(remove => accessibleName(remove!));
          names.forEach((name, i) => expect(name).withContext(`remove ${i} names ${PROVIDERS[i]}`).toContain(PROVIDERS[i]));
          expect(new Set(names).size).withContext(`one name each: ${names.join(' / ')}`).toBe(PROVIDERS.length);
          expect(names).withContext('pinned').toEqual([...pinned[locale].remove]);
          const t = catalogTranslator(locale, { strict: true });
          expect(names).toEqual(PROVIDERS.map(provider => t('settings.removeApiKey', { provider })));
        });

        it(`names each field, Get API Key link and Test Key button by its provider, holding the words it shows, in ${locale}`, () => {
          const cards = speak(locale);
          const t = catalogTranslator(locale, { strict: true });
          const read = (kind: 'field' | 'link' | 'test', control: (card: HTMLElement) => Element | null, shown: (control: Element) => string) => {
            const controls = cards.map(control);
            expect(controls.every(found => found !== null)).withContext(`a ${kind} on every card`).toBeTrue();
            const names = controls.map(found => accessibleName(found!));
            names.forEach((name, i) => {
              const words = shown(controls[i]!);
              expect(name).withContext(`${kind} ${i} names ${PROVIDERS[i]}`).toContain(PROVIDERS[i]);
              expect(holdsShownWords(name, words, locale)).withContext(`"${name}" holds "${words}" whole`).toBeTrue();
            });
            expect(new Set(names).size).withContext(`one ${kind} name each: ${names.join(' / ')}`).toBe(PROVIDERS.length);
            expect(names).withContext(`${kind}, pinned`).toEqual([...pinned[locale][kind]]);
            return names;
          };

          const fields = read(
            'field',
            card => card.querySelector('.api-key-field input'),
            input => input.closest('mat-form-field')!.querySelector('mat-label')!.textContent!.trim(),
          );
          const links = read('link', card => card.querySelector('mat-card-actions a'), shownBy);
          const tests = read('test', card => card.querySelector('mat-card-actions button'), shownBy);
          expect(cards.map(card => [card.querySelector('mat-card-actions a')!, card.querySelector('mat-card-actions button')!].map(shownBy)))
            .withContext('each link and Test Key shows its words as before')
            .toEqual(PROVIDERS.map(() => [t('settings.getApiKey'), t('settings.testApiKey')]));

          component.isTestingGemini.set(true);
          component.isTestingOpenai.set(true);
          component.isTestingClaude.set(true);
          fixture.detectChanges();
          expect(cards.map(card => accessibleName(card.querySelector('mat-card-actions button')!)))
            .withContext('busy')
            .toEqual([...pinned[locale].test]);

          expect(fields).toEqual(PROVIDERS.map(provider => t('settings.apiKeyFor', { provider })));
          expect(links).toEqual(PROVIDERS.map(provider => t('settings.getApiKeyFor', { provider })));
          expect(tests).toEqual(PROVIDERS.map(provider => t('settings.testApiKeyFor', { provider })));
        });

        it(`names the OpenRouter, OpenAI and Claude model selects by their provider, in ${locale}`, () => {
          cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);
          const cards = [fixture.nativeElement.querySelector('.openrouter-card') as HTMLElement, ...speak(locale).slice(1)];
          fixture.detectChanges();
          const selects = cards.map(card => card.querySelector('.model-field mat-select'));
          expect(selects.every(select => select !== null)).withContext('a model select on every card but Gemini\'s').toBeTrue();
          const names = selects.map(select => accessibleName(select!));
          names.forEach((name, i) => {
            const label = selects[i]!.closest('mat-form-field')!.querySelector('mat-label')!.textContent!.trim();
            expect(name).withContext(`model ${i} names ${MODEL_PROVIDERS[i]}`).toContain(MODEL_PROVIDERS[i]);
            expect(name).withContext(`model ${i} is named by the label it shows`).toBe(label);
          });
          expect(new Set(names).size).withContext(`one model name each: ${names.join(' / ')}`).toBe(MODEL_PROVIDERS.length);
          expect(names).withContext('model, pinned').toEqual([...pinned[locale].model]);
          const t = catalogTranslator(locale, { strict: true });
          expect(names).toEqual(MODEL_PROVIDERS.map(provider => t('settings.modelFor', { provider })));
        });
      }
    });

    it('loads the stored keys into the form', async () => {
      providerKeysMock.resolve.and.resolveTo({ gemini: 'g-key', claude: 'c-key' });

      await component['loadApiKeys']();

      expect(component.geminiApiKey()).toBe('g-key');
      expect(component.claudeApiKey()).toBe('c-key');
      expect(component.openaiApiKey()).toBe('');
    });

    describe('the OpenRouter card, which takes no typed key', () => {
      let connect: jasmine.SpyObj<OpenRouterConnectService>;
      const card = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.openrouter-card')!;
      const action = () => card().querySelector<HTMLButtonElement>('mat-card-actions button')!;
      const seams = () => component as unknown as {
        leaveFor: (url: string) => void; openOutside: (url: string) => void; pageOrigin: () => string;
      };

      beforeEach(() => {
        connect = TestBed.inject(OpenRouterConnectService) as jasmine.SpyObj<OpenRouterConnectService>;
        spyOn(connect, 'begin').and.resolveTo('https://openrouter.ai/auth?made-up');
        spyOn(connect, 'complete').and.resolveTo('made-up-key');
        spyOn(connect, 'pending').and.returnValue(true);
        spyOn(seams(), 'leaveFor');
        spyOn(seams(), 'openOutside');
        spyOn(seams(), 'pageOrigin').and.returnValue('https://app.example.test');
        component.keysLoaded.set(true);
        fixture.detectChanges();
      });

      it('stands first among the provider cards, ahead of the three that ask for a key', () => {
        const cards = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.provider-card'));

        expect(cards[0]).toBe(card());
        expect(cards.map(each => each.querySelector('.mat-mdc-card-title')!.textContent!.trim()))
          .toEqual(['OpenRouter', 'Google Gemini', 'OpenAI (ChatGPT)', 'Anthropic Claude']);
      });

      it('carries the page\'s one Recommended chip while it is not connected, and Gemini\'s card none', () => {
        const chips = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.recommended-chip'));

        expect(chips.length).toBe(1);
        expect(card().querySelector('mat-card-header .recommended-chip')).toBe(chips[0]);
        expect(chips[0].textContent).toContain('aiPage.recommended');

        component.openrouterApiKey.set('made-up-key');
        cloudLLMProviderMock.isProviderAvailable.and.callFake(provider => provider === 'openrouter');
        const connected = TestBed.createComponent(AiSettingsPageComponent);
        connected.detectChanges();
        expect((connected.nativeElement as HTMLElement).querySelector('.recommended-chip'))
          .withContext('once OpenRouter is up, its status stands where the chip stood')
          .toBeNull();
      });

      it('offers Connect and no key field, no key link and no Test', () => {
        expect(card().querySelector('.mat-mdc-card-title')!.textContent!.trim()).toBe('OpenRouter');
        expect(card().querySelector('.provider-avatar.openrouter mat-icon')!.textContent!.trim()).toBe('hub');
        expect(card().querySelector('input')).withContext('a field to type into').toBeNull();
        expect(card().querySelector('a')).withContext('a link to a keys page').toBeNull();
        expect(card().querySelectorAll('mat-card-actions button').length).toBe(1);
        expect(action().textContent).toContain('aiPage.openrouterConnect');
        expect(card().querySelector('#openrouter-connect-hint')!.textContent).toContain('aiPage.openrouterConnectHint');
        expect(action().getAttribute('aria-describedby')).toBe('openrouter-connect-hint');
        expect(card().querySelector('mat-card-subtitle')!.textContent).toContain('aiPage.openrouterNotConnected');
      });

      it('keeps Connect disabled until the stored keys have been read', () => {
        component.keysLoaded.set(false);
        fixture.detectChanges();

        expect(action().disabled).toBeTrue();
      });

      it('sends a web reader to OpenRouter with this page as the way back', async () => {
        action().click();
        await fixture.whenStable();

        expect(connect.begin).toHaveBeenCalledOnceWith('https://app.example.test/ai');
        expect(seams().leaveFor).toHaveBeenCalledOnceWith('https://openrouter.ai/auth?made-up');
        expect(seams().openOutside).not.toHaveBeenCalled();
        expect(component.isConnectingOpenrouter()).withContext('busy until the page is left').toBeTrue();
      });

      it('says so, and frees the button, when the request cannot be started', async () => {
        spyOn(console, 'error');
        connect.begin.and.rejectWith(new Error('no crypto'));

        await component.connectOpenrouter();

        expect(notifications.error).toHaveBeenCalledWith('aiPage.openrouterConnectFailed');
        expect(component.isConnectingOpenrouter()).toBeFalse();
        expect(seams().leaveFor).not.toHaveBeenCalled();
      });

      it('says to reload when a shut-down client is why the request cannot be started (#675)', async () => {
        spyOn(console, 'error');
        connect.begin.and.rejectWith(new ClientShutDownError());

        await component.connectOpenrouter();

        expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('says to reload when a shut-down client refuses to store the key a finished sign-in brought (#675)', async () => {
        spyOn(console, 'error');
        connect.complete.and.resolveTo('made-up-key');
        strategyServiceMock.applyProviderKey.and.rejectWith(new ClientShutDownError());

        await component.finishOpenrouterConnect('made-up-code');

        expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('opens OpenRouter beside a native shell and asks for the code it shows', async () => {
        strategyServiceMock.platform.and.returnValue('ios');
        const native = TestBed.createComponent(AiSettingsPageComponent);
        const page = native.componentInstance;
        const nativeSeams = page as unknown as { leaveFor: (url: string) => void; openOutside: (url: string) => void };
        spyOn(nativeSeams, 'leaveFor');
        spyOn(nativeSeams, 'openOutside');
        native.detectChanges();
        await native.whenStable();
        page.keysLoaded.set(true);

        await page.connectOpenrouter();
        native.detectChanges();

        expect(connect.begin).toHaveBeenCalledOnceWith();
        expect(nativeSeams.openOutside).toHaveBeenCalledOnceWith('https://openrouter.ai/auth?made-up');
        expect(nativeSeams.leaveFor).not.toHaveBeenCalled();
        const nativeCard = (native.nativeElement as HTMLElement).querySelector<HTMLElement>('.openrouter-card')!;
        const finish = nativeCard.querySelector<HTMLButtonElement>('mat-card-actions button')!;
        expect(accessibleName(nativeCard.querySelector('input')!)).toBe('aiPage.openrouterCodeLabel');
        expect(nativeCard.querySelector<HTMLInputElement>('input')!.type).toBe('text');
        expect(finish.textContent).toContain('aiPage.openrouterFinish');
        expect(finish.disabled).withContext('nothing pasted yet').toBeTrue();

        page.openrouterCode.set('  pasted-code ');
        native.detectChanges();
        expect(finish.disabled).toBeFalse();
        finish.click();
        await native.whenStable();

        expect(connect.complete).toHaveBeenCalledOnceWith('  pasted-code ', '');
        expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('openrouter', 'made-up-key');
        expect(page.openrouterAwaitingCode()).toBeFalse();
        expect(page.openrouterCode()).toBe('');
      });

      it('stores the key a completed sign-in bought through the strategy, and says it is connected', async () => {
        await component.finishOpenrouterConnect('the-code', 'the-state');
        fixture.detectChanges();

        expect(connect.complete).toHaveBeenCalledOnceWith('the-code', 'the-state');
        expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('openrouter', 'made-up-key');
        expect(providerKeysMock.setKey).not.toHaveBeenCalled();
        expect(notifications.success).toHaveBeenCalledWith('aiPage.openrouterConnected');
        expect(component.openrouterConnected()).toBeTrue();
        expect(component.isConnectingOpenrouter()).toBeFalse();
        expect(action().textContent).toContain('aiPage.openrouterDisconnect');
        expect(card().querySelector('.connect-hint')!.textContent)
          .withContext('a connected card says whose account pays and how the key is revoked')
          .toContain('aiPage.openrouterConnectedHint');
        expect(card().querySelector('#openrouter-connect-hint')).toBeNull();
        expect((fixture.nativeElement as HTMLElement).textContent).withContext('the key is never shown').not.toContain('made-up-key');
      });

      it('says so and stays disconnected when OpenRouter refuses the code or the key is not stored', async () => {
        spyOn(console, 'error');
        for (const fail of [
          () => connect.complete.and.rejectWith(new Error('OPENROUTER_CONNECT_REFUSED')),
          () => { connect.complete.and.resolveTo('made-up-key'); strategyServiceMock.applyProviderKey.and.rejectWith(new Error('refused')); },
        ]) {
          notifications.error.calls.reset();
          fail();

          await component.finishOpenrouterConnect('the-code', 'the-state');

          expect(notifications.error).toHaveBeenCalledOnceWith('aiPage.openrouterConnectFailed');
          expect(component.openrouterConnected()).toBeFalse();
          expect(component.isConnectingOpenrouter()).toBeFalse();
        }
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('reads a stored key as connected, with Disconnect and the model select once the provider is up', async () => {
        providerKeysMock.resolve.and.resolveTo({ openrouter: 'made-up-key' });
        cloudLLMProviderMock.isProviderAvailable.and.callFake(provider => provider === 'openrouter');
        const connected = TestBed.createComponent(AiSettingsPageComponent);
        connected.detectChanges();
        await connected.whenStable();
        connected.detectChanges();
        const connectedCard = (connected.nativeElement as HTMLElement).querySelector<HTMLElement>('.openrouter-card')!;

        expect(connected.componentInstance.openrouterConnected()).toBeTrue();
        expect(connectedCard.classList.contains('configured')).toBeTrue();
        expect(connectedCard.querySelector('mat-card-subtitle')!.textContent).toContain('aiPage.openrouterConnectedStatus');
        expect(connectedCard.querySelector('.model-field mat-select')).not.toBeNull();
        expect(connectedCard.querySelector('mat-card-actions button')!.textContent).toContain('aiPage.openrouterDisconnect');
        expect(connectedCard.querySelector('input')).toBeNull();
        expect(connectedCard.textContent).not.toContain('made-up-key');
      });

      it('disconnects by clearing the stored key through the strategy, and says so', async () => {
        component.openrouterApiKey.set('made-up-key');

        await component.disconnectOpenrouter();

        expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('openrouter', undefined);
        expect(component.openrouterConnected()).toBeFalse();
        expect(notifications.success).toHaveBeenCalledWith('aiPage.openrouterDisconnected');
      });

      it('hands focus to the button that takes the pressed one\'s place, on a disconnect and on a pasted code', async () => {
        component.openrouterApiKey.set('made-up-key');
        fixture.detectChanges();
        action().focus();

        await component.disconnectOpenrouter();
        fixture.detectChanges();
        TestBed.tick();

        expect(action().textContent).toContain('aiPage.openrouterConnect');
        expect(document.activeElement).withContext('after Disconnect').toBe(action());

        component.openrouterAwaitingCode.set(true);
        fixture.detectChanges();
        action().focus();
        await component.finishOpenrouterConnect('pasted-code');
        fixture.detectChanges();
        TestBed.tick();

        expect(action().textContent).toContain('aiPage.openrouterDisconnect');
        expect(document.activeElement).withContext('after Finish connecting').toBe(action());
      });

      it('stays connected, and says the key was not saved, when the disconnect is refused', async () => {
        spyOn(console, 'error');
        component.openrouterApiKey.set('made-up-key');
        strategyServiceMock.applyProviderKey.and.rejectWith(new Error('refused'));

        await component.disconnectOpenrouter();

        expect(component.openrouterConnected()).toBeTrue();
        expect(notifications.error).toHaveBeenCalledWith('aiPage.keySaveFailed');
        expect(component.isConnectingOpenrouter()).toBeFalse();
      });

      describe('opened on OpenRouter\'s return', () => {
        const order: string[] = [];

        async function openOn(query: Record<string, string>, pending = true): Promise<ComponentFixture<AiSettingsPageComponent>> {
          await fixture.whenStable();
          await Promise.resolve();
          order.length = 0;
          connect.pending.and.returnValue(pending);
          const route = TestBed.inject(ActivatedRoute);
          route.snapshot = { queryParamMap: convertToParamMap(query) } as ActivatedRoute['snapshot'];
          const router = TestBed.inject(Router);
          spyOn(router, 'navigate').and.callFake(async () => { order.push('address'); return true; });
          const returned = TestBed.createComponent(AiSettingsPageComponent);
          returned.detectChanges();
          await returned.whenStable();
          await Promise.resolve();
          await returned.whenStable();
          return returned;
        }

        it('takes the code and the state out of the address before it exchanges them', async () => {
          connect.complete.and.callFake(async () => { order.push('exchange'); return 'made-up-key'; });
          const returned = await openOn({ code: 'the-code', state: 'the-state' });
          const router = TestBed.inject(Router) as jasmine.SpyObj<Router>;

          expect(router.navigate).toHaveBeenCalledOnceWith([], jasmine.objectContaining({
            queryParams: { code: null, state: null }, queryParamsHandling: 'merge', replaceUrl: true,
          }));
          expect(connect.complete).toHaveBeenCalledOnceWith('the-code', 'the-state');
          expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('openrouter', 'made-up-key');
          expect(returned.componentInstance.openrouterConnected()).toBeTrue();
          expect(order).toEqual(['address', 'exchange']);
        });

        it('drops a code no request of this tab stands behind, and exchanges nothing', async () => {
          await openOn({ code: 'someone-elses-code', state: 'x' }, false);

          expect((TestBed.inject(Router) as jasmine.SpyObj<Router>).navigate).toHaveBeenCalledTimes(1);
          expect(connect.complete).not.toHaveBeenCalled();
          expect(strategyServiceMock.applyProviderKey).not.toHaveBeenCalled();
          expect(notifications.error).not.toHaveBeenCalled();
        });

        it('does nothing at all on an ordinary visit', async () => {
          await openOn({});

          expect((TestBed.inject(Router) as jasmine.SpyObj<Router>).navigate).not.toHaveBeenCalled();
          expect(connect.complete).not.toHaveBeenCalled();
        });
      });
    });

    it('saves a key through the strategy, not the secrets store or user preferences', async () => {
      component.geminiApiKey.set('new-key');

      await component.onGeminiApiKeyChange();

      expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('gemini', 'new-key');
      expect(providerKeysMock.setKey).not.toHaveBeenCalled();
      expect(cloudLLMProviderMock.updateProviderApiKey).not.toHaveBeenCalled();
      expect(authServiceMock.updateUserPreferences).not.toHaveBeenCalled();
    });

    it('saves an OpenAI key through the strategy', async () => {
      component.openaiApiKey.set('o-key');

      await component.onOpenaiApiKeyChange();

      expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('openai', 'o-key');
      expect(providerKeysMock.setKey).not.toHaveBeenCalled();
      expect(cloudLLMProviderMock.updateProviderApiKey).not.toHaveBeenCalled();
    });

    it('clears a key when the field is emptied', async () => {
      component.claudeApiKey.set('');

      await component.onClaudeApiKeyChange();

      expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('claude', undefined);
      expect(providerKeysMock.setKey).not.toHaveBeenCalled();
    });

    it('saves nothing until the stored keys have actually been read', async () => {
      component.keysLoaded.set(false);
      component.geminiApiKey.set('');

      await component.onGeminiApiKeyChange();

      expect(providerKeysMock.setKey).not.toHaveBeenCalled();
      expect(strategyServiceMock.applyProviderKey).not.toHaveBeenCalled();
    });

    describe('when the save is refused', () => {
      beforeEach(() => component.keysLoaded.set(true));

      it('says so in a translated notice and keeps what was typed', async () => {
        strategyServiceMock.applyProviderKey.and.rejectWith(new Error('permission-denied'));
        const logged = spyOn(console, 'error');
        component.geminiApiKey.set('typed-key');

        await component.onGeminiApiKeyChange();

        expect(notifications.error).toHaveBeenCalledOnceWith('aiPage.keySaveFailed');
        expect(component.geminiApiKey()).toBe('typed-key');
        expect(logged).toHaveBeenCalledWith('[AI Settings] API key not saved:', jasmine.any(Error));
      });

      it('reports the refusal for every provider', async () => {
        strategyServiceMock.applyProviderKey.and.rejectWith(new Error('permission-denied'));
        spyOn(console, 'error');
        component.openaiApiKey.set('o-typed');
        component.claudeApiKey.set('c-typed');

        await component.onOpenaiApiKeyChange();
        await component.onClaudeApiKeyChange();

        expect(notifications.error).toHaveBeenCalledTimes(2);
        expect(notifications.error.calls.allArgs()).toEqual([['aiPage.keySaveFailed'], ['aiPage.keySaveFailed']]);
      });

      it('lets no rejection out of a clear', async () => {
        strategyServiceMock.applyProviderKey.and.rejectWith(new Error('permission-denied'));
        const logged = spyOn(console, 'error');
        component.geminiApiKey.set('key');

        component.clearGeminiApiKey();
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        await new Promise<void>(resolve => setTimeout(resolve, 0));

        expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('gemini', undefined);
        expect(notifications.error).toHaveBeenCalledOnceWith('aiPage.keySaveFailed');
        expect(logged.calls.allArgs()).toEqual([['[AI Settings] API key not saved:', jasmine.any(Error)]]);
      });

      it('shows the stored key again, with its clear button, after a refused clear', async () => {
        strategyServiceMock.applyProviderKey.and.rejectWith(new Error('permission-denied'));
        spyOn(console, 'error');
        providerKeysStored.set({ gemini: 'stored-key' });
        component.geminiApiKey.set('stored-key');
        fixture.detectChanges();
        const clear = () =>
          (fixture.nativeElement as HTMLElement).querySelector('.api-key-field')!.querySelector<HTMLButtonElement>('button');

        clear()!.click();
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        fixture.detectChanges();

        expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('gemini', undefined);
        expect(notifications.error).toHaveBeenCalledOnceWith('aiPage.keySaveFailed');
        expect(component.geminiApiKey()).toBe('stored-key');
        expect(clear()).withContext('the clear button').not.toBeNull();
      });

      it('leaves a field typed into during a refused clear as it was typed', async () => {
        let refuse!: (error: Error) => void;
        strategyServiceMock.applyProviderKey.and.returnValue(new Promise<void>((_, reject) => (refuse = reject)));
        spyOn(console, 'error');
        providerKeysStored.set({ gemini: 'stored-key' });
        component.geminiApiKey.set('stored-key');

        component.clearGeminiApiKey();
        component.geminiApiKey.set('new-typing');
        refuse(new Error('permission-denied'));
        await new Promise<void>(resolve => setTimeout(resolve, 0));

        expect(notifications.error).toHaveBeenCalledOnceWith('aiPage.keySaveFailed');
        expect(component.geminiApiKey()).toBe('new-typing');
      });

      it('leaves a field emptied by hand during a refused typed save empty', async () => {
        let refuse!: (error: Error) => void;
        strategyServiceMock.applyProviderKey.and.returnValue(new Promise<void>((_, reject) => (refuse = reject)));
        spyOn(console, 'error');
        providerKeysStored.set({ gemini: 'stored-key' });
        component.geminiApiKey.set('typed-key');

        const saved = component.onGeminiApiKeyChange();
        component.geminiApiKey.set('');
        refuse(new Error('permission-denied'));
        await saved;

        expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('gemini', 'typed-key');
        expect(notifications.error).toHaveBeenCalledOnceWith('aiPage.keySaveFailed');
        expect(component.geminiApiKey()).toBe('');
      });
    });

    describe('a typed key says when it is saved or removed', () => {
      type TypedProvider = 'gemini' | 'openai' | 'claude';
      const CARDS: {
        provider: TypedProvider;
        name: string;
        cardIndex: number;
        field: () => WritableSignal<string>;
        blur: () => Promise<void>;
        clear: () => void;
      }[] = [
        {
          provider: 'gemini', name: 'Gemini', cardIndex: 0,
          field: () => component.geminiApiKey,
          blur: () => component.onGeminiApiKeyChange(),
          clear: () => component.clearGeminiApiKey(),
        },
        {
          provider: 'openai', name: 'OpenAI', cardIndex: 1,
          field: () => component.openaiApiKey,
          blur: () => component.onOpenaiApiKeyChange(),
          clear: () => component.clearOpenaiApiKey(),
        },
        {
          provider: 'claude', name: 'Claude', cardIndex: 2,
          field: () => component.claudeApiKey,
          blur: () => component.onClaudeApiKeyChange(),
          clear: () => component.clearClaudeApiKey(),
        },
      ];

      /** The strategy's write as the real store leaves it: trimmed, and a blank key deleted. */
      function storeWrites(): void {
        strategyServiceMock.applyProviderKey.and.callFake(async (provider, apiKey) => {
          const known = providerKeysStored();
          if (!known) return;
          const next = { ...known };
          const value = apiKey?.trim();
          if (value) next[provider] = value;
          else delete next[provider];
          providerKeysStored.set(next);
        });
      }

      function readIn(locale: 'en' | 'ja' | 'tc'): void {
        const translation = TestBed.inject(TranslationService);
        spyOn(translation, 't').and.callFake(catalogTranslator(locale, { strict: true }));
        translation.translationsVersion.update(version => version + 1);
      }

      async function settle(): Promise<void> {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }

      beforeEach(async () => {
        await fixture.whenStable();
        component.keysLoaded.set(true);
        providerKeysStored.set({});
        notifications.success.calls.reset();
        notifications.error.calls.reset();
        strategyServiceMock.applyProviderKey.calls.reset();
        storeWrites();
      });

      for (const { provider, name, cardIndex, field, blur, clear } of CARDS) {
        describe(`on the ${name} card`, () => {
          beforeEach(() => readIn('en'));

          it('says once that a new key was saved, naming the provider', async () => {
            field().set('new-key');

            await blur();

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
            expect(notifications.error).not.toHaveBeenCalled();
          });

          it('says once that a changed key was saved', async () => {
            providerKeysStored.set({ [provider]: 'old-key' });
            field().set('newer-key');

            await blur();

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('says once that the key was removed when its clear button is pressed, though the field left on the way saves too', async () => {
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('stored-key');
            fixture.detectChanges();
            const card = (fixture.nativeElement as HTMLElement)
              .querySelectorAll<HTMLElement>('.provider-card:not(.openrouter-card)')[cardIndex];
            const input = card.querySelector<HTMLInputElement>('.api-key-field input')!;
            const button = card.querySelector<HTMLButtonElement>('.api-key-field button')!;

            input.dispatchEvent(new FocusEvent('blur'));
            button.click();
            await settle();
            fixture.detectChanges();
            card.querySelector<HTMLInputElement>('.api-key-field input')!.dispatchEvent(new FocusEvent('blur'));
            await settle();

            expect(strategyServiceMock.applyProviderKey.calls.allArgs())
              .toEqual([[provider, 'stored-key'], [provider, undefined], [provider, undefined]]);
            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key removed`]]);
            expect(notifications.error).not.toHaveBeenCalled();
          });

          it('says once that the key was removed by the clear alone', async () => {
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('stored-key');

            clear();
            await settle();

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key removed`]]);
          });

          it('says once that the key was removed when the field is emptied by hand', async () => {
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('');

            await blur();

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key removed`]]);
          });

          it('says the same of a field left holding only spaces, which the store deletes', async () => {
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('   ');

            await blur();

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key removed`]]);
          });

          it('says nothing when focus leaves a field that was not changed', async () => {
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('stored-key');

            await blur();
            await blur();

            expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledTimes(2);
            expect(notifications.success).not.toHaveBeenCalled();
            expect(notifications.error).not.toHaveBeenCalled();
          });

          it('says nothing of a key that differs only by a space after it', async () => {
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('stored-key ');

            await blur();

            expect(notifications.success).not.toHaveBeenCalled();
          });

          it('says nothing of an empty field with no key stored', async () => {
            field().set('');

            await blur();

            expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith(provider, undefined);
            expect(notifications.success).not.toHaveBeenCalled();
          });

          it('says a save was saved once, however often the field is left afterwards', async () => {
            field().set('new-key');

            await blur();
            await blur();

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('reports a refused save and claims no save', async () => {
            strategyServiceMock.applyProviderKey.and.rejectWith(new Error('permission-denied'));
            spyOn(console, 'error');
            field().set('new-key');

            await blur();

            expect(notifications.error.calls.allArgs()).toEqual([['Could not save the API key. Try again.']]);
            expect(notifications.success).not.toHaveBeenCalled();
          });

          it('reports a refused remove and claims no removal', async () => {
            strategyServiceMock.applyProviderKey.and.rejectWith(new Error('permission-denied'));
            spyOn(console, 'error');
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('stored-key');

            clear();
            await settle();

            expect(notifications.error.calls.allArgs()).toEqual([['Could not save the API key. Try again.']]);
            expect(notifications.success).not.toHaveBeenCalled();
          });

          it('says nothing, and writes nothing, before the stored keys have loaded', async () => {
            component.keysLoaded.set(false);
            field().set('new-key');

            await blur();

            expect(strategyServiceMock.applyProviderKey).not.toHaveBeenCalled();
            expect(notifications.success).not.toHaveBeenCalled();
          });

          it('says nothing when the stored keys are not known, since nothing shows what the write changed', async () => {
            providerKeysStored.set(null);
            field().set('new-key');

            await blur();

            expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith(provider, 'new-key');
            expect(notifications.success).not.toHaveBeenCalled();
            expect(notifications.error).not.toHaveBeenCalled();
          });

          it('says a save once when the field is left again while the first write is still on its way', async () => {
            const landings: (() => void)[] = [];
            strategyServiceMock.applyProviderKey.and.callFake((_, apiKey) => new Promise<void>((resolve) => {
              landings.push(() => {
                providerKeysStored.set({ [provider]: apiKey });
                resolve();
              });
            }));
            field().set('new-key');

            const first = blur();
            const second = blur();
            landings.forEach(land => land());
            await Promise.all([first, second]);

            expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledTimes(2);
            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('says the save that landed, when the write before it was refused', async () => {
            const answers: { land: () => void; refuse: () => void }[] = [];
            strategyServiceMock.applyProviderKey.and.callFake((_, apiKey) => new Promise<void>((resolve, reject) => {
              answers.push({
                land: () => {
                  providerKeysStored.set({ [provider]: apiKey });
                  resolve();
                },
                refuse: () => reject(new Error('permission-denied')),
              });
            }));
            spyOn(console, 'error');
            field().set('new-key');

            const first = blur();
            const second = blur();
            answers[0].refuse();
            answers[1].land();
            await Promise.all([first, second]);

            expect(notifications.error).toHaveBeenCalledTimes(1);
            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          /** Signs `id` in, as the page reads the account. */
          function signedInAs(id: string): void {
            authServiceMock.currentUser.and.returnValue({ id, preferences: {} } as ReturnType<AuthService['currentUser']>);
          }

          it('says nothing of a key whose write lands after the account has changed, the next account\'s keys already read', async () => {
            signedInAs('user-a');
            strategyServiceMock.applyProviderKey.and.callFake(async () => {
              signedInAs('user-b');
              providerKeysStored.set({ [provider]: 'the-next-accounts-key' });
            });
            field().set('new-key');

            await blur();

            expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith(provider, 'new-key');
            expect(notifications.success).not.toHaveBeenCalled();
            expect(notifications.error).not.toHaveBeenCalled();
          });

          it('says nothing of a key when the stored keys are no longer known once its write has landed', async () => {
            signedInAs('user-a');
            strategyServiceMock.applyProviderKey.and.callFake(async () => {
              providerKeysStored.set(null);
            });
            field().set('new-key');

            await blur();

            expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith(provider, 'new-key');
            expect(notifications.success).not.toHaveBeenCalled();
            expect(notifications.error).not.toHaveBeenCalled();
          });

          it('says the key was saved when the same account is still signed in as its write lands', async () => {
            signedInAs('user-a');
            field().set('new-key');

            await blur();

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          /** Holds every write open until the case lands or refuses it, in the order they were asked. */
          function holdWrites(): { land: () => void; refuse: () => void }[] {
            const answers: { land: () => void; refuse: () => void }[] = [];
            strategyServiceMock.applyProviderKey.and.callFake((_, apiKey) => new Promise<void>((resolve, reject) => {
              answers.push({
                land: () => {
                  const next = { ...providerKeysStored() };
                  if (apiKey) next[provider] = apiKey;
                  else delete next[provider];
                  providerKeysStored.set(next);
                  resolve();
                },
                refuse: () => reject(new Error('permission-denied')),
              });
            }));
            return answers;
          }

          it('says one save once over three writes, the second refused, the first landing before the third is asked', async () => {
            const answers = holdWrites();
            spyOn(console, 'error');
            field().set('new-key');

            const first = blur();
            const second = blur();
            answers[1].refuse();
            await second;
            answers[0].land();
            await first;
            const third = blur();
            answers[2].land();
            await third;

            expect(notifications.error).toHaveBeenCalledTimes(1);
            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('says one save once over three writes, the second refused, the first landing after the third is asked', async () => {
            const answers = holdWrites();
            spyOn(console, 'error');
            field().set('new-key');

            const first = blur();
            const second = blur();
            answers[1].refuse();
            await second;
            const third = blur();
            answers[0].land();
            await first;
            answers[2].land();
            await third;

            expect(notifications.error).toHaveBeenCalledTimes(1);
            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('says one save once over three writes, the second refused, the third landing before the first', async () => {
            const answers = holdWrites();
            spyOn(console, 'error');
            field().set('new-key');

            const first = blur();
            const second = blur();
            answers[1].refuse();
            await second;
            const third = blur();
            answers[2].land();
            await third;
            answers[0].land();
            await first;

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('says one save once when the same new value is written twice and the second lands first', async () => {
            const answers = holdWrites();
            field().set('new-key');

            const first = blur();
            const second = blur();
            answers[1].land();
            await second;
            answers[0].land();
            await first;

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('says one save once when a value reverted to the stored one lands before the write it reverts', async () => {
            const answers = holdWrites();
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('new-key');
            const first = blur();
            field().set('stored-key');
            const second = blur();

            answers[1].land();
            await second;
            answers[0].land();
            await first;

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('forgets what an overlap left once no write is out, so a key changed elsewhere and saved over says so', async () => {
            const answers = holdWrites();
            field().set('new-key');
            const first = blur();
            const second = blur();
            answers[0].land();
            answers[1].land();
            await Promise.all([first, second]);
            notifications.success.calls.reset();

            const unchanged = blur();
            answers[2].land();
            await unchanged;

            expect(notifications.success).not.toHaveBeenCalled();

            providerKeysStored.set({ [provider]: 'written-elsewhere' });
            const changed = blur();
            answers[3].land();
            await changed;

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('compares one account\'s save with nothing another account\'s write left, though that write\'s overlap is still open', async () => {
            signedInAs('user-a');
            const answers = holdWrites();
            field().set('shared-key');
            const first = blur();
            field().set('another-key');
            void blur();
            answers[0].land();
            await first;
            notifications.success.calls.reset();

            signedInAs('user-b');
            providerKeysStored.set({});
            field().set('shared-key');
            const theirs = blur();
            answers[2].land();
            await theirs;

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('forgets what one account\'s overlap left once that account has no write out, though another account\'s write never settles', async () => {
            signedInAs('user-a');
            const answers = holdWrites();
            field().set('their-key');
            void blur();

            signedInAs('user-b');
            providerKeysStored.set({});
            field().set('new-key');
            const first = blur();
            answers[1].land();
            await first;
            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
            notifications.success.calls.reset();

            providerKeysStored.set({ [provider]: 'written-elsewhere' });
            const changed = blur();
            answers[2].land();
            await changed;

            expect(notifications.success.calls.allArgs()).toEqual([[`${name} API key saved`]]);
          });

          it('raises no error for a save refused after the account has changed', async () => {
            signedInAs('user-a');
            const answers = holdWrites();
            spyOn(console, 'error');
            field().set('new-key');

            const saved = blur();
            signedInAs('user-b');
            answers[0].refuse();
            await saved;

            expect(notifications.error).not.toHaveBeenCalled();
            expect(notifications.success).not.toHaveBeenCalled();
          });

          it('leaves the field as the next account has it when a clear is refused after the account has changed', async () => {
            signedInAs('user-a');
            const answers = holdWrites();
            spyOn(console, 'error');
            providerKeysStored.set({ [provider]: 'stored-key' });
            field().set('stored-key');

            clear();
            signedInAs('user-b');
            providerKeysStored.set({ [provider]: 'the-next-accounts-key' });
            answers[0].refuse();
            await settle();

            expect(field()()).toBe('');
            expect(notifications.error).not.toHaveBeenCalled();
          });
        });
      }

      const WORDS: Record<'en' | 'ja' | 'tc', { saved: string; removed: string }> = {
        en: { saved: '{{provider}} API key saved', removed: '{{provider}} API key removed' },
        ja: { saved: '{{provider}}のAPIキーを保存しました', removed: '{{provider}}のAPIキーを削除しました' },
        tc: { saved: '已儲存 {{provider}} API 金鑰', removed: '已移除 {{provider}} API 金鑰' },
      };

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`reads the saved and the removed notice in ${locale}'s own words, on each card`, async () => {
          readIn(locale);

          for (const { name, field, blur } of CARDS) {
            notifications.success.calls.reset();
            field().set('new-key');
            await blur();
            field().set('');
            await blur();

            expect(notifications.success.calls.allArgs()).withContext(name).toEqual([
              [WORDS[locale].saved.replace('{{provider}}', name)],
              [WORDS[locale].removed.replace('{{provider}}', name)],
            ]);
          }
        });
      }
    });

    it('reports a failed load instead of showing empty fields as truth', async () => {
      providerKeysMock.resolve.and.resolveTo({});
      providerKeysLoadFailed.set(true);

      await component['loadApiKeys']();

      expect(component.keysLoaded()).toBe(false);
      expect(notifications.error).toHaveBeenCalled();
    });
  });

  describe('provider preferences', () => {
    /**
     * The card is gated on more than one configured provider, and the gate is
     * a computed over a plain method call — it settles on the first read, so
     * the count has to be true before the component is ever rendered.
     */
    function withProvidersConfigured(): ComponentFixture<AiSettingsPageComponent> {
      cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);
      const configured = TestBed.createComponent(AiSettingsPageComponent);
      configured.detectChanges();
      return configured;
    }

    it('offers a provider for note translation alongside the other four', () => {
      const configured = withProvidersConfigured();

      const labels = Array.from(
        configured.nativeElement.querySelectorAll('.provider-preferences-grid mat-label'),
        (el: Element) => el.textContent!.trim()
      );

      expect(labels).toContain('settings.translationProvider');
      expect(labels.length).withContext('one select per feature that calls a model').toBe(5);
    });

    it('offers four providers to every feature, OpenRouter last', () => {
      expect(component.allProviders.map(provider => provider.value)).toEqual([...LLM_PROVIDERS]);
      expect(component.allProviders.at(-1)).toEqual({ value: 'openrouter', label: 'OpenRouter', name: 'OpenRouter' });
      expect(component.providerName('openrouter')).toBe('OpenRouter');
    });

    it('shows the card once OpenRouter and one other provider are set up, and not for OpenRouter alone', () => {
      cloudLLMProviderMock.isProviderAvailable.and.callFake(provider => provider === 'openrouter' || provider === 'claude');
      const two = TestBed.createComponent(AiSettingsPageComponent);
      two.detectChanges();
      expect(two.componentInstance.configuredProviderCount()).toBe(2);
      expect(two.nativeElement.querySelector('.provider-preferences-grid')).not.toBeNull();

      cloudLLMProviderMock.isProviderAvailable.and.callFake(provider => provider === 'openrouter');
      const one = TestBed.createComponent(AiSettingsPageComponent);
      one.detectChanges();
      expect(one.componentInstance.configuredProviderCount()).toBe(1);
      expect(one.nativeElement.querySelector('.provider-preferences-grid')).toBeNull();
    });

    it('saves the chosen translation provider as its own field of the provider map, and writes no whole map', async () => {
      component.llmProviderPreferences.translation = 'claude';

      await component.onProviderPreferenceChange('translation', { value: 'claude' } as MatSelectChange);

      expect(authServiceMock.updatePreferenceFields.calls.allArgs()).toEqual([
        ['llmProviderPreferences', { translation: { set: 'claude' } }],
      ]);
      expect(authServiceMock.updateUserPreferences).not.toHaveBeenCalled();
    });

    it('never hands a select the shared defaults to write into', () => {
      const fresh = TestBed.createComponent(AiSettingsPageComponent).componentInstance;

      expect(fresh.llmProviderPreferences).not.toBe(DEFAULT_LLM_PROVIDER_PREFERENCES);
      expect(fresh.llmProviderPreferences).toEqual(DEFAULT_LLM_PROVIDER_PREFERENCES);
    });
  });

  describe('remembered tags', () => {
    it('loads what is already remembered when the page opens', () => {
      expect(tagMemoryMock.ensureLoaded).toHaveBeenCalled();
    });

    it('forgets every remembered merchant and says so', async () => {
      await component.clearTagMemory();

      expect(tagMemoryMock.clear).toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledWith('aiPage.tagMemoryCleared');
      expect(component.clearingTagMemory()).toBeFalse();
    });

    it('reports a failed clear and stops spinning', async () => {
      tagMemoryMock.clear.and.rejectWith(new Error('offline'));

      await component.clearTagMemory();

      expect(notifications.error.calls.allArgs()).toEqual([['aiPage.tagMemoryClearFailed']]);
      expect(component.clearingTagMemory()).toBeFalse();
    });
  });

  describe('grid tracks (#450)', () => {
    let configuredHost: HTMLElement | undefined;

    afterEach(() => {
      configuredHost?.remove();
      configuredHost = undefined;
    });

    function columnsOf(host: HTMLElement, selector: string): number {
      const grid = host.querySelector(selector) as HTMLElement;
      return getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    }

    it('lays the provider-preferences grid out in three columns', () => {
      expect(window.innerWidth)
        .withContext('Karma window; the >=600px provider-preferences-grid rule is what renders')
        .toBeGreaterThanOrEqual(600);

      cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);
      const configured = TestBed.createComponent(AiSettingsPageComponent);
      configuredHost = configured.nativeElement as HTMLElement;
      document.body.appendChild(configuredHost);
      configured.detectChanges();

      expect(columnsOf(configured.nativeElement, '.provider-preferences-grid'))
        .withContext('.provider-preferences-grid computed column count at >=600px')
        .toBe(3);
    });

    it('lays the info-cards grid out in two columns', () => {
      expect(window.innerWidth)
        .withContext('Karma window; the >=600px info-cards-grid rule is what renders')
        .toBeGreaterThanOrEqual(600);

      expect(columnsOf(fixture.nativeElement, '.info-cards-grid'))
        .withContext('.info-cards-grid computed column count at >=600px')
        .toBe(2);
    });
  });
  describe('offline (real template)', () => {
    function renderOffline(): HTMLElement {
      pwaServiceMock.isOnline.and.returnValue(false);
      const offline = TestBed.createComponent(AiSettingsPageComponent);
      offline.detectChanges();
      return offline.nativeElement as HTMLElement;
    }

    it('leaves the word Offline to the shell\'s line: the status card carries no badge of its own', () => {
      const page = renderOffline();

      expect(page.querySelector('.connection-badge')).toBeNull();
      expect(page.querySelector('.status-content')?.textContent).not.toContain('wifi_off');
    });

    it('says what offline means for a queued image in a polite status region', () => {
      const note = renderOffline().querySelector('.offline-warning') as HTMLElement;

      expect(note.getAttribute('role')).toBe('status');
      expect(note.querySelector('span')?.textContent?.trim()).toBe('aiPage.offlineWarning');
    });

    it('follows it with the wait for Sync Now while Auto-sync is off', () => {
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(echoKey);
      strategyServiceMock.preferences.and.returnValue({ autoSync: false });

      const note = renderOffline().querySelector('.offline-warning span');

      expect(note?.textContent?.trim()).toBe('aiPage.offlineWarning. import.waitsForSyncNow');
    });

    it('drops the wait for Sync Now as the switch is turned on, and takes it back as it is turned off', () => {
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(echoKey);
      strategyServiceMock.preferences.and.returnValue({ autoSync: false });
      pwaServiceMock.isOnline.and.returnValue(false);
      const offline = TestBed.createComponent(AiSettingsPageComponent);
      offline.detectChanges();
      const shown = () => (offline.nativeElement as HTMLElement).querySelector('.offline-warning span')?.textContent?.trim();

      offline.componentInstance.onAutoSyncChange(true);
      offline.detectChanges();
      expect(shown()).toBe('aiPage.offlineWarning');

      offline.componentInstance.onAutoSyncChange(false);
      offline.detectChanges();
      expect(shown()).toBe('aiPage.offlineWarning. import.waitsForSyncNow');
    });

    it('shows neither while online', () => {
      expect(fixture.nativeElement.querySelector('.offline-warning')).toBeNull();
      expect(fixture.nativeElement.querySelector('.connection-badge')).toBeNull();
    });
  });

  describe('the status line', () => {
    /**
     * `aiStatusText` is a computed over plain service *methods*, not signals,
     * so its dependency set is empty and it memoizes on first read — which
     * the suite's own `fixture.detectChanges()` has already done. Changing a
     * spy afterwards can never reach it. A fresh component is the only way
     * to evaluate it against a different platform.
     */
    function statusWith(): string {
      return TestBed.createComponent(AiSettingsPageComponent).componentInstance.aiStatusText();
    }

    it('names Apple Intelligence when native OCR is backed by it', () => {
      strategyServiceMock.useNativeOCR.and.returnValue(true);
      strategyServiceMock.canUseAppleIntelligence.and.returnValue(true);

      expect(statusWith()).toBe('aiPage.appleIntelligenceReady');
    });

    it('falls back to plain native OCR when Apple Intelligence is absent', () => {
      strategyServiceMock.useNativeOCR.and.returnValue(true);
      strategyServiceMock.canUseAppleIntelligence.and.returnValue(false);

      expect(statusWith()).toBe('aiPage.nativeOCRReady');
    });

    it('reports cloud AI when no native engine is preferred', () => {
      strategyServiceMock.useNativeOCR.and.returnValue(false);
      strategyServiceMock.canUseCloud.and.returnValue(true);

      expect(statusWith()).toBe('aiPage.cloudAIReady');
    });

    it('blames the network rather than the configuration when offline', () => {
      strategyServiceMock.useNativeOCR.and.returnValue(false);
      strategyServiceMock.canUseCloud.and.returnValue(false);
      pwaServiceMock.isOnline.and.returnValue(false);

      expect(statusWith()).toBe('aiPage.offline');
    });

    it('asks for configuration when online with nothing set up', () => {
      strategyServiceMock.useNativeOCR.and.returnValue(false);
      strategyServiceMock.canUseCloud.and.returnValue(false);
      pwaServiceMock.isOnline.and.returnValue(true);

      expect(statusWith()).toBe('aiPage.configureRequired');
    });
  });

  describe('per-provider model choice', () => {
    it('stores an OpenAI model the list knows and says so', () => {
      component.onOpenaiModelChange('gpt-5.4');

      expect(component.selectedOpenaiModel()).toBe('gpt-5.4');
      expect(strategyServiceMock.updatePreferences)
        .toHaveBeenCalledWith({ openaiModel: 'gpt-5.4' });
      expect(notifications.success).toHaveBeenCalledWith('aiPage.openaiModelUpdated');
    });

    it('ignores an OpenAI model id that is not on the list', () => {
      const before = component.selectedOpenaiModel();

      component.onOpenaiModelChange('gpt-nonexistent');

      expect(component.selectedOpenaiModel()).toBe(before);
      expect(strategyServiceMock.updatePreferences).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('stores a Claude model the list knows and says so', () => {
      const known = component.claudeModels[1].id;

      component.onClaudeModelChange(known);

      expect(component.selectedClaudeModel()).toBe(known);
      expect(strategyServiceMock.updatePreferences).toHaveBeenCalledWith({ claudeModel: known });
      expect(notifications.success).toHaveBeenCalledWith('aiPage.claudeModelUpdated');
    });

    it('ignores a Claude model id that is not on the list', () => {
      const before = component.selectedClaudeModel();

      component.onClaudeModelChange('claude-nonexistent');

      expect(component.selectedClaudeModel()).toBe(before);
      expect(strategyServiceMock.updatePreferences).not.toHaveBeenCalled();
    });

    it('stores an OpenRouter model the list knows and says so', () => {
      const known = component.openrouterModels[1].id;

      component.onOpenrouterModelChange(known);

      expect(component.selectedOpenrouterModel()).toBe(known);
      expect(strategyServiceMock.updatePreferences).toHaveBeenCalledWith({ openrouterModel: known });
      expect(notifications.success).toHaveBeenCalledWith('aiPage.openrouterModelUpdated');
    });

    it('ignores an OpenRouter model id that is not on the list', () => {
      const before = component.selectedOpenrouterModel();

      component.onOpenrouterModelChange('somevendor/unlisted-model');

      expect(component.selectedOpenrouterModel()).toBe(before);
      expect(strategyServiceMock.updatePreferences).not.toHaveBeenCalled();
    });

    it('opens on the OpenRouter model the device stored', () => {
      const stored = component.openrouterModels[2].id;
      strategyServiceMock.preferences.and.returnValue({ autoSync: true, openrouterModel: stored });
      const opened = TestBed.createComponent(AiSettingsPageComponent);
      opened.detectChanges();

      expect(opened.componentInstance.selectedOpenrouterModel()).toBe(stored);
    });

    it('refuses an unknown text model with an error, before touching preferences', () => {
      component.onTextModelChange('not-a-model');

      expect(notifications.error).toHaveBeenCalledWith('aiPage.invalidModelSelection');
      expect(strategyServiceMock.updatePreferences).not.toHaveBeenCalled();
    });

    it('refuses an unknown vision model the same way', () => {
      component.onVisionModelChange('not-a-model');

      expect(notifications.error).toHaveBeenCalledWith('aiPage.invalidModelSelection');
      expect(strategyServiceMock.updatePreferences).not.toHaveBeenCalled();
    });

    it('reverts the shown text model when storing it throws', () => {
      strategyServiceMock.preferences.and.returnValue({ autoSync: true, textModel: component.textModels[0].id });
      strategyServiceMock.updatePreferences.and.throwError('denied');
      const other = component.textModels[1].id;

      component.onTextModelChange(other);

      expect(notifications.error).toHaveBeenCalledWith('aiPage.textModelUpdateFailed');
      expect(component.selectedTextModel()).toBe(component.textModels[0].id);
    });

    it('reverts the shown vision model when storing it throws', () => {
      strategyServiceMock.preferences.and.returnValue({ autoSync: true, visionModel: component.visionModels[0].id });
      strategyServiceMock.updatePreferences.and.throwError('denied');
      const other = component.visionModels[1].id;

      component.onVisionModelChange(other);

      expect(notifications.error).toHaveBeenCalledWith('aiPage.visionModelUpdateFailed');
      expect(component.selectedVisionModel()).toBe(component.visionModels[0].id);
    });
  });

  describe('testing a provider key', () => {
    beforeEach(() => component.keysLoaded.set(true));

    it('does nothing at all without a key to test', async () => {
      component.geminiApiKey.set('');

      await component.testGeminiApiKey();

      expect(cloudLLMProviderMock.updateProviderApiKey).not.toHaveBeenCalled();
      expect(component.geminiTestResult()).toBeNull();
    });

    it('reports success when the provider becomes available', async () => {
      component.geminiApiKey.set('key');
      cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);

      await component.testGeminiApiKey();

      expect(component.geminiTestResult()).toBe('success');
      expect(component.isTestingGemini()).toBeFalse();
    });

    it('reports failure when the provider stays unavailable', async () => {
      component.geminiApiKey.set('key');
      cloudLLMProviderMock.isProviderAvailable.and.returnValue(false);

      await component.testGeminiApiKey();

      expect(component.geminiTestResult()).toBe('error');
      expect(component.isTestingGemini()).toBeFalse();
    });

    it('reports failure, and lowers the flag, when the update throws', async () => {
      component.geminiApiKey.set('key');
      cloudLLMProviderMock.updateProviderApiKey.and.rejectWith(new Error('network'));

      await component.testGeminiApiKey();

      expect(component.geminiTestResult()).toBe('error');
      expect(component.isTestingGemini()).toBeFalse();
    });

    it('tests an OpenAI key the same way', async () => {
      component.openaiApiKey.set('key');
      cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);

      await component.testOpenaiApiKey();

      expect(component.openaiTestResult()).toBe('success');
      expect(component.isTestingOpenai()).toBeFalse();
    });

    it('reports an OpenAI failure and lowers the flag', async () => {
      component.openaiApiKey.set('key');
      cloudLLMProviderMock.updateProviderApiKey.and.rejectWith(new Error('network'));

      await component.testOpenaiApiKey();

      expect(component.openaiTestResult()).toBe('error');
      expect(component.isTestingOpenai()).toBeFalse();
    });

    it('tests a Claude key the same way', async () => {
      component.claudeApiKey.set('key');
      cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);

      await component.testClaudeApiKey();

      expect(component.claudeTestResult()).toBe('success');
      expect(component.isTestingClaude()).toBeFalse();
    });

    it('reports a Claude failure and lowers the flag', async () => {
      component.claudeApiKey.set('key');
      cloudLLMProviderMock.updateProviderApiKey.and.rejectWith(new Error('network'));

      await component.testClaudeApiKey();

      expect(component.claudeTestResult()).toBe('error');
      expect(component.isTestingClaude()).toBeFalse();
    });
  });

  describe('clearing a provider key', () => {
    beforeEach(() => component.keysLoaded.set(true));

    it('empties the field, drops the test result and pushes the removal through', async () => {
      component.geminiApiKey.set('key');
      component.geminiTestResult.set('success');

      component.clearGeminiApiKey();
      await Promise.resolve();

      expect(component.geminiApiKey()).toBe('');
      expect(component.geminiTestResult()).toBeNull();
      expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('gemini', undefined);
      expect(providerKeysMock.setKey).not.toHaveBeenCalled();
    });

    it('clears an OpenAI key the same way', async () => {
      component.openaiApiKey.set('key');
      component.openaiTestResult.set('error');

      component.clearOpenaiApiKey();
      await Promise.resolve();

      expect(component.openaiApiKey()).toBe('');
      expect(component.openaiTestResult()).toBeNull();
      expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('openai', undefined);
      expect(providerKeysMock.setKey).not.toHaveBeenCalled();
    });

    it('clears a Claude key the same way', async () => {
      component.claudeApiKey.set('key');
      component.claudeTestResult.set('success');

      component.clearClaudeApiKey();
      await Promise.resolve();

      expect(component.claudeApiKey()).toBe('');
      expect(component.claudeTestResult()).toBeNull();
      expect(strategyServiceMock.applyProviderKey).toHaveBeenCalledOnceWith('claude', undefined);
      expect(providerKeysMock.setKey).not.toHaveBeenCalled();
    });
  });

  describe('clearing remembered decisions', () => {
    it('reports success and lowers the flag when the memory clears', async () => {
      await component.clearCategoryMemory();

      expect(categoryMemoryMock.clear).toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledWith('aiPage.categoryMemoryCleared');
      expect(component.clearingCategoryMemory()).toBeFalse();
    });

    it('reports the failure and still lowers the flag', async () => {
      categoryMemoryMock.clear.and.rejectWith(new Error('denied'));

      await component.clearCategoryMemory();

      expect(notifications.error.calls.allArgs()).toEqual([['aiPage.categoryMemoryClearFailed']]);
      expect(component.clearingCategoryMemory())
        .withContext('the flag after a rejected clear, which left raised would freeze the button for the session')
        .toBeFalse();
    });
  });

  describe('on a client that shut down', () => {
    const refuse = (write: jasmine.Spy) => write.and.rejectWith(new ClientShutDownError());
    const SAVES: readonly [string, () => unknown, () => Promise<unknown>][] = [
      ['clearing the remembered categories', () => refuse(categoryMemoryMock.clear), () => component.clearCategoryMemory()],
      ['clearing the remembered tags', () => refuse(tagMemoryMock.clear), () => component.clearTagMemory()],
      [
        'a typed key',
        () => { component.keysLoaded.set(true); component.geminiApiKey.set('typed-key'); refuse(strategyServiceMock.applyProviderKey); },
        () => component.onGeminiApiKeyChange(),
      ],
      ['disconnecting OpenRouter', () => refuse(strategyServiceMock.applyProviderKey), () => component.disconnectOpenrouter()],
      [
        "a feature's provider",
        () => refuse(authServiceMock.updatePreferenceFields),
        () => component.onProviderPreferenceChange('translation', { value: 'claude', source: {} } as MatSelectChange),
      ],
    ];
    for (const [what, arrange, save] of SAVES) {
      it(`says to reload when the client refuses ${what}`, async () => {
        spyOn(console, 'error');
        arrange();

        await save();

        expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
        expect(notifications.success).not.toHaveBeenCalled();
      });
    }
  });

  describe('a memory clear that fails, in words that name what was not cleared', () => {
    for (const [locale, categories, tags] of [
      ['en', "Couldn't clear the remembered categories.", "Couldn't clear the remembered tags."],
      ['ja', '記憶したカテゴリを消去できませんでした。', '記憶したタグを消去できませんでした。'],
      ['tc', '無法清除記住的類別。', '無法清除記住的標籤。'],
    ] as const) {
      it(`says each from the catalog, in ${locale}`, async () => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(locale, { strict: true }));
        categoryMemoryMock.clear.and.rejectWith(new Error('denied'));
        tagMemoryMock.clear.and.rejectWith(new Error('denied'));

        await component.clearCategoryMemory();
        await component.clearTagMemory();

        expect(notifications.error.calls.allArgs()).toEqual([[categories], [tags]]);
      });
    }
  });

  describe("the two memory clears, which show together in the same words, so each is named by its card's title for what it forgets (real template)", () => {
    const CLEARS = [
      { title: 'aiPage.categoryMemoryTitle', shows: 'aiPage.categoryMemoryClear', label: 'aiPage.categoryMemoryClearLabel' },
      { title: 'aiPage.tagMemoryTitle', shows: 'aiPage.tagMemoryClear', label: 'aiPage.tagMemoryClearLabel' },
    ] as const;
    const pinned = {
      en: ['Forget all remembered categories', 'Forget all remembered tags'],
      ja: ['記憶したカテゴリをすべて忘れる', '記憶したタグをすべて忘れる'],
      tc: ['將已記住的類別全部忘記', '將已記住的標籤全部忘記'],
    } as const;

    /** The words a button shows: its label's text, the icon's ligature left out. */
    const shownBy = (button: Element) =>
      button.querySelector('.mdc-button__label')!.textContent!.replace(/\s+/g, ' ').trim();

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names each clear for what it forgets, holding the words it shows, in ${locale}`, () => {
        const translation = TestBed.inject(TranslationService);
        spyOn(translation, 't').and.callFake(catalogTranslator(locale));
        translation.currentLocale.set(locale);
        translation.translationsVersion.update(version => version + 1);
        const t = catalogTranslator(locale);
        fixture.detectChanges();

        /** The clear on the card whose title reads `titleKey`'s words. */
        const clearOn = (titleKey: string): HTMLButtonElement => {
          const card = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('mat-card')).find(
            found => found.querySelector('.mat-mdc-card-title')?.textContent?.trim() === t(titleKey)
          );
          const button = card?.querySelector<HTMLButtonElement>('mat-card-actions button') ?? null;
          expect(button).withContext(`the clear on the card titled ${t(titleKey)}`).not.toBeNull();
          return button!;
        };

        const read = (state: string, disabled: boolean) => {
          const clears = CLEARS.map(clear => clearOn(clear.title));
          const names = clears.map(clear => accessibleName(clear));
          clears.forEach((clear, i) => {
            const shown = shownBy(clear);
            const title = t(CLEARS[i].title);
            expect(clear.disabled).withContext(`${state}: clear ${i} disabled`).toBe(disabled);
            expect(shown).withContext(`${state}: clear ${i} shows its words as before`).toBe(t(CLEARS[i].shows));
            expect(holdsShownWords(names[i], shown, locale))
              .withContext(`${state}: "${names[i]}" holds "${shown}" whole`)
              .toBeTrue();
            expect(holdsShownWords(names[i], title, locale))
              .withContext(`${state}: "${names[i]}" says what it forgets, "${title}"`)
              .toBeTrue();
          });
          expect(names[0]).withContext(`${state}: the two names, apart`).not.toBe(names[1]);
          expect(names).withContext(`${state}, pinned`).toEqual([...pinned[locale]]);
          const strict = catalogTranslator(locale, { strict: true });
          expect(names).withContext(state).toEqual(CLEARS.map(clear => strict(clear.label)));
        };

        read('nothing to forget', true);

        rememberedCategories.set(4);
        rememberedTags.set(2);
        fixture.detectChanges();
        read('something to forget', false);
      });
    }
  });

  describe('the remembered categories and remembered tags cards, side by side (real template)', () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`count their merchants and clear them in the same words, and neither the clear nor the notice it raises reads as a delete, in ${locale}`, async () => {
        const t = catalogTranslator(locale, { strict: true });
        const translation = TestBed.inject(TranslationService);
        spyOn(translation, 't').and.callFake(catalogTranslator(locale));
        translation.currentLocale.set(locale);
        translation.translationsVersion.update(version => version + 1);
        rememberedCategories.set(3);
        rememberedTags.set(2);
        fixture.detectChanges();

        const page = fixture.nativeElement as HTMLElement;
        const cardTitled = (key: string) => Array.from(page.querySelectorAll('mat-card'))
          .find(card => card.querySelector('h2')?.textContent?.trim() === t(key)) as HTMLElement;
        const read = (card: HTMLElement) => {
          const clear = card.querySelector('mat-card-actions button') as HTMLButtonElement;
          const shown = shownRuns(clear).join(' ');
          return { count: card.querySelector('.info-label')?.textContent?.trim(), shown, clear };
        };
        const categories = read(cardTitled('aiPage.categoryMemoryTitle'));
        const tags = read(cardTitled('aiPage.tagMemoryTitle'));

        expect(categories.count).withContext('the category card counts its merchants').toBeTruthy();
        expect(tags.count).withContext('in the words the category card counts them').toBe(categories.count);
        expect(categories.shown).withContext('the category card clears').toBeTruthy();
        expect(tags.shown).withContext('in the words the category card clears').toBe(categories.shown);
        for (const elsewhere of ['settings.deleteAll', 'import.clearHistory']) {
          expect(categories.shown).withContext(`not in the words of ${elsewhere}, a delete`).not.toBe(t(elsewhere));
        }

        categories.clear.click();
        tags.clear.click();
        await fixture.whenStable();
        const notices = notifications.success.calls.allArgs().map(([notice]) => notice);
        expect(notices.length).withContext('a notice from each clear').toBe(2);
        const deleted = t('common.delete').toLowerCase();
        for (const notice of notices) {
          expect(notice.toLowerCase())
            .withContext(`"${notice}" says what was forgotten, not that it was deleted (${deleted})`)
            .not.toContain(deleted);
        }
      });
    }
  });

  describe('saving a preference', () => {
    it('surfaces a rejected preference write rather than failing silently', async () => {
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en', { strict: true }));
      authServiceMock.updatePreferenceFields.and.rejectWith(new Error('offline'));

      await component.onProviderPreferenceChange('translation', { value: 'claude', source: {} } as MatSelectChange);

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Note Translation'));
    });
  });

  describe('colours, as painted', () => {
    it("rings a configured provider card in --mat-sys-primary, and in dark lifts it with the theme's --shadow-md", () => {
      cloudLLMProviderMock.isProviderAvailable.and.callFake(provider => provider === 'gemini');
      const configured = TestBed.createComponent(AiSettingsPageComponent);
      configured.detectChanges();
      const card = (configured.nativeElement as HTMLElement).querySelector('.provider-card.configured') as HTMLElement;
      expect(card).withContext('the Gemini card is the configured one').toBeTruthy();

      withTheme('light', () => {
        settleAnimations(document);
        expect(getComputedStyle(card).boxShadow)
          .withContext('light')
          .toBe(computedAs('0 0 0 1px var(--mat-sys-primary)', 'box-shadow'));
      });
      withTheme('dark', () => {
        settleAnimations(document);
        expect(getComputedStyle(card).boxShadow)
          .withContext('dark')
          .toBe(computedAs('0 0 0 1px var(--mat-sys-primary), var(--shadow-md)', 'box-shadow'));
      });
    });

    describe('a key test\'s result above the model select', () => {
      const RESULTS = ['geminiTestResult', 'openaiTestResult', 'claudeTestResult'] as const;

      for (const outcome of ['success', 'error'] as const) {
        it(`leaves the floated model label clear of the ${outcome} strip on every card`, async () => {
          cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);
          const configured = TestBed.createComponent(AiSettingsPageComponent);
          for (const result of RESULTS) configured.componentInstance[result].set(outcome);
          configured.detectChanges();
          await configured.whenStable();
          configured.detectChanges();
          settleAnimations(document);
          const cards = Array.from(
            (configured.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.provider-card:not(.openrouter-card)'));

          expect(cards.length).toBe(RESULTS.length);
          for (const [index, card] of cards.entries()) {
            const strip = card.querySelector('.test-result')!.getBoundingClientRect();
            const floating = card.querySelector('.model-field .mat-mdc-floating-label')!;
            expect(floating.classList.contains('mdc-floating-label--float-above'))
              .withContext(`card ${index}: the label floats over the model the select holds`)
              .toBeTrue();
            const label = card.querySelector('.model-field mat-label')!.getBoundingClientRect();
            expect(label.top)
              .withContext(`card ${index}: the model label's top against the strip's bottom, px`)
              .toBeGreaterThanOrEqual(strip.bottom);
          }
        });
      }
    });

    describe("each provider's mark", () => {
      const MARKS = ['gemini', 'openai', 'claude', 'openrouter'] as const;
      /** WCAG's floor for a graphic, which the marks held in light before the dark theme lightened them. */
      const FLOOR = 3;

      /** The colours of a mark's gradient, as computed, each stop's position dropped. */
      function gradientStops(avatar: HTMLElement): string[] {
        const image = getComputedStyle(avatar).backgroundImage;
        const body = /^linear-gradient\((.*)\)$/.exec(image)?.[1] ?? '';
        const parts: string[] = [];
        let depth = 0;
        let start = 0;
        for (let i = 0; i < body.length; i++) {
          if (body[i] === '(') depth++;
          else if (body[i] === ')') depth--;
          else if (body[i] === ',' && depth === 0) {
            parts.push(body.slice(start, i).trim());
            start = i + 1;
          }
        }
        parts.push(body.slice(start).trim());
        return parts
          .map(part => part.replace(/\s+-?[\d.]+(?:%|px)$/, ''))
          .filter(part => CSS.supports('color', part));
      }

      function avatarOf(mark: (typeof MARKS)[number]): HTMLElement {
        const avatar = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`.provider-avatar.${mark}`);
        expect(avatar).withContext(`the ${mark} mark`).not.toBeNull();
        return avatar!;
      }

      it('is on the page for every provider in the list', () => {
        expect([...MARKS]).toEqual([...LLM_PROVIDERS]);
        for (const mark of MARKS) avatarOf(mark);
      });

      for (const theme of ['light', 'dark'] as const) {
        for (const mark of MARKS) {
          it(`holds its glyph at ${FLOOR}:1 or better over both stops of the ${mark} gradient, in ${theme}`, () => {
            withTheme(theme, () => {
              settleAnimations(document);
              const avatar = avatarOf(mark);
              const glyph = channels(getComputedStyle(avatar.querySelector('mat-icon')!).color).rgb;
              const stops = gradientStops(avatar);

              expect(stops.length).withContext(`${mark} stops in ${theme}`).toBe(2);
              for (const stop of stops) {
                expect(ratio(glyph, channels(stop).rgb))
                  .withContext(`${mark} in ${theme}: the glyph over ${stop}`)
                  .toBeGreaterThanOrEqual(FLOOR);
              }
            });
          });
        }
      }

      it('paints the same gradient in dark as in light, the light stops being the ones that hold the glyph', () => {
        for (const mark of MARKS) {
          const light = withTheme('light', () => gradientStops(avatarOf(mark)));
          const dark = withTheme('dark', () => gradientStops(avatarOf(mark)));
          expect(dark).withContext(mark).toEqual(light);
        }
      });
    });
  });

  describe('a link that names one of its sections (real template)', () => {
    let claim: jasmine.Spy;
    let scroll: jasmine.Spy;
    let page: ComponentFixture<AiSettingsPageComponent> | undefined;
    let releaseKeys: (secrets: ProviderSecrets) => void;

    const HEADINGS: Record<string, string> = {
      'category-memory': 'aiPage.categoryMemoryTitle',
      'tag-memory': 'aiPage.tagMemoryTitle',
      'api-keys': 'settings.cloudAiProviders',
    };

    /**
     * Opens the page on `?section=`, with focus on the document first: a
     * landing moves focus only from there, so a control an earlier spec left
     * focused would keep it from landing.
     */
    async function openOn(section: string): Promise<ComponentFixture<AiSettingsPageComponent>> {
      await fixture.whenStable();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      expect(document.activeElement).withContext('focus, before the page opens').toBe(document.body);
      claim = spyOn(TestBed.inject(PageArrivalService), 'claim');
      scroll = spyOn(HTMLElement.prototype, 'scrollIntoView');
      providerKeysMock.resolve.and.returnValue(new Promise<ProviderSecrets>((resolve) => { releaseKeys = resolve; }));
      const route = TestBed.inject(ActivatedRoute);
      route.snapshot = { queryParamMap: convertToParamMap({ section }) } as ActivatedRoute['snapshot'];
      page = TestBed.createComponent(AiSettingsPageComponent);
      document.body.appendChild(page.nativeElement);
      page.detectChanges();
      TestBed.tick();
      return page;
    }

    async function loadKeys(opened: ComponentFixture<AiSettingsPageComponent>): Promise<void> {
      releaseKeys({});
      await opened.whenStable();
      await Promise.resolve();
      opened.detectChanges();
      TestBed.tick();
    }

    function headingOf(opened: ComponentFixture<AiSettingsPageComponent>, key: string): HTMLElement {
      const found = Array.from((opened.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('h2'))
        .find((h) => h.textContent?.trim() === key);
      expect(found).withContext(`the h2 reading ${key}`).toBeDefined();
      return found!;
    }

    afterEach(() => {
      if (page) {
        page.destroy();
        (page.nativeElement as HTMLElement).remove();
        page = undefined;
      }
    });

    for (const section of ['category-memory', 'tag-memory', 'api-keys']) {
      it(`claims the arrival on ?section=${section} before its keys have loaded`, async () => {
        await openOn(section);

        expect(claim).toHaveBeenCalledTimes(1);
      });

      it(`lands nowhere on ?section=${section} while its keys are still loading`, async () => {
        const opened = await openOn(section);

        expect(scroll).not.toHaveBeenCalled();
        expect(document.activeElement).not.toBe(headingOf(opened, HEADINGS[section]));
      });

      it(`brings ?section=${section}'s heading to the top of the view and focuses it once the keys have loaded`, async () => {
        const opened = await openOn(section);
        await loadKeys(opened);
        const heading = headingOf(opened, HEADINGS[section]);

        expect(heading.getAttribute('tabindex')).toBe('-1');
        expect(document.activeElement).toBe(heading);
        expect(scroll.calls.mostRecent()?.object as HTMLElement | null | undefined).toBe(heading);
        expect(scroll.calls.mostRecent()?.args).toEqual([jasmine.objectContaining({ block: 'start' })]);
      });
    }

    function placedControl(opened: ComponentFixture<AiSettingsPageComponent>): HTMLElement {
      const control = (opened.nativeElement as HTMLElement).querySelector<HTMLElement>('button[role="switch"]');
      expect(control).withContext('the Auto sync switch').not.toBeNull();
      control!.focus();
      expect(document.activeElement).withContext('focus placed on the switch').toBe(control);
      return control!;
    }

    for (const section of ['category-memory', 'tag-memory', 'api-keys']) {
      it(`leaves focus the reader placed on a control, and the page unscrolled, when ?section=${section}'s keys answer late`, async () => {
        const opened = await openOn(section);
        const control = placedControl(opened);
        await loadKeys(opened);

        expect(document.activeElement).toBe(control);
        expect(scroll).not.toHaveBeenCalled();
      });

      it(`lands on ?section=${section} from the page's own heading, where the reader has placed nothing`, async () => {
        const opened = await openOn(section);
        const title = (opened.nativeElement as HTMLElement).querySelector<HTMLElement>('h1.page-title')!;
        title.focus();
        expect(document.activeElement).withContext('focus on the h1').toBe(title);
        await loadKeys(opened);
        const heading = headingOf(opened, HEADINGS[section]);

        expect(document.activeElement).toBe(heading);
        expect(scroll.calls.mostRecent()?.object as HTMLElement | null | undefined).toBe(heading);
      });
    }

    it('leaves placed focus alone, and the page unscrolled, when the keys cannot be read either', async () => {
      const opened = await openOn('tag-memory');
      const control = placedControl(opened);
      providerKeysLoadFailed.set(true);
      await loadKeys(opened);

      expect(document.activeElement).toBe(control);
      expect(scroll).not.toHaveBeenCalled();
    });

    it('lands even when the keys cannot be read, since the page still shows its sections', async () => {
      const opened = await openOn('tag-memory');
      providerKeysLoadFailed.set(true);
      await loadKeys(opened);

      expect(document.activeElement).toBe(headingOf(opened, HEADINGS['tag-memory']));
    });

    it('opens in its usual shape, claims nothing and lands nowhere for a section it does not have', async () => {
      const opened = await openOn('nonsense');
      await loadKeys(opened);

      expect(claim).not.toHaveBeenCalled();
      expect(scroll).not.toHaveBeenCalled();
      for (const key of Object.values(HEADINGS)) {
        expect(document.activeElement).withContext(key).not.toBe(headingOf(opened, key));
      }
    });
  });

  describe('a failed save, in the words of the select that was changed', () => {
    const SELECTS = [
      'Receipt Scanning',
      'Categorization',
      'Insights & Summaries',
      'Smart Search',
      'Note Translation',
      'Detail level',
    ];

    for (const label of SELECTS) {
      it(`names ${label}`, async () => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en', { strict: true }));
        cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);
        authServiceMock.updateUserPreferences.and.rejectWith(new Error('offline'));
        authServiceMock.updatePreferenceFields.and.rejectWith(new Error('offline'));
        const page = TestBed.createComponent(AiSettingsPageComponent);
        page.detectChanges();
        const field = page.debugElement
          .queryAll(By.css('mat-form-field'))
          .find(candidate => candidate.nativeElement.querySelector('mat-label')?.textContent?.trim() === label);
        expect(field).withContext(`a field labelled ${label}`).toBeDefined();
        const select = field!.query(By.directive(MatSelect)).componentInstance as MatSelect;

        select.selectionChange.emit(new MatSelectChange(select, label === 'Detail level' ? 'light' : 'claude'));
        await page.whenStable();

        expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed(label));
      });
    }
  });

  describe('a refused save, on the select itself', () => {
    const MOMENTS = [
      ['before the page has drawn the pick', false],
      ['once the page has drawn the pick', true],
    ] as const;
    const PROVIDER_LABELS = [
      'settings.receiptScanningProvider',
      'settings.categorizationProvider',
      'settings.insightsProvider',
      'settings.searchProvider',
      'settings.translationProvider',
    ];

    let page: ComponentFixture<AiSettingsPageComponent>;
    let preferences: Record<string, unknown>;

    const select = (label: string): MatSelect =>
      page.debugElement
        .queryAll(By.css('mat-form-field'))
        .find(field => field.nativeElement.querySelector('mat-label')?.textContent?.trim() === label)!
        .query(By.directive(MatSelect)).componentInstance as MatSelect;
    const pick = (label: string, value: string): void =>
      select(label).options.find(option => option.value === value)!._selectViaInteraction();

    function accountHolds(patch: Record<string, unknown>): void {
      preferences = { ...preferences, ...patch };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a partial user: the page reads only its preferences
      authServiceMock.currentUser.and.returnValue({ preferences } as any);
    }

    /**
     * The next save waits, whichever door it goes through; one that lands is
     * merged into the account as AuthService merges it: a preference patch
     * with its own objects, a provider field into a copy of the stored map.
     */
    function holdSave(): { land: () => void; refuse: () => void } {
      let land: () => void = () => undefined;
      let refuse: () => void = () => undefined;
      const held = (merge: () => void): Promise<void> => new Promise<void>((resolve, reject) => {
        land = () => {
          merge();
          resolve();
        };
        refuse = () => reject(new Error('offline'));
      });
      authServiceMock.updateUserPreferences.and.callFake(patch => held(() => accountHolds(patch as Record<string, unknown>)));
      authServiceMock.updatePreferenceFields.and.callFake((key, fields) => held(() => {
        const map = { ...(preferences[key] as Record<string, unknown>) };
        for (const [field, write] of Object.entries(fields as Record<string, { set: unknown }>)) map[field] = write.set;
        accountHolds({ [key]: map });
      }));
      return { land: () => land(), refuse: () => refuse() };
    }

    async function settle(): Promise<void> {
      await new Promise(resolve => setTimeout(resolve));
      page.detectChanges();
      await page.whenStable();
    }

    beforeEach(async () => {
      preferences = {};
      accountHolds({
        ragInsightsLevel: 'standard',
        llmProviderPreferences: { ...DEFAULT_LLM_PROVIDER_PREFERENCES, translation: 'openai' },
      });
      cloudLLMProviderMock.isProviderAvailable.and.returnValue(true);
      page = TestBed.createComponent(AiSettingsPageComponent);
      page.detectChanges();
      await settle();
    });

    for (const [moment, drawn] of MOMENTS) {
      it(`puts only the provider select that changed back to the account's when the refusal arrives ${moment}`, async () => {
        const first = holdSave();
        pick('settings.categorizationProvider', 'openrouter');
        first.land();
        await settle();
        const others = PROVIDER_LABELS.slice(0, 4).map(label => select(label).value);
        const save = holdSave();
        const stored = drawn ? 'openrouter' : 'openai';

        pick('settings.translationProvider', 'claude');
        if (drawn) {
          await settle();
          accountHolds({
            llmProviderPreferences: {
              ...(preferences['llmProviderPreferences'] as object), translation: stored,
            },
          });
        }
        save.refuse();
        await settle();

        const translation = select('settings.translationProvider');
        expect(translation.value).withContext("the select's value").toBe(stored);
        expect(translation.triggerValue)
          .withContext('the words it shows')
          .toContain(component.providerName(stored));
        expect(PROVIDER_LABELS.slice(0, 4).map(label => select(label).value))
          .withContext('the other four')
          .toEqual(others);

        holdSave();
        pick('settings.searchProvider', 'claude');
        expect(authServiceMock.updatePreferenceFields.calls.mostRecent().args)
          .withContext('the next save: its own field and no other')
          .toEqual(['llmProviderPreferences', { search: { set: 'claude' } }]);
        expect(authServiceMock.updateUserPreferences).withContext('a save of the whole map').not.toHaveBeenCalled();
      });

      it(`puts the insights detail and its hint back to the account's when the refusal arrives ${moment}`, async () => {
        const save = holdSave();
        const stored = drawn ? 'light' : 'standard';

        pick('aiPage.ragLevelLabel', 'deep');
        if (drawn) {
          await settle();
          accountHolds({ ragInsightsLevel: stored });
        }
        save.refuse();
        await settle();

        const level = select('aiPage.ragLevelLabel');
        expect(level.value).withContext("the select's value").toBe(stored);
        expect(level.triggerValue).withContext('the words it shows').toBe(`aiPage.ragLevel_${stored}`);
        expect(page.componentInstance.ragInsightsLevel()).toBe(stored);
        expect((page.nativeElement as HTMLElement).querySelector('.rag-level-hint')?.textContent?.trim())
          .toBe(`aiPage.ragLevelDescription_${stored}`);
      });
    }

    it('writes a second select\'s pick as its own field while the first one\'s save is out, so a first pick the account refuses is not carried to it by the second', async () => {
      const first = holdSave();
      pick('settings.categorizationProvider', 'claude');
      const second = holdSave();
      pick('settings.searchProvider', 'openrouter');

      expect(authServiceMock.updatePreferenceFields.calls.allArgs())
        .withContext('the two saves, a field each')
        .toEqual([
          ['llmProviderPreferences', { categorization: { set: 'claude' } }],
          ['llmProviderPreferences', { search: { set: 'openrouter' } }],
        ]);

      first.refuse();
      second.land();
      await settle();

      expect(preferences['llmProviderPreferences'])
        .withContext('the map the account holds: the second pick, and the first select as stored')
        .toEqual({ ...DEFAULT_LLM_PROVIDER_PREFERENCES, translation: 'openai', search: 'openrouter' });
      expect(select('settings.categorizationProvider').value)
        .withContext('the refused select, back at the stored provider')
        .toBe(DEFAULT_LLM_PROVIDER_PREFERENCES.categorization);
      expect(select('settings.searchProvider').value).withContext('the select whose save landed').toBe('openrouter');
    });

    describe('two picks on one select, both saves out at once', () => {
      const ORDERS = [
        ['while the second is still out, which then lands', 'refused-then-landed', 'claude'],
        ['late, after the second has landed', 'landed-then-refused', 'claude'],
        ['and the second is refused after it', 'both-refused', 'openai'],
      ] as const;

      for (const [when, order, shown] of ORDERS) {
        it(`shows ${shown === 'claude' ? 'the second pick, which the account took' : "the account's provider"} when the first is refused ${when}`, async () => {
          const first = holdSave();
          pick('settings.translationProvider', 'openrouter');
          await settle();
          const second = holdSave();
          pick('settings.translationProvider', 'claude');
          await settle();

          if (order === 'landed-then-refused') second.land();
          first.refuse();
          await settle();
          expect(select('settings.translationProvider').value)
            .withContext('the select once the first refusal is in')
            .toBe('claude');
          if (order === 'refused-then-landed') second.land();
          if (order === 'both-refused') second.refuse();
          await settle();

          const translation = select('settings.translationProvider');
          expect(translation.value).withContext("the select's value").toBe(shown);
          expect(translation.triggerValue).withContext('the words it shows').toContain(component.providerName(shown));
          expect(page.componentInstance.llmProviderPreferences.translation).withContext('the field behind it').toBe(shown);
          expect((preferences['llmProviderPreferences'] as Record<string, unknown>)['translation'])
            .withContext('what the account holds')
            .toBe(shown);
          expect(notifications.error.calls.count())
            .withContext('error notices, one for each refused save')
            .toBe(order === 'both-refused' ? 2 : 1);
        });
      }

      it('shows the second detail level, which the account then takes, when the first is refused while the second is still out', async () => {
        const first = holdSave();
        pick('aiPage.ragLevelLabel', 'deep');
        await settle();
        const second = holdSave();
        pick('aiPage.ragLevelLabel', 'light');
        await settle();

        first.refuse();
        await settle();
        expect(select('aiPage.ragLevelLabel').value).withContext('the select once the first refusal is in').toBe('light');
        second.land();
        await settle();

        expect(select('aiPage.ragLevelLabel').value).withContext("the select's value").toBe('light');
        expect(page.componentInstance.ragInsightsLevel()).toBe('light');
        expect(preferences['ragInsightsLevel']).withContext('what the account holds').toBe('light');
      });

      it('shows the second detail level, which the account took, when the first is refused late', async () => {
        const first = holdSave();
        pick('aiPage.ragLevelLabel', 'deep');
        await settle();
        const second = holdSave();
        pick('aiPage.ragLevelLabel', 'light');
        await settle();

        second.land();
        first.refuse();
        await settle();

        const level = select('aiPage.ragLevelLabel');
        expect(level.value).withContext("the select's value").toBe('light');
        expect(page.componentInstance.ragInsightsLevel()).toBe('light');
        expect((page.nativeElement as HTMLElement).querySelector('.rag-level-hint')?.textContent?.trim())
          .toBe('aiPage.ragLevelDescription_light');
        expect(notifications.error.calls.count()).withContext('error notices').toBe(1);
      });
    });
  });
});
