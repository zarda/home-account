/**
 * The language select against the real TranslationService, with the
 * account's sync run as AuthService runs it: on every move of the profile,
 * for the language the profile holds. A stand-in `setLocale` cannot be
 * overtaken by that sync, which is what these cases turn on (ADR 0305).
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, WritableSignal, effect, signal, untracked } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';

import { ProfileSettingsComponent } from './profile-settings.component';
import { AuthService } from '../../../core/services/auth.service';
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
import { AnalyticsService } from '../../../core/services/analytics.service';
import { RateSource } from '../../../models';
import { provideNoMotion } from '../../../core/services/testing';
import en from '../../../../assets/i18n/en.json';
import ja from '../../../../assets/i18n/ja.json';
import tc from '../../../../assets/i18n/tc.json';

describe('ProfileSettingsComponent, a language picked while the account syncs', () => {
  const CATALOGS = { en, ja, tc };
  const url = (locale: SupportedLocale): string => `/assets/i18n/${locale}.json`;

  interface Preferences {
    baseCurrency: string;
    theme: ThemePreference;
    dateFormat: string;
    language: SupportedLocale;
  }
  const STORED: Preferences = { baseCurrency: 'USD', theme: 'light', dateFormat: 'MM/DD/YYYY', language: 'en' };

  let fixture: ComponentFixture<ProfileSettingsComponent>;
  let component: ProfileSettingsComponent;
  let http: HttpTestingController;
  let translation: TranslationService;
  let currentUser: WritableSignal<{ displayName: string; preferences: Preferences }>;
  let auth: jasmine.SpyObj<AuthService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let tracked: jasmine.Spy;
  let langBefore: string;

  /** Each save waits here, oldest first, until the case lands it. */
  let savesOut: { pref: Partial<Preferences>; land: () => void; refuse: () => void }[];

  async function settle(): Promise<void> {
    for (let turn = 0; turn < 3; turn++) {
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
    }
  }

  const languageSelect = (): MatSelect =>
    fixture.debugElement
      .queryAll(By.directive(MatSelect))
      .map(found => found.componentInstance as MatSelect)
      .find(select => select.options.some(option => option.value === 'ja'))!;

  const pick = (locale: SupportedLocale): void =>
    languageSelect().options.find(option => option.value === locale)!._selectViaInteraction();

  function arrive(locale: SupportedLocale): void {
    for (const request of http.match(url(locale))) request.flush(CATALOGS[locale]);
  }

  /** The oldest save out lands: the profile takes what it wrote, as the account's listener hands it back. */
  function landOldestSave(): void {
    const save = savesOut.shift()!;
    currentUser.update(user => ({ ...user, preferences: { ...user.preferences, ...save.pref } }));
    save.land();
  }

  const saves = (): unknown[] => auth.updateUserPreferences.calls.allArgs().map(([pref]) => pref);

  beforeEach(async () => {
    langBefore = document.documentElement.lang;
    savesOut = [];
    currentUser = signal({ displayName: 'Test User', preferences: STORED });
    auth = jasmine.createSpyObj('AuthService', ['updateUserPreferences', 'updateUserProfile'], {
      currentUser,
      userId: signal('user-1'),
      profileDegraded: signal(false),
    });
    auth.updateUserPreferences.and.callFake(pref => new Promise<void>((resolve, reject) => {
      savesOut.push({ pref: pref as Partial<Preferences>, land: resolve, refuse: () => reject(new Error('offline')) });
    }));
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);

    const serviceTheme = signal<ThemePreference>('light');
    const themeService = jasmine.createSpyObj('ThemeService', ['setTheme'], { theme: serviceTheme });
    themeService.setTheme.and.callFake((theme: ThemePreference) => serviceTheme.set(theme));
    const gemini = jasmine.createSpyObj('GeminiService', ['reinitialize', 'isAvailable']);
    gemini.isAvailable.and.returnValue(true);
    const transactions = jasmine.createSpyObj('TransactionService', ['resnapshotBaseCurrency']);
    transactions.resnapshotBaseCurrency.and.returnValue(Promise.resolve(0));
    const securityLog = jasmine.createSpyObj('SecurityLogService', ['watchRecent', 'record']);
    securityLog.watchRecent.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [ProfileSettingsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: notifications },
        { provide: AuthService, useValue: auth },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: ThemeService, useValue: themeService },
        { provide: GeminiService, useValue: gemini },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: TransactionService, useValue: transactions },
        { provide: SecurityLogService, useValue: securityLog },
        {
          provide: ReminderService,
          useValue: jasmine.createSpyObj('ReminderService', ['requestPermission', 'sweep'], { enabled: signal(false) }),
        },
        { provide: WeeklyRecapService, useValue: { enabled: signal(false) } },
        {
          provide: CurrencyService,
          useValue: { rateSource: signal<RateSource | null>('live'), lastUpdated: signal<Date | null>(new Date(2026, 11, 31)) },
        },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    translation = TestBed.inject(TranslationService);
    tracked = spyOn(TestBed.inject(AnalyticsService), 'trackSettingsChange');
    TestBed.runInInjectionContext(() =>
      effect(() => {
        const locale = currentUser().preferences.language;
        untracked(() => void translation.syncFromDatabase(locale));
      })
    );

    const opened = translation.setLocale('en');
    arrive('en');
    await opened;
    fixture = TestBed.createComponent(ProfileSettingsComponent);
    component = fixture.componentInstance;
    await settle();
  });

  afterEach(() => {
    http.verify();
    document.documentElement.lang = langBefore;
  });

  it('saves the language picked when the save of a theme lands while its catalog is out, and the page ends in it', async () => {
    void component.onThemeChange('dark');
    pick('ja');
    await settle();

    landOldestSave();
    await settle();
    expect(translation.requestedLocale()).withContext("the language the account's sync asked for, over the pick").toBe('en');
    arrive('ja');
    arrive('en');
    await settle();

    expect(saves()).withContext('saves').toEqual([{ theme: 'dark' }, { language: 'ja' }]);
    expect(notifications.error).withContext('error notices').not.toHaveBeenCalled();

    landOldestSave();
    await settle();
    arrive('ja');
    await settle();

    expect(translation.currentLocale()).withContext('the language on screen once the save has landed').toBe('ja');
    expect(languageSelect().value).withContext("the select's value").toBe('ja');
    expect(languageSelect().triggerValue).withContext('the words it shows').toBe('日本語');
    expect(tracked.calls.allArgs().filter(([change]) => change.setting === 'language').length)
      .withContext('changes of language reported')
      .toBe(1);
  });

  it('saves the newer language when the save of an earlier one lands while its catalog is out', async () => {
    pick('ja');
    arrive('ja');
    await settle();
    expect(saves()).withContext('saves once Japanese has loaded').toEqual([{ language: 'ja' }]);

    pick('tc');
    await settle();
    landOldestSave();
    await settle();
    expect(translation.requestedLocale()).withContext("the language the account's sync asked for, over the pick").toBe('ja');
    arrive('tc');
    arrive('ja');
    await settle();

    expect(saves()).withContext('saves').toEqual([{ language: 'ja' }, { language: 'tc' }]);

    landOldestSave();
    await settle();
    arrive('tc');
    await settle();

    expect(translation.currentLocale()).withContext('the language on screen once the newer save has landed').toBe('tc');
    expect(languageSelect().value).withContext("the select's value").toBe('tc');
  });

  it('puts the select back, and saves nothing, when the catalog fails after the sync overtook it', async () => {
    void component.onThemeChange('dark');
    pick('ja');
    await settle();
    landOldestSave();
    await settle();
    spyOn(console, 'error');
    for (const request of http.match(url('ja'))) request.error(new ProgressEvent('error'));
    arrive('en');
    await settle();

    expect(saves()).withContext('saves').toEqual([{ theme: 'dark' }]);
    expect(languageSelect().value).withContext("the select's value").toBe('en');
    expect(tracked.calls.allArgs().some(([change]) => change.setting === 'language'))
      .withContext('a change of language reported')
      .toBeFalse();
  });

  it('saves once, and reports one change, when Japanese, English and Japanese again are picked while the catalogs are out', async () => {
    pick('ja');
    pick('en');
    pick('ja');
    await settle();
    expect(http.match(url('ja')).map(request => request.flush(ja)).length).withContext('requests for ja.json').toBe(2);
    arrive('en');
    await settle();

    landOldestSave();
    await settle();

    expect(saves()).withContext('saves').toEqual([{ language: 'ja' }]);
    expect(tracked.calls.allArgs()).withContext('changes of setting reported').toEqual([[{ setting: 'language' }]]);
    expect(translation.currentLocale()).toBe('ja');
  });
});
