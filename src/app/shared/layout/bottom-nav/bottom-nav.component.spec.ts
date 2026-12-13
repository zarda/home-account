import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BottomNavComponent } from './bottom-nav.component';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { TranslationService } from '../../../core/services/translation.service';
import { navItemFor } from '../nav-items';
import { atExtraLarge, channels, expectGlyphSquare, provideNoMotion, withTheme } from '../../../core/services/testing';

const LABELS: Record<string, string> = {
  'nav.dashboard': 'Dashboard',
  'nav.dashboardShort': 'Dash',
  'nav.transactions': 'Transactions',
  'nav.add': 'Add',
  'nav.budgets': 'Budgets',
  'nav.reports': 'Reports',
  'nav.landmarkQuick': 'Quick access',
};

/** Somewhere for the test router to land; the nav is what is under test. */
@Component({ standalone: true, template: '' })
class StubPage {}

describe('BottomNavComponent', () => {
  let component: BottomNavComponent;
  let fixture: ComponentFixture<BottomNavComponent>;
  let mockQuickAdd: jasmine.SpyObj<QuickAddService>;

  beforeEach(async () => {
    mockQuickAdd = jasmine.createSpyObj('QuickAddService', [
      'openAddTransaction',
      'openScanReceipt',
      'openImportPhotos',
    ]);
    const mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => LABELS[key] ?? key);

    await TestBed.configureTestingModule({
      imports: [BottomNavComponent],
      providers: [
        provideRouter([
          { path: 'dashboard', component: StubPage },
          { path: 'dashboard/detail', component: StubPage },
          { path: 'transactions', component: StubPage },
          { path: 'transactions/:id', component: StubPage },
          { path: 'budgets', component: StubPage },
          { path: 'reports', component: StubPage },
        ]),
        { provide: QuickAddService, useValue: mockQuickAdd },
        { provide: TranslationService, useValue: mockTranslationService },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BottomNavComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('exposes an Add action among the nav items', () => {
    const addItem = component.navItems().find((i) => i.isAction);
    expect(addItem?.label).toBe('Add');
  });

  it('resolves its real destinations through the shared nav-items list', () => {
    const items = component.navItems();
    for (const route of ['/dashboard', '/transactions', '/budgets', '/reports']) {
      const expected = navItemFor(route);
      const actual = items.find((i) => i.route === route);
      expect(actual?.labelKey).toBe(expected.labelKey);
      expect(actual?.icon).toBe(expected.icon);
    }
  });

  it('keeps its five-slot order: two links, the add action, then two more links', () => {
    const routes = component.navItems().map((i) => i.route);
    expect(routes).toEqual(['/dashboard', '/transactions', '', '/budgets', '/reports']);
  });

  it('renders a visible translated label under every nav icon', () => {
    const labels: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('.nav-label'),
      (el) => (el as HTMLElement).textContent!.trim(),
    );
    expect(labels).toEqual(['Dash', 'Transactions', 'Budgets', 'Reports']);
  });

  it('names the dashboard link by its short word, in its text and its aria-label', () => {
    const link = fixture.nativeElement.querySelector(
      'a.nav-item[href="/dashboard"]',
    ) as HTMLElement;
    expect(link.querySelector('.nav-label')!.textContent!.trim()).toBe('Dash');
    expect(link.getAttribute('aria-label')).toBe('Dash');

    const others = Array.from(
      fixture.nativeElement.querySelectorAll('a.nav-item:not([href="/dashboard"])'),
      (el) => (el as HTMLElement).getAttribute('aria-label'),
    );
    expect(others).toEqual(['Transactions', 'Budgets', 'Reports']);
  });

  it('names its landmark, apart from the sidebar', () => {
    const nav = fixture.nativeElement.querySelector('nav') as HTMLElement;
    expect(nav.getAttribute('aria-label')).toBe('Quick access');
  });

  it('gives every item an aria-label', () => {
    const unlabeled = Array.from(
      fixture.nativeElement.querySelectorAll('a.nav-item, button.action-button'),
    ).filter((el) => !(el as HTMLElement).getAttribute('aria-label'));
    expect(unlabeled).toEqual([]);
  });

  describe('the current route', () => {
    async function goTo(url: string): Promise<void> {
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.detectChanges();
    }

    function marked(): string[] {
      return Array.from(
        fixture.nativeElement.querySelectorAll('a.nav-item[aria-current="page"]'),
        (el) => (el as HTMLElement).getAttribute('aria-label') ?? '',
      );
    }

    it('marks the current link, and only it', async () => {
      await goTo('/budgets');
      expect(marked()).toEqual(['Budgets']);

      await goTo('/reports');
      expect(marked()).toEqual(['Reports']);
    });

    it('marks nothing on a route no link owns', async () => {
      await goTo('/dashboard/detail');
      expect(marked()).toEqual([]);
    });

    it('still marks a parent link on its own child route', async () => {
      await goTo('/transactions/abc');
      expect(marked()).toEqual(['Transactions']);
    });

    it('leaves the centre Add button unmarked', async () => {
      await goTo('/dashboard');
      expect(marked()).toEqual(['Dash']);
      expect(
        fixture.nativeElement.querySelector('button.action-button[aria-current]'),
      ).toBeNull();
    });

    it('keeps the accessible name to the label alone', async () => {
      await goTo('/budgets');
      const active = fixture.nativeElement.querySelector(
        'a.nav-item[aria-current="page"]',
      ) as HTMLElement;
      expect(active.getAttribute('aria-label')).toBe('Budgets');
    });
  });

  it('glows the Add button in the accent it is filled with, in both themes', () => {
    const button = fixture.nativeElement.querySelector('button.action-button') as HTMLElement;
    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        const style = getComputedStyle(button);
        const glow = /^(?:rgba?|color)\([^)]*\)/.exec(style.boxShadow);
        expect(glow).withContext(`${theme} shadow ${style.boxShadow}`).not.toBeNull();
        const shadow = channels(glow![0]);
        const fill = channels(style.backgroundColor);
        expect(shadow.rgb.map(Math.round))
          .withContext(`${theme} glow hue`)
          .toEqual(fill.rgb.map(Math.round));
        expect(shadow.alpha).withContext(`${theme} glow alpha`).toBeCloseTo(0.4, 2);
      });
    }
  });

  it("draws every link's glyph in a 22px square at the default text size and of 28.6px, 1.3 times it, at Extra large", () => {
    const glyphs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.icon-pill mat-icon'));
    expect(glyphs.length).withContext('one glyph a link').toBe(4);
    for (const glyph of glyphs) expectGlyphSquare(glyph, 22, `${glyph.textContent?.trim()}, default text size`);

    atExtraLarge(fixture);

    for (const glyph of glyphs) expectGlyphSquare(glyph, 28.6, `${glyph.textContent?.trim()}, Extra large`);
  });

  it('delegates add-transaction to the quick-add service', () => {
    component.openAddTransaction();
    expect(mockQuickAdd.openAddTransaction).toHaveBeenCalled();
  });

  it('delegates the scan entry to the quick-add service', () => {
    component.openScanReceipt();
    expect(mockQuickAdd.openScanReceipt).toHaveBeenCalled();
  });

  it('delegates the import entry to the quick-add service', () => {
    component.openImportPhotos();
    expect(mockQuickAdd.openImportPhotos).toHaveBeenCalled();
  });

  it('the center action button opens a menu with the three add entries', () => {
    const actionButton = fixture.nativeElement.querySelector('button.action-button') as HTMLElement;
    actionButton.click();
    fixture.detectChanges();

    const items = Array.from(
      document.querySelectorAll('.mat-mdc-menu-panel button[mat-menu-item]'),
      (el) => (el as HTMLElement).textContent!.trim(),
    );
    expect(items.length).toBe(3);
    expect(items[0]).toContain('transactions.addManually');
    expect(items[1]).toContain('ai.scanReceipt');
    expect(items[2]).toContain('import.importPhotos');
  });

  it('the menu entries trigger their actions', () => {
    (fixture.nativeElement.querySelector('button.action-button') as HTMLElement).click();
    fixture.detectChanges();
    const items = document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]');

    items[1].click();
    fixture.detectChanges();
    expect(mockQuickAdd.openScanReceipt).toHaveBeenCalled();

    (fixture.nativeElement.querySelector('button.action-button') as HTMLElement).click();
    fixture.detectChanges();
    const reopened = document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]');
    reopened[2].click();
    fixture.detectChanges();
    expect(mockQuickAdd.openImportPhotos).toHaveBeenCalled();
  });
});
