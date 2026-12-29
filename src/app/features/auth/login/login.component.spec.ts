import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { EnvironmentInjector, NO_ERRORS_SCHEMA, createComponent, signal } from '@angular/core';
import { INTRODUCTION_SERVED, LoginComponent } from './login.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { AuthService } from '../../../core/services/auth.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import {
  PALETTES,
  channels,
  expectToken,
  inPalette,
  paintedBackground,
  paintedColor,
  ratio,
  tokenValue,
  withTheme,
} from '../../../core/services/testing/painted-contrast';
import { withAppCascade } from '../../../core/services/testing/app-cascade';
import {
  AUDIT_SCHEMES,
  BUSY_CONTROL_TIMEOUT_MS,
  CATALOGS,
  catalogTranslator,
  consoleLines,
  expectBusyControl,
  expectContrastScored,
  expectPageHeadingsInOrder,
  provideNoMotion,
  quietConsole,
  runAxe,
  settleAnimations,
  shownRuns,
  summarizeViolations,
} from '../../../core/services/testing';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let mockAuthService: {
    signInWithGoogle: jasmine.Spy;
  };
  let mockRouter: {
    navigate: jasmine.Spy;
  };
  let mockTranslationService: jasmine.SpyObj<TranslationService>;

  beforeEach(async () => {
    mockAuthService = {
      signInWithGoogle: jasmine.createSpy('signInWithGoogle').and.returnValue(Promise.resolve())
    };

    mockRouter = {
      navigate: jasmine.createSpy('navigate')
    };

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => {
      const translations: Record<string, string> = {
        'auth.signIn': 'Sign in with Google',
        'auth.signInCancelled': 'Sign-in was cancelled. Please try again.',
        'auth.networkError': 'Network error. Please check your connection.',
        'auth.signInFailed': 'Failed to sign in. Please try again.',
        'app.title': 'Home Account'
      };
      return translations[key] || key;
    });

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: Router, useValue: mockRouter },
        { provide: TranslationService, useValue: mockTranslationService },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should display app title', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent?.includes('Home Account') || compiled.textContent?.includes('app.title')).toBe(true);
  });

  it('should display sign in button', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent?.includes('Sign in with Google') || compiled.textContent?.includes('auth.signInWithGoogle')).toBe(true);
  });

  it('should have loading state initially false', () => {
    expect(component.isLoading()).toBe(false);
  });

  it('should have no error initially', () => {
    expect(component.error()).toBeNull();
  });

  
  describe('signInWithGoogle', () => {
    it('should set loading state when signing in', async () => {
      mockAuthService.signInWithGoogle.and.returnValue(
        new Promise<void>(resolve => setTimeout(() => resolve(), 100))
      );

      const signInPromise = component.signInWithGoogle();

      expect(component.isLoading()).toBe(true);

      await signInPromise;
    });

    it('should call AuthService.signInWithGoogle', async () => {
      await component.signInWithGoogle();

      expect(mockAuthService.signInWithGoogle).toHaveBeenCalled();
    });

    it('should navigate to dashboard on successful sign-in', async () => {
      await component.signInWithGoogle();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/dashboard']);
    });

    it('should set error when sign-in is cancelled', async () => {
      mockAuthService.signInWithGoogle.and.returnValue(
        Promise.reject({ code: 'auth/user-cancelled' })
      );

      await component.signInWithGoogle();

      expect(component.error()).toBe('Sign-in was cancelled. Please try again.');
    });

    it('should set error on network failure', async () => {
      mockAuthService.signInWithGoogle.and.returnValue(
        Promise.reject({ code: 'auth/network-request-failed' })
      );

      await component.signInWithGoogle();

      expect(component.error()).toBe('Network error. Please check your connection.');
    });

    it('should set generic error for unknown errors', async () => {
      mockAuthService.signInWithGoogle.and.returnValue(
        Promise.reject({ code: 'auth/unknown-error' })
      );

      await component.signInWithGoogle();

      expect(component.error()).toBe('Failed to sign in. Please try again.');
    });

    it('should clear previous error on new sign in attempt', async () => {
      mockAuthService.signInWithGoogle.and.returnValue(
        Promise.reject({ code: 'auth/user-cancelled' })
      );
      await component.signInWithGoogle();
      expect(component.error()).not.toBeNull();

      mockAuthService.signInWithGoogle.and.returnValue(Promise.resolve());
      await component.signInWithGoogle();

      expect(component.error()).toBeNull();
    });

    it('should reset loading state on error', async () => {
      mockAuthService.signInWithGoogle.and.returnValue(
        Promise.reject({ code: 'auth/user-cancelled' })
      );

      await component.signInWithGoogle();

      expect(component.isLoading()).toBe(false);
    });
  });

  describe('UI interactions', () => {
    it('should disable button while loading', fakeAsync(() => {
      mockAuthService.signInWithGoogle.and.returnValue(
        new Promise<void>(resolve => setTimeout(() => resolve(), 100))
      );

      component.signInWithGoogle();
      fixture.detectChanges();

      const button = fixture.nativeElement.querySelector('button[mat-raised-button]');
      expect(button.disabled).toBe(true);
      expect(button.querySelector('mat-spinner').getAttribute('aria-hidden')).toBe('true');

      tick(100);
      fixture.detectChanges();
    }));

    it('should display error message when error exists', async () => {
      mockAuthService.signInWithGoogle.and.returnValue(
        Promise.reject({ code: 'auth/user-cancelled' })
      );

      await component.signInWithGoogle();
      fixture.detectChanges();

      const errorDiv = fixture.nativeElement.querySelector('.error-message');
      expect(errorDiv).toBeTruthy();
      expect(errorDiv.textContent).toContain('Sign-in was cancelled');
    });
  });

  it('says the sign-in button is busy while it signs in, its spinner taking no focus', async () => {
    const button = (fixture.nativeElement as HTMLElement).querySelector('.google-btn') as HTMLElement;
    expect(button.getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

    component.isLoading.set(true);
    fixture.detectChanges();

    await expectBusyControl(button, 'app.loading', 'the sign-in button');
  }, BUSY_CONTROL_TIMEOUT_MS);

  describe("a failed sign-in's words, which a screen reader hears as they come (real template)", () => {
    const host = () => fixture.nativeElement as HTMLElement;

    /** Presses Sign in with Google, lets the sign-in reject with `code`, and renders what follows. */
    async function pressAndFail(code: string): Promise<void> {
      mockAuthService.signInWithGoogle.and.returnValue(Promise.reject({ code }));
      (host().querySelector('button.google-btn') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('says a network failure in an alert, its glyph left out of the words', async () => {
      await pressAndFail('auth/network-request-failed');

      const error = host().querySelector('.error-message');
      expect(error).withContext('the error shown').not.toBeNull();
      if (!error) return;
      expect(error.getAttribute('role')).withContext("the error's role, which a screen reader says at once").toBe('alert');
      expect(error.querySelector('mat-icon')?.getAttribute('aria-hidden')).withContext("the error's glyph").toBe('true');
      expect(shownRuns(error)).withContext('the words the alert holds').toEqual(['Network error. Please check your connection.']);
    });

    it('says each failure again, the alert leaving while the next sign-in runs', async () => {
      await pressAndFail('auth/network-request-failed');
      const first = host().querySelector('.error-message');
      expect(first?.getAttribute('role')).withContext('the first failure').toBe('alert');

      await pressAndFail('auth/unknown-error');
      const second = host().querySelector('.error-message');
      expect(second?.getAttribute('role')).withContext('the second failure').toBe('alert');
      expect(second).withContext('a new alert, which a screen reader says as it comes, not the first one rewritten').not.toBe(first);
      expect(second ? shownRuns(second) : []).withContext('the words the second alert holds').toEqual(['Failed to sign in. Please try again.']);
    });

    it('says the same failure again in a new alert when the next press fails before the card is drawn again, as a pop-up block does', async () => {
      mockAuthService.signInWithGoogle.and.callFake(() => Promise.reject({ code: 'auth/popup-blocked' }));
      const pressAndFailUndrawn = async () => {
        (host().querySelector('button.google-btn') as HTMLButtonElement).click();
        await fixture.whenStable();
        fixture.detectChanges();
      };

      await pressAndFailUndrawn();
      const first = host().querySelector('.error-message');
      const words = first ? shownRuns(first) : [];
      expect(first?.getAttribute('role')).withContext('the first block').toBe('alert');
      expect(words.length).withContext('the words the first alert holds').toBe(1);

      await pressAndFailUndrawn();
      const second = host().querySelector('.error-message');
      expect(second?.getAttribute('role')).withContext('the second block').toBe('alert');
      expect(second)
        .withContext('a new alert for the same words, which a screen reader says as it comes; the first one kept, its words unchanged, says nothing')
        .not.toBe(first);
      expect(second ? shownRuns(second) : []).withContext('the words the second alert holds, the same as the first').toEqual(words);
    });

    it("draws the alert anew for the same failure with no warning from Angular that a list tracked by identity was drawn again whole", async () => {
      const warn = quietConsole('warn', ['NG0956']);
      mockAuthService.signInWithGoogle.and.callFake(() => Promise.reject({ code: 'auth/popup-blocked' }));
      const pressAndFailUndrawn = async () => {
        (host().querySelector('button.google-btn') as HTMLButtonElement).click();
        await fixture.whenStable();
        fixture.detectChanges();
      };

      await pressAndFailUndrawn();
      const first = host().querySelector('.error-message');
      await pressAndFailUndrawn();
      const second = host().querySelector('.error-message');

      expect(second?.getAttribute('role')).withContext('the second block').toBe('alert');
      expect(second).withContext('a new alert for the same words').not.toBe(first);
      expect(consoleLines(warn, 'NG0956'))
        .withContext("Angular's development warning that tracking by identity drew the whole list again, which a list keyed by a field never raises")
        .toEqual([]);
    });

    /**
     * A sign-in the browser's pop-up blocker stops fails the same way on every try, so the generic
     * "try again" sends the reader round the same block; the words name the blocker and the way past it.
     */
    const POPUP_BLOCKED: readonly (readonly [locale: SupportedLocale, words: string])[] = [
      ['en', 'Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.'],
      ['ja', 'ブラウザがログイン用のウィンドウをブロックしました。このサイトのポップアップを許可してから、もう一度お試しください。'],
      ['tc', '瀏覽器已封鎖登入視窗。請允許此網站的彈出式視窗，然後重試。'],
    ];

    for (const [locale, words] of POPUP_BLOCKED) {
      it(`says the pop-up blocker stopped the sign-in, and to allow pop-ups, in ${locale}`, async () => {
        const translate = catalogTranslator(locale, { strict: true });
        mockTranslationService.t.and.callFake(translate);

        await pressAndFail('auth/popup-blocked');

        const error = host().querySelector('.error-message');
        expect(error?.getAttribute('role')).withContext('the error, an alert').toBe('alert');
        expect(error ? shownRuns(error) : []).withContext(`${locale}: the words the alert holds`).toEqual([words]);
        expect(words).withContext(`${locale}: not the failure that names no reason`).not.toBe(translate('auth.signInFailed'));
      });
    }
  });

  describe('its heading (real template)', () => {
    const host = () => fixture.nativeElement as HTMLElement;
    const title = () => host().querySelector('.mat-mdc-card-title') as HTMLElement | null;

    /** What a reader sees of a title: its type and its spacing, and its colour. */
    function look(el: Element) {
      settleAnimations(el.ownerDocument);
      const style = getComputedStyle(el);
      return {
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
        margin: [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft].join(' '),
        color: style.color,
      };
    }

    it("has exactly one h1, and it is the app's title", async () => {
      const h1s = Array.from(host().querySelectorAll('h1'));

      expect(h1s.length).withContext('the h1s on the page').toBe(1);
      expect(mockTranslationService.t).toHaveBeenCalledWith('app.title', undefined);
      expect(h1s[0]?.textContent?.trim()).toBe(mockTranslationService.t('app.title'));
      expect(h1s[0]).withContext('the h1 is the card title').toBe(title() as HTMLHeadingElement);
      await expectPageHeadingsInOrder(host(), 'the sign-in page');
    });

    /** The look of a mat-card-title twin put in the heading's place, then taken out again. */
    function twinLook(heading: HTMLElement) {
      const twin = document.createElement('mat-card-title');
      for (const attr of Array.from(heading.attributes)) twin.setAttribute(attr.name, attr.value);
      twin.textContent = heading.textContent;
      heading.replaceWith(twin);
      try {
        return look(twin);
      } finally {
        twin.replaceWith(heading);
      }
    }

    it("keeps its title's look, in both themes", () => {
      const heading = title();
      expect(heading).withContext('the card title').toBeTruthy();
      if (!heading) return;

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const drawn = look(heading);
          expect({ ...drawn, color: undefined })
            .withContext(`${theme}: the title's type and spacing in Karma's sheet order, the global sheet last`)
            .toEqual({ fontSize: '24px', fontWeight: '700', lineHeight: '32px', margin: '16px 0px 0px 0px', color: undefined });
          expectToken(heading, '--text-primary', `${theme}: the title's colour`);
          expect(drawn).withContext(`${theme}: the same title drawn as a mat-card-title`).toEqual(twinLook(heading));
        });
      }
    });

    it("draws its title in the app's sheet order as in Karma's, in both themes", () => {
      const heading = title();
      expect(heading).withContext('the card title').toBeTruthy();
      if (!heading) return;

      withAppCascade(() => {
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => {
            const drawn = look(heading);
            expect({ ...drawn, color: undefined })
              .withContext(`${theme}: the title's type and spacing in the app's sheet order, the global sheet first`)
              .toEqual({ fontSize: '24px', fontWeight: '700', lineHeight: '32px', margin: '16px 0px 0px 0px', color: undefined });
            expectToken(heading, '--text-primary', `${theme}: the title's colour`);
            expect(drawn).withContext(`${theme}: the same title drawn as a mat-card-title`).toEqual(twinLook(heading));
          });
        }
      });
    });

    it('draws the logo above its title', () => {
      const logo = host().querySelector('.icon-wrapper') as HTMLElement | null;
      const heading = title();
      expect(logo).withContext('the logo').toBeTruthy();
      expect(heading).withContext('the card title').toBeTruthy();
      if (!logo || !heading) return;

      const expectLogoFirst = (order: string) => {
        const logoBox = logo.getBoundingClientRect();
        const titleBox = heading.getBoundingClientRect();
        const boxes = `logo ${logoBox.top}–${logoBox.bottom}, title ${titleBox.top}–${titleBox.bottom}`;
        expect(logoBox.bottom).withContext(`${order}: the logo's foot at or above the title's top (${boxes})`).toBeLessThanOrEqual(titleBox.top);
        expect(titleBox.top - logoBox.bottom)
          .withContext(`${order}: the space from the logo to the title, its 16px top margin, to a hundredth of a pixel, since the card's entrance slide can move both edges by a fraction that the page's float boxes round apart where a power of two lies between them (${boxes})`)
          .toBeCloseTo(16, 2);
      };
      expectLogoFirst("Karma's sheet order");
      withAppCascade(() => expectLogoFirst("the app's sheet order"));
    });

    it("sets its title in the size and weight of every page's title, at text sizes 1 and 1.3, in both sheet orders", () => {
      const heading = title();
      expect(heading).withContext('the card title').toBeTruthy();
      if (!heading) return;

      const hostElement = document.createElement('div');
      document.body.appendChild(hostElement);
      const pageHeader = createComponent(PageHeaderComponent, {
        environmentInjector: TestBed.inject(EnvironmentInjector),
        hostElement,
      });
      pageHeader.setInput('titleKey', 'app.title');
      pageHeader.changeDetectorRef.detectChanges();
      const pageTitle = hostElement.querySelector('.page-title') as HTMLElement;
      const type = (el: Element) => ({ fontSize: getComputedStyle(el).fontSize, fontWeight: getComputedStyle(el).fontWeight });
      const root = document.documentElement;
      const scaleBefore = root.style.getPropertyValue('--app-font-scale');
      try {
        root.style.removeProperty('--app-font-scale');
        const pageAtOne = parseFloat(type(pageTitle).fontSize);
        for (const scale of ['1', '1.3']) {
          root.style.setProperty('--app-font-scale', scale);
          expect(parseFloat(type(pageTitle).fontSize))
            .withContext(`text size ${scale}: the page header's h1 grows with the text size`)
            .toBeCloseTo(pageAtOne * Number(scale), 1);
          expect(type(heading))
            .withContext(`text size ${scale}, Karma's sheet order: the sign-in title beside the page header's h1`)
            .toEqual(type(pageTitle));
          withAppCascade(() =>
            expect(type(heading))
              .withContext(`text size ${scale}, the app's sheet order: the sign-in title beside the page header's h1`)
              .toEqual(type(pageTitle))
          );
        }
      } finally {
        if (scaleBefore) root.style.setProperty('--app-font-scale', scaleBefore);
        else root.style.removeProperty('--app-font-scale');
        pageHeader.destroy();
        hostElement.remove();
      }
    });
  });

  describe('its subtitle and content (real template)', () => {
    it('draws its subtitle and content alike in both sheet orders', () => {
      const host = fixture.nativeElement as HTMLElement;
      const card = host.querySelector('.login-card') as HTMLElement | null;
      const subtitle = host.querySelector('.mat-mdc-card-subtitle') as HTMLElement | null;
      const content = host.querySelector('.mat-mdc-card-content') as HTMLElement | null;
      expect(card).withContext('the card').toBeTruthy();
      expect(subtitle).withContext('the subtitle').toBeTruthy();
      expect(content).withContext('the content').toBeTruthy();
      if (!card || !subtitle || !content) return;

      const margin = (style: CSSStyleDeclaration) =>
        [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft].join(' ');
      const padding = (style: CSSStyleDeclaration) =>
        [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].join(' ');
      const box = (el: Element) => {
        const edge = card.getBoundingClientRect();
        const { left, top, width, height } = el.getBoundingClientRect();
        return { left: left - edge.left, top: top - edge.top, width, height };
      };
      const drawn = () => ({
        subtitleMargin: margin(getComputedStyle(subtitle)),
        contentDisplay: getComputedStyle(content).display,
        contentPadding: padding(getComputedStyle(content)),
        boxes: [card, subtitle, content, ...Array.from(content.children)].map(box),
      });

      const inKarmasOrder = drawn();
      const inTheAppsOrder: ReturnType<typeof drawn>[] = [];
      withAppCascade(() => inTheAppsOrder.push(drawn()));
      const [app] = inTheAppsOrder;
      expect(app).withContext("the page read in the app's sheet order").toBeDefined();
      if (!app) return;

      expect({ subtitleMargin: app.subtitleMargin, contentDisplay: app.contentDisplay, contentPadding: app.contentPadding })
        .withContext("the app's sheet order, the global sheet first: the subtitle's margin and the content's display and padding as the app shows them")
        .toEqual({ subtitleMargin: '0px 0px 0px 0px', contentDisplay: 'block', contentPadding: '0px 16px 0px 16px' });
      expect(inKarmasOrder)
        .withContext("Karma's sheet order, the global sheet last, beside the app's: the same margin, display and padding, and each box, read from the card's corner so its entrance slide is left out, where it was")
        .toEqual(app);
    });
  });

  describe("its notice, which names no document the app does not show (real template)", () => {
    const NAMED_DOCUMENTS = ['Terms of Service', 'Privacy Policy', '利用規約', 'プライバシーポリシー', '服務條款', '私隱政策'];

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`reads the ${locale} catalog's sign-in notice and names no document`, () => {
        mockTranslationService.t.and.callFake(catalogTranslator(locale));
        fixture = TestBed.createComponent(LoginComponent);
        fixture.detectChanges();

        const footer = (fixture.nativeElement as HTMLElement).querySelector('mat-card-footer');
        const notice = (CATALOGS[locale].auth as Record<string, string>)['signInNotice'];
        expect(notice).withContext(`${locale}'s auth.signInNotice`).toBeTruthy();
        expect(footer?.textContent?.trim()).withContext(`the footer in ${locale}`).toBe(notice);
        for (const document of NAMED_DOCUMENTS) {
          expect(footer?.textContent).withContext(`the footer in ${locale} names ${document}`).not.toContain(document);
        }
      });
    }

    it('keeps no auth.termsNotice in any catalog', () => {
      for (const locale of ['en', 'ja', 'tc'] as const) {
        expect(Object.keys(CATALOGS[locale].auth)).withContext(`${locale}'s auth keys`).not.toContain('termsNotice');
      }
    });

    it('has exactly one control, the Google sign-in button', () => {
      const controls = (fixture.nativeElement as HTMLElement).querySelectorAll('button, a[href], input, select, textarea, [tabindex]');
      expect(controls.length).withContext('the controls on the sign-in page').toBe(1);
      expect(controls[0]?.classList.contains('google-btn')).withContext('the one control').toBe(true);
    });
  });

  describe('its axe pass (real template)', () => {
    /** Room for the case's six axe passes (three states in two schemes) on a loaded runner, where jasmine's five seconds ran out. */
    const SIX_AXE_PASSES_TIMEOUT_MS = 30000;
    const REST_WORDS = '.google-btn .btn-content span';

    it("passes axe's wcag2a and wcag2aa rules in both schemes", async () => {
      const host = fixture.nativeElement as HTMLElement;
      const states: readonly (readonly [state: string, drawn: string, wordsAt: string, enter: () => void, leave: () => void])[] = [
        ['at rest', '.google-btn .btn-content', REST_WORDS, () => undefined, () => undefined],
        [
          'with its error shown',
          '.error-message',
          REST_WORDS,
          () => component.error.set(mockTranslationService.t('auth.signInFailed')),
          () => component.error.set(null),
        ],
        [
          'while signing in',
          '.google-btn mat-spinner',
          '.google-btn mat-spinner + span',
          () => component.isLoading.set(true),
          () => component.isLoading.set(false),
        ],
      ];

      for (const [state, drawn, wordsAt, enter, leave] of states) {
        enter();
        fixture.detectChanges();
        try {
          expect(host.querySelector(drawn)).withContext(`the sign-in page ${state} draws ${drawn}`).not.toBeNull();
          const words = host.querySelector(wordsAt);
          const disabled = host.querySelector<HTMLButtonElement>('.google-btn')?.disabled;
          expect(disabled).withContext(`the sign-in button disabled, ${state}: axe scores no contrast on a disabled button`).toBe(component.isLoading());
          expect(words).withContext(`the sign-in button's words, ${state}`).not.toBeNull();
          for (const scheme of AUDIT_SCHEMES) {
            await withTheme(scheme, async () => {
              const results = await runAxe(host);
              expect(results.passes.map(rule => rule.id))
                .withContext(`the rules axe scored on the sign-in page ${state} in the ${scheme} scheme hold the sign-in button's name`)
                .toContain('button-name');
              expect(summarizeViolations(results))
                .withContext(`axe-core (wcag2a, wcag2aa) violations on the sign-in page ${state} in the ${scheme} scheme; the card's words are left incomplete over the gradient (bgGradient) and held per stop under 'colours'`)
                .toEqual([]);
              if (words && !disabled) {
                await expectContrastScored(words, `the sign-in button's words, on its own opaque fill, ${state} in the ${scheme} scheme`);
              }
            });
          }
        } finally {
          leave();
          fixture.detectChanges();
        }
      }
    }, SIX_AXE_PASSES_TIMEOUT_MS);
  });

  describe('its edge (real template)', () => {
    const GLASS_EDGE = { 'light-theme': 'rgba(255, 255, 255, 0.3)', 'dark-theme': 'rgba(255, 255, 255, 0.1)' } as const;

    it("shows one edge under high contrast, its own border in the border's colour at 3:1 on the card's fill, and the glass edge outside it", () => {
      const card = (fixture.nativeElement as HTMLElement).querySelector('.login-card') as HTMLElement;
      withAppCascade(() => {
        for (const { name, classes } of PALETTES) {
          inPalette(classes, () => {
            settleAnimations(document);
            const border = getComputedStyle(card);
            const edge = getComputedStyle(card, '::after').borderTopColor;
            expect(border.borderTopWidth).withContext(`${name}: the border's width`).toBe('1px');
            expect(border.borderTopStyle).withContext(`${name}: the border's style`).toBe('solid');
            if (classes.includes('high-contrast')) {
              expect(edge).withContext(`${name}: the card's ::after edge, off`).toBe('rgba(0, 0, 0, 0)');
              expect(border.borderTopColor)
                .withContext(`${name}: the border in --border-primary`)
                .toBe(tokenValue('--border-primary', 'border-top-color'));
              expect(ratio(channels(border.borderTopColor).rgb, channels(tokenValue('--surface-card', 'background-color')).rgb))
                .withContext(`${name}: the border against the card's fill`)
                .toBeGreaterThanOrEqual(3);
            } else {
              const theme = classes.includes('dark-theme') ? 'dark-theme' : 'light-theme';
              expect(border.borderTopColor).withContext(`${name}: the glass edge it was`).toBe(GLASS_EDGE[theme]);
            }
          });
        }
      });
    });
  });

  describe('colours', () => {
    /**
     * The glass card is translucent over the page's gradient, which the
     * painted-contrast walk cannot read. So the gradient's own stops, read
     * from the computed style, are laid under the card one at a time as a
     * flat fill: the text has to read wherever the gradient shows through.
     */
    function gradientStops(container: HTMLElement): string[] {
      return getComputedStyle(container).backgroundImage.match(/rgba?\([^)]*\)/g) ?? [];
    }

    function expectReadableOverEveryStop(selector: string, theme: 'light' | 'dark'): void {
      const host = fixture.nativeElement as HTMLElement;
      const container = host.querySelector('.login-container') as HTMLElement;
      const text = host.querySelector(selector) as HTMLElement;
      const stops = gradientStops(container);
      expect(stops.length).withContext(`${theme} gradient stops behind the card`).toBeGreaterThanOrEqual(2);
      for (const stop of stops) {
        container.style.backgroundColor = stop;
        try {
          expect(ratio(paintedColor(text), paintedBackground(text)))
            .withContext(`${theme} ${selector} over the glass card on ${stop}`)
            .toBeGreaterThanOrEqual(4.5);
        } finally {
          container.style.backgroundColor = '';
        }
      }
    }

    it('paints the subtitle at AA or better over the glass card, through its own fade, in both themes', () => {
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => expectReadableOverEveryStop('mat-card-subtitle', theme));
      }
    });

    it('paints the title, the sign-in line and the sign-in notice at AA or better over the glass card, in both themes', () => {
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          for (const selector of ['.mat-mdc-card-title', 'mat-card-content > p', 'mat-card-footer']) {
            expectReadableOverEveryStop(selector, theme);
          }
        });
      }
    });
  });
});

describe('LoginComponent, the link to the introduction', () => {
  function build(hosted: boolean, locale: SupportedLocale): HTMLElement {
    const translation = {
      t: (key: string) => key,
      currentLocale: signal<SupportedLocale>(locale),
    };
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        { provide: AuthService, useValue: { signInWithGoogle: () => Promise.resolve() } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
        { provide: TranslationService, useValue: translation },
        { provide: INTRODUCTION_SERVED, useValue: hosted },
        provideNoMotion(),
      ],
    });
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const link = (card: HTMLElement) => card.querySelector<HTMLAnchorElement>('a.introduction');

  it('links to the English page for an English reader', () => {
    const anchor = link(build(true, 'en'));
    expect(anchor?.getAttribute('href')).toBe('/welcome/');
    expect(anchor?.textContent?.trim()).toBe('auth.whatIsThis');
  });

  it('links to the Japanese page for a Japanese reader', () => {
    expect(link(build(true, 'ja'))?.getAttribute('href')).toBe('/welcome/ja/');
  });

  it('links to the Traditional Chinese page for a Chinese reader', () => {
    expect(link(build(true, 'tc'))?.getAttribute('href')).toBe('/welcome/zh-hant/');
  });

  it('is a link the browser follows itself, outside the router', () => {
    const anchor = link(build(true, 'en'));
    expect(anchor?.hasAttribute('routerLink')).toBeFalse();
    expect(anchor?.getAttribute('target')).toBeNull();
  });

  it('is at least 48 pixels tall', () => {
    const card = build(true, 'en');
    document.body.appendChild(card);
    try {
      expect(link(card)!.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    } finally {
      card.remove();
    }
  });

  it('is left out where no introduction is served', () => {
    const card = build(false, 'en');
    expect(link(card)).toBeNull();
    expect(card.querySelector('.google-btn')).not.toBeNull();
  });
});

describe('LoginComponent, a first sign-in', () => {
  function build(created: boolean): { component: LoginComponent; trackSignUp: jasmine.Spy; asked: jasmine.Spy } {
    const trackSignUp = jasmine.createSpy('trackSignUp');
    const asked = jasmine.createSpy('takeCreatedProfile').and.returnValue(created);
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            signInWithGoogle: () => Promise.resolve({ id: 'user-9' }),
            takeCreatedProfile: asked,
          },
        },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        { provide: AnalyticsService, useValue: { trackSignUp } },
        provideNoMotion(),
      ],
    });
    const component = TestBed.createComponent(LoginComponent).componentInstance;
    return { component, trackSignUp, asked };
  }

  it('reports a sign-up when the sign-in made the account its profile', async () => {
    const { component, trackSignUp, asked } = build(true);
    await component.signInWithGoogle();

    expect(asked).toHaveBeenCalledOnceWith('user-9');
    expect(trackSignUp).toHaveBeenCalledTimes(1);
  });

  it('reports nothing when the account already had a profile', async () => {
    const { component, trackSignUp } = build(false);
    await component.signInWithGoogle();

    expect(trackSignUp).not.toHaveBeenCalled();
  });

  it('reports nothing when the sign-in fails', async () => {
    const { component, trackSignUp, asked } = build(true);
    TestBed.inject(AuthService).signInWithGoogle = () => Promise.reject({ code: 'auth/popup-blocked' });
    await component.signInWithGoogle();

    expect(asked).not.toHaveBeenCalled();
    expect(trackSignUp).not.toHaveBeenCalled();
  });
});
