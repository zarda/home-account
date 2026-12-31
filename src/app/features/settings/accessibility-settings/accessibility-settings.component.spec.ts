import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelect } from '@angular/material/select';
import { MatButtonToggle } from '@angular/material/button-toggle';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { By } from '@angular/platform-browser';

import { AccessibilitySettingsComponent } from './accessibility-settings.component';
import { validateAnalyticsParams } from '../../../core/config/analytics-events';
import { AccessibilityService } from '../../../core/services/accessibility.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { AuthService } from '../../../core/services/auth.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { NotificationService } from '../../../core/services/notification.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { User, UserPreferences } from '../../../models';
import {
  TranslationStub,
  Translator,
  accessibleDescription,
  accessibleName,
  catalogTranslator,
  createTranslationStub,
  headingOutline,
  holdsShownWords,
  provideNoMotion,
  runAxe,
  summarizeViolations,
  tokenValue,
} from '../../../core/services/testing';
import { saveFailed } from '../../../core/services/testing/save-failed';
import { UndoWindowService } from '../../../core/services/undo-window.service';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';


describe('AccessibilitySettingsComponent', () => {
  let fixture: ComponentFixture<AccessibilitySettingsComponent>;
  let component: AccessibilitySettingsComponent;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let mockAccessibilityService: jasmine.SpyObj<AccessibilityService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let quickAdd: jasmine.SpyObj<QuickAddService>;
  let fontScale: ReturnType<typeof signal<number>>;
  let highContrast: ReturnType<typeof signal<boolean>>;
  /** The account's own half of reduced motion, as the stand-in service holds it. */
  let reducedMotionPreference: ReturnType<typeof signal<boolean>>;
  /** What the stand-in service resolves: the account's half or the system's. */
  let reducedMotion: ReturnType<typeof signal<boolean>>;
  /** The words the template is rendered in: the keys themselves, unless a case reads a catalog. */
  let translate: Translator;
  let translation: TranslationStub;

  const userWith = (preferences: Partial<UserPreferences>): User =>
    ({ id: 'user-1', preferences }) as User;

  beforeEach(async () => {
    currentUser = signal<User | null>(userWith({}));
    fontScale = signal(1);
    highContrast = signal(false);
    reducedMotionPreference = signal(false);
    reducedMotion = signal(false);
    translate = (key: string) => key;
    translation = createTranslationStub({ t: (key, params) => translate(key, params) });

    mockAuthService = jasmine.createSpyObj('AuthService', ['updateUserPreferences'], {
      currentUser,
    });
    mockAuthService.updateUserPreferences.and.returnValue(Promise.resolve());

    mockAccessibilityService = jasmine.createSpyObj(
      'AccessibilityService',
      ['setFontScale', 'setHighContrast', 'setReducedMotion'],
      { fontScale, highContrast, reducedMotionPreference, reducedMotion }
    );

    notifications = jasmine.createSpyObj('NotificationService', ['error']);
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackSettingsChange']);
    quickAdd = jasmine.createSpyObj('QuickAddService', ['openAddTransaction']);

    await TestBed.configureTestingModule({
      imports: [AccessibilitySettingsComponent],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: AccessibilityService, useValue: mockAccessibilityService },
        { provide: NotificationService, useValue: notifications },
        { provide: AnalyticsService, useValue: analytics },
        { provide: QuickAddService, useValue: quickAdd },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(AccessibilitySettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('heads its section as an h2', () => {
    const root = fixture.nativeElement as HTMLElement;
    const label = root.querySelector('#accessibility-label') as HTMLElement;

    expect(headingOutline(root)).toEqual(['h2 settings.accessibility']);
    expect(label.tagName).withContext('the label, by its id').toBe('H2');

    const style = getComputedStyle(label);
    const size = tokenValue('--text-sm', 'font-size');
    expect(style.fontSize).withContext('size').toBe(size);
    expect(style.fontWeight).withContext('weight').toBe('500');
    expect(style.lineHeight).withContext('line height, inherited as the span it was').toBe(`${parseFloat(size) * 1.5}px`);
    expect(style.margin).withContext('margin').toBe('0px');
    expect(style.color).withContext('colour').toBe(tokenValue('--text-secondary'));
  });

  describe('display state', () => {
    it('reads font scale from the accessibility service signal', () => {
      fontScale.set(1.3);

      expect(component.fontScale()).toBe(1.3);
    });

    it('reads high contrast from the accessibility service signal', () => {
      highContrast.set(true);

      expect(component.highContrast()).toBeTrue();
    });

    it("reads reduced motion from the service's own preference, not the resolved OR", () => {
      reducedMotionPreference.set(true);

      expect(component.reducedMotion()).toBeTrue();

      reducedMotionPreference.set(false);
      reducedMotion.set(true);

      expect(component.reducedMotion()).toBeFalse();
    });
  });

  describe('font scale', () => {
    it('applies the scale immediately through the service', async () => {
      await component.onFontScaleChange(1.15);

      expect(mockAccessibilityService.setFontScale).toHaveBeenCalledWith(1.15);
    });

    it('persists only the touched key', async () => {
      await component.onFontScaleChange(1.15);

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledWith({ fontScale: 1.15 });
      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledTimes(1);
    });

    it('tracks the setting change', async () => {
      await component.onFontScaleChange(1.15);

      expect(analytics.trackSettingsChange).toHaveBeenCalledWith({ setting: 'font_scale' });
    });

    it('shows an error toast when persistence fails', async () => {
      translate = catalogTranslator('en', { strict: true });
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('offline')));

      await component.onFontScaleChange(1.15);

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Font size'));
    });
  });

  describe('on a client that shut down', () => {
    const SAVES: readonly [string, () => Promise<void>][] = [
      ['the text size', () => component.onFontScaleChange(1.15)],
      ['high contrast', () => component.onHighContrastChange(true)],
      ['reduced motion', () => component.onReducedMotionChange(true)],
      ['the single-key shortcuts', () => component.onCharacterShortcutsChange({ checked: false, source: {} } as never)],
      ['the time to undo', () => component.onUndoWindowChange({ value: 30, source: {} } as never)],
    ];
    for (const [what, save] of SAVES) {
      it(`says to reload when the client refuses ${what}`, async () => {
        mockAuthService.updateUserPreferences.and.rejectWith(new ClientShutDownError());

        await save();

        expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      });
    }
  });

  describe('high contrast', () => {
    it('applies immediately through the service', async () => {
      await component.onHighContrastChange(true);

      expect(mockAccessibilityService.setHighContrast).toHaveBeenCalledWith(true);
    });

    it('persists only the touched key', async () => {
      await component.onHighContrastChange(true);

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledWith({ highContrast: true });
      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledTimes(1);
    });

    it('tracks the setting change', async () => {
      await component.onHighContrastChange(true);

      expect(analytics.trackSettingsChange).toHaveBeenCalledWith({ setting: 'high_contrast' });
    });

    it('shows an error toast when persistence fails', async () => {
      translate = catalogTranslator('en', { strict: true });
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('offline')));

      await component.onHighContrastChange(true);

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('High contrast'));
    });
  });

  describe('reduced motion', () => {
    it('applies immediately through the service', async () => {
      await component.onReducedMotionChange(true);

      expect(mockAccessibilityService.setReducedMotion).toHaveBeenCalledWith(true);
    });

    it('persists only the touched key', async () => {
      await component.onReducedMotionChange(true);

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledWith({ reducedMotion: true });
      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledTimes(1);
    });

    it('tracks the setting change', async () => {
      await component.onReducedMotionChange(true);

      expect(analytics.trackSettingsChange).toHaveBeenCalledWith({ setting: 'reduced_motion' });
    });

    it('shows an error toast when persistence fails', async () => {
      translate = catalogTranslator('en', { strict: true });
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('offline')));

      await component.onReducedMotionChange(true);

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Reduce motion'));
    });
  });

  describe('the time to undo a delete', () => {
    const options = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('mat-option'));

    it('saves the undo window chosen and reports undo_window', async () => {
      translate = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key);
      const trigger = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.undo-window-field .mat-mdc-select-trigger');
      expect(trigger).withContext('the select under Accessibility').not.toBeNull();

      trigger?.click();
      fixture.detectChanges();
      const thirty = options().find(option => option.textContent?.trim() === 'settings.undoWindowSeconds:{"seconds":30}');
      expect(thirty).withContext('an option reading 30 seconds').toBeDefined();
      thirty?.click();
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve));

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledOnceWith({ undoWindowSeconds: 30 });
      expect(analytics.trackSettingsChange).toHaveBeenCalledOnceWith({ setting: 'undo_window' });
      expect(validateAnalyticsParams('settings_change', { setting: 'undo_window' }))
        .withContext('a value the taxonomy declares, or the report is dropped on its way out')
        .toEqual({ setting: 'undo_window' });
    });

    /** The lengths offered, in the order offered, as each catalog's reader sees them. */
    const LENGTHS = {
      en: ['10 seconds', '30 seconds', '2 minutes', 'Until I leave the page'],
      ja: ['10秒', '30秒', '2分', 'ページを離れるまで'],
      tc: ['10 秒', '30 秒', '2 分鐘', '直到離開頁面'],
    } as const;

    /**
     * Renders the section afresh in `l`'s words for an account with these
     * preferences, and waits out the turn Material's select takes to mark the
     * option its value names once its options are there.
     */
    async function renderIn(l: SupportedLocale, preferences: Partial<UserPreferences> = {}): Promise<HTMLElement> {
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      currentUser.set(userWith(preferences));
      translate = catalogTranslator(l);
      translation.currentLocale.set(l);
      fixture = TestBed.createComponent(AccessibilitySettingsComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names the select by the words its label shows, and lists each length in those words, in ${l}`, async () => {
        const t = catalogTranslator(l, { strict: true });
        const root = await renderIn(l);
        const field = root.querySelector('.undo-window-field');
        const select = field?.querySelector<HTMLElement>('mat-select') ?? null;
        expect(select).withContext('the select').not.toBeNull();
        const shown = field?.querySelector('mat-label')?.textContent?.trim() ?? '';

        expect(shown).withContext('the words above the select').toBe(t('settings.undoWindow'));
        expect(select!.getAttribute('role')).toBe('combobox');
        expect(accessibleName(select!)).withContext("the select's name, its label alone").toBe(shown);
        expect(holdsShownWords(accessibleName(select!), shown, l))
          .withContext('the name holds the shown words')
          .toBeTrue();
        expect(field?.querySelector('mat-hint')?.textContent?.trim())
          .withContext('the words under the select: what it changes and what ends it')
          .toBe(t('settings.undoWindowHint'));
        expect(accessibleDescription(select!))
          .withContext('the hint under the select reaches it as its description, not its name')
          .toBe(t('settings.undoWindowHint'));
        expect(select!.querySelector('.mat-mdc-select-value')?.textContent?.trim())
          .withContext('its value, read as its text: the length it holds now')
          .toBe(LENGTHS[l][0]);
        const names = summarizeViolations(await runAxe(root))
          .filter(line => /^(aria-input-field-name|label|button-name)\b/.test(line));
        expect(names).withContext('the name rules of the shared pass').toEqual([]);

        select!.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
        fixture.detectChanges();
        expect(options().map(option => option.textContent?.trim()))
          .withContext('the lengths offered, in the order offered')
          .toEqual([...LENGTHS[l]]);

        document.querySelector('.mat-mdc-select-panel')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
        fixture.detectChanges();
        await fixture.whenStable();
        expect(document.querySelector('.mat-mdc-select-panel')).withContext('the panel, closed by Escape before the case ends').toBeNull();
      });
    }

    it('shows the window the account has, follows a change made on another device, and the default for a length off the list', async () => {
      const root = await renderIn('en', { undoWindowSeconds: 120 });
      const shown = () => root.querySelector('.undo-window-field .mat-mdc-select-value')?.textContent?.trim();
      const change = async (undoWindowSeconds: number) => {
        currentUser.set(userWith({ undoWindowSeconds }));
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      };
      expect(shown()).toBe('2 minutes');

      await change(0);
      expect(shown()).withContext('turned off on another device').toBe('Until I leave the page');

      await change(45);
      expect(shown()).withContext('a length this build does not offer').toBe('10 seconds');
    });

    it('shows the length the account holds again when its save is refused, and reports no change', async () => {
      const root = await renderIn('en', { undoWindowSeconds: 120 });
      const shown = () => root.querySelector('.undo-window-field .mat-mdc-select-value')?.textContent?.trim();
      const select = fixture.debugElement.query(By.directive(MatSelect)).componentInstance as MatSelect;
      expect(shown()).withContext('the length the account holds').toBe('2 minutes');
      translate = catalogTranslator('en', { strict: true });
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('offline')));

      root.querySelector<HTMLElement>('.undo-window-field .mat-mdc-select-trigger')!.click();
      fixture.detectChanges();
      const thirty = options().find(option => option.textContent?.trim() === '30 seconds');
      expect(thirty).withContext('an option reading 30 seconds').toBeDefined();
      thirty!.click();
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledOnceWith({ undoWindowSeconds: 30 });
      expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed('Time to undo a delete'));
      expect(shown())
        .withContext('a binding whose length never moved writes nothing, so only the select itself can be set back')
        .toBe('2 minutes');
      expect(select.value).withContext("the select's value, which the next open marks").toBe(120);
      expect(analytics.trackSettingsChange)
        .withContext('no undo_window change, for a length the account did not take')
        .not.toHaveBeenCalled();
    });

    describe('for the next delete, from the pick', () => {
      let land: () => void;
      let refuse: () => void;

      async function pickThirty(): Promise<void> {
        const root = await renderIn('en', { undoWindowSeconds: 120 });
        mockAuthService.updateUserPreferences.and.returnValue(new Promise<void>((resolve, reject) => {
          land = resolve;
          refuse = () => reject(new Error('offline'));
        }));
        root.querySelector<HTMLElement>('.undo-window-field .mat-mdc-select-trigger')!.click();
        fixture.detectChanges();
        options().find(option => option.textContent?.trim() === '30 seconds')!.click();
        fixture.detectChanges();
      }

      async function answered(): Promise<void> {
        await new Promise(resolve => setTimeout(resolve));
        fixture.detectChanges();
        await fixture.whenStable();
      }

      it("is the length picked while its save is out, the profile still holding the account's", async () => {
        await pickThirty();

        expect(TestBed.inject(UndoWindowService).windowMs()).withContext('the window a delete asked for now is given').toBe(30_000);
        expect(currentUser()?.preferences.undoWindowSeconds).withContext("the profile's own length").toBe(120);
      });

      it('stays the length picked once its save has landed and the profile holds it, then follows the profile to a length changed after it', async () => {
        await pickThirty();

        currentUser.set(userWith({ undoWindowSeconds: 30 }));
        land();
        await answered();

        expect(TestBed.inject(UndoWindowService).windowMs()).toBe(30_000);

        currentUser.set(userWith({ undoWindowSeconds: 10 }));

        expect(TestBed.inject(UndoWindowService).windowMs())
          .withContext('a third length, which a pick the panel never dropped would hide')
          .toBe(10_000);
      });

      describe('on a panel opened again while the save is still out', () => {
        const shown = (): string | undefined =>
          (fixture.nativeElement as HTMLElement).querySelector('.undo-window-field .mat-mdc-select-value')?.textContent?.trim();

        async function reopen(): Promise<void> {
          fixture.destroy();
          (fixture.nativeElement as HTMLElement).remove();
          fixture = TestBed.createComponent(AccessibilitySettingsComponent);
          fixture.detectChanges();
          await fixture.whenStable();
          fixture.detectChanges();
        }

        it('shows the length picked, which is the length a delete is given, not the one the profile still holds', async () => {
          await pickThirty();

          await reopen();

          expect(shown()).withContext('the select').toBe('30 seconds');
          expect(TestBed.inject(UndoWindowService).windowMs()).withContext('the window a delete is given').toBe(30_000);
          expect(currentUser()?.preferences.undoWindowSeconds).withContext("the profile's own length").toBe(120);
        });

        it('saves the length the profile holds when it is chosen there, since the select does not already show it', async () => {
          await pickThirty();
          await reopen();
          mockAuthService.updateUserPreferences.calls.reset();
          mockAuthService.updateUserPreferences.and.resolveTo();

          (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.undo-window-field .mat-mdc-select-trigger')!.click();
          fixture.detectChanges();
          options().find(option => option.textContent?.trim() === '2 minutes')!.click();
          fixture.detectChanges();
          await answered();

          expect(mockAuthService.updateUserPreferences).toHaveBeenCalledOnceWith({ undoWindowSeconds: 120 });
          expect(TestBed.inject(UndoWindowService).windowMs()).toBe(120_000);
        });

        it("shows the account's length once the save that was out is refused", async () => {
          await pickThirty();
          await reopen();
          spyOn(console, 'error');

          refuse();
          await answered();
          fixture.detectChanges();

          expect(shown()).toBe('2 minutes');
        });
      });

      it("is the account's length again once the save is refused", async () => {
        await pickThirty();

        refuse();
        await answered();

        expect(TestBed.inject(UndoWindowService).windowMs()).toBe(120_000);
      });
    });
  });

  describe('the single-key shortcuts (WCAG 2.1.4)', () => {
    const shortcutsSwitch = (): HTMLButtonElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        'mat-slide-toggle:has(#character-shortcuts-label) button[role="switch"]'
      );

    async function flip(): Promise<void> {
      shortcutsSwitch()!.click();
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it('saves the switch and reports character_shortcuts', async () => {
      expect(shortcutsSwitch()).withContext('the switch under Accessibility').not.toBeNull();
      expect(shortcutsSwitch()!.getAttribute('aria-checked'))
        .withContext('on for an account that never chose')
        .toBe('true');

      await flip();

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledOnceWith({ characterShortcuts: false });
      expect(analytics.trackSettingsChange).toHaveBeenCalledOnceWith({ setting: 'character_shortcuts' });
      expect(validateAnalyticsParams('settings_change', { setting: 'character_shortcuts' }))
        .withContext('a value the taxonomy declares, or the report is dropped on its way out')
        .toEqual({ setting: 'character_shortcuts' });
      expect(mockAccessibilityService.setHighContrast).withContext('no other switch moves').not.toHaveBeenCalled();
      expect(mockAccessibilityService.setReducedMotion).withContext('no other switch moves').not.toHaveBeenCalled();
    });

    it('shows what the account holds, and says so when the save fails', async () => {
      translate = catalogTranslator('en', { strict: true });
      currentUser.set(userWith({ characterShortcuts: false }));
      fixture.detectChanges();
      expect(shortcutsSwitch()!.getAttribute('aria-checked')).withContext('turned off on the account').toBe('false');

      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('offline')));
      await flip();

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledOnceWith({ characterShortcuts: true });
      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Single-key shortcuts'));

      fixture.detectChanges();
      await fixture.whenStable();
      expect(shortcutsSwitch()!.getAttribute('aria-checked'))
        .withContext('back to what the account holds once its save has failed')
        .toBe('false');
      expect(TestBed.inject(KeyboardShortcutService).characterShortcuts())
        .withContext('and so are the keys')
        .toBeFalse();
    });

    it('puts the switch back when the save fails before the page has drawn the flip', async () => {
      translate = catalogTranslator('en', { strict: true });
      currentUser.set(userWith({ characterShortcuts: false }));
      fixture.detectChanges();
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('no authenticated user')));

      shortcutsSwitch()!.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Single-key shortcuts'));
      expect(shortcutsSwitch()!.getAttribute('aria-checked'))
        .withContext('a binding that ends where it began writes nothing, so only the switch itself can be set back')
        .toBe('false');
      expect(TestBed.inject(KeyboardShortcutService).characterShortcuts())
        .withContext('and the keys read what the account holds')
        .toBeFalse();
    });

    describe('flipped again while a save is out', () => {
      let saves: { land: (held: boolean) => Promise<void>; refuse: () => Promise<void> }[];
      const shown = (): string | null => shortcutsSwitch()!.getAttribute('aria-checked');
      const keysAct = (): boolean => TestBed.inject(KeyboardShortcutService).characterShortcuts();

      async function drawn(): Promise<void> {
        await fixture.whenStable();
        fixture.detectChanges();
      }

      beforeEach(() => {
        saves = [];
        mockAuthService.updateUserPreferences.and.callFake(
          () =>
            new Promise<void>((resolve, reject) => {
              saves.push({
                land: async held => {
                  currentUser.set(userWith({ characterShortcuts: held }));
                  resolve();
                  await drawn();
                },
                refuse: async () => {
                  reject(new Error('refused'));
                  await drawn();
                },
              });
            })
        );
      });

      function flips(count: number): void {
        for (let flipped = 0; flipped < count; flipped++) {
          shortcutsSwitch()!.click();
          fixture.detectChanges();
        }
        expect(saves.length).withContext('saves out').toBe(count);
      }

      it('goes back to what the account holds, not to the flip before, when both saves are refused', async () => {
        flips(2);
        await saves[0].refuse();
        await saves[1].refuse();

        expect(shown()).withContext('the switch, on for the account').toBe('true');
        expect(keysAct()).withContext('the keys').toBeTrue();
      });

      it('stays on the newest flip when an older save is refused under it, and keeps it once its own save lands', async () => {
        flips(3);
        await saves[0].refuse();

        expect(shown()).withContext('the switch, turned off last').toBe('false');
        expect(keysAct()).withContext('the keys').toBeFalse();
        expect(notifications.error).withContext('the older refusal, still said').toHaveBeenCalledTimes(1);

        await saves[1].refuse();
        await saves[2].land(false);
        expect(shown()).withContext('the switch, saved').toBe('false');
        expect(keysAct()).withContext('the keys, saved').toBeFalse();
      });

      it('goes back to the flip that landed when the one after it is refused', async () => {
        flips(1);
        await saves[0].land(false);
        shortcutsSwitch()!.click();
        fixture.detectChanges();
        expect(shown()).withContext('the switch, turned on again').toBe('true');
        await saves[1].refuse();

        expect(shown()).withContext('the switch, off on the account').toBe('false');
        expect(keysAct()).withContext('the keys').toBeFalse();
      });
    });

    it('turns n and ? off on this device as it is switched, while the account is still saving it', () => {
      mockAuthService.updateUserPreferences.and.returnValue(new Promise<void>(() => undefined));
      const keys = TestBed.inject(KeyboardShortcutService);

      shortcutsSwitch()!.click();
      fixture.detectChanges();

      expect(shortcutsSwitch()!.getAttribute('aria-checked')).withContext('the switch').toBe('false');
      expect(keys.characterShortcuts()).withContext('what the keys read').toBeFalse();
      const n = new KeyboardEvent('keydown', { key: 'n', cancelable: true });
      Object.defineProperty(n, 'target', { value: document.body });
      keys.handleAddHotkey(n);
      expect(n.defaultPrevented).withContext('n, left to the page').toBeFalse();
      expect(quickAdd.openAddTransaction).withContext('no add form from n').not.toHaveBeenCalled();
    });
  });

  describe("the switches' names (real template)", () => {
    /**
     * The three switches in the order they render, each with the key its own
     * label shows and the key of the hint under it. Material hands a
     * toggle's aria-labelledby to its role="switch" button in place of that
     * label, so a pointer moved to the hint under it names the switch by the
     * hint, and a voice user saying the words beside the switch reaches
     * nothing (WCAG 2.5.3). Its aria-describedby reaches the same button, so
     * the hint is read after the name, and a pointer dropped or moved to the
     * label loses it or reads the name twice.
     */
    const SWITCHES = [
      { name: 'high contrast', key: 'settings.highContrast', hint: 'settings.highContrastHint' },
      { name: 'reduced motion', key: 'settings.reducedMotion', hint: 'settings.reducedMotionHint' },
      { name: 'single-key shortcuts', key: 'settings.characterShortcuts', hint: 'settings.characterShortcutsHint' },
    ] as const;

    function renderIn(l: SupportedLocale): HTMLElement {
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      translate = catalogTranslator(l);
      translation.currentLocale.set(l);
      fixture = TestBed.createComponent(AccessibilitySettingsComponent);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    SWITCHES.forEach(({ name, key, hint }, index) => {
      for (const l of ['en', 'ja', 'tc'] as const) {
        it(`names the ${name} switch by the words its own label shows, not by its hint, which reaches it as its description, in ${l}`, async () => {
          const t = catalogTranslator(l, { strict: true });
          const root = renderIn(l);
          const toggle = root.querySelectorAll('mat-slide-toggle')[index];
          const control = toggle?.querySelector('button[role="switch"]');
          expect(control).withContext(`the ${name} switch`).not.toBeNull();
          const shown = toggle?.querySelector('label')?.textContent?.trim() ?? '';

          expect(shown).withContext('the words beside the switch').toBe(t(key));
          expect(accessibleName(control!)).withContext("the switch's name").toBe(t(key));
          expect(holdsShownWords(accessibleName(control!), shown, l))
            .withContext('the name holds the shown words')
            .toBeTrue();
          expect(accessibleDescription(control!))
            .withContext('the hint under the switch reaches it as its description, not its name')
            .toBe(t(hint));

          const names = summarizeViolations(await runAxe(root))
            .filter(line => line.startsWith('button-name') || line.startsWith('aria-toggle-field-name'));
          expect(names).withContext('the name rules of the shared pass').toEqual([]);
        });
      }
    });
  });

  describe('a refused save of a look this device already shows', () => {
    const MOMENTS = [
      ['before the page has drawn the pick', false],
      ['once the page has drawn the pick', true],
    ] as const;

    function holdSave(): () => void {
      let refuse: (reason: Error) => void = () => undefined;
      mockAuthService.updateUserPreferences.and.returnValue(new Promise<void>((_, reject) => (refuse = reject)));
      return () => refuse(new Error('offline'));
    }

    async function settle(): Promise<void> {
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    for (const [moment, drawn] of MOMENTS) {
      it(`leaves Font size as picked when the refusal arrives ${moment}`, async () => {
        mockAccessibilityService.setFontScale.and.callFake(scale => fontScale.set(scale));
        const refuse = holdSave();
        const picked = fixture.debugElement
          .queryAll(By.directive(MatButtonToggle))
          .find(toggle => (toggle.componentInstance as MatButtonToggle).value === 1.3)!;

        picked.nativeElement.querySelector('button').click();
        if (drawn) fixture.detectChanges();
        refuse();
        await settle();

        expect((picked.componentInstance as MatButtonToggle).checked).toBeTrue();
        expect(notifications.error).toHaveBeenCalledTimes(1);
      });

      const switches = [
        { name: 'High contrast', labelId: 'high-contrast-label' },
        { name: 'Reduce motion', labelId: 'reduced-motion-label' },
      ];
      for (const { name, labelId } of switches) {
        it(`leaves ${name} as picked when the refusal arrives ${moment}`, async () => {
          mockAccessibilityService.setHighContrast.and.callFake(on => highContrast.set(on));
          mockAccessibilityService.setReducedMotion.and.callFake(on => reducedMotionPreference.set(on));
          const refuse = holdSave();
          const toggle = fixture.debugElement
            .queryAll(By.directive(MatSlideToggle))
            .find(candidate => candidate.nativeElement.querySelector(`#${labelId}`))!;

          toggle.nativeElement.querySelector('button[role="switch"]').click();
          if (drawn) fixture.detectChanges();
          refuse();
          await settle();

          expect((toggle.componentInstance as MatSlideToggle).checked).toBeTrue();
          expect(toggle.nativeElement.querySelector('button[role="switch"]').getAttribute('aria-checked')).toBe('true');
          expect(notifications.error).toHaveBeenCalledTimes(1);
        });
      }
    }
  });

  describe('Reduce motion, the switch against what the service holds', () => {
    const toggle = () =>
      fixture.debugElement
        .queryAll(By.directive(MatSlideToggle))
        .find(candidate => candidate.nativeElement.querySelector('#reduced-motion-label'))!;
    const button = (): HTMLElement => toggle().nativeElement.querySelector('button[role="switch"]');

    async function settle(): Promise<void> {
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    beforeEach(() => {
      mockAccessibilityService.setReducedMotion.and.callFake(on => reducedMotionPreference.set(on));
    });

    for (const [moment, drawn] of [
      ['before the page has drawn the pick', false],
      ['once the page has drawn the pick', true],
    ] as const) {
      it(`goes back with the service once a later save lands, the pick refused ${moment}`, async () => {
        let refuse: (reason: Error) => void = () => undefined;
        mockAuthService.updateUserPreferences.and.returnValue(new Promise<void>((_, reject) => (refuse = reject)));

        button().click();
        if (drawn) fixture.detectChanges();
        refuse(new Error('offline'));
        await settle();
        expect(button().getAttribute('aria-checked')).withContext('after the refusal, the pick').toBe('true');

        reducedMotionPreference.set(false);
        await settle();

        expect((toggle().componentInstance as MatSlideToggle).checked).withContext("the switch's value").toBeFalse();
        expect(button().getAttribute('aria-checked')).withContext('what the switch says').toBe('false');
      });
    }

    it('stays off when only the system asks for reduced motion', async () => {
      reducedMotion.set(true);
      await settle();

      expect(button().getAttribute('aria-checked')).toBe('false');
    });

    it('does not follow an account whose stored value the service has not applied', async () => {
      currentUser.set(userWith({ reducedMotion: true }));
      await settle();

      expect(button().getAttribute('aria-checked')).toBe('false');
    });
  });
});
