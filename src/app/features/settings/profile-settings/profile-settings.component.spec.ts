import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';
import { NO_ERRORS_SCHEMA, Signal, WritableSignal, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSelect, MatSelectChange } from '@angular/material/select';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';

import { ProfileSettingsComponent } from './profile-settings.component';
import { AuthService } from '../../../core/services/auth.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { ThemePreference, ThemeService } from '../../../core/services/theme.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { GeminiService } from '../../../core/services/gemini.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TransactionService } from '../../../core/services/transaction.service';
import { SecurityLogService } from '../../../core/services/security-log.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { WeeklyRecapService } from '../../../core/services/weekly-recap.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { RateSource } from '../../../models';
import { catalogTranslator, accessibleName, headingOutline, provideNoMotion, tokenValue } from '../../../core/services/testing';
import en from '../../../../assets/i18n/en.json';
import ja from '../../../../assets/i18n/ja.json';
import tc from '../../../../assets/i18n/tc.json';
import { saveFailed } from '../../../core/services/testing/save-failed';
import { AnalyticsService } from '../../../core/services/analytics.service';


const selected = (value: string): MatSelectChange => ({ value, source: {} }) as MatSelectChange;

describe('ProfileSettingsComponent', () => {
  let component: ProfileSettingsComponent;
  let fixture: ComponentFixture<ProfileSettingsComponent>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let mockSnackBar: jasmine.SpyObj<MatSnackBar>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockThemeService: jasmine.SpyObj<ThemeService>;
  /** The theme the stand-in service holds, moved by a pick and by the account's sync, as the real one's is. */
  let serviceTheme: WritableSignal<ThemePreference>;
  /** The language last asked of the stand-in service, moved by a pick and by the account's sync. */
  let requestedLocale: WritableSignal<SupportedLocale>;
  let mockGeminiService: jasmine.SpyObj<GeminiService>;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;
  let mockTransactionService: jasmine.SpyObj<TransactionService>;
  let mockSecurityLog: jasmine.SpyObj<SecurityLogService>;
  let mockReminders: jasmine.SpyObj<ReminderService>;
  let mockRecap: { enabled: Signal<boolean> };
  let mockCurrencyService: {
    rateSource: WritableSignal<RateSource | null>;
    lastUpdated: WritableSignal<Date | null>;
  };

  const mockUser = {
    displayName: 'Test User',
    preferences: {
      baseCurrency: 'USD',
      theme: 'light' as const,
      dateFormat: 'MM/DD/YYYY',
      language: 'en'
    }
  };

  beforeEach(async () => {
    mockAuthService = jasmine.createSpyObj('AuthService', ['updateUserPreferences', 'updateUserProfile'], {
      currentUser: signal(mockUser),
      userId: signal('user-1'),
      profileDegraded: signal(false)
    });
    mockAuthService.updateUserPreferences.and.returnValue(Promise.resolve());
    mockAuthService.updateUserProfile.and.returnValue(Promise.resolve());

    mockSnackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);

    requestedLocale = signal<SupportedLocale>('en');
    mockTranslationService = jasmine.createSpyObj('TranslationService', ['setLocale', 't'], {
      currentLocale: signal('en'),
      requestedLocale,
      translationsVersion: signal(0),
      languages: [
        { code: 'en', name: 'English', nativeName: 'English' },
        { code: 'tc', name: 'Traditional Chinese', nativeName: '繁體中文' },
        { code: 'ja', name: 'Japanese', nativeName: '日本語' }
      ]
    });
    mockTranslationService.setLocale.and.callFake(async locale => {
      requestedLocale.set(locale);
      return true;
    });
    mockTranslationService.t.and.callFake((key: string) => key);

    serviceTheme = signal<ThemePreference>('light');
    mockThemeService = jasmine.createSpyObj('ThemeService', ['setTheme'], {
      theme: serviceTheme
    });
    mockThemeService.setTheme.and.callFake(theme => serviceTheme.set(theme));

    mockGeminiService = jasmine.createSpyObj('GeminiService', ['reinitialize', 'isAvailable']);
    mockGeminiService.isAvailable.and.returnValue(true);

    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);

    mockTransactionService = jasmine.createSpyObj('TransactionService', ['resnapshotBaseCurrency']);

    mockTransactionService.resnapshotBaseCurrency.and.returnValue(Promise.resolve(0));

    mockSecurityLog = jasmine.createSpyObj('SecurityLogService', ['watchRecent', 'record']);
    mockSecurityLog.watchRecent.and.returnValue(of([]));

    mockReminders = jasmine.createSpyObj('ReminderService', ['requestPermission', 'sweep'], {
      enabled: signal(false),
    });

    mockRecap = { enabled: signal(false) };

    mockCurrencyService = {
      rateSource: signal<RateSource | null>('live'),
      lastUpdated: signal<Date | null>(new Date(2026, 11, 31)),
    };

    await TestBed.configureTestingModule({
      imports: [ProfileSettingsComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: AuthService, useValue: mockAuthService },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: ThemeService, useValue: mockThemeService },
        { provide: GeminiService, useValue: mockGeminiService },
        { provide: AnnouncerService, useValue: mockAnnouncer },
        { provide: TransactionService, useValue: mockTransactionService },
        { provide: SecurityLogService, useValue: mockSecurityLog },
        { provide: ReminderService, useValue: mockReminders },
        { provide: WeeklyRecapService, useValue: mockRecap },
        { provide: CurrencyService, useValue: mockCurrencyService },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('heads its section as an h2', () => {
    const root = fixture.nativeElement as HTMLElement;
    const label = root.querySelector('#theme-label') as HTMLElement;

    expect(headingOutline(root.querySelector('.theme-section')!)).withContext('the theme section').toEqual(['h2 settings.theme']);
    expect(label.tagName).withContext('the label the toggle group names itself by').toBe('H2');
    expect(accessibleName(root.querySelector('.theme-toggle')!)).withContext("the toggle group's name").toBe('settings.theme');
    expect(headingOutline(root))
      .withContext('the Preferences panel: one h2 per section, in order, and the empty sign-in list under its own')
      .toEqual([
        'h2 settings.theme',
        'h2 settings.accessibility',
        'h2 appLock.settingsTitle',
        'h2 settings.reminderNotifications',
        'h2 settings.weeklyRecap',
        'h2 analytics.settingsTitle',
        'h2 settings.securityActivity',
        'h3 settings.securityActivityEmpty',
      ]);

    const style = getComputedStyle(label);
    const size = tokenValue('--text-sm', 'font-size');
    expect(style.fontSize).withContext('size').toBe(size);
    expect(style.fontWeight).withContext('weight').toBe('500');
    expect(style.lineHeight).withContext('line height, inherited as the span it was').toBe(`${parseFloat(size) * 1.5}px`);
    expect(style.margin).withContext('margin').toBe('0px');
    expect(style.color).withContext('colour').toBe(tokenValue('--text-secondary'));
  });

  it('should mount the weekly recap opt-in beside the reminders one', () => {
    const recap: HTMLElement = fixture.nativeElement.querySelector('app-weekly-recap-settings');

    expect(recap.querySelector('button[role="switch"]')).toBeTruthy();
  });

  it('should mount the exchange-rate marker under the currency field', () => {
    const fields: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.setting-item')
    );
    const currencyField = fields.find(field => field.textContent?.includes('settings.currency'));

    expect(currencyField?.querySelector('app-rate-status .rate-line')).toBeTruthy();
  });

  describe('initialization', () => {
    it('should load displayName from user', () => {
      expect(component.displayName()).toBe('Test User');
    });

    it('should load baseCurrency from user preferences', () => {
      expect(component.baseCurrency).toBe('USD');
    });

    it('shows the theme the service holds', () => {
      expect(component.theme()).toBe('light');
    });

    it('should load dateFormat from user preferences', () => {
      expect(component.dateFormat).toBe('MM/DD/YYYY');
    });

    it('shows the language last asked of the service', () => {
      expect(component.language()).toBe('en');
    });

    it('seeds the date format select from the shared preference', () => {
      const service = TestBed.inject(DateFormatService);
      spyOn(service, 'preference').and.returnValue('YYYY-MM-DD');

      const seeded = TestBed.createComponent(ProfileSettingsComponent).componentInstance;

      expect(seeded.dateFormat).toBe('YYYY-MM-DD');
    });
  });

  describe('available options', () => {
    it('should have supported currencies', () => {
      expect(component.currencies.length).toBeGreaterThan(0);
    });

    it('should have date format options', () => {
      expect(component.dateFormats.length).toBe(4);
      expect(component.dateFormats[0].value).toBe('auto');
    });

    it('prints each fixed pattern\'s example from the table the service writes with', () => {
      expect(component.dateFormats.map(f => [f.value, f.labelKey, f.label, f.example])).toEqual([
        ['auto', 'settings.dateFormatAuto', undefined, ''],
        ['MM/DD/YYYY', undefined, 'MM/DD/YYYY', '12/31/2024'],
        ['DD/MM/YYYY', undefined, 'DD/MM/YYYY', '31/12/2024'],
        ['YYYY-MM-DD', undefined, 'YYYY-MM-DD', '2024-12-31'],
      ]);
    });

    it('names the Automatic option in the language the page now shows', async () => {
      spyOn(TestBed.inject(DateFormatService), 'preference').and.returnValue('auto');
      let catalog = '';
      mockTranslationService.t.and.callFake((key: string) => `${catalog}${key}`);
      const page = TestBed.createComponent(ProfileSettingsComponent);
      page.detectChanges();
      await page.whenStable();
      page.detectChanges();

      const field = page.debugElement
        .queryAll(By.directive(MatSelect))
        .find(select => (select.componentInstance as MatSelect).options.some(o => o.value === 'auto'))!;
      const select = field.componentInstance as MatSelect;
      const option = () => select.options.find(o => o.value === 'auto')!.viewValue;
      const trigger = () =>
        (field.nativeElement as HTMLElement).querySelector('.mat-mdc-select-value')?.textContent?.trim();
      expect(select.value).toBe('auto');
      expect(option()).toBe('settings.dateFormatAuto');
      expect(trigger()).toBe('settings.dateFormatAuto');

      catalog = 'ja:';
      (mockTranslationService.translationsVersion as WritableSignal<number>).update(version => version + 1);
      page.detectChanges();

      expect(option()).toBe('ja:settings.dateFormatAuto');
      expect(select.triggerValue).toBe('ja:settings.dateFormatAuto');
      expect(trigger()).toBe('ja:settings.dateFormatAuto');
    });

    describe('every option key resolves in every catalog', () => {
      const CATALOGS: Record<string, unknown> = { en, ja, tc };

      /** The leaf at a dotted path, or undefined when any step of the walk misses. */
      function leafAt(tree: unknown, key: string): unknown {
        return key.split('.').reduce<unknown>(
          (node, step) =>
            node !== null && typeof node === 'object' ? (node as Record<string, unknown>)[step] : undefined,
          tree,
        );
      }

      const keys = () => component.dateFormats.flatMap(f => (f.labelKey === undefined ? [] : [f.labelKey]));

      it('walks a real list of keys', () => {
        expect(keys().length).toBeGreaterThan(0);
      });

      for (const [locale, catalog] of Object.entries(CATALOGS)) {
        it(`reads a non-empty string for each key in ${locale}`, () => {
          const unresolved = keys().filter(key => {
            const leaf = leafAt(catalog, key);
            return typeof leaf !== 'string' || leaf.trim() === '';
          });

          expect(unresolved)
            .withContext(`date format keys with no text in the ${locale} catalog`)
            .toEqual([]);
        });
      }
    });

    it('shows the selected pattern\'s example as the helper text', () => {
      const seen: string[] = [];
      for (const value of ['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD']) {
        component.dateFormat = value;
        seen.push(component.dateFormatExample);
      }

      expect(seen).toEqual(['12/31/2024', '31/12/2024', '2024-12-31']);
    });

    it('shows a locale-rendered example for the automatic option', () => {
      component.dateFormat = 'auto';

      expect(component.dateFormatExample).toBe('12/31/2024');
    });

    it('should have language options', () => {
      expect(component.languages.length).toBe(3);
    });
  });

  describe('preference changes', () => {
    it('should save currency preference on change', async () => {
      component.baseCurrency = 'EUR';
      await component.onCurrencyChange(selected(component.baseCurrency));

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalled();
    });

    it('should resnapshot stored transaction amounts against the new base currency', async () => {
      component.baseCurrency = 'TWD';
      await component.onCurrencyChange(selected(component.baseCurrency));

      expect(mockTransactionService.resnapshotBaseCurrency).toHaveBeenCalledWith('TWD');
      expect(notifications.success).toHaveBeenCalledWith('settings.amountsRecalculated');
    });

    it('should notify when resnapshotting fails', async () => {
      mockTransactionService.resnapshotBaseCurrency.and.returnValue(Promise.reject(new Error('offline')));
      component.baseCurrency = 'TWD';
      await component.onCurrencyChange(selected(component.baseCurrency));

      expect(notifications.error).toHaveBeenCalledWith('settings.amountsRecalculateFailed');
    });

    it('says the currency was saved, that not every amount was recalculated, and to reload when the client shuts down between the two', async () => {
      mockTransactionService.resnapshotBaseCurrency.and.rejectWith(new ClientShutDownError());

      await component.onCurrencyChange(selected('TWD'));

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledTimes(1);
      const [message] = notifications.error.calls.mostRecent().args;
      expect(message).toContain('settings.amountsRecalculateCutOff');
      expect(message).toContain('insights.clientGoneTitle');
      expect(message).not.toContain('settings.amountsRecalculateFailed');
    });

    it('should save theme preference on change', async () => {
      await component.onThemeChange('dark');

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalled();
    });

    it('should save date format preference on change', async () => {
      component.dateFormat = 'DD/MM/YYYY';
      await component.onDateFormatChange(selected(component.dateFormat));

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalled();
    });

    it('should save language preference and update locale on change', async () => {
      await component.onLanguageChange(selected('tc'));

      expect(mockTranslationService.setLocale).toHaveBeenCalledWith('tc');
      expect(mockAuthService.updateUserPreferences).toHaveBeenCalled();
    });

    it('should announce the error assertively when saving fails', async () => {
      mockTranslationService.t.and.callFake(catalogTranslator('en', { strict: true }));
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('fail')));
      await component.onCurrencyChange(selected(component.baseCurrency));

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Currency'));
    });

    it('says to reload when a shut-down client refuses the preference (#675)', async () => {
      mockAuthService.updateUserPreferences.and.rejectWith(new ClientShutDownError());

      await component.onDateFormatChange(selected('DD/MM/YYYY'));

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    });

    it('should not resnapshot amounts when the preference save fails', async () => {
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('fail')));
      await component.onCurrencyChange(selected(component.baseCurrency));

      expect(mockTransactionService.resnapshotBaseCurrency).not.toHaveBeenCalled();
    });
  });

  describe('display name changes', () => {
    it('should save trimmed display name via updateUserProfile on blur', async () => {
      component.displayName.set('  New Name  ');
      await component.onDisplayNameChange();

      expect(mockAuthService.updateUserProfile).toHaveBeenCalledWith({ displayName: 'New Name' });
      expect(component.displayName()).toBe('New Name');
    });

    it('should not save when display name is unchanged', async () => {
      component.displayName.set('Test User');
      await component.onDisplayNameChange();

      expect(mockAuthService.updateUserProfile).not.toHaveBeenCalled();
    });

    it('should reset empty input without saving', async () => {
      component.displayName.set('   ');
      await component.onDisplayNameChange();

      expect(mockAuthService.updateUserProfile).not.toHaveBeenCalled();
      expect(component.displayName()).toBe('Test User');
    });

    it('should show error notification and revert when save fails', async () => {
      mockTranslationService.t.and.callFake(catalogTranslator('en', { strict: true }));
      mockAuthService.updateUserProfile.and.returnValue(Promise.reject(new Error('fail')));
      component.displayName.set('New Name');
      await component.onDisplayNameChange();

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Display Name'));
      expect(component.displayName()).toBe('Test User');
    });
  });

  describe('a failed save, in the words of its control', () => {
    beforeEach(() => {
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('offline')));
      mockTranslationService.t.and.callFake(catalogTranslator('en', { strict: true }));
    });

    it('names Date Format', async () => {
      component.dateFormat = 'DD/MM/YYYY';
      await component.onDateFormatChange(selected('DD/MM/YYYY'));

      expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed('Date Format'));
    });

    it('names Theme', async () => {
      await component.onThemeChange('dark');

      expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed('Theme'));
    });

    it('names Language', async () => {
      await component.onLanguageChange(selected('tc'));

      expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed('Language'));
    });
  });

  describe('a refused save, on the control itself', () => {
    const MOMENTS = [
      ['before the page has drawn the pick', false],
      ['once the page has drawn the pick', true],
    ] as const;

    const field = (label: string) =>
      fixture.debugElement
        .queryAll(By.css('mat-form-field'))
        .find(candidate => candidate.nativeElement.querySelector('mat-label')?.textContent?.trim() === label)!;
    const select = (label: string): MatSelect =>
      field(label).query(By.directive(MatSelect)).componentInstance as MatSelect;
    const pick = (label: string, value: string): void =>
      select(label).options.find(option => option.value === value)!._selectViaInteraction();

    function accountHolds(preferences: Partial<typeof mockUser.preferences>): void {
      (mockAuthService.currentUser as unknown as WritableSignal<unknown>)
        .set({ ...mockUser, preferences: { ...mockUser.preferences, ...preferences } });
    }

    function holdSave(): { land: () => void; refuse: () => void } {
      let land: () => void = () => undefined;
      let refuse: () => void = () => undefined;
      mockAuthService.updateUserPreferences.and.returnValue(new Promise<void>((resolve, reject) => {
        land = resolve;
        refuse = () => reject(new Error('offline'));
      }));
      return { land, refuse };
    }

    async function settle(): Promise<void> {
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    beforeEach(settle);

    for (const [moment, drawn] of MOMENTS) {
      it(`puts Currency back to the account's when the refusal arrives ${moment}`, async () => {
        const save = holdSave();
        const stored = drawn ? 'JPY' : 'USD';

        pick('settings.currency', 'TWD');
        if (drawn) {
          await settle();
          accountHolds({ baseCurrency: stored });
        }
        save.refuse();
        await settle();

        expect(select('settings.currency').value).withContext("the select's value").toBe(stored);
        expect(select('settings.currency').triggerValue).withContext('the words it shows').toContain(`(${stored})`);
        expect(component.baseCurrency).toBe(stored);
        expect(mockTransactionService.resnapshotBaseCurrency).not.toHaveBeenCalled();
      });

      it(`puts Date Format and its example back to the account's when the refusal arrives ${moment}`, async () => {
        const save = holdSave();
        const stored = drawn ? 'YYYY-MM-DD' : 'MM/DD/YYYY';
        const example = drawn ? '2024-12-31' : '12/31/2024';

        pick('settings.dateFormat', 'DD/MM/YYYY');
        if (drawn) {
          await settle();
          accountHolds({ dateFormat: stored });
        }
        save.refuse();
        await settle();

        expect(select('settings.dateFormat').value).withContext("the select's value").toBe(stored);
        expect(select('settings.dateFormat').triggerValue).withContext('the words it shows').toBe(stored);
        expect(component.dateFormat).toBe(stored);
        expect(field('settings.dateFormat').nativeElement.querySelector('mat-hint').textContent).toContain(example);
      });

      it(`leaves Theme as picked when the refusal arrives ${moment}`, async () => {
        const save = holdSave();
        const dark = fixture.debugElement
          .queryAll(By.directive(MatButtonToggle))
          .find(toggle => toggle.nativeElement.closest('.theme-toggle') && toggle.componentInstance.value === 'dark')!;

        dark.nativeElement.querySelector('button').click();
        if (drawn) await settle();
        save.refuse();
        await settle();

        const group = fixture.debugElement
          .queryAll(By.directive(MatButtonToggleGroup))
          .find(candidate => candidate.nativeElement.classList.contains('theme-toggle'))!;
        expect(group.injector.get(MatButtonToggleGroup).value).toBe('dark');
        expect((dark.componentInstance as MatButtonToggle).checked).toBeTrue();
        expect(component.theme()).toBe('dark');
      });

      it(`leaves Language as picked when the refusal arrives ${moment}`, async () => {
        const save = holdSave();

        pick('settings.language', 'tc');
        if (drawn) await settle();
        save.refuse();
        await settle();

        expect(select('settings.language').value).toBe('tc');
        expect(component.language()).toBe('tc');
      });
    }

    describe('once a later save lands and the account\'s look is put back', () => {
      const themeGroup = (): MatButtonToggleGroup =>
        fixture.debugElement
          .queryAll(By.directive(MatButtonToggleGroup))
          .find(candidate => candidate.nativeElement.classList.contains('theme-toggle'))!
          .injector.get(MatButtonToggleGroup);
      const themeToggle = (value: ThemePreference): MatButtonToggle =>
        fixture.debugElement
          .queryAll(By.directive(MatButtonToggle))
          .find(toggle => toggle.nativeElement.closest('.theme-toggle') && toggle.componentInstance.value === value)!
          .componentInstance as MatButtonToggle;

      for (const [moment, drawn] of MOMENTS) {
        it(`shows the theme the service went back to, the pick refused ${moment}`, async () => {
          const save = holdSave();
          (themeToggle('dark')._buttonElement.nativeElement as HTMLElement).click();
          if (drawn) await settle();
          save.refuse();
          await settle();
          expect(themeGroup().value).withContext('after the refusal, the pick').toBe('dark');

          serviceTheme.set('light');
          await settle();

          expect(themeGroup().value).withContext("the group's value").toBe('light');
          expect(themeToggle('light').checked).withContext('Light, pressed').toBeTrue();
          expect(themeToggle('dark').checked).withContext('Dark, pressed').toBeFalse();
        });

        it(`shows the language the service went back to, the pick refused ${moment}`, async () => {
          const save = holdSave();
          pick('settings.language', 'tc');
          if (drawn) await settle();
          save.refuse();
          await settle();
          expect(select('settings.language').value).withContext('after the refusal, the pick').toBe('tc');

          requestedLocale.set('en');
          await settle();

          expect(select('settings.language').value).withContext("the select's value").toBe('en');
          expect(select('settings.language').triggerValue).withContext('the words it shows').toBe('English');
        });
      }

      it('shows the language the page fell back to when the picked catalog did not load', async () => {
        mockTranslationService.setLocale.and.callFake(async () => {
          requestedLocale.set('en');
          return false;
        });

        pick('settings.language', 'ja');
        await settle();

        expect(select('settings.language').value).withContext("the select's value").toBe('en');
        expect(select('settings.language').triggerValue).withContext('the words it shows').toBe('English');
      });

      it('saves no language whose catalog did not load, and reports no change of setting', async () => {
        mockTranslationService.setLocale.and.callFake(async () => {
          requestedLocale.set('en');
          return false;
        });
        const tracked = spyOn(TestBed.inject(AnalyticsService), 'trackSettingsChange');

        pick('settings.language', 'ja');
        await settle();

        expect(mockTranslationService.setLocale).toHaveBeenCalledOnceWith('ja');
        expect(mockAuthService.updateUserPreferences)
          .withContext('saves, with the page still drawn in English')
          .not.toHaveBeenCalled();
        expect(tracked).withContext('changes of setting reported').not.toHaveBeenCalled();
        expect(notifications.error).withContext('a failed save, which none was').not.toHaveBeenCalled();
      });

      it('saves the language once its catalog has loaded, and reports the change', async () => {
        const tracked = spyOn(TestBed.inject(AnalyticsService), 'trackSettingsChange');

        pick('settings.language', 'ja');
        await settle();

        expect(mockAuthService.updateUserPreferences.calls.allArgs()).toEqual([[{ language: 'ja' }]]);
        expect(tracked.calls.allArgs()).toEqual([[{ setting: 'language' }]]);
      });

      it('saves no language to an account signed in after the pick, while its catalog was out', async () => {
        let land: (arrived: boolean) => void = () => undefined;
        mockTranslationService.setLocale.and.callFake((locale: SupportedLocale) => {
          requestedLocale.set(locale);
          return new Promise<boolean>(resolve => (land = resolve));
        });
        const tracked = spyOn(TestBed.inject(AnalyticsService), 'trackSettingsChange');

        pick('settings.language', 'ja');
        await settle();
        (mockAuthService.userId as unknown as WritableSignal<string | null>).set('user-2');
        land(true);
        await settle();

        expect(mockAuthService.updateUserPreferences).withContext("saves to the account that did not pick it").not.toHaveBeenCalled();
        expect(tracked).withContext('changes of setting reported').not.toHaveBeenCalled();
        expect(notifications.error).not.toHaveBeenCalled();
      });

      it('puts no select back for an account signed in after the pick, when the catalog then fails', async () => {
        let land: (arrived: boolean) => void = () => undefined;
        mockTranslationService.setLocale.and.callFake(() => new Promise<boolean>(resolve => (land = resolve)));
        const event = selected('ja');
        const source = event.source as unknown as { value?: string };

        const done = component.onLanguageChange(event);
        (mockAuthService.userId as unknown as WritableSignal<string | null>).set(null);
        land(false);
        await done;

        expect('value' in source).withContext("the select, written to").toBeFalse();
        expect(mockAuthService.updateUserPreferences).not.toHaveBeenCalled();
      });

      it('saves only the newer of two languages picked while the first catalog is out', async () => {
        let landFirst: () => void = () => undefined;
        mockTranslationService.setLocale.and.callFake((locale: SupportedLocale) => {
          requestedLocale.set(locale);
          return locale === 'ja' ? new Promise<boolean>(resolve => (landFirst = () => resolve(true))) : Promise.resolve(true);
        });

        pick('settings.language', 'ja');
        pick('settings.language', 'tc');
        await settle();
        landFirst();
        await settle();

        expect(mockAuthService.updateUserPreferences.calls.allArgs())
          .withContext('saves: the language the page ended on, once')
          .toEqual([[{ language: 'tc' }]]);
        expect(select('settings.language').value).toBe('tc');
      });
    });

    it('recalculates into the currency that was saved when an earlier pick is refused after it', async () => {
      const first = holdSave();
      pick('settings.currency', 'TWD');
      const second = holdSave();
      pick('settings.currency', 'JPY');

      first.refuse();
      await settle();
      second.land();
      await settle();

      expect(mockTransactionService.resnapshotBaseCurrency).toHaveBeenCalledOnceWith('JPY');
    });

    describe('two picks on one select, both saves out at once', () => {
      const ORDERS = [
        ['while the second is still out, which then lands', 'refused-then-landed'],
        ['late, after the second has landed', 'landed-then-refused'],
        ['and the second is refused after it', 'both-refused'],
      ] as const;

      for (const [when, order] of ORDERS) {
        const taken = order !== 'both-refused';

        it(`shows ${taken ? 'the second currency, which the account took' : "the account's currency"} when the first is refused ${when}`, async () => {
          const first = holdSave();
          pick('settings.currency', 'TWD');
          await settle();
          const second = holdSave();
          pick('settings.currency', 'JPY');
          await settle();
          const land = (): void => {
            accountHolds({ baseCurrency: 'JPY' });
            second.land();
          };

          if (order === 'landed-then-refused') land();
          first.refuse();
          await settle();
          expect(select('settings.currency').value).withContext('the select once the first refusal is in').toBe('JPY');
          if (order === 'refused-then-landed') land();
          if (order === 'both-refused') second.refuse();
          await settle();

          const shown = taken ? 'JPY' : 'USD';
          expect(select('settings.currency').value).withContext("the select's value").toBe(shown);
          expect(select('settings.currency').triggerValue).withContext('the words it shows').toContain(`(${shown})`);
          expect(component.baseCurrency).withContext('the field behind it').toBe(shown);
          expect(mockTransactionService.resnapshotBaseCurrency.calls.allArgs())
            .withContext('recalculations')
            .toEqual(taken ? [['JPY']] : []);
          expect(notifications.error.calls.count()).withContext('error notices, one for each refused save').toBe(taken ? 1 : 2);
        });

        it(`shows ${taken ? 'the second date format, which the account took' : "the account's date format"}, and its example, when the first is refused ${when}`, async () => {
          const first = holdSave();
          pick('settings.dateFormat', 'DD/MM/YYYY');
          await settle();
          const second = holdSave();
          pick('settings.dateFormat', 'YYYY-MM-DD');
          await settle();
          const land = (): void => {
            accountHolds({ dateFormat: 'YYYY-MM-DD' });
            second.land();
          };

          if (order === 'landed-then-refused') land();
          first.refuse();
          await settle();
          expect(select('settings.dateFormat').value).withContext('the select once the first refusal is in').toBe('YYYY-MM-DD');
          if (order === 'refused-then-landed') land();
          if (order === 'both-refused') second.refuse();
          await settle();

          const shown = taken ? 'YYYY-MM-DD' : 'MM/DD/YYYY';
          expect(select('settings.dateFormat').value).withContext("the select's value").toBe(shown);
          expect(component.dateFormat).withContext('the field behind it').toBe(shown);
          expect(field('settings.dateFormat').nativeElement.querySelector('mat-hint').textContent)
            .withContext('the example under it')
            .toContain(taken ? '2024-12-31' : '12/31/2024');
        });
      }
    });
  });
});
