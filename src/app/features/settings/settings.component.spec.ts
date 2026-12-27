import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { Component, Provider, signal } from '@angular/core';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, ParamMap, Router, RouterLink, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';

import { SettingsComponent } from './settings.component';
import { SecurityActivityComponent } from './security-activity/security-activity.component';
import { AccessibilityService } from '../../core/services/accessibility.service';
import { AuthService } from '../../core/services/auth.service';
import { DateFormatService } from '../../core/services/date-format.service';
import { LocaleFormatService } from '../../core/services/locale-format.service';
import { PageArrivalService } from '../../core/services/page-arrival.service';
import { SecurityLogService } from '../../core/services/security-log.service';
import { PendingDeleteService } from '../../core/services/pending-delete.service';
import { ThemeService } from '../../core/services/theme.service';
import { TranslationService } from '../../core/services/translation.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import {
  AUDIT_SCHEMES,
  accessibleName,
  atExtraLarge,
  catalogTranslationStub,
  catalogTranslator,
  expectGlyphSquare,
  expectIconHeld,
  expectOneRule,
  paintedBackground,
  paintedColor,
  provideNoMotion,
  provideNoPendingDelete,
  ratio,
  rulesUnder,
  runAxe,
  summarizeViolations,
  underRule,
  withInlineStyle,
  withScheme,
  withTheme,
  expectStandsAtShellEdge,
} from '../../core/services/testing';

describe('SettingsComponent', () => {
  let component: SettingsComponent;
  let fixture: ComponentFixture<SettingsComponent>;
  let mockAuthService: { currentUser: ReturnType<typeof signal>; signOut: jasmine.Spy };
  let pendingDelete: { flushBeforeSignOut: jasmine.Spy };
  let mockDialog: jasmine.SpyObj<MatDialog>;

  const mockUser = {
    displayName: 'Test User',
    email: 'test@example.com',
    photoURL: 'https://example.com/photo.jpg'
  };

  const mockTranslationService = { t: (key: string) => key };

  beforeEach(async () => {
    mockAuthService = {
      currentUser: signal(mockUser),
      signOut: jasmine.createSpy('signOut').and.resolveTo(undefined)
    };
    pendingDelete = { flushBeforeSignOut: jasmine.createSpy('flushBeforeSignOut').and.resolveTo(undefined) };
    mockDialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        { provide: AuthService, useValue: mockAuthService },
        { provide: PendingDeleteService, useValue: pendingDelete },
        { provide: MatDialog, useValue: mockDialog },
        { provide: TranslationService, useValue: mockTranslationService },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(SettingsComponent, {
        set: {
          imports: [],
          template: '<div></div>'
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(SettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('user info', () => {
    it('should display user name', () => {
      expect(component.userName()).toBe('Test User');
    });

    it('should display user email', () => {
      expect(component.userEmail()).toBe('test@example.com');
    });

    it('should display user photo', () => {
      expect(component.userPhoto()).toBe('https://example.com/photo.jpg');
    });
  });

  describe('signOut', () => {
    it('should open a confirm dialog', () => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

      component.signOut();

      expect(mockDialog.open).toHaveBeenCalled();
    });

    it('should sign out when confirmed', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.signOut();
      tick();

      expect(mockAuthService.signOut).toHaveBeenCalled();
    }));

    it('signs out only once a waiting transaction delete is made real and has settled', fakeAsync(() => {
      let settled!: () => void;
      pendingDelete.flushBeforeSignOut.and.returnValue(new Promise<void>(resolve => (settled = resolve)));
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.signOut();
      tick();
      expect(pendingDelete.flushBeforeSignOut).toHaveBeenCalledTimes(1);
      expect(mockAuthService.signOut).withContext('while the delete settles').not.toHaveBeenCalled();

      settled();
      tick();
      expect(mockAuthService.signOut).toHaveBeenCalledTimes(1);
    }));

    it('goes to the sign-in page once a confirmed sign-out has resolved, as the header menu does', fakeAsync(() => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      let signedOut!: () => void;
      mockAuthService.signOut.and.returnValue(new Promise<void>(resolve => (signedOut = resolve)));
      mockDialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      component.signOut();
      tick();
      expect(mockAuthService.signOut).toHaveBeenCalledTimes(1);
      expect(navigate).withContext('while the sign-out is still out').not.toHaveBeenCalled();

      signedOut();
      tick();
      expect(navigate).toHaveBeenCalledOnceWith(['/login']);
    }));

    it('makes no waiting delete real when the sign-out is cancelled', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

      component.signOut();
      tick();

      expect(pendingDelete.flushBeforeSignOut).not.toHaveBeenCalled();
      expect(mockAuthService.signOut).not.toHaveBeenCalled();
    }));
  });

  describe('fallback values', () => {
    beforeEach(async () => {
      const mockAuthServiceNoUser = {
        currentUser: signal(null),
        signOut: jasmine.createSpy('signOut').and.resolveTo(undefined)
      };

      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SettingsComponent],
        providers: [
          provideRouter([]),
          { provide: AuthService, useValue: mockAuthServiceNoUser },
          provideNoPendingDelete(),
          { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
          { provide: TranslationService, useValue: mockTranslationService },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(SettingsComponent, {
          set: {
            imports: [],
            template: '<div></div>'
          }
        })
        .compileComponents();

      fixture = TestBed.createComponent(SettingsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should name an account with no displayName by the catalog\'s word, not a string of its own', () => {
      expect(component.userName()).toBe('common.unnamedAccount');
    });

    it('should fallback to empty string when no email', () => {
      expect(component.userEmail()).toBe('');
    });

    it('should fallback to empty string when no photoURL', () => {
      expect(component.userPhoto()).toBe('');
    });
  });

  /**
   * The page on its real template, with only the child feature components
   * left unresolved, rendering `translation`'s words. Not yet rendered: the
   * caller runs the first `detectChanges()`.
   */
  async function createWithRealTemplate(
    translation: object = mockTranslationService,
    providers: Provider[] = []
  ): Promise<ComponentFixture<SettingsComponent>> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: mockAuthService },
        { provide: PendingDeleteService, useValue: pendingDelete },
        { provide: MatDialog, useValue: mockDialog },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
        ...providers
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(SettingsComponent, {
        set: {
          imports: [
            CommonModule,
            MatButtonModule,
            MatExpansionModule,
            MatIconModule,
            PageHeaderComponent,
            RouterLink,
            TranslatePipe
          ],
          schemas: [NO_ERRORS_SCHEMA]
        }
      })
      .compileComponents();

    return TestBed.createComponent(SettingsComponent);
  }

  describe('sections', () => {
    beforeEach(async () => {
      fixture = await createWithRealTemplate();
      fixture.detectChanges();
    });

    it('stands at the shell\'s left edge, pads nothing inline and caps its width at 800px', () => {
      expectStandsAtShellEdge(fixture, '.settings-container', '800px');
    });

    const panelTitles = (): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll('mat-panel-title')).map(el =>
        (el as HTMLElement).textContent?.trim() ?? ''
      );

    const linkCard = (route: string): HTMLElement | undefined =>
      fixture.debugElement
        .queryAll(By.directive(RouterLink))
        .find(el => el.injector.get(RouterLink).href === route)?.nativeElement;

    it('no longer hosts data management itself', () => {
      expect(fixture.nativeElement.querySelector('app-data-management')).toBeNull();
      expect(panelTitles().some(title => title.includes('data.title'))).toBe(false);
    });

    const cards = [
      { route: '/ai', title: 'settings.aiSettings', description: 'settings.aiSettingsDescription' },
      { route: '/data', title: 'data.title', description: 'data.subtitle' },
      { route: '/household', title: 'household.title', description: 'household.cardDescription' },
    ] as const;

    for (const { route, title, description } of cards) {
      it(`links to ${route} with an anchor, which Enter follows and a reader hears as a link`, () => {
        const card = linkCard(route);

        expect(card).withContext(`a link card routing to ${route}`).toBeTruthy();
        expect(card?.tagName).withContext('the element Enter follows').toBe('A');
        expect(card?.getAttribute('href')).toBe(route);
        expect(card?.classList).toContain('settings-link-card');
        expect(card?.textContent).toContain(title);
        expect(card?.textContent).toContain(description);
      });
    }

    it('leaves no card a focus stop with no role, as a div with routerLink was', () => {
      const cardsOnPage = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.settings-link-card')
      );

      expect(cardsOnPage.length).withContext('the three link cards').toBe(3);
      expect(cardsOnPage.map(card => card.tagName)).toEqual(['A', 'A', 'A']);
    });

    it('keeps preferences, the dashboard and categories in the accordion', () => {
      expect(panelTitles().some(title => title.includes('settings.preferences'))).toBe(true);
      expect(panelTitles().some(title => title.includes('settings.dashboard'))).toBe(true);
      expect(panelTitles().some(title => title.includes('settings.categories'))).toBe(true);
    });

    it('opens preferences by default', () => {
      const component = fixture.componentInstance;

      expect(component.preferencesExpanded()).toBe(true);
      expect(component.categoriesExpanded()).toBe(false);
    });
  });

  describe("a panel's body under the phone rule", () => {
    it('pads 12px a side and keeps its 20px bottom', async () => {
      fixture = await createWithRealTemplate();
      fixture.detectChanges();
      const accordion = (fixture.nativeElement as HTMLElement).querySelector('.settings-accordion') as HTMLElement;
      const scope = accordion.getAttributeNames().find(name => name.startsWith('_ngcontent-'));
      expect(scope).withContext("the page's own style scope").toBeDefined();
      const rules = rulesUnder(
        'max-width: 599.98px',
        new RegExp(`^\\.settings-accordion\\[${scope}\\] \\.mat-expansion-panel-body$`)
      );
      expectOneRule(rules);
      for (const rule of rules) {
        expect(rule.style.paddingLeft).withContext('padding-left').toBe('12px');
        expect(rule.style.paddingRight).withContext('padding-right').toBe('12px');
        expect(rule.style.paddingBottom).withContext('padding-bottom').toBe('20px');
      }
    });
  });

  describe("a panel's glyph beside its title, as the text size grows (real template)", () => {
    const glyphs = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('mat-panel-title .section-icon'));

    beforeEach(async () => {
      fixture = await createWithRealTemplate();
      fixture.detectChanges();
    });

    it('draws each of the three in a 22px square at the default text size and 1.3 times it at Extra large, inside its title and its header', () => {
      expect(glyphs().map(glyph => glyph.textContent?.trim()))
        .withContext('the glyphs of Preferences, Dashboard and Categories')
        .toEqual(['tune', 'dashboard_customize', 'category']);
      for (const glyph of glyphs()) expectGlyphSquare(glyph, 22, `${glyph.textContent?.trim()}, default text size`);

      atExtraLarge(fixture);

      for (const glyph of glyphs()) {
        const name = `${glyph.textContent?.trim()}, Extra large`;
        expectGlyphSquare(glyph, 28.6, name);
        expectIconHeld(glyph.closest('mat-panel-title') as HTMLElement, glyph, `${name}, in its title`);
        expectIconHeld(glyph.closest('mat-expansion-panel-header') as HTMLElement, glyph, `${name}, in its header`);
      }
    });
  });

  describe('Sign out under the phone rule', () => {
    const PHONE = 'max-width: 480px';

    /** The rules under the 480px query that style the Sign out label. */
    const phoneLabelRules = () => rulesUnder(PHONE, /\.sign-out-label(?![\w-])/);

    const button = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.user-card .sign-out-btn');
    const labels = () => Array.from(button()?.querySelectorAll<HTMLElement>('.sign-out-label') ?? []);
    const label = () => labels()[0] ?? null;

    /** Runs `fn` with the phone rule's declarations on the label. */
    const underPhoneRule = (fn: () => unknown) =>
      underRule(phoneLabelRules()[0], labels(), 'the phone rule for the Sign out label', fn);

    for (const locale of ['en', 'ja', 'tc'] as const) {
      describe(`in ${locale}`, () => {
        const signOutWords = () => catalogTranslator(locale, { strict: true })('auth.signOut');

        beforeEach(async () => {
          fixture = await createWithRealTemplate(catalogTranslationStub(locale));
          fixture.detectChanges();
        });

        it('finds the phone rule for the label, so the cases below read something', () => {
          expectOneRule(phoneLabelRules());
          expect(label()?.textContent).withContext("the label, in the catalog's words").toBe(signOutWords());
        });

        it('names Sign out by its label under it', async () => {
          await underPhoneRule(() => {
            expect(accessibleName(button()!)).toBe(signOutWords());
          });
        });

        it("takes the label out of the button's room under it, leaving the icon", async () => {
          let bare = 0;
          await withInlineStyle(labels(), 'display: none', () => (bare = button()!.getBoundingClientRect().width));
          expect(bare).withContext('the button with no label, px').toBeGreaterThan(0);

          await underPhoneRule(() => {
            expect(button()!.getBoundingClientRect().width)
              .withContext('the button, px, against the same button with no label')
              .toBe(bare);
            expect(label()!.getBoundingClientRect().width).withContext("the label's own box, px").toBeLessThanOrEqual(1);
          });
        });

        it("shows the label at Karma's own width", () => {
          expect(matchMedia(`(${PHONE})`).matches).withContext('the window is wider than the rule').toBeFalse();
          expect(label()!.getBoundingClientRect().width).withContext("the label's box, px").toBeGreaterThan(1);
        });

        for (const scheme of AUDIT_SCHEMES) {
          it(`keeps Sign out named under it, in the ${scheme} scheme`, async () => {
            expect(button()).withContext('the Sign out button').not.toBeNull();

            await underPhoneRule(() =>
              withScheme(TestBed.inject(ThemeService), scheme, async () => {
                fixture.detectChanges();
                expect(summarizeViolations(await runAxe(button()!))).toEqual([]);
              })
            );
          });
        }
      });
    }
  });

  describe('avatar', () => {
    beforeEach(async () => {
      fixture = await createWithRealTemplate();
      fixture.detectChanges();
    });

    const avatarImg = (): HTMLImageElement | null => fixture.nativeElement.querySelector('.user-avatar');
    const avatarPlaceholder = (): Element | null => fixture.nativeElement.querySelector('.user-avatar-placeholder');

    it('falls back to the placeholder when the photo fails to load, and recovers on a new URL', () => {
      expect(avatarImg()).withContext('avatar img before any error').toBeTruthy();
      expect(avatarPlaceholder()).withContext('placeholder before any error').toBeFalsy();

      avatarImg()!.dispatchEvent(new Event('error'));
      fixture.detectChanges();

      expect(avatarImg()).withContext('avatar img after the photo fails').toBeFalsy();
      expect(avatarPlaceholder()).withContext('placeholder after the photo fails').toBeTruthy();

      mockAuthService.currentUser.set({ ...mockUser, photoURL: 'https://example.com/new.jpg' });
      fixture.detectChanges();

      expect(avatarImg()).withContext('avatar img after a new photo URL arrives').toBeTruthy();
      expect(avatarPlaceholder()).withContext('placeholder after a new photo URL arrives').toBeFalsy();
    });

    it('paints the placeholder icon at 4.5:1 or better on its circle, in both themes', () => {
      avatarImg()!.dispatchEvent(new Event('error'));
      fixture.detectChanges();
      const icon = avatarPlaceholder()!.querySelector('mat-icon')!;

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          expect(ratio(paintedColor(icon), paintedBackground(icon)))
            .withContext(`${theme} theme`)
            .toBeGreaterThanOrEqual(4.5);
        });
      }
    });
  });

  describe('the account name on the card', () => {
    const lang = signal('en');
    const say = (key: string) => `${lang()}|${key}`;

    beforeEach(async () => {
      lang.set('en');
      fixture = await createWithRealTemplate({ t: say });
    });

    /** The name the card prints, read untrimmed: edge space in it is what a trimmed name must not have. */
    const cardName = (): string => fixture.nativeElement.querySelector('.user-card .user-name').textContent;

    it('says the word for an account with no name', () => {
      for (const missing of ['', '   ', '　']) {
        mockAuthService.currentUser.set({ ...mockUser, displayName: missing });
        fixture.detectChanges();

        expect(cardName()).withContext(JSON.stringify(missing)).toBe('en|common.unnamedAccount');
      }
    });

    it('says the word when the account carries no display name at all', () => {
      mockAuthService.currentUser.set({ email: mockUser.email, photoURL: mockUser.photoURL });
      fixture.detectChanges();

      expect(cardName()).toBe('en|common.unnamedAccount');
    });

    it('says the name the account gave, trimmed and whole', () => {
      mockAuthService.currentUser.set({ ...mockUser, displayName: '  Ada Lovelace ' });
      fixture.detectChanges();

      expect(cardName()).toBe('Ada Lovelace');
    });

    it('says a stored "User" as the name it is (pin)', () => {
      mockAuthService.currentUser.set({ ...mockUser, displayName: 'User' });
      fixture.detectChanges();

      expect(cardName()).toBe('User');
    });

    it('says the word again in the new language when the language switches (pin)', () => {
      mockAuthService.currentUser.set({ ...mockUser, displayName: '' });
      fixture.detectChanges();
      expect(cardName()).toBe('en|common.unnamedAccount');

      lang.set('ja');
      fixture.detectChanges();

      expect(cardName()).toBe('ja|common.unnamedAccount');
    });
  });

  describe('?panel=', () => {
    const build = async (panel: string | null): Promise<SettingsComponent> => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SettingsComponent],
        providers: [
          { provide: AuthService, useValue: mockAuthService },
          provideNoPendingDelete(),
          { provide: MatDialog, useValue: mockDialog },
          { provide: TranslationService, useValue: mockTranslationService },
          { provide: ActivatedRoute, useValue: routeAt(panel ? { panel } : {}) },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(SettingsComponent, {
          set: { imports: [], template: '<div></div>' }
        })
        .compileComponents();

      return TestBed.createComponent(SettingsComponent).componentInstance;
    };

    it('opens the categories panel when the hub links at it', async () => {
      const component = await build('categories');

      expect(component.categoriesExpanded()).toBe(true);
    });

    it('closes preferences so the requested panel lands near the top', async () => {
      const component = await build('categories');

      expect(component.preferencesExpanded()).toBe(false);
    });

    it('opens the dashboard panel and closes preferences when the dashboard links at it', async () => {
      const component = await build('dashboard');

      expect(component.dashboardExpanded()).toBe(true);
      expect(component.preferencesExpanded()).toBe(false);
      expect(component.categoriesExpanded()).toBe(false);
    });

    it('leaves the dashboard panel closed when the link asks for categories', async () => {
      const component = await build('categories');

      expect(component.dashboardExpanded()).toBe(false);
    });

    it('falls back to the default shape for a panel it does not have', async () => {
      const component = await build('nonsense');

      expect(component.preferencesExpanded()).toBe(true);
      expect(component.categoriesExpanded()).toBe(false);
      expect(component.dashboardExpanded()).toBe(false);
    });
  });

  describe('?section=', () => {
    let claim: jasmine.Spy;
    let scroll: jasmine.Spy;

    /**
     * The page on its real template, with Preferences' body standing in for
     * the profile settings by the one child the section lands in, the real
     * Security activity card. Rendered, with its render hooks run.
     */
    const build = async (params: Record<string, string>): Promise<ComponentFixture<SettingsComponent>> => {
      TestBed.resetTestingModule();
      claim = jasmine.createSpy('claim');
      await TestBed.configureTestingModule({
        imports: [SettingsComponent],
        providers: [
          provideRouter([]),
          { provide: AuthService, useValue: { ...mockAuthService, userId: () => 'user-1' } },
          { provide: PendingDeleteService, useValue: pendingDelete },
          { provide: MatDialog, useValue: mockDialog },
          { provide: TranslationService, useValue: mockTranslationService },
          { provide: SecurityLogService, useValue: { watchRecent: () => of([]) } },
          { provide: DateFormatService, useValue: {} },
          { provide: LocaleFormatService, useValue: {} },
          { provide: AccessibilityService, useValue: { reducedMotion: signal(false) } },
          { provide: PageArrivalService, useValue: { claim } },
          { provide: ActivatedRoute, useValue: routeAt(params) },
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(SettingsComponent, {
          set: {
            imports: [
              CommonModule,
              MatButtonModule,
              MatExpansionModule,
              MatIconModule,
              PageHeaderComponent,
              RouterLink,
              TranslatePipe,
              ProfileSettingsStubComponent
            ],
            schemas: [NO_ERRORS_SCHEMA]
          }
        })
        .compileComponents();

      scroll = spyOn(HTMLElement.prototype, 'scrollIntoView');
      const built = TestBed.createComponent(SettingsComponent);
      document.body.appendChild(built.nativeElement);
      built.detectChanges();
      TestBed.tick();
      return built;
    };

    const heading = (built: ComponentFixture<SettingsComponent>): HTMLElement | null =>
      (built.nativeElement as HTMLElement).querySelector<HTMLElement>('#security-activity-label');

    const preferencesOpen = (built: ComponentFixture<SettingsComponent>): boolean =>
      (built.nativeElement as HTMLElement)
        .querySelector('mat-expansion-panel')!
        .classList.contains('mat-expanded');

    afterEach(() => {
      fixture?.destroy();
      (fixture?.nativeElement as HTMLElement | undefined)?.remove();
    });

    it('lands on the Security activity heading, scrolled to the top of the view and holding focus', async () => {
      fixture = await build({ section: 'security-activity' });
      const target = heading(fixture);

      expect(target).withContext('the heading renders inside Preferences').not.toBeNull();
      expect(document.activeElement).toBe(target);
      expect(scroll.calls.mostRecent()?.object as HTMLElement | null | undefined).toBe(target);
      expect(scroll.calls.mostRecent()?.args).toEqual([{ block: 'start', behavior: 'smooth' }]);
    });

    it('claims the arrival so the page heading does not take focus back', async () => {
      fixture = await build({ section: 'security-activity' });

      expect(claim).toHaveBeenCalledTimes(1);
    });

    it('opens Preferences even when the link also asks for the categories panel', async () => {
      fixture = await build({ panel: 'categories', section: 'security-activity' });

      expect(fixture.componentInstance.preferencesExpanded()).toBe(true);
      expect(preferencesOpen(fixture)).toBe(true);
      expect(document.activeElement).toBe(heading(fixture));
    });

    it('opens the default shape, claims nothing and lands nowhere for a section it does not have', async () => {
      fixture = await build({ section: 'nonsense' });

      expect(fixture.componentInstance.preferencesExpanded()).toBe(true);
      expect(fixture.componentInstance.categoriesExpanded()).toBe(false);
      expect(fixture.componentInstance.dashboardExpanded()).toBe(false);
      expect(claim).not.toHaveBeenCalled();
      expect(scroll).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(heading(fixture));
    });
  });

  describe('?panel= changing under the open page (real template)', () => {
    let route: ReturnType<typeof routeAt>;

    const open = async (params: Record<string, string> = {}): Promise<void> => {
      route = routeAt(params);
      fixture = await createWithRealTemplate(mockTranslationService, [{ provide: ActivatedRoute, useValue: route }]);
      document.body.appendChild(fixture.nativeElement);
      settle();
    };

    const settle = (): void => {
      fixture.detectChanges();
      TestBed.tick();
    };

    const go = (params: Record<string, string>): void => {
      route.queryParamMap.next(convertToParamMap(params));
      settle();
    };

    /** Preferences, Dashboard and Categories, in the order the page draws them. */
    const panels = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('mat-expansion-panel'));
    const header = (index: number) => panels()[index].querySelector<HTMLElement>('mat-expansion-panel-header')!;
    const openPanels = () => panels().map(panel => panel.classList.contains('mat-expanded'));

    /** A control standing in one panel's body, holding focus. */
    const focusInside = (index: number): HTMLButtonElement => {
      const control = document.createElement('button');
      panels()[index].querySelector('.mat-expansion-panel-body')!.appendChild(control);
      control.focus();
      expect(document.activeElement).withContext('the control takes focus').toBe(control);
      return control;
    };

    afterEach(() => {
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
    });

    for (const { panel, after } of [
      { panel: 'dashboard', after: [false, true, false] },
      { panel: 'categories', after: [false, false, true] }
    ]) {
      it(`opens ${panel} and closes Preferences when the address changes to it`, async () => {
        await open();
        expect(openPanels()).withContext('on arrival').toEqual([true, false, false]);

        go({ panel });

        expect(openPanels()).toEqual(after);
      });
    }

    it('leaves the other listed panel as the reader has it', async () => {
      await open({ panel: 'dashboard' });

      go({ panel: 'categories' });

      expect(openPanels()).toEqual([false, true, true]);
    });

    it('keeps Preferences open while the address also names Security activity, as arrival does', async () => {
      await open();

      go({ panel: 'categories', section: 'security-activity' });

      expect(openPanels()).toEqual([true, false, true]);
    });

    it('closes Preferences once the address names a panel and no longer the section it arrived with', async () => {
      await open({ section: 'security-activity' });

      go({ panel: 'categories' });

      expect(openPanels()).toEqual([false, false, true]);
    });

    const unheard: { name: string; params: Record<string, string> }[] = [
      { name: 'an absent panel', params: {} },
      { name: 'a panel it does not have', params: { panel: 'nonsense' } }
    ];
    for (const { name, params } of unheard) {
      it(`changes nothing for ${name}`, async () => {
        await open({ panel: 'categories' });

        go(params);

        expect(openPanels()).toEqual([false, false, true]);
      });
    }

    it('keeps a panel closed by hand closed until the address changes to it again', async () => {
      await open({ panel: 'categories' });

      header(2).click();
      settle();
      expect(fixture.componentInstance.categoriesExpanded()).withContext('the page reads it closed').toBeFalse();
      expect(openPanels()).withContext('closed by hand').toEqual([false, false, false]);

      go({});
      expect(openPanels()).withContext('the parameter gone').toEqual([false, false, false]);

      go({ panel: 'categories' });
      expect(openPanels()).withContext('named again').toEqual([false, false, true]);
    });

    it('keeps Dashboard closed by hand closed until the address names it again', async () => {
      await open({ panel: 'dashboard' });

      header(1).click();
      settle();
      expect(fixture.componentInstance.dashboardExpanded()).withContext('the page reads it closed').toBeFalse();
      expect(openPanels()).withContext('closed by hand').toEqual([false, false, false]);

      go({});
      expect(openPanels()).withContext('the parameter gone').toEqual([false, false, false]);

      go({ panel: 'dashboard' });
      expect(openPanels()).withContext('named again').toEqual([false, true, false]);
    });

    it('closes a Preferences opened by hand when the address changes to another panel', async () => {
      await open();
      go({ panel: 'categories' });

      header(0).click();
      settle();
      expect(openPanels()).withContext('opened by hand').toEqual([true, false, true]);

      go({ panel: 'dashboard' });

      expect(openPanels()).toEqual([false, true, true]);
    });

    it('hands focus from inside Preferences to the header of the panel it opens', async () => {
      await open();
      focusInside(0);

      go({ panel: 'categories' });

      expect(document.activeElement).toBe(header(2));
    });

    it('leaves focus on Preferences\' own header, which stays on the page', async () => {
      await open();
      header(0).focus();

      go({ panel: 'dashboard' });

      expect(openPanels()).toEqual([false, true, false]);
      expect(document.activeElement).toBe(header(0));
    });

    it('leaves focus on the header of a Preferences that was already closed', async () => {
      await open({ panel: 'categories' });
      header(0).focus();

      go({ panel: 'dashboard' });

      expect(document.activeElement).toBe(header(0));
    });

    it('leaves focus that stands outside Preferences where it is', async () => {
      await open();
      const signOut = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.sign-out-btn')!;
      signOut.focus();

      go({ panel: 'categories' });

      expect(document.activeElement).toBe(signOut);
    });

    it('leaves focus inside Preferences while Security activity holds it open', async () => {
      await open();
      const control = focusInside(0);

      go({ panel: 'categories', section: 'security-activity' });

      expect(document.activeElement).toBe(control);
    });
  });
});

/** The route as the page reads it at `params`: the snapshot it arrived with and the parameter stream. */
function routeAt(params: Record<string, string>) {
  const queryParamMap = new BehaviorSubject<ParamMap>(convertToParamMap(params));
  return { snapshot: { queryParamMap: queryParamMap.value }, queryParamMap };
}

/** Preferences' body cut down to the card a `?section=` link lands in. */
@Component({
  selector: 'app-profile-settings',
  standalone: true,
  imports: [SecurityActivityComponent],
  template: '<app-security-activity />'
})
class ProfileSettingsStubComponent {}
