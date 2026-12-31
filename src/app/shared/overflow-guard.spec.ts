import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';

import { TransactionRowComponent } from './components/transaction-row/transaction-row.component';
import { InsightTransactionListComponent } from '../features/reports/insights/insight-card/insight-transaction-list.component';
import { FitTextRegistry } from './directives/fit-text.registry';
import { CurrencyService } from '../core/services/currency.service';
import { AuthService } from '../core/services/auth.service';
import { Category, Transaction, User } from '../models';
import { createCategory, createTransaction, createUser } from '../core/services/testing';

/**
 * The app's layout rule is that nothing is hidden: no button pushed out of
 * reach, no value cut off, no text clipped away. These measure that on the
 * densest thing in the app — a transaction row, which carries a description,
 * a category, a location, tags, an amount, a converted amount, a date and the
 * only route to Delete, all on one line.
 *
 * Same shape as icon-box.spec.ts: real global styles (styles.scss is in the
 * Karma bundle), the probe attached to the document because only an attached
 * element has a layout box, and fixed container widths so nothing depends on
 * the size of the browser window running the test.
 *
 * Both halves matter. The hostile row proves nothing is lost when content is
 * long. The ordinary row proves the fix for that did not make every row taller
 * — reflow is supposed to be what happens under pressure, not what happens.
 */
@Component({
  standalone: true,
  imports: [TransactionRowComponent],
  template: `
    <div class="narrow">
      <app-transaction-row [transaction]="hostile()" [categories]="categories">
        <button class="menu-probe" type="button">⋮</button>
      </app-transaction-row>
    </div>

    <div class="typical">
      <app-transaction-row [transaction]="ordinary()" [categories]="categories">
        <button class="menu-probe" type="button">⋮</button>
      </app-transaction-row>
    </div>

    <div class="brief">
      <app-transaction-row [transaction]="brief()" [categories]="categories">
        <button class="menu-probe" type="button">⋮</button>
      </app-transaction-row>
    </div>

    <div class="bare">
      <app-transaction-row [transaction]="ordinary()" [categories]="categories" />
    </div>
  `,
  styles: [
    `
      .narrow,
      .typical,
      .brief,
      .bare {
        overflow: hidden;
      }
      .narrow {
        width: 288px;
      }
      .typical,
      .brief,
      .bare {
        width: 343px;
      }
      .menu-probe {
        width: 40px;
        height: 40px;
        padding: 0;
      }
    `,
  ],
})
class OverflowProbeComponent {
  readonly categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart' })],
    [
      'long',
      createCategory({
        id: 'long',
        name: 'Groceries, Household Supplies and Pantry Staples',
        icon: 'shopping_cart',
      }),
    ],
  ]);

  readonly hostile = signal<Transaction>(
    createTransaction({
      categoryId: 'long',
      type: 'expense',
      currency: 'JPY',
      amount: 123456789,
      amountInBaseCurrency: 846296.5,
      description:
        'Weekly grocery run at the farmers market on Ferry Building Embarcadero plus household ' +
        'supplies and a refill of the pantry staples',
      tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'reimbursable', 'shared'],
      location: { name: 'Ferry Building Marketplace, One Ferry Building, San Francisco' },
    } as Partial<Transaction>)
  );

  readonly brief = signal<Transaction>(
    createTransaction({
      categoryId: 'food',
      type: 'expense',
      currency: 'JPY',
      amount: 123456789,
      amountInBaseCurrency: 846296.5,
      description: 'Coffee',
    } as Partial<Transaction>)
  );

  readonly ordinary = signal<Transaction>(
    createTransaction({
      categoryId: 'food',
      type: 'expense',
      currency: 'USD',
      amount: 42,
      description: 'Whole Foods Market',
      tags: ['groceries'],
    } as Partial<Transaction>)
  );
}

describe('overflow guard', () => {
  let host: HTMLElement;
  let fixture: ComponentFixture<OverflowProbeComponent>;
  let component: OverflowProbeComponent;
  let currentUser: ReturnType<typeof signal<User | null>>;

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => {
      const symbol = { USD: '$', JPY: '¥', EUR: '€', TWD: 'NT$' }[code] ?? `${code} `;
      const digits = code === 'JPY' || code === 'TWD' ? 0 : 2;
      return `${symbol}${amount.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })}`;
    });
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currentUser = signal<User | null>(
      createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })
    );

    await TestBed.configureTestingModule({
      imports: [OverflowProbeComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OverflowProbeComponent);
    component = fixture.componentInstance;
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    TestBed.inject(FitTextRegistry).flush();
  });

  afterEach(() => host.remove());

  function el(scope: string, selector: string): HTMLElement {
    return host.querySelector(`${scope} ${selector}`) as HTMLElement;
  }

  /** True when `inner` is fully inside `outer`, to the nearest pixel. */
  function contains(outer: HTMLElement, inner: HTMLElement): boolean {
    const o = outer.getBoundingClientRect();
    const i = inner.getBoundingClientRect();
    return i.left >= o.left - 1 && i.right <= o.right + 1 && i.top >= o.top - 1 && i.bottom <= o.bottom + 1;
  }

  /**
   * Distance from the amount's right edge to the head line's content edge.
   *
   * Containment is not enough and never was: an item that has wrapped to a
   * line of its own and sits at the row's *left* edge is still inside the row,
   * and that is exactly the bug these rows shipped with. The flush edge is the
   * head's content box because the reserved corner is head padding — 44px
   * where a menu is projected, nothing where none is — so the one rule covers
   * both the list shape and the dashboard shape.
   */
  function amountGapToRightEdge(scope: string): number {
    const head = el(scope, '.row-head');
    const headRect = head.getBoundingClientRect();
    const amount = el(scope, '.row-amount').getBoundingClientRect();
    return headRect.right - parseFloat(getComputedStyle(head).paddingRight) - amount.right;
  }

  describe('a row whose content is far too long for it', () => {
    it('keeps the overflow menu inside the row', () => {
      expect(contains(el('.narrow', '.transaction-row'), el('.narrow', '.menu-probe')))
        .withContext('overflow menu inside its row')
        .toBeTrue();
    });

    it('keeps the amount at the right edge, not merely inside the row', () => {
      expect(Math.abs(amountGapToRightEdge('.narrow')))
        .withContext('amount flush with the row content edge')
        .toBeLessThanOrEqual(1);
    });

    it('pins the overflow menu to the top-right corner, out of the reflow', () => {
      const menu = el('.narrow', '.menu-probe').getBoundingClientRect();
      const row = el('.narrow', '.transaction-row').getBoundingClientRect();

      expect(Math.abs(menu.right - (row.right - 8)))
        .withContext('menu right edge at the row content edge')
        .toBeLessThanOrEqual(1);
      expect(Math.abs(menu.top - (row.top + 8)))
        .withContext('menu at the top of the row')
        .toBeLessThanOrEqual(1);
    });

    it('keeps the category tile on the same line as the body', () => {
      const chip = el('.narrow', 'app-category-chip').getBoundingClientRect();
      const body = el('.narrow', '.row-body').getBoundingClientRect();
      expect(Math.abs(chip.top - body.top))
        .withContext('tile and body share a line')
        .toBeLessThanOrEqual(1);
    });

    it('scrolls the category strip instead of stacking it', () => {
      const category = el('.narrow', '.row-category');
      expect(getComputedStyle(category).overflowX)
        .withContext('category strip is reachable by scrolling')
        .toMatch(/auto|scroll/);
      expect(category.scrollWidth)
        .withContext('there is genuinely more strip off the right edge')
        .toBeGreaterThan(category.clientWidth);
      expect(category.getBoundingClientRect().height)
        .withContext('strip stays one line whatever it carries')
        .toBeLessThanOrEqual(40);
    });

    it('keeps every part of the row inside the clipping container', () => {
      const clip = host.querySelector('.narrow') as HTMLElement;
      for (const selector of ['.transaction-row', '.row-body', '.row-head', '.row-amount', '.row-meta', '.menu-probe']) {
        expect(contains(clip, el('.narrow', selector)))
          .withContext(`${selector} inside the clipping container`)
          .toBeTrue();
      }
    });

    it('shows the amount in full rather than a shortened version of it', () => {
      const amount = el('.narrow', '.amount');
      expect(amount.textContent?.trim()).toBe('-\u2060¥123,456,789');
      expect(amount.getBoundingClientRect().width)
        .toBeLessThanOrEqual(el('.narrow', '.row-amount').getBoundingClientRect().width + 1);
    });

    it('does not cut off the description, it wraps it', () => {
      const description = el('.narrow', '.row-description');
      expect(description.getBoundingClientRect().height).toBeGreaterThan(24);
      expect(description.scrollHeight).toBeLessThanOrEqual(description.clientHeight + 1);
      expect(description.scrollWidth).toBeLessThanOrEqual(description.clientWidth + 1);
    });

    it('keeps the +N tag indicator, which is what says tags were hidden', () => {
      const overflow = el('.narrow', '.tag-overflow');
      expect(overflow).withContext('+N chip rendered').not.toBeNull();
      expect(contains(el('.narrow', '.transaction-row'), overflow)).toBeTrue();
      expect(overflow.getBoundingClientRect().left)
        .withContext('+N beside the strip it counts for, over none of it')
        .toBeGreaterThanOrEqual(el('.narrow', '.row-category').getBoundingClientRect().right);
      expect(overflow.getBoundingClientRect().right)
        .withContext('+N clear of the pinned menu')
        .toBeLessThanOrEqual(el('.narrow', '.menu-probe').getBoundingClientRect().left + 1);
    });

    it('keeps the date leading and the converted amount trailing on the meta line', () => {
      const meta = el('.narrow', '.row-meta').getBoundingClientRect();
      const date = el('.narrow', '.row-date').getBoundingClientRect();
      const converted = el('.narrow', '.amount-converted').getBoundingClientRect();
      expect(Math.abs(date.left - meta.left))
        .withContext('date at the leading edge')
        .toBeLessThanOrEqual(1);
      expect(Math.abs(converted.right - meta.right))
        .withContext('converted amount at the trailing edge')
        .toBeLessThanOrEqual(1);
    });
  });

  describe('a row whose amount cannot share the line', () => {
    it('keeps the amount at the right edge when it wraps to its own line', () => {
      expect(Math.abs(amountGapToRightEdge('.brief')))
        .withContext('amount flush with the row content edge')
        .toBeLessThanOrEqual(1);
    });

    it('does not move the overflow menu when the amount wraps', () => {
      const menu = el('.brief', '.menu-probe').getBoundingClientRect();
      const row = el('.brief', '.transaction-row').getBoundingClientRect();

      expect(Math.abs(menu.right - (row.right - 8)))
        .withContext('still at the right edge')
        .toBeLessThanOrEqual(1);
      expect(Math.abs(menu.top - (row.top + 8)))
        .withContext('still at the top')
        .toBeLessThanOrEqual(1);
      expect(contains(el('.brief', '.transaction-row'), el('.brief', '.menu-probe')))
        .withContext('still inside the row')
        .toBeTrue();
    });
  });

  describe('an ordinary row', () => {
    it('does not reflow at 375px', () => {
      const description = el('.typical', '.row-description');
      const category = el('.typical', '.row-category');

      expect(description.getBoundingClientRect().height)
        .withContext('description stays on one line')
        .toBeLessThan(30);
      expect(category.getBoundingClientRect().height)
        .withContext('category, location and tags stay on one line')
        .toBeLessThan(30);
      expect(el('.typical', '.transaction-row').getBoundingClientRect().height)
        .withContext('row is the text stack plus padding, and no taller')
        .toBeLessThanOrEqual(88);
    });

    it('ends the strip scrollport left of the pinned menu', () => {
      const strip = el('.typical', '.row-category').getBoundingClientRect();
      const menu = el('.typical', '.menu-probe').getBoundingClientRect();
      expect(strip.right)
        .withContext('strip clears the menu')
        .toBeLessThanOrEqual(menu.left + 1);
    });

    it('leaves an amount that fits at its stylesheet size', () => {
      expect(el('.typical', '.amount').style.fontSize).toBe('');
    });
  });

  describe('a row without a projected menu, which is the dashboard shape', () => {
    it('reclaims the reserved corner', () => {
      expect(getComputedStyle(el('.bare', '.row-head')).paddingRight)
        .withContext('no head reserve')
        .toBe('0px');
      expect(getComputedStyle(el('.bare', '.row-strip')).marginRight)
        .withContext('no strip reserve')
        .toBe('0px');
      expect(Math.abs(amountGapToRightEdge('.bare')))
        .withContext('amount flush with the row content edge')
        .toBeLessThanOrEqual(1);
    });

    it('holds the same height bound with no menu to pin', () => {
      expect(el('.bare', '.transaction-row').getBoundingClientRect().height)
        .toBeLessThanOrEqual(88);
    });
  });

  describe('at the Extra large font scale', () => {
    beforeEach(() => {
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
    });

    afterEach(() => {
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    /** The description's floor and the gap beside it, px, as the row's stylesheet writes them. */
    const DESCRIPTION_FLOOR_PX = 112;
    const HEAD_GAP_PX = 8;
    /** The phone's row the probe draws. */
    const PHONE_ROW_PX = 343;

    /**
     * The phone's row, or, in a face whose figure is too wide for it, the
     * narrowest row whose first line has room for the description's floor,
     * the gap and the figure. The app's own face leaves the phone's row 12px
     * and more to spare; Verdana, which it never draws, is 0.3px too wide.
     */
    function rowWidthFor(amount: HTMLElement): number {
      const head = el('.typical', '.row-head');
      const line = head.getBoundingClientRect().width - parseFloat(getComputedStyle(head).paddingRight);
      const range = document.createRange();
      range.selectNodeContents(amount);
      const needed = DESCRIPTION_FLOOR_PX + HEAD_GAP_PX + range.getBoundingClientRect().width;
      return Math.max(PHONE_ROW_PX, Math.ceil(PHONE_ROW_PX - line + needed));
    }

    for (const face of ["the app's own face", 'Verdana', 'Arial'] as const) {
      it(`keeps a four-digit amount beside the description instead of dropping it to a line of its own, in ${face}`, () => {
        if (face !== "the app's own face") host.style.fontFamily = `${face}, sans-serif`;
        currentUser.set(
          createUser({ preferences: { baseCurrency: 'TWD' } as User['preferences'] })
        );
        component.ordinary.set(
          createTransaction({
            categoryId: 'food',
            type: 'expense',
            currency: 'TWD',
            amount: 1320,
            description: 'Whole Foods Market',
            tags: ['groceries'],
          } as Partial<Transaction>)
        );
        fixture.detectChanges();
        const width = rowWidthFor(el('.typical', '.amount'));
        expect(width).withContext('the row, px, within a few of the phone it stands for').toBeLessThanOrEqual(PHONE_ROW_PX + 12);
        host.querySelector<HTMLElement>('.typical')!.style.width = `${width}px`;
        TestBed.inject(FitTextRegistry).flush();

        const description = el('.typical', '.row-description');
        const amount = el('.typical', '.row-amount');
        expect(Math.abs(amount.getBoundingClientRect().top - description.getBoundingClientRect().top))
          .withContext('amount top vs description top: beside the title, not under it')
          .toBeLessThanOrEqual(1);
        expect(el('.typical', '.amount').style.fontSize).withContext('the amount, at its stylesheet size').toBe('');
      });
    }

    it('still pins the overflow menu to the top-right corner', () => {
      fixture.detectChanges();
      TestBed.inject(FitTextRegistry).flush();

      const menu = el('.typical', '.menu-probe').getBoundingClientRect();
      const row = el('.typical', '.transaction-row').getBoundingClientRect();

      expect(Math.abs(menu.right - (row.right - 8)))
        .withContext('menu right edge at the row content edge')
        .toBeLessThanOrEqual(1);
      expect(Math.abs(menu.top - (row.top + 8)))
        .withContext('menu at the top of the row')
        .toBeLessThanOrEqual(1);
    });
  });
});

/**
 * The insight drill-down row, which is the same anatomy one screen over:
 * a description over a date, an amount at the trailing edge, inside a card.
 *
 * It is here rather than in insight-card.component.spec.ts because that spec
 * replaces the card's template with a stub, so nothing it renders has a layout
 * box. This is the only place the row's own stylesheet is measured.
 */
@Component({
  standalone: true,
  imports: [InsightTransactionListComponent],
  template: `
    <div class="insight-clip">
      <app-insight-transaction-list [transactionIds]="ids" [lookup]="lookup" />
    </div>
  `,
  styles: [
    `
      .insight-clip {
        width: 311px;
        overflow: hidden;
      }
    `,
  ],
})
class InsightRowProbeComponent {
  readonly ids = ['t1'];
  readonly lookup = new Map<string, Transaction>([
    [
      't1',
      createTransaction({
        id: 't1',
        currency: 'USD',
        amount: 123456789.5,
        description:
          'Weekly grocery run at the farmers market on Ferry Building Embarcadero plus ' +
          'household supplies and a refill of the pantry staples',
      }),
    ],
  ]);
}

describe('overflow guard: the insight drill-down row', () => {
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InsightRowProbeComponent],
      providers: [
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}` },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(InsightRowProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    TestBed.inject(FitTextRegistry).flush();
  });

  afterEach(() => host.remove());

  it('does not truncate the description', () => {
    const description = host.querySelector('.transaction-description') as HTMLElement;
    const style = getComputedStyle(description);
    expect(style.textOverflow).withContext('no ellipsis').toBe('clip');
    expect(style.whiteSpace).withContext('text is allowed to wrap').not.toBe('nowrap');
    expect(description.scrollWidth)
      .withContext('nothing hiding past the right edge')
      .toBeLessThanOrEqual(description.clientWidth + 1);
  });

  it('keeps the amount inside the row', () => {
    const item = host.querySelector('.transaction-item') as HTMLElement;
    const amount = host.querySelector('.transaction-amount') as HTMLElement;
    const i = item.getBoundingClientRect();
    const a = amount.getBoundingClientRect();
    expect(a.right).withContext('amount inside its row').toBeLessThanOrEqual(i.right + 1);
    expect(a.left).withContext('amount not pushed out to the left').toBeGreaterThanOrEqual(i.left - 1);
  });

  it('shows every digit of the amount, scaling rather than shortening it', () => {
    const amount = host.querySelector('.transaction-amount') as HTMLElement;
    expect(amount.textContent).toContain('USD 123456789.50');
  });
});
