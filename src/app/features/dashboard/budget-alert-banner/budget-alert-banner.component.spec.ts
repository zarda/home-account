import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { BudgetAlertBannerComponent } from './budget-alert-banner.component';
import { BudgetService } from '../../../core/services/budget.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { BudgetAlert, FONT_SCALES } from '../../../models';
import { accessibleName, catalogTranslator } from '../../../core/services/testing';

describe('BudgetAlertBannerComponent', () => {
  let fixture: ComponentFixture<BudgetAlertBannerComponent>;
  let component: BudgetAlertBannerComponent;
  let budgetAlerts: ReturnType<typeof signal<BudgetAlert[]>>;
  let announcer: jasmine.SpyObj<AnnouncerService>;

  const warningAlert: BudgetAlert = {
    budgetId: 'b1',
    budgetName: 'Food',
    percentUsed: 85,
    remaining: 75,
    severity: 'warning',
  };
  const exceededAlert: BudgetAlert = {
    budgetId: 'b2',
    budgetName: 'Travel',
    percentUsed: 110,
    remaining: 0,
    severity: 'exceeded',
  };

  beforeEach(async () => {
    budgetAlerts = signal<BudgetAlert[]>([]);
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [BudgetAlertBannerComponent],
      providers: [
        provideRouter([]),
        { provide: BudgetService, useValue: { budgetAlerts } },
        { provide: TranslationService, useValue: translation },
        { provide: AnnouncerService, useValue: announcer },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BudgetAlertBannerComponent);
    component = fixture.componentInstance;
  });

  it('renders nothing when no budget crosses a threshold', () => {
    fixture.detectChanges();
    expect(component.visible()).toBeFalse();
    expect(fixture.nativeElement.querySelector('.alert-banner')).toBeNull();
    expect(announcer.announce).not.toHaveBeenCalled();
  });

  it('shows the worst alert with severity styling and announces it once', () => {
    budgetAlerts.set([exceededAlert, warningAlert]);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.alert-banner');
    expect(banner).not.toBeNull();
    expect(banner.classList).toContain('severity-exceeded');
    expect(banner.textContent).toContain('budget.alertSnackbarExceeded');
    // +N more suffix for the second alert
    expect(banner.textContent).toContain('budget.alertSnackbarMore');
    expect(announcer.announce).toHaveBeenCalledTimes(1);
  });

  it('uses warning styling for a warning-severity alert', () => {
    budgetAlerts.set([warningAlert]);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.alert-banner');
    expect(banner.classList).toContain('severity-warning');
  });

  it('offers a View budgets action linking to /budgets', () => {
    budgetAlerts.set([warningAlert]);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a.view-link');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('/budgets');
  });

  it('dismiss hides the banner for the rest of the visit', () => {
    budgetAlerts.set([warningAlert]);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('button.dismiss-button').click();
    fixture.detectChanges();

    expect(component.visible()).toBeFalse();
    expect(fixture.nativeElement.querySelector('.alert-banner')).toBeNull();

    // New alerts do not resurrect a dismissed banner mid-visit.
    budgetAlerts.set([exceededAlert]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.alert-banner')).toBeNull();
  });

  describe("the message and the actions at a row's width, in the words a reader sees (real template)", () => {
    /** The banner on a 320 px phone, the window less its 20 px gutters, as the browser run read it. */
    const PHONE_BANNER_PX = 280;
    /** A desktop's dashboard column, where the message and its actions share one line. */
    const DESKTOP_BANNER_PX = 720;
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    const alerts: BudgetAlert[] = [
      { budgetId: 'b1', budgetName: 'Subscriptions', percentUsed: 2527, remaining: 0, severity: 'exceeded' },
      warningAlert,
    ];

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    /**
     * The banner in a host `widthPx` wide, `locale`'s words in it, the face
     * pinned (Karma serves no fonts) and the account's text size on the root.
     */
    function renderAt(widthPx: number, locale: 'en' | 'ja' | 'tc', scale: number): Record<'banner' | 'icon' | 'message' | 'actions', HTMLElement> {
      document.documentElement.style.setProperty('--app-font-scale', String(scale));
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator(locale));
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${widthPx}px`;
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-label-large-font', '--mat-sys-body-medium-font']) host.style.setProperty(token, FACE);
      budgetAlerts.set(alerts);
      fixture.detectChanges();
      const part = (selector: string) => host.querySelector(selector) as HTMLElement;
      return { banner: part('.alert-banner'), icon: part('.banner-icon'), message: part('.banner-message'), actions: part('.banner-actions') };
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const scale of FONT_SCALES) {
        it(`gives the message the room beside its icon and the actions a line below it in a phone's ${PHONE_BANNER_PX} px banner, at text size ${scale}, in ${locale}`, () => {
          const { banner, icon, message, actions } = renderAt(PHONE_BANNER_PX, locale, scale);
          expect(message.textContent?.trim())
            .withContext("the message's words")
            .toContain(catalogTranslator(locale)('budget.alertSnackbarMore', { count: 1 }));
          const style = getComputedStyle(banner);
          const contentRight = banner.getBoundingClientRect().right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
          const words = message.getBoundingClientRect();
          const buttons = actions.getBoundingClientRect();

          expect(words.left).withContext("the message's left, px, against its icon's right").toBeGreaterThanOrEqual(icon.getBoundingClientRect().right);
          expect(words.right).withContext("the message's right, px, against the banner's content edge").toBeCloseTo(contentRight, 0);
          expect(buttons.top).withContext("the actions' top, px, against the message's bottom").toBeGreaterThanOrEqual(words.bottom - 0.5);
          expect(buttons.right).withContext("the actions' right, px, against the banner's content edge").toBeCloseTo(contentRight, 0);
          expect(buttons.bottom)
            .withContext("the actions' bottom, px, inside the banner")
            .toBeLessThanOrEqual(banner.getBoundingClientRect().bottom);
        });
      }

      it(`keeps the message and its actions on one line in a desktop's ${DESKTOP_BANNER_PX} px banner, in ${locale} (pin)`, () => {
        const { message, actions } = renderAt(DESKTOP_BANNER_PX, locale, 1);
        const words = message.getBoundingClientRect();
        const buttons = actions.getBoundingClientRect();

        expect(buttons.left).withContext("the actions' left, px, against the message's right").toBeGreaterThanOrEqual(words.right);
        expect(buttons.top).withContext("the actions' top, px, against the message's bottom").toBeLessThan(words.bottom);
        expect(buttons.bottom).withContext("the actions' bottom, px, against the message's top").toBeGreaterThan(words.top);
      });
    }
  });

  describe('the dismissal, in the words a reader sees', () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names the dismissal by the budget alerts it puts away, apart from the weekly recap's, in ${locale}`, () => {
        const say = catalogTranslator(locale);
        const words = (key: string): string => {
          const text = say(key);
          expect(text).withContext(`${locale} holds ${key}`).not.toBe(key);
          return text;
        };
        (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(say);
        budgetAlerts.set([warningAlert]);
        fixture.detectChanges();

        const dismissal = fixture.nativeElement.querySelector('button.dismiss-button') as HTMLButtonElement | null;
        expect(dismissal).withContext("the banner's dismissal").toBeTruthy();
        if (!dismissal) return;
        const name = accessibleName(dismissal);
        expect(name).withContext("the catalog's words for budget.dismissAlert").toBe(words('budget.dismissAlert'));
        expect(name)
          .withContext("the weekly recap's dismissal, which the dashboard shows beside it, reads recap.dismiss")
          .not.toBe(words('recap.dismiss'));
      });
    }
  });
});
