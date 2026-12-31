import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import { Timestamp } from '@angular/fire/firestore';
import { BehaviorSubject } from 'rxjs';
import { RecentTransactionsComponent } from './recent-transactions.component';
import { TransactionRowComponent } from '../../../shared/components/transaction-row/transaction-row.component';
import { FirestoreService } from '../../../core/services/firestore.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { CategoryHelperService } from '../../../core/services/category-helper.service';
import { TranslationService } from '../../../core/services/translation.service';
import { DashboardLayoutService } from '../dashboard-layout.service';
import { DashboardCardMenuComponent } from '../dashboard-card-menu/dashboard-card-menu.component';
import { Transaction } from '../../../models';
import {
  accessibleName,
  catalogTranslator,
  createUser,
  describeSpinnerWhileOut,
  expectEdgeFirmInHighContrast,
  expectOneRule,
  expectPainted,
  headingOutline,
  holdsShownWords,
  hoverValue,
  iconBox,
  iconSquare,
  paintedBackground,
  paintedColor,
  provideNoMotion,
  ratio,
  rulesUnder,
  styleRules,
  textLines,
  tokenValue,
  underRule,
  withAppCascade,
  withTheme,
} from '../../../core/services/testing';
import { parseDayKey } from '../../../core/utils/transaction-date.utils';

/** The card as the dashboard renders it, with its own menu in the header slot. */
@Component({
  standalone: true,
  imports: [RecentTransactionsComponent, DashboardCardMenuComponent],
  template: `
    <app-recent-transactions>
      <app-dashboard-card-menu card-actions [card]="'recent'" [visible]="['recent']" />
    </app-recent-transactions>
  `,
})
class RecentWithMenuHostComponent {}

describe('RecentTransactionsComponent', () => {
  let component: RecentTransactionsComponent;
  let fixture: ComponentFixture<RecentTransactionsComponent>;
  let categoryHelper: jasmine.SpyObj<CategoryHelperService>;
  let dateFormat: jasmine.SpyObj<DateFormatService>;
  let router: Router;
  let households: BehaviorSubject<Record<string, unknown>[]>;

  beforeEach(async () => {
    households = new BehaviorSubject<Record<string, unknown>[]>([]);
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName',
      'getCategoryIcon',
      'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Food');
    categoryHelper.getCategoryIcon.and.returnValue('restaurant');
    categoryHelper.getCategoryColor.and.returnValue('#fff');
    dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('2026-06-15');
    dateFormat.formatRelativeDate.and.returnValue('today');
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [RecentTransactionsComponent],
      providers: [
        provideRouter([]),
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => households } },
        { provide: DashboardLayoutService, useValue: {} },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RecentTransactionsComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it("marks a shared row with the account's live households, as the transactions list does", () => {
    const joined = Timestamp.fromMillis(1_000);
    households.next([
      { id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined },
      { id: 'h2', name: 'Old flat', role: 'member', since: joined, joinedAt: joined, endedAt: joined },
    ]);
    fixture.componentRef.setInput('transactions', [
      { id: 't1', description: 'Dinner', amount: 5, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now(),
        sharedWith: ['households/h1'] } as Transaction,
      { id: 't2', description: 'Coffee', amount: 3, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now() } as Transaction,
    ]);
    fixture.detectChanges();

    const rows = fixture.debugElement.queryAll(By.directive(TransactionRowComponent));
    expect([...(rows[0].componentInstance as TransactionRowComponent).householdNames()]).toEqual([['h1', 'Home']]);
    expect(rows[0].nativeElement.querySelector('.row-shared')).withContext('the shared row').not.toBeNull();
    expect(rows[1].nativeElement.querySelector('.row-shared')).withContext('a private row').toBeNull();
  });

  it('renders each transaction through the shared row component', () => {
    fixture.componentRef.setInput('transactions', [
      { id: 't1', description: 'Coffee', amount: 5, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now() } as Transaction,
      { id: 't2', description: 'Salary', amount: 100, currency: 'USD', type: 'income', categoryId: 'c1', date: Timestamp.now() } as Transaction,
    ]);
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('app-transaction-row');
    expect(rows.length).toBe(2);
    expect(categoryHelper.getCategoryName).toHaveBeenCalledWith('c1', jasmine.any(Map));
    expect(dateFormat.formatRelativeDate).toHaveBeenCalled();
  });

  it('navigates from a row by its button or by a click anywhere on it', () => {
    const navSpy = spyOn(router, 'navigate');
    fixture.componentRef.setInput('transactions', [
      { id: 't1', description: 'Coffee', amount: 5, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.fromDate(new Date(2026, 5, 15)) } as Transaction,
    ]);
    fixture.detectChanges();

    const row = fixture.nativeElement.querySelector('app-transaction-row') as HTMLElement;
    (row.querySelector('.row-activate') as HTMLElement).click();
    (row.querySelector('.row-date') as HTMLElement).click();

    const opened: Parameters<Router['navigate']> = [['/transactions'], { queryParams: { date: '2026-06-15' } }];
    expect(navSpy.calls.allArgs()).toEqual([opened, opened]);
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`titles an empty card as an account with no transactions yet, not as a search that found none, in ${locale}`, () => {
      const say = catalogTranslator(locale, { strict: true });
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(say);
      const card = TestBed.createComponent(RecentTransactionsComponent);
      card.detectChanges();

      const title = (card.nativeElement as HTMLElement).querySelector('app-empty-state h3')?.textContent?.trim();
      expect(title).toBe(say('transactions.noneYet'));
      expect(title).not.toBe(say('transactions.noTransactions'));
    });
  }

  describe('when its read failed', () => {
    const coffee = { id: 't1', description: 'Coffee', amount: 5, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now() } as Transaction;
    const card = (): HTMLElement => fixture.nativeElement as HTMLElement;

    it('draws neither the failed state nor a Retry unless it is told the read failed', () => {
      expect(card().querySelector('app-load-failed')).toBeNull();
      expect(card().querySelector('app-empty-state')).withContext('the empty state').not.toBeNull();
    });

    it('says so as an alert in place of the empty state, under its heading and beside View All', () => {
      fixture.componentRef.setInput('loadFailed', true);
      fixture.detectChanges();

      expect(card().querySelector('app-load-failed [role="alert"]')?.textContent?.trim()).toBe('dashboard.recentLoadFailed');
      expect(card().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
      expect(headingOutline(card())).toEqual(['h2 dashboard.recentTransactions']);
      expect(card().querySelector('.view-all-link')).withContext('View All').not.toBeNull();
    });

    it('says so in place of rows it was also given', () => {
      fixture.componentRef.setInput('transactions', [coffee]);
      fixture.componentRef.setInput('loadFailed', true);
      fixture.detectChanges();

      expect(card().querySelector('app-load-failed')).not.toBeNull();
      expect(card().querySelector('app-transaction-row')).withContext('a row').toBeNull();
    });

    it('asks for the read again when Retry is pressed, once a press', () => {
      const retried = jasmine.createSpy('retry');
      component.retry.subscribe(retried);
      fixture.componentRef.setInput('loadFailed', true);
      fixture.detectChanges();

      card().querySelector<HTMLElement>('.load-failed-retry')!.click();

      expect(retried).toHaveBeenCalledTimes(1);
    });

    const WORDS = {
      en: "Couldn't load recent transactions",
      ja: '最近の取引を読み込めませんでした',
      tc: '無法載入最近交易',
    } as const;

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names the recent transactions as what could not be loaded in ${locale}`, () => {
        const say = catalogTranslator(locale, { strict: true });
        (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(say);
        const failed = TestBed.createComponent(RecentTransactionsComponent);
        failed.componentRef.setInput('loadFailed', true);
        failed.detectChanges();

        const alert = (failed.nativeElement as HTMLElement).querySelector('app-load-failed [role="alert"]');
        expect(alert?.textContent?.trim()).toBe(WORDS[locale]);
      });
    }
  });

  describe('while its read is out', () => {
    const coffee = { id: 't1', description: 'Coffee', amount: 5, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now() } as Transaction;
    const card = (): HTMLElement => fixture.nativeElement as HTMLElement;

    it('draws no spinner unless it is told the read is out', () => {
      expect(card().querySelector('app-loading-spinner')).toBeNull();
    });

    it('draws a small named spinner, and neither the empty state nor the failed one, while loading', () => {
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();

      const spinner = card().querySelector('app-loading-spinner mat-spinner');
      expect(spinner).withContext('the spinner').not.toBeNull();
      expect(spinner!.getAttribute('aria-label')).withContext("the spinner's name").toBe('dashboard.loadingRecentTransactions');
      expect(spinner!.getBoundingClientRect().width).withContext("the spinner's width").toBe(24);
      expect(card().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
      expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      expect(headingOutline(card())).toEqual(['h2 dashboard.recentTransactions']);
      expect(card().querySelector('.view-all-link')).withContext('View All').not.toBeNull();
    });

    it('draws no list, though it was also given rows', () => {
      fixture.componentRef.setInput('transactions', [coffee]);
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();

      expect(card().querySelector('app-loading-spinner')).withContext('the spinner').not.toBeNull();
      expect(card().querySelector('app-transaction-row')).withContext('a row').toBeNull();
    });

    it('says the read failed, not that it is out, when told both', () => {
      fixture.componentRef.setInput('loadFailed', true);
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();

      expect(card().querySelector('app-load-failed')).withContext('the failed state').not.toBeNull();
      expect(card().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
    });
  });

  describeSpinnerWhileOut({
    waitsFor: 'the recent transactions',
    words: {
      en: 'Loading recent transactions…',
      ja: '最近の取引を読み込み中…',
      tc: '載入最近交易中…',
    },
    host: () => fixture.nativeElement as HTMLElement,
    draw: say => {
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(say);
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();
    },
  });

  it('titles the card one level under the page, and its empty state one under the title', () => {
    const outline = () => headingOutline(fixture.nativeElement);
    expect(outline()).toEqual(['h2 dashboard.recentTransactions', 'h3 transactions.noneYet']);

    fixture.componentRef.setInput('transactions', [
      { id: 't1', description: 'Coffee', amount: 5, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now() } as Transaction,
    ]);
    fixture.detectChanges();
    expect(outline()).toEqual(['h2 dashboard.recentTransactions']);
  });

  it('onAddTransaction navigates to the transactions page in add mode', () => {
    const navSpy = spyOn(router, 'navigate');
    component.onAddTransaction();
    expect(navSpy).toHaveBeenCalledWith(['/transactions'], { queryParams: { action: 'add' } });
  });

  it('onTransactionClick navigates with the local date as a query param', () => {
    const navSpy = spyOn(router, 'navigate');
    const txn = { date: Timestamp.fromDate(new Date(2026, 5, 15)) } as Transaction;
    component.onTransactionClick(txn);
    expect(navSpy).toHaveBeenCalledWith(['/transactions'], { queryParams: { date: '2026-06-15' } });
  });

  it('onTransactionClick handles a plain Date value', () => {
    const navSpy = spyOn(router, 'navigate');
    const txn = { date: new Date(2026, 0, 5) } as unknown as Transaction;
    component.onTransactionClick(txn);
    expect(navSpy).toHaveBeenCalledWith(['/transactions'], { queryParams: { date: '2026-01-05' } });
  });

  describe('the divider between rows', () => {
    it('is the border token: 3:1 on the card in both high-contrast palettes, as it was in light and dark', () => {
      fixture.componentRef.setInput('transactions', [
        { id: 't1', description: 'Dinner', amount: 5, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now() } as Transaction,
        { id: 't2', description: 'Coffee', amount: 3, currency: 'USD', type: 'expense', categoryId: 'c1', date: Timestamp.now() } as Transaction,
      ]);
      fixture.detectChanges();

      const dividers = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.divider');
      expect(dividers.length).withContext('one divider between two rows').toBe(1);
      expectEdgeFirmInHighContrast(dividers[0], 'background-color', 'the divider between the rows');
    });
  });

  describe('colours', () => {
    it('paints the title in the primary text token, at AA or better on the card, in both themes', () => {
      withAppCascade(() => {
        const title = fixture.nativeElement.querySelector('.card-title') as HTMLElement;
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => {
            expectPainted(title, '--text-primary', `${theme} title on the card`);
          });
        }
      });
    });

    it('paints View all in the accent at rest, and a different AA colour hovered, in both themes', () => {
      withAppCascade(() => {
        const link = fixture.nativeElement.querySelector('.view-all-link') as HTMLElement;
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => {
            try {
              expectPainted(link, '--color-accent', `${theme} link at rest`);
              const rest = getComputedStyle(link).color;

              link.style.color = hoverValue(link, '.view-all-link', 'color');
              expect(ratio(paintedColor(link), paintedBackground(link)))
                .withContext(`${theme} link hovered on the card`)
                .toBeGreaterThanOrEqual(4.5);
              expect(getComputedStyle(link).color).withContext(`${theme} hover differs from rest`).not.toBe(rest);
            } finally {
              link.style.removeProperty('color');
            }
          });
        }
      });
    });
  });

  it("draws View All in the dashboard's page-link look: --text-sm at 500, a 40px row, a --text-lg chevron", () => {
    withAppCascade(() => {
      const link = fixture.nativeElement.querySelector('.view-all-link') as HTMLElement;
      const glyph = link.querySelector('mat-icon') as HTMLElement;
      const style = getComputedStyle(link);
      expect({
        display: style.display,
        alignItems: style.alignItems,
        gap: style.columnGap,
        minHeight: style.minHeight,
        padding: style.padding,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        letterSpacing: style.letterSpacing,
        textDecoration: style.textDecorationLine,
      })
        .withContext('its row and type')
        .toEqual({
          display: 'flex',
          alignItems: 'center',
          gap: '2px',
          minHeight: '40px',
          padding: '0px',
          fontSize: tokenValue('--text-sm', 'font-size'),
          fontWeight: '500',
          letterSpacing: 'normal',
          textDecoration: 'none',
        });
      expect(glyph.textContent?.trim()).withContext('its glyph').toBe('chevron_right');
      expect(iconBox(glyph))
        .withContext('its glyph, one em of --text-lg, its box and line box the same')
        .toEqual(iconSquare('--text-lg'));
    });
  });

  it("sets its title in the dashboard's card-title look: --text-lg at 600, on a line one and a half times its size", () => {
    withAppCascade(() => {
      const title = fixture.nativeElement.querySelector('.card-title') as HTMLElement;
      const size = tokenValue('--text-lg', 'font-size');
      const style = getComputedStyle(title);
      expect({
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        textTransform: style.textTransform,
        margin: style.margin,
      })
        .withContext('the type the insights summary, the narrative and Budget Progress share with this card')
        .toEqual({
          fontSize: size,
          fontWeight: '600',
          lineHeight: `${parseFloat(size) * 1.5}px`,
          letterSpacing: 'normal',
          textTransform: 'none',
          margin: '0px',
        });
    });
  });

  it('pads its header 16px 16px 12px, 14px 14px 10px at 480px and under, and rounds its corners at --radius-card', async () => {
    const header = fixture.nativeElement.querySelector('.card-header') as HTMLElement;
    const card = fixture.nativeElement.querySelector('mat-card') as HTMLElement;
    expect(getComputedStyle(header).padding).withContext('header').toBe('16px 16px 12px');
    expect(getComputedStyle(card).borderRadius).withContext('corners').toBe(tokenValue('--radius-card', 'border-radius'));

    const scope = header.getAttributeNames().find(name => name.startsWith('_ngcontent-'));
    const rules = styleRules().map(({ rule }) => rule);
    const base = rules.findIndex(rule => rule.selectorText === `.card-header[${scope}]` && rule.parentRule === null);
    expect(base).withContext("the header's base rule").toBeGreaterThan(-1);
    const phone = rulesUnder('max-width: 480px', selector => selector === `.card-header[${scope}]`);
    expectOneRule(phone);
    expect(rules.indexOf(phone[0]))
      .withContext("the header's rule at 480px and under after its base rule, which it ties, so it wins there")
      .toBeGreaterThan(base);
    await underRule(phone[0], [header], "the header's rule at 480px and under", () => {
      expect(getComputedStyle(header).padding).withContext('header at 480px and under').toBe('14px 14px 10px');
    });
  });

  /**
   * The dashboard renders this card and Upcoming Bills side by side, each
   * with a View All of its own, so each names the card it belongs to by the
   * card's title, around the words it shows (WCAG 2.5.3), read without
   * regard to case in the reader's own locale. A fresh render: the pipe in
   * the card above already holds an echoed key.
   */
  const viewAllNames = { en: 'View All Recent Transactions', ja: '最近の取引をすべて表示', tc: '查看全部最近交易' } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names View All by the card's title in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as unknown as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(catalogTranslator(locale));
      const card = TestBed.createComponent(RecentTransactionsComponent);
      card.detectChanges();
      const el = card.nativeElement as HTMLElement;

      const link = el.querySelector('.view-all-link') as HTMLAnchorElement;
      const shown = t('dashboard.viewAll');
      const title = t('dashboard.recentTransactions');
      const name = accessibleName(link);
      expect(el.querySelector('.card-title')?.textContent?.trim()).withContext("the card's title").toBe(title);
      expect(link.textContent).withContext('View All shows its words').toContain(shown);
      expect(name).withContext(`"${name}" names the card`).toContain(title);
      expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
      expect(name).withContext('pinned').toBe(viewAllNames[locale]);
      expect(name).toBe(t('dashboard.viewAllNamed', { name: title }));
    });
  }

  describe('header beside its menu, at the rail width', () => {
    const COPY: Record<string, string> = {
      'dashboard.recentTransactions': 'Recent Transactions',
      'dashboard.viewAll': 'View All',
    };
    let host: HTMLElement;

    beforeEach(() => {
      const translation = TestBed.inject(TranslationService) as unknown as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake((key: string) => COPY[key] ?? key);
      const railFixture = TestBed.createComponent(RecentWithMenuHostComponent);
      host = railFixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = '229px';
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
      railFixture.detectChanges();
    });

    afterEach(() => host.remove());

    it('keeps View all on one line, with the menu trigger on its row, inside the card', () => {
      const link = host.querySelector('.view-all-link') as HTMLElement;
      const trigger = host.querySelector('.card-menu-trigger') as HTMLElement | null;
      expect(trigger).withContext('the projected menu trigger').not.toBeNull();

      expect(textLines(link)).withContext('View all lines').toBe(1);
      const linkBox = link.getBoundingClientRect();
      const triggerBox = trigger!.getBoundingClientRect();
      expect(Math.abs((triggerBox.top + triggerBox.bottom) / 2 - (linkBox.top + linkBox.bottom) / 2))
        .withContext('trigger centred on the link row')
        .toBeLessThanOrEqual(1);
      expect(triggerBox.left).withContext('trigger after the link').toBeGreaterThanOrEqual(linkBox.right);
      expect(triggerBox.right)
        .withContext('trigger inside the card')
        .toBeLessThanOrEqual(host.querySelector('mat-card')!.getBoundingClientRect().right);
    });

    it('gives View All a 40px target, clear of the menu beside it, its focus outline inside the card', () => {
      const link = host.querySelector('.view-all-link') as HTMLElement;
      const box = link.getBoundingClientRect();
      expect(box.height).withContext('height vs the 40px floor').toBeGreaterThanOrEqual(40);
      expect(box.width).withContext('width vs the 40px floor').toBeGreaterThanOrEqual(40);

      const span = host.querySelector('.card-menu-trigger .mat-mdc-button-touch-target')!.getBoundingClientRect();
      expect(span.left).withContext("the menu's touch span begins after the link").toBeGreaterThanOrEqual(box.right - 0.5);

      const card = host.querySelector('mat-card')!.getBoundingClientRect();
      const outline = 2 + 3;
      expect(box.top - outline).withContext('outline top inside the card').toBeGreaterThanOrEqual(card.top);
      expect(box.left - outline).withContext('outline left inside the card').toBeGreaterThanOrEqual(card.left);
      expect(box.right + outline).withContext('outline right inside the card').toBeLessThanOrEqual(card.right);
    });

    it('never breaks the title to keep the actions beside it, at any rail width', () => {
      const title = host.querySelector('.card-title') as HTMLElement;
      const link = host.querySelector('.view-all-link') as HTMLElement;
      let beside = 0;

      for (let width = 200; width <= 420; width += 10) {
        host.style.width = `${width}px`;
        if (link.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 1) continue;
        beside++;
        expect(textLines(title)).withContext(`title lines beside the actions at ${width} px`).toBe(1);
      }
      expect(beside).withContext('widths with the actions beside the title').toBeGreaterThan(0);
    });
  });

  it('emits a day the transactions page parses back to the same local day', () => {
    const navSpy = spyOn(router, 'navigate');

    for (const local of [new Date(2026, 5, 15), new Date(2026, 7, 31, 20, 30)]) {
      component.onTransactionClick({ date: Timestamp.fromDate(local) } as Transaction);

      const emitted = navSpy.calls.mostRecent().args[1]!.queryParams!['date'] as string;
      const parsed = parseDayKey(emitted);

      expect(parsed).not.toBeNull();
      expect(parsed!.getFullYear()).toBe(local.getFullYear());
      expect(parsed!.getMonth()).toBe(local.getMonth());
      expect(parsed!.getDate()).toBe(local.getDate());
    }
  });
});
