import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSlideToggle, MatSlideToggleChange } from '@angular/material/slide-toggle';

import { AnalyticsSettingsComponent } from './analytics-settings.component';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { SubscriptionTier, User, UserPreferences } from '../../../models';
import {
  Translator,
  accessibleDescription,
  accessibleName,
  catalogTranslator,
  headingOutline,
  holdsShownWords,
  provideNoMotion,
  runAxe,
  summarizeViolations,
  tokenValue,
} from '../../../core/services/testing';
import { saveFailed } from '../../../core/services/testing/save-failed';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';


describe('AnalyticsSettingsComponent', () => {
  let fixture: ComponentFixture<AnalyticsSettingsComponent>;
  let component: AnalyticsSettingsComponent;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  /** The words the template is rendered in: the keys themselves, unless a case reads a catalog. */
  let translate: Translator;

  const userWith = (
    preferences: Partial<UserPreferences>,
    tier?: SubscriptionTier
  ): User =>
    ({
      id: 'user-1',
      preferences,
      ...(tier ? { subscription: { tier } } : {}),
    }) as User;

  const switchEl = (): HTMLButtonElement =>
    (fixture.nativeElement as HTMLElement).querySelector('button[role="switch"]') as HTMLButtonElement;

  async function press(): Promise<void> {
    fixture.detectChanges();
    switchEl().click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    currentUser = signal<User | null>(userWith({ baseCurrency: 'USD' }));
    translate = (key: string) => key;

    mockAuthService = jasmine.createSpyObj('AuthService', ['updateUserPreferences'], {
      currentUser,
    });
    mockAuthService.updateUserPreferences.and.returnValue(Promise.resolve());

    notifications = jasmine.createSpyObj('NotificationService', ['error']);

    await TestBed.configureTestingModule({
      imports: [AnalyticsSettingsComponent],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: { t: (key: string, params?: Record<string, string | number>) => translate(key, params) } },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(AnalyticsSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('heads its section as an h2', () => {
    const root = fixture.nativeElement as HTMLElement;
    const label = root.querySelector('#usage-analytics-label') as HTMLElement;

    expect(headingOutline(root)).toEqual(['h2 analytics.settingsTitle']);
    expect(label.tagName).withContext('the label the group names itself by').toBe('H2');
    expect(accessibleName(root.querySelector('[role="group"]')!)).withContext("the group's name").toBe('analytics.settingsTitle');

    const style = getComputedStyle(label);
    const size = tokenValue('--text-sm', 'font-size');
    expect(style.fontSize).withContext('size').toBe(size);
    expect(style.fontWeight).withContext('weight').toBe('500');
    expect(style.lineHeight).withContext('line height, inherited as the span it was').toBe(`${parseFloat(size) * 1.5}px`);
    expect(style.margin).withContext('margin').toBe('0px');
    expect(style.color).withContext('colour').toBe(tokenValue('--text-secondary'));
  });

  describe('free tier', () => {
    it('should show collection as on', () => {
      expect(component.enabled()).toBeTrue();
    });

    it('should not offer the control', () => {
      expect(component.canDisable()).toBeFalse();
    });

    it('should show as on even with a stored opt-out', () => {
      currentUser.set(userWith({ enableUsageAnalytics: false }));

      expect(component.enabled()).toBeTrue();
    });

    it('should refuse to write a preference it is not entitled to change', async () => {
      await component.onEnabledChange(
        new MatSlideToggleChange({ checked: false } as MatSlideToggle, false)
      );

      expect(mockAuthService.updateUserPreferences).not.toHaveBeenCalled();
      expect(component.enabled()).toBeTrue();
    });
  });

  describe('premium', () => {
    beforeEach(() => {
      currentUser.set(userWith({ baseCurrency: 'USD' }, 'premium'));
    });

    it('should default to off when the choice has not been made', () => {
      expect(component.enabled()).toBeFalse();
    });

    it('should offer the control', () => {
      expect(component.canDisable()).toBeTrue();
    });

    it('should read the stored opt-in', () => {
      currentUser.set(userWith({ enableUsageAnalytics: true }, 'premium'));

      expect(component.enabled()).toBeTrue();
    });

    it('should save the opt-in without touching other preferences', async () => {
      await press();

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledWith({
        enableUsageAnalytics: true,
      });
    });

    it('should save the opt-out', async () => {
      currentUser.set(userWith({ baseCurrency: 'USD', enableUsageAnalytics: true }, 'premium'));

      await press();

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledWith({
        enableUsageAnalytics: false,
      });
    });

    it('should follow the preference rather than the last click', async () => {
      mockAuthService.updateUserPreferences.and.callFake(async () => {
        currentUser.set(
          userWith({ baseCurrency: 'USD', enableUsageAnalytics: false }, 'premium')
        );
      });

      await press();

      expect(mockAuthService.updateUserPreferences)
        .withContext('what the press asked for, which is not what was stored')
        .toHaveBeenCalledOnceWith({ enableUsageAnalytics: true });
      expect(component.enabled()).toBeFalse();
    });

    it('should report a failed save and keep showing the stored value', async () => {
      translate = catalogTranslator('en', { strict: true });
      mockAuthService.updateUserPreferences.and.returnValue(Promise.reject(new Error('offline')));

      await press();

      expect(notifications.error).toHaveBeenCalledWith(saveFailed('Share anonymous usage statistics'));
      expect(switchEl().getAttribute('aria-checked')).toBe('false');
    });

    it('says to reload when a shut-down client refuses the save, and keeps showing the stored value', async () => {
      mockAuthService.updateUserPreferences.and.callFake(() => Promise.reject(new ClientShutDownError()));

      await press();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(switchEl().getAttribute('aria-checked')).toBe('false');
    });

    it('puts the switch back on when the opt-out cannot be saved', async () => {
      translate = catalogTranslator('en', { strict: true });
      currentUser.set(userWith({ enableUsageAnalytics: true }, 'premium'));
      mockAuthService.updateUserPreferences.and.callFake(() => Promise.reject(new Error('offline')));

      await press();

      expect(mockAuthService.updateUserPreferences).toHaveBeenCalledOnceWith({
        enableUsageAnalytics: false,
      });
      expect(switchEl().getAttribute('aria-checked')).toBe('true');
      expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed('Share anonymous usage statistics'));
    });

    it('leaves the switch where the press put it when the save succeeds', async () => {
      await press();

      expect(switchEl().getAttribute('aria-checked')).toBe('true');
      expect(notifications.error).not.toHaveBeenCalled();
    });
  });

  describe("the switch's name (real template)", () => {
    function renderIn(l: 'en' | 'ja' | 'tc'): HTMLElement {
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      translate = catalogTranslator(l);
      fixture = TestBed.createComponent(AnalyticsSettingsComponent);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    const switchIn = (root: HTMLElement) => root.querySelector('button[role="switch"]') as HTMLButtonElement;

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names the switch by the words it shows, in a group named by the section, in ${l}`, async () => {
        const t = catalogTranslator(l, { strict: true });
        currentUser.set(userWith({ baseCurrency: 'USD' }, 'premium'));
        const root = renderIn(l);
        const control = switchIn(root);
        const shown = root.querySelector('mat-slide-toggle label')?.textContent?.trim() ?? '';

        expect(shown).withContext('the words beside the switch').toBe(t('analytics.enable'));
        expect(accessibleName(control)).withContext("the switch's name").toBe(t('analytics.enable'));
        expect(holdsShownWords(accessibleName(control), shown, l)).withContext('the name holds the shown words').toBeTrue();
        const group = control.closest('[role="group"]');
        expect(group).withContext('the group the switch stands in').not.toBeNull();
        expect(accessibleName(group!)).withContext("the group's name").toBe(t('analytics.settingsTitle'));
        expect(accessibleDescription(control)).withContext('premium: no note to describe it').toBe('');

        const names = summarizeViolations(await runAxe(root))
          .filter(line => line.startsWith('button-name') || line.startsWith('aria-toggle-field-name'));
        expect(names).withContext('the name rules of the shared pass').toEqual([]);
      });

      it(`describes the switch held on by the free plan by the note that says why, in ${l}`, () => {
        const t = catalogTranslator(l, { strict: true });
        const root = renderIn(l);
        const control = switchIn(root);

        expect(accessibleName(control)).withContext("the switch's name").toBe(t('analytics.enable'));
        expect(control.disabled).withContext('held on').toBeTrue();
        expect(accessibleDescription(control)).withContext("the switch's description").toBe(t('analytics.freeTierNotice'));
      });
    }
  });
});
