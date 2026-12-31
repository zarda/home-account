import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { TabStripScrollDirective } from '../../shared/directives/tab-strip-scroll.directive';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, firstValueFrom, of, throwError } from 'rxjs';
import { BUDGET_TABS, BudgetsComponent } from './budgets.component';
import { BudgetService } from '../../core/services/budget.service';
import { CategoryService } from '../../core/services/category.service';
import { TranslationService } from '../../core/services/translation.service';
import { NotificationService } from '../../core/services/notification.service';
import { ClientShutDownError } from '../../core/utils/firebase-error.utils';
import { CurrencyService } from '../../core/services/currency.service';
import { AuthService } from '../../core/services/auth.service';
import { provideAppDialogs } from '../../core/config/dialog.config';
import { BudgetFormComponent } from './budget-form/budget-form.component';
import { BudgetOverviewComponent } from './budget-overview/budget-overview.component';
import { Budget } from '../../models';
import {
  catalogTranslationStub,
  catalogTranslator,
  channels,
  closeEveryDialog,
  computedAs,
  createBudget,
  createCategory,
  createTranslationStub,
  echoTranslation,
  headingOutline,
  paintedBackground,
  paintedColor,
  pressKey,
  pressMenuEntry,
  provideNoMotion,
  ratio,
  settleAnimations,
  tokenValue,
  withTheme,
  expectStandsAtShellEdge,
} from '../../core/services/testing';

/** Query params the sibling rendering describe re-points between cases. */
const budgetQueryParams: { value: Record<string, string> } = { value: {} };
/** The route's params as a stream, for a link followed while the page is already open. */
let budgetParamStream: BehaviorSubject<ParamMap>;

describe('BudgetsComponent', () => {
  let budgetService: {
    budgets: ReturnType<typeof signal<Budget[]>>;
    getBudgets: jasmine.Spy;
    deleteBudget: jasmine.Spy;
  };
  let categoryService: {
    categories: ReturnType<typeof signal<ReturnType<typeof createCategory>[]>>;
    loadCategories: jasmine.Spy;
  };
  let dialog: jasmine.SpyObj<MatDialog>;

  /**
   * The query params the route stub's `snapshot` getter hands the page as it is
   * built, read then and not before, so a case can set them after the TestBed
   * is configured.
   */
  let queryParams: Record<string, string>;
  const activatedRouteStub = {
    get snapshot() {
      return { queryParamMap: convertToParamMap(queryParams) };
    },
    get queryParamMap() {
      return of(convertToParamMap({}));
    }
  };

  function build() {
    return TestBed.createComponent(BudgetsComponent);
  }

  beforeEach(async () => {
    queryParams = {};
    budgetService = {
      budgets: signal<Budget[]>([createBudget()]),
      getBudgets: jasmine.createSpy('getBudgets').and.returnValue(of([])),
      deleteBudget: jasmine.createSpy('deleteBudget').and.resolveTo(undefined),
    };
    categoryService = {
      categories: signal<ReturnType<typeof createCategory>[]>([]),
      loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
    };
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);

    await TestBed.configureTestingModule({
      imports: [BudgetsComponent],
      providers: [
        { provide: ActivatedRoute, useValue: activatedRouteStub },
        { provide: BudgetService, useValue: budgetService },
        { provide: CategoryService, useValue: categoryService },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: dialog },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info'])
        },
      ],
    })
      .overrideComponent(BudgetsComponent, { set: { imports: [], template: '' } })
      .compileComponents();
  });

  it('should create', () => {
    expect(build().componentInstance).toBeTruthy();
  });

  it('computes the budget count and categories map', () => {
    categoryService.categories.set([createCategory({ id: 'c9' })]);
    const component = build().componentInstance;
    expect(component.budgetCount()).toBe(1);
    expect(component.categoriesMap().get('c9')?.id).toBe('c9');
  });

  it('ngOnInit loads categories when none are present and clears loading', () => {
    const fixture = build();
    fixture.detectChanges();
    expect(categoryService.loadCategories).toHaveBeenCalled();
    expect(budgetService.getBudgets).toHaveBeenCalled();
    expect(fixture.componentInstance.isLoading()).toBeFalse();
  });

  it('ngOnInit skips loading categories when already present', () => {
    categoryService.categories.set([createCategory()]);
    const fixture = build();
    fixture.detectChanges();
    expect(categoryService.loadCategories).not.toHaveBeenCalled();
  });

  it('clears the loading flag when budget loading errors', () => {
    budgetService.getBudgets.and.returnValue(throwError(() => new Error('boom')));
    const fixture = build();
    fixture.detectChanges();
    expect(fixture.componentInstance.isLoading()).toBeFalse();
  });

  it('openAddDialog opens the budget form in add mode', () => {
    build().componentInstance.openAddDialog();
    expect(dialog.open).toHaveBeenCalledWith(BudgetFormComponent, jasmine.objectContaining({
      data: { mode: 'add' },
    }));
  });

  it('openEditDialog opens the budget form in edit mode', () => {
    const budget = createBudget();
    build().componentInstance.openEditDialog(budget);
    expect(dialog.open).toHaveBeenCalledWith(BudgetFormComponent, jasmine.objectContaining({
      data: { mode: 'edit', budget },
    }));
  });

  it('confirmDelete deletes when confirmed', () => {
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    const budget = createBudget({ id: 'b7' });
    build().componentInstance.confirmDelete(budget);
    expect(budgetService.deleteBudget).toHaveBeenCalledWith('b7');
  });

  it('confirmDelete does nothing when cancelled', () => {
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
    build().componentInstance.confirmDelete(createBudget());
    expect(budgetService.deleteBudget).not.toHaveBeenCalled();
  });

  it('confirmDelete reports a failed delete instead of swallowing it', fakeAsync(() => {
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    budgetService.deleteBudget.and.rejectWith(new Error('fail'));
    spyOn(console, 'error');

    build().componentInstance.confirmDelete(createBudget());
    tick();

    const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
    expect(notifications.error.calls.allArgs()).toEqual([['budget.deleteFailed']]);
    expect(console.error).toHaveBeenCalled();
  }));

  describe('saying what was deleted', () => {
    const notifications = () => TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
    const WORDS = {
      en: 'Budget Coffee deleted',
      ja: '予算「Coffee」を削除しました。',
      tc: '已刪除預算「Coffee」。',
    } as const;

    it("a confirmed delete raises one success with the budget's own name, and only once the delete has landed", fakeAsync(() => {
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(echoTranslation);
      let land!: () => void;
      budgetService.deleteBudget.and.returnValue(new Promise<void>(resolve => (land = resolve)));
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

      build().componentInstance.confirmDelete(createBudget({ id: 'b7', name: 'Coffee' }));
      tick();
      expect(notifications().success).withContext('while the delete is out').not.toHaveBeenCalled();

      land();
      tick();

      expect(notifications().success).toHaveBeenCalledOnceWith(echoTranslation('budget.deleted', { name: 'Coffee' }));
      expect(notifications().error).not.toHaveBeenCalled();
    }));

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`reads the notice from the catalog, in ${locale}`, fakeAsync(() => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

        build().componentInstance.confirmDelete(createBudget({ id: 'b7', name: 'Coffee' }));
        tick();

        expect(notifications().success.calls.allArgs()).toEqual([[WORDS[locale]]]);
      }));
    }

    it('a delete that fails raises the error and no success', fakeAsync(() => {
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      budgetService.deleteBudget.and.rejectWith(new Error('fail'));
      spyOn(console, 'error');

      build().componentInstance.confirmDelete(createBudget());
      tick();

      expect(notifications().error).toHaveBeenCalledOnceWith('budget.deleteFailed');
      expect(notifications().success).not.toHaveBeenCalled();
    }));

    it('a delete a shut-down client refuses says to reload (#675)', fakeAsync(() => {
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      budgetService.deleteBudget.and.rejectWith(new ClientShutDownError());
      spyOn(console, 'error');

      build().componentInstance.confirmDelete(createBudget());
      tick();

      expect(notifications().error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications().success).not.toHaveBeenCalled();
    }));

    for (const [locale, words] of [
      ['en', "Couldn't delete budget Coffee."],
      ['ja', '予算「Coffee」を削除できませんでした。'],
      ['tc', '無法刪除預算「Coffee」。'],
    ] as const) {
      it(`names the budget whose delete failed from the catalog, in ${locale}`, fakeAsync(() => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        budgetService.deleteBudget.and.rejectWith(new Error('fail'));
        spyOn(console, 'error');

        build().componentInstance.confirmDelete(createBudget({ id: 'b7', name: 'Coffee' }));
        tick();

        expect(notifications().error.calls.allArgs()).toEqual([[words]]);
      }));
    }

    it('a declined confirm raises nothing', fakeAsync(() => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

      build().componentInstance.confirmDelete(createBudget());
      tick();

      expect(notifications().success).not.toHaveBeenCalled();
      expect(notifications().error).not.toHaveBeenCalled();
    }));
  });

  it('ngOnDestroy cleans up', () => {
    const fixture = build();
    fixture.detectChanges();
    expect(() => fixture.destroy()).not.toThrow();
  });

  describe('?tab=', () => {
    it('opens the budgets tab by default', () => {
      expect(build().componentInstance.selectedTabIndex).toBe(0);
    });

    it('opens the tab the data hub links at', () => {
      queryParams = { tab: 'recurring' };

      expect(build().componentInstance.selectedTabIndex).toBe(BUDGET_TABS.indexOf('recurring'));
    });

    it('opens the first tab for a name it does not have', () => {
      queryParams = { tab: 'nonsense' };

      expect(build().componentInstance.selectedTabIndex).toBe(0);
    });
  });
});

describe('BudgetsComponent, through its own template, its three feature children left unrendered', () => {
  let fixture: ComponentFixture<BudgetsComponent>;
  let component: BudgetsComponent;
  let budgets: ReturnType<typeof signal<Budget[]>>;
  let dialogSpy: jasmine.SpyObj<MatDialog>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const tabHeaders = () => Array.from(el().querySelectorAll('.mdc-tab')) as HTMLElement[];

  function render(): void {
    fixture = TestBed.createComponent(BudgetsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    budgetQueryParams.value = {};
    budgetParamStream = new BehaviorSubject<ParamMap>(convertToParamMap({}));
    budgets = signal<Budget[]>([createBudget()]);
    dialogSpy = jasmine.createSpyObj('MatDialog', ['open']);
    dialogSpy.open.and.returnValue({ afterClosed: () => of(undefined) } as never);

    await TestBed.configureTestingModule({
      imports: [BudgetsComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            get snapshot() { return { queryParamMap: convertToParamMap(budgetQueryParams.value) }; },
            get queryParamMap() { return budgetParamStream; },
          },
        },
        {
          provide: BudgetService,
          useValue: {
            budgets,
            getBudgets: jasmine.createSpy('getBudgets').and.returnValue(of([])),
            deleteBudget: jasmine.createSpy('deleteBudget').and.resolveTo(undefined),
          },
        },
        {
          provide: CategoryService,
          useValue: {
            categories: signal([createCategory({ id: 'c9' })]),
            loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
          },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: MatDialog, useValue: dialogSpy },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(BudgetsComponent, {
        set: {
          imports: [
            PageHeaderComponent,
            CommonModule,
            MatButtonModule,
            MatIconModule,
            MatTabsModule,
            TabStripScrollDirective,
            LoadingSpinnerComponent,
            EmptyStateComponent,
            TranslatePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
  });

  it('stands at the shell\'s left edge, pads nothing inline and caps its width at none', () => {
    render();
    expectStandsAtShellEdge(fixture, '.budgets-page', 'none');
  });

  describe('a ?tab= link followed while the page is open', () => {
    const activeTab = () => tabHeaders().findIndex(header => header.classList.contains('mdc-tab--active'));
    let navigate: jasmine.Spy;

    async function follow(tab: string): Promise<void> {
      budgetParamStream.next(convertToParamMap({ tab }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** The strip reports the tab it moved to a turn after the click. */
    async function choose(index: number): Promise<void> {
      tabHeaders()[index].click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    beforeEach(() => {
      navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    });

    it('switches to the tab it names, from a tab the reader had chosen', async () => {
      render();
      await choose(2);
      expect(activeTab()).withContext('precondition: on Goals').toBe(2);

      await follow('budgets');

      expect(activeTab()).toBe(0);
    });

    it('switches even when the link arrives before the strip has reported the reader\'s own choice', () => {
      render();
      tabHeaders()[2].click();
      fixture.detectChanges();
      expect(activeTab()).withContext('precondition: the strip is on Goals').toBe(2);
      expect(component.selectedTabIndex).withContext('precondition: the page has not heard yet').toBe(0);

      budgetParamStream.next(convertToParamMap({ tab: 'budgets' }));
      fixture.detectChanges();

      expect(activeTab()).toBe(0);
    });

    it('switches again for the same link, since each one is taken off the URL once it is read', async () => {
      render();
      await follow('recurring');
      expect(activeTab()).toBe(1);
      expect(navigate).toHaveBeenCalledOnceWith([], jasmine.objectContaining({
        queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true,
      }));

      await choose(2);
      budgetParamStream.next(convertToParamMap({}));
      await follow('recurring');

      expect(activeTab()).toBe(1);
    });

    it('leaves the reader on their tab when the parameters change without naming one', async () => {
      render();
      await choose(2);

      budgetParamStream.next(convertToParamMap({ other: 'x' }));
      fixture.detectChanges();

      expect(activeTab()).toBe(2);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('opens on the tab a link names and takes it off the URL there too', () => {
      budgetQueryParams.value = { tab: 'goals' };
      budgetParamStream.next(convertToParamMap({ tab: 'goals' }));

      render();

      expect(activeTab()).toBe(2);
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('a tab link that arrives while focus is on a tab moves focus to the tab it opens, so Enter and the arrows start from there', async () => {
      render();
      await choose(2);
      tabHeaders()[2].focus();
      expect(document.activeElement).withContext('precondition: focus on the Goals tab').toBe(tabHeaders()[2]);

      await follow('recurring');

      expect(activeTab()).withContext('the tab the link opened').toBe(1);
      expect(document.activeElement).withContext('focus after the link').toBe(tabHeaders()[1]);
      expect(tabHeaders()[1].getAttribute('tabindex')).withContext("the strip's tab stop").toBe('0');

      async function press(key: () => void): Promise<void> {
        key();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      }

      await press(() => pressKey(document.activeElement!, 'Enter', { legacyKeyCode: true }));
      expect(activeTab()).withContext('Enter on the focused tab leaves it chosen').toBe(1);

      await press(() => document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', keyCode: 37, bubbles: true, cancelable: true })));
      expect(document.activeElement).withContext('focus after ArrowLeft from the focused tab').toBe(tabHeaders()[0]);

      await press(() => pressKey(document.activeElement!, 'Enter', { legacyKeyCode: true }));
      expect(activeTab()).withContext('the tab Enter chose, the one before the focused tab').toBe(0);
    });

    it('a tab link moves no focus that was outside the strip', async () => {
      render();
      await choose(2);
      const heading = el().querySelector('h1.page-title') as HTMLElement;
      heading.focus();
      expect(document.activeElement).withContext('precondition: focus on the heading, outside the strip').toBe(heading);

      await follow('recurring');

      expect(activeTab()).withContext('the tab the link opened').toBe(1);
      expect(document.activeElement).withContext('focus after the link').toBe(heading);
    });

    describe('with focus inside the body of the tab the link leaves', () => {
      const addBudget = () =>
        Array.from(el().querySelectorAll<HTMLElement>('.tab-header button'))
          .find(button => button.textContent?.includes('budget.addBudget')) as HTMLElement;

      async function settle(): Promise<void> {
        fixture.detectChanges();
        await fixture.whenStable();
        TestBed.tick();
        fixture.detectChanges();
      }

      it('hands focus to the tab the link opens, never to the page', async () => {
        render();
        addBudget().focus();
        expect(document.activeElement).withContext("precondition: focus on the Budgets tab's Add Budget").toBe(addBudget());

        await follow('goals');
        await settle();

        expect(activeTab()).withContext('the tab the link opened').toBe(2);
        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement).withContext('focus after the link').toBe(tabHeaders()[2]);
      });

      it('moves no focus that rested on the page before the link', async () => {
        render();
        (document.activeElement as HTMLElement | null)?.blur();
        expect(document.activeElement).withContext('precondition: focus on the page').toBe(document.body);

        await follow('goals');
        await settle();

        expect(activeTab()).withContext('the tab the link opened').toBe(2);
        expect(document.activeElement).withContext('focus after the link').toBe(document.body);
      });

      it('moves nothing when the link names the tab already shown', async () => {
        render();
        addBudget().focus();

        await follow('budgets');
        await settle();

        expect(activeTab()).toBe(0);
        expect(document.activeElement).withContext('focus after the link').toBe(addBudget());
      });
    });
  });

  it('offers all three tabs, labelled and in order', () => {
    render();

    expect(tabHeaders().length).toBe(BUDGET_TABS.length);
    expect(tabHeaders().map(h => h.textContent?.trim())).toEqual([
      'savingsbudget.budgets1',
      'repeatbudget.recurring',
      'flagbudget.goals',
    ]);
  });

  it('badges the budgets tab with its count, and drops the badge at zero', () => {
    render();
    expect(text('.tab-badge')).toBe('1');

    budgets.set([]);
    fixture.detectChanges();

    expect(el().querySelector('.tab-badge')).toBeNull();
  });

  it('paints the budgets tab badge in --color-primary-text on an opaque primary tint of the page, a visible pill at 4.5:1 or better with no edge, in both themes', () => {
    render();
    const badge = el().querySelector<HTMLElement>('.tab-badge')!;

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        settleAnimations(document);
        const painted = getComputedStyle(badge);
        expect(painted.color).withContext(`${theme} count`).toBe(tokenValue('--color-primary-text'));
        expect(painted.backgroundColor)
          .withContext(`${theme} tint`)
          .toBe(computedAs('color-mix(in srgb, var(--color-primary) 16%, var(--surface-background))', 'background-color'));
        expect(channels(painted.backgroundColor).alpha).withContext(`${theme} tint is opaque`).toBe(1);
        expect(ratio(paintedBackground(badge), paintedBackground(badge.parentElement!)))
          .withContext(`${theme} pill against the strip behind it`)
          .toBeGreaterThanOrEqual(1.2);
        expect(ratio(paintedColor(badge), paintedBackground(badge)))
          .withContext(`${theme} count on its tint`)
          .toBeGreaterThanOrEqual(4.5);
        expect(painted.borderWidth).withContext(`${theme} edge`).toBe('0px');
      });
    }
  });

  it('shows the spinner while the first read is open', () => {
    render();
    component.isLoading.set(true);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')).not.toBeNull();
    expect(el().querySelector('app-empty-state')).toBeNull();
    expect(el().querySelector('.budget-grid')).toBeNull();
  });

  it('offers a first budget from the empty state rather than a bare page', () => {
    render();
    component.isLoading.set(false);
    budgets.set([]);
    fixture.detectChanges();

    const empty = el().querySelector('app-empty-state') as HTMLElement;
    expect(empty.textContent).toContain('budget.noBudgets');
    expect(empty.textContent).toContain('budget.addBudget');

    (empty.querySelector('button') as HTMLButtonElement).click();

    expect(dialogSpy.open).toHaveBeenCalled();
  });

  it("heads the empty state one level under the page's own heading", () => {
    render();
    component.isLoading.set(false);
    budgets.set([]);
    fixture.detectChanges();

    const outline = headingOutline(el());
    expect(outline).toEqual(['h1 budget.title', 'h2 budget.noBudgets']);
  });

  it('names the add one way: the header button and the empty state both say Add Budget', () => {
    render();
    component.isLoading.set(false);
    budgets.set([]);
    fixture.detectChanges();

    const header = el().querySelector<HTMLElement>('.tab-header button');
    const action = el().querySelector<HTMLElement>('app-empty-state button');
    const words = (button: HTMLElement | null) => button?.textContent?.replace('add', '').trim();

    expect(words(header)).withContext('the header button').toBe('budget.addBudget');
    expect(words(action)).withContext("the empty state's button").toBe('budget.addBudget');
  });

  it('names what is loading on the spinner while the first read is open', () => {
    render();
    component.isLoading.set(true);
    fixture.detectChanges();

    const spinner = el().querySelector('app-loading-spinner mat-spinner');
    expect(spinner?.getAttribute('aria-label')).withContext("the spinner's name").toBe('budget.loading');
    expect(el().querySelector('app-loading-spinner')?.textContent?.trim())
      .withContext('the words under the spinner')
      .toBe('budget.loading');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`heads the page with the word the nav gives it in ${locale}`, () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
      render();

      expect(text('h1')).toBe(catalogTranslator(locale, { strict: true })('nav.budgets'));
    });
  }

  it('shows the budget grid once there is a budget', () => {
    render();
    component.isLoading.set(false);
    fixture.detectChanges();

    expect(el().querySelector('.budget-grid')).not.toBeNull();
    expect(el().querySelector('app-empty-state')).toBeNull();
    expect(text('.tab-description')).toBe('budget.budgetsDescription');
  });

  it('opens the add dialog from the header button', () => {
    render();
    component.isLoading.set(false);
    fixture.detectChanges();

    (el().querySelector('.tab-header button') as HTMLButtonElement).click();

    expect(dialogSpy.open).toHaveBeenCalledWith(BudgetFormComponent, jasmine.anything());
  });

  it('opens on the tab the query parameter names', () => {
    budgetQueryParams.value = { tab: BUDGET_TABS[2] };
    render();

    expect(component.selectedTabIndex).toBe(2);
  });

  it('carries the accessibility tab-animation duration into the strip', () => {
    render();

    const group = el().querySelector('mat-tab-group') as HTMLElement;
    expect(group.style.getPropertyValue('--mat-tab-header-animation-duration').trim())
      .toBe(component.tabAnimationDuration());
  });
});

describe("BudgetsComponent, focus after a budget's Delete, confirmed in the app's own confirm, takes its card and the menu button focus went back to off the page (real template)", () => {
  let fixture: ComponentFixture<BudgetsComponent>;
  let budgets: ReturnType<typeof signal<Budget[]>>;
  let deleteBudget: jasmine.Spy;

  const books = createBudget({ id: 'books', name: 'Books' });
  const coffee = createBudget({ id: 'coffee', name: 'Coffee' });
  const travel = createBudget({ id: 'travel', name: 'Travel' });

  const el = () => fixture.nativeElement as HTMLElement;

  /** The page with these budgets listed, its overview and cards drawn. */
  function render(list: Budget[]): void {
    budgets.set(list);
    fixture = TestBed.createComponent(BudgetsComponent);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** The menu button of the card that names `name`. */
  function menuButtonOf(name: string): HTMLElement {
    const card = Array.from(el().querySelectorAll<HTMLElement>('app-budget-progress-card'))
      .find(each => each.querySelector('.budget-name')?.textContent?.trim() === name);
    expect(card).withContext(`the card of ${name}`).toBeDefined();
    return card!.querySelector<HTMLElement>('.menu-btn')!;
  }

  /**
   * Chooses Delete from the menu of the card that names `name` and presses
   * the confirm's Delete. The confirm gives focus back to that card's menu
   * button, past the closed menu, while the card is still listed.
   */
  async function confirmDeleteOf(name: string, id: string): Promise<void> {
    const trigger = menuButtonOf(name);
    const ref = await pressMenuEntry(fixture, trigger, '.menu-item-destructive');
    const closed = firstValueFrom(ref.afterClosed());
    document.getElementById(ref.id)!.querySelectorAll<HTMLElement>('mat-dialog-actions button')[1].click();
    TestBed.tick();
    expect(await closed).withContext('the delete, confirmed').toBeTrue();
    fixture.detectChanges();
    TestBed.tick();

    expect(deleteBudget).toHaveBeenCalledOnceWith(id);
    expect(document.activeElement)
      .withContext("focus, back on the card's menu button while its card is listed")
      .toBe(trigger);
  }

  /** The budgets' listener answers with those left, as Firestore's does at once for a delete made here. */
  function answer(left: Budget[]): void {
    budgets.set(left);
    fixture.detectChanges();
    TestBed.tick();
  }

  beforeEach(async () => {
    budgets = signal<Budget[]>([]);
    deleteBudget = jasmine.createSpy('deleteBudget').and.resolveTo(undefined);

    await TestBed.configureTestingModule({
      imports: [BudgetsComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}) },
            queryParamMap: of(convertToParamMap({})),
          },
        },
        {
          provide: BudgetService,
          useValue: { budgets, getBudgets: jasmine.createSpy('getBudgets').and.returnValue(of([])), deleteBudget },
        },
        {
          provide: CategoryService,
          useValue: {
            categories: signal([createCategory({ id: 'food' })]),
            loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
          },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: CurrencyService, useValue: { formatCurrency: (amount: number, code: string) => `${code} ${amount}` } },
        { provide: AuthService, useValue: { currentUser: () => ({ preferences: { baseCurrency: 'USD' } }) } },
        provideAppDialogs(),
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(BudgetsComponent, {
        set: {
          imports: [
            PageHeaderComponent,
            CommonModule,
            MatButtonModule,
            MatIconModule,
            MatTabsModule,
            TabStripScrollDirective,
            BudgetOverviewComponent,
            LoadingSpinnerComponent,
            EmptyStateComponent,
            TranslatePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
  });

  afterEach(closeEveryDialog);

  it('hands focus to the menu button of the card now in its place', async () => {
    render([books, coffee, travel]);

    await confirmDeleteOf('Coffee', 'coffee');
    answer([books, travel]);

    expect(document.activeElement).withContext("the menu button of Travel's card").toBe(menuButtonOf('Travel'));
  });

  it('says which budget went, and still hands focus on', async () => {
    render([books, coffee, travel]);

    await confirmDeleteOf('Coffee', 'coffee');
    answer([books, travel]);

    const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
    expect(notifications.success).toHaveBeenCalledOnceWith(echoTranslation('budget.deleted', { name: 'Coffee' }));
    expect(document.activeElement).withContext("the menu button of Travel's card").toBe(menuButtonOf('Travel'));
  });

  it('hands focus to the menu button of the card before it when the last card goes', async () => {
    render([books, coffee, travel]);

    await confirmDeleteOf('Travel', 'travel');
    answer([books, coffee]);

    expect(document.activeElement).withContext("the menu button of Coffee's card").toBe(menuButtonOf('Coffee'));
  });

  it("hands focus to the empty state's Add Budget when the only card goes", async () => {
    render([coffee]);

    await confirmDeleteOf('Coffee', 'coffee');
    answer([]);

    const create = el().querySelector<HTMLElement>('app-empty-state button');
    expect(create?.textContent).withContext("the empty state's button").toContain('budget.addBudget');
    expect(document.activeElement).withContext("the empty state's Add Budget").toBe(create);
  });

  it('leaves focus the reader has moved on before the card goes where they put it', async () => {
    render([books, coffee, travel]);

    await confirmDeleteOf('Coffee', 'coffee');
    const add = el().querySelector<HTMLElement>('.tab-header button')!;
    add.focus();
    answer([books, travel]);

    expect(document.activeElement).withContext('Add Budget, where the reader put focus').toBe(add);
  });
  describe('a first budget added from the empty state', () => {
    let closed: Subject<unknown>;
    let standIn: HTMLButtonElement | null;

    function openFormFromEmptyState(): void {
      closed = new Subject<unknown>();
      spyOn(TestBed.inject(MatDialog), 'open').and.returnValue({ afterClosed: () => closed } as never);
      const create = el().querySelector<HTMLElement>('app-empty-state button')!;
      create.focus();
      create.click();
      fixture.detectChanges();
      TestBed.tick();
    }

    function holdFocusInTheForm(): void {
      standIn = document.createElement('button');
      document.body.appendChild(standIn);
      standIn.focus();
    }

    function closeTheForm(): void {
      standIn?.remove();
      standIn = null;
      closed.next(undefined);
      closed.complete();
      fixture.detectChanges();
      TestBed.tick();
    }

    afterEach(() => standIn?.remove());

    it("hands focus to the new budget's menu button once the budget has arrived after the form closed", () => {
      render([]);
      openFormFromEmptyState();
      holdFocusInTheForm();
      closeTheForm();
      expect(document.activeElement).withContext('nothing yet to land on').toBe(document.body);

      answer([books]);

      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(menuButtonOf('Books'));
    });

    it('waits for the form to close when the budget arrives while it is still open', () => {
      render([]);
      openFormFromEmptyState();
      holdFocusInTheForm();
      const insideForm = document.activeElement;

      answer([books]);
      expect(document.activeElement).withContext('focus in the open form').toBe(insideForm);

      closeTheForm();

      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(menuButtonOf('Books'));
    });

    it('moves nothing when the budgets were already there on a first load', () => {
      render([books]);
      const before = document.activeElement;

      answer([books, coffee]);

      expect(document.activeElement).toBe(before);
    });

    it('leaves focus the reader has put elsewhere where it is', () => {
      render([]);
      openFormFromEmptyState();
      closeTheForm();
      const add = el().querySelector<HTMLElement>('.tab-header button')!;
      add.focus();

      answer([books]);

      expect(document.activeElement).toBe(add);
    });
  });
});
