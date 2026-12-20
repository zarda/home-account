import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SidebarComponent } from './sidebar.component';
import { TranslationService } from '../../../core/services/translation.service';
import {
  expectPainted,
  provideNoMotion,
  styleRules,
  withTheme,
} from '../../../core/services/testing';

/** Somewhere for the test router to land; the nav is what is under test. */
@Component({ standalone: true, template: '' })
class StubPage {}

describe('SidebarComponent', () => {
  let component: SidebarComponent;
  let fixture: ComponentFixture<SidebarComponent>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;

  beforeEach(async () => {
    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => `t:${key}`);

    await TestBed.configureTestingModule({
      imports: [SidebarComponent],
      providers: [
        provideRouter([
          { path: 'dashboard', component: StubPage },
          { path: 'dashboard/detail', component: StubPage },
          { path: 'budgets', component: StubPage },
          { path: 'reports', component: StubPage },
          { path: 'data', component: StubPage },
          { path: 'transactions', component: StubPage },
          { path: 'import/file', component: StubPage },
        ]),
        { provide: TranslationService, useValue: mockTranslationService },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('builds translated nav items for every route', () => {
    const items = component.navItems();
    expect(items.length).toBe(9);
    expect(items.map((i) => i.route)).toContain('/dashboard');
    expect(items[0].label).toBe('t:nav.dashboard');
    expect(mockTranslationService.t).toHaveBeenCalledWith('nav.dashboard');
  });

  it('labels the budgets item from the shared list, under the standardized key', () => {
    const items = component.navItems();
    const budgets = items.find((i) => i.route === '/budgets');
    expect(budgets?.labelKey).toBe('nav.budgets');
    expect(budgets?.label).toBe('t:nav.budgets');
    expect(mockTranslationService.t).toHaveBeenCalledWith('nav.budgets');
  });

  it('is the only nav that reaches the data hub', () => {
    expect(component.navItems().map((i) => i.route)).toContain('/data');
  });

  it('names its landmark, apart from the bottom nav', () => {
    const nav = fixture.nativeElement.querySelector('nav') as HTMLElement;
    expect(nav.getAttribute('aria-label')).toBe('t:nav.landmarkMain');
    expect(mockTranslationService.t).toHaveBeenCalledWith('nav.landmarkMain');
  });

  describe('the current route', () => {
    async function goTo(url: string): Promise<void> {
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.detectChanges();
    }

    /** Routes rather than label text: the row's text carries the icon
     *  ligature too, and the route is what the mark is actually about. */
    function marked(): string[] {
      return Array.from(
        fixture.nativeElement.querySelectorAll('a.nav-item[aria-current="page"]'),
        (el) => (el as HTMLAnchorElement).getAttribute('href') ?? '',
      );
    }

    it('marks the current link, and only it', async () => {
      await goTo('/budgets');
      expect(marked()).toEqual(['/budgets']);

      await goTo('/data');
      expect(marked()).toEqual(['/data']);
    });

    it('marks nothing on a route no link owns', async () => {
      await goTo('/dashboard/detail');
      expect(marked()).toEqual([]);
    });

    it('emits the attribute as page rather than true', async () => {
      await goTo('/reports');
      const active = fixture.nativeElement.querySelector('a.nav-item[aria-current]') as HTMLElement;
      expect(active.getAttribute('aria-current')).toBe('page');
    });
  });

  describe('on /import/file, a page no link owns (#605)', () => {
    beforeEach(async () => {
      await TestBed.inject(Router).navigateByUrl('/import/file');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('draws and announces no item as the current page', () => {
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelectorAll('a.nav-item').length).withContext('the links drawn').toBe(9);
      expect(host.querySelectorAll('.mdc-list-item--activated').length).withContext('items Material holds activated').toBe(0);
      expect(host.querySelectorAll('.nav-item.active').length).withContext('items with the active class').toBe(0);
      expect(host.querySelectorAll('[aria-current]').length).withContext('items announced as current').toBe(0);
      expect(component.currentRoute()).toBeNull();
    });
  });

  describe('where the drawer\'s first focus goes (#605)', () => {
    const host = () => fixture.nativeElement as HTMLElement;
    const nav = () => host().querySelector('nav') as HTMLElement;
    const initial = () => Array.from(host().querySelectorAll('[cdkFocusInitial]'), el => el.tagName === 'NAV' ? 'nav' : el.getAttribute('href'));

    /** A sidebar built on `url` and drawn once, as the drawer builds one each time it opens. */
    async function drawnOn(url: string, inDrawer: boolean): Promise<void> {
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.destroy();
      fixture = TestBed.createComponent(SidebarComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('inDrawer', inDrawer);
      fixture.detectChanges();
    }

    it('is the current page\'s link, known on the first draw, with the nav left out of focus', async () => {
      await drawnOn('/transactions', true);

      expect(initial()).toEqual(['/transactions']);
      expect(nav().hasAttribute('tabindex')).withContext('the nav, focusable').toBeFalse();
    });

    it('is Dashboard on the dashboard and no link on a page under it, as its mark is', async () => {
      await drawnOn('/dashboard', true);
      expect(initial()).toEqual(['/dashboard']);

      await drawnOn('/dashboard/detail', true);
      expect(initial()).toEqual(['nav']);
    });

    it('is the link a page stands under', async () => {
      await drawnOn('/budgets?tab=recurring', true);

      expect(initial()).toEqual(['/budgets']);
    });

    it('is the nav itself, focusable by script alone, on a page no link owns', async () => {
      await drawnOn('/import/file', true);

      expect(initial()).toEqual(['nav']);
      expect(nav().getAttribute('tabindex')).toBe('-1');
    });

    it('says nothing while docked: no first focus, and no tabindex on the nav', async () => {
      for (const url of ['/transactions', '/import/file']) {
        await drawnOn(url, false);

        expect(initial()).withContext(url).toEqual([]);
        expect(nav().hasAttribute('tabindex')).withContext(`${url}: the nav, focusable`).toBeFalse();
      }
    });

    it('draws the focus indicator inside the drawer when a keyboard opened it on the nav', async () => {
      await drawnOn('/import/file', true);
      const rules = styleRules().filter(({ rule }) => /^nav\[_ngcontent-[^\]]+\]:focus-visible$/.test(rule.selectorText));

      expect(rules.length).withContext('the sidebar\'s rule for its focused nav').toBeGreaterThan(0);
      expect(new Set(rules.map(({ rule }) => rule.style.outlineOffset))).toEqual(new Set(['-2px']));
      expect(new Set(rules.map(({ rule }) => rule.style.outlineStyle))).withContext('the outline itself, left to the app\'s :focus-visible rule').toEqual(new Set(['']));
    });
  });

  describe('its hover looks (#605)', () => {
    const TOKEN = '--mat-list-list-item-hover-state-layer-opacity';
    const own = () => styleRules().filter(({ rule }) => /\.nav-item\[_ngcontent-/.test(rule.selectorText));

    it('declares the hovered row\'s colour under a hovering pointer alone', () => {
      const hovers = own().filter(({ rule }) => rule.selectorText.includes(':hover'));

      expect(hovers.length).withContext('the sidebar\'s :hover rules').toBeGreaterThan(0);
      expect(new Set(hovers.map(({ media }) => media)))
        .withContext('a finger leaves :hover standing on the row under its last tap, which the opening drawer then draws')
        .toEqual(new Set(['(hover: hover)']));
    });

    it('takes Material\'s hover layer off each row where no pointer hovers', () => {
      const zeroing = own().filter(({ rule }) => rule.style.getPropertyValue(TOKEN) !== '');

      expect(zeroing.length).withContext('the rules that set the hover layer\'s opacity').toBeGreaterThan(0);
      expect(new Set(zeroing.map(({ media }) => media))).toEqual(new Set(['(hover: none)']));
      expect(new Set(zeroing.map(({ rule }) => rule.style.getPropertyValue(TOKEN).trim()))).toEqual(new Set(['0']));
      for (const row of Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a.nav-item'))) {
        expect(zeroing.some(({ rule }) => row.matches(rule.selectorText))).withContext(row.getAttribute('href') ?? '').toBeTrue();
      }
    });

    it('sets the opacity Material\'s own list-item hover layer reads', () => {
      const layers = styleRules().filter(({ rule }) =>
        rule.selectorText.includes('.mdc-list-item:hover::before') && rule.style.getPropertyValue('opacity').includes(TOKEN));

      expect(layers.length)
        .withContext(`Material's rules that paint a hovered list item's layer at ${TOKEN}: with none, the name has changed and the rule above zeroes nothing`)
        .toBeGreaterThan(0);
      expect(new Set(layers.map(({ media }) => media)))
        .withContext('the media query Material stands them under, which is none')
        .toEqual(new Set([null]));
    });
  });

  describe('colours, as painted', () => {
    it("paints the current page's label and icon in --color-primary-text, the label at AA and the icon at 3:1 on its row, in both themes", async () => {
      await TestBed.inject(Router).navigateByUrl('/budgets');
      fixture.detectChanges();
      const row = fixture.nativeElement.querySelector('a.nav-item.active') as HTMLElement | null;
      expect(row).withContext('the current page row').toBeTruthy();

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          expectPainted(row?.querySelector('span[matListItemTitle]') ?? null, '--color-primary-text', `${theme} current page label`);
          expectPainted(row?.querySelector('mat-icon') ?? null, '--color-primary-text', `${theme} current page icon`, 3);
        });
      }
    });
  });

  it('emits when a nav item is clicked', () => {
    const spy = jasmine.createSpy('navItemClicked');
    component.navItemClicked.subscribe(spy);
    component.onNavClick();
    expect(spy).toHaveBeenCalled();
  });
});
