import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideNativeDateAdapter } from '@angular/material/core';

import { TransactionPreviewTableComponent } from './transaction-preview-table.component';
import { Category, CategorizedImportTransaction } from '../../../../models';
import { TranslationService } from '../../../../core/services/translation.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { CurrencyChoiceSessionService } from '../../../../core/services/currency-choice-session.service';
import { FitTextRegistry } from '../../../../shared/directives/fit-text.registry';
import { FitTextDirective } from '../../../../shared/directives/fit-text.directive';
import { catalogTranslator, echoKey, provideNoMotion, styleRules, textLines } from '../../../../core/services/testing';

/**
 * The review card in a 256px box, carrying everything a receipt import can
 * put on it.
 *
 * A 320px phone less the layout's 16px gutter a side gives the table 288px,
 * or 280px beside the main container's 8px scrollbar: below 600px the wizard
 * keeps no gutter of its own inside the layout's. The probes measure 32px
 * under that, at 256px: a floor, not the phone itself. Most labels render as
 * their bare keys, one unbroken token longer than the words they stand for;
 * where a bare key alone would fail the floor, the probe stands en's words in
 * (`STANDS_IN_EN`).
 *
 * Every other spec on this component overrides the template away, so this is
 * the only place its own stylesheet is measured — and the card just grew a
 * currency menu, a fallen-back marker, a row of suggestion chips and a bulk
 * currency button on the header, all of which compete for room that was
 * already spoken for. Same shape as overflow-guard.spec.ts: real global
 * styles, the probe attached to the document because only an attached element
 * has a layout box, and a container width the case sets rather than the
 * runner's window — 256px throughout, save for the cases that widen it: 900px
 * for the card past its phone layout, and 2400px where a chip has to stand
 * beside a trigger.
 *
 * The phone layout a viewport under 600px gives the card, a table 448px wide
 * or less gives it too, through a container query on the table, so this box
 * reads the card a phone shows: the checkbox beside the top row, every row
 * under it the card's width. Karma's 756px window never takes the viewport
 * query itself.
 *
 * Containment is asserted on width alone. `.transactions-list` is a
 * deliberate vertical scroller, so a card taller than its 70dvh fold is
 * reachable by scrolling and hides nothing. The one height that is asserted
 * is a tap target.
 */
@Component({
  standalone: true,
  imports: [TransactionPreviewTableComponent],
  template: `
    <div class="narrow">
      <app-transaction-preview-table [transactions]="rows" [categories]="categories()" [dateAttentionIds]="attention" />
    </div>
  `,
  styles: ['.narrow { width: 256px; overflow: hidden; }'],
})
class PreviewOverflowProbeComponent {
  /**
   * Empty by default, so every case but the one below still renders
   * Unknown — the shape the fixture shipped with.
   */
  categories = signal<Category[]>([]);
  /**
   * r2 is the receipt row: dated on another day and under attention, so the
   * not-today question is measured at this width alongside r1's assumed one.
   */
  readonly attention: ReadonlySet<string> = new Set(['r2']);
  readonly rows: CategorizedImportTransaction[] = [
    {
      id: 'r1',
      description: 'Weekly grocery run at the farmers market plus pantry staples',
      amount: 1234567,
      currency: 'JPY',
      currencyFellBack: true,
      date: new Date('2026-06-01'),
      dateAssumed: true,
      type: 'expense',
      fieldConfidence: { type: 0.5, amount: 0.6 },
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      location: { name: '東京都渋谷区道玄坂一丁目二番三号 渋谷マークシティ店' },
      tags: ['coffee', 'work', 'reimbursable'],
      recurringMatch: { id: 'rule-1', name: 'Netflix' },
      currencySuggestion: { code: 'KRW', country: 'KR', reason: 'receipt' },
    },
    {
      id: 'r2',
      description: 'Coffee',
      amount: 500,
      currency: 'USD',
      currencyFellBack: true,
      date: new Date('2026-06-02'),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: true,
      selected: true,
      currencySuggestion: { code: 'EUR', reason: 'session' },
      receiptCountry: 'KR',
    },
  ];
}

/** One receipt, one row: the review a single scanned receipt opens on, reopened once on a refused confirm so the card says why. */
@Component({
  standalone: true,
  imports: [TransactionPreviewTableComponent],
  template: `
    <div class="narrow">
      <app-transaction-preview-table [transactions]="rows" [categories]="[]" [dateAttentionIds]="attention" />
    </div>
  `,
  styles: ['.narrow { width: 256px; overflow: hidden; }'],
})
class LoneCardProbeComponent {
  readonly attention: ReadonlySet<string> = new Set(['r1']);
  readonly rows: CategorizedImportTransaction[] = [
    {
      id: 'r1',
      description: 'Weekly grocery run at the farmers market plus pantry staples',
      amount: 630,
      currency: 'JPY',
      date: new Date('2026-06-01'),
      dateAssumed: true,
      type: 'expense',
      fieldConfidence: { type: 0.3, amount: 0.6, date: 0.3 },
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      importFailure: 'import.rowFailedAmount',
      importAttempts: 1,
      location: { name: '東京都渋谷区道玄坂一丁目二番三号 渋谷マークシティ店' },
      tags: ['coffee', 'work', 'reimbursable'],
      notes: 'Market\n26.10.30 JPY\nTea ¥150\nBento ¥480\nTotal ¥630\nThank you\nPlease come again',
    },
  ];
}

/**
 * Keys the probe renders in en's words, where the bare key alone would be too
 * wide for a 256px table. The duplicate badge's label, upper-cased, stood the
 * badge 48px past r2's top row and its overrule past the table's edge. The
 * bulk currency button's label is one unbroken token where en's three words
 * wrap: it left the button 6px inside the table in the Mac's fallback face,
 * and 3px past it in Verdana, about as wide as the DejaVu Sans CI renders in.
 */
const STANDS_IN_EN = new Set(['import.duplicate', 'import.setCurrencyForSelected']);
const en = catalogTranslator('en');

describe('overflow guard: the import review card', () => {
  let fixture: ComponentFixture<PreviewOverflowProbeComponent>;
  let host: HTMLElement;
  let clip: HTMLElement;
  let card: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PreviewOverflowProbeComponent],
      providers: [
        {
          provide: TranslationService,
          useValue: {
            /**
             * A bare key, longer than its English and one unbreakable word, with
             * any params appended as their real values, since a chip that
             * interpolates runs about a third longer than its key alone;
             * `import.currencySuggested` and `common.unknownCategory` stand in
             * their short English, so r2's offer is the one-line shape its case
             * needs and the caret cases read a word appFitText never engages on.
             * TranslatePipe, LocaleDatePipe, LocaleFormatService and
             * CategorySuggestionComponent all guard their signal reads for a `t`
             * with nothing beside it, and a bare key goes through `echoKey`, whose
             * en stop keeps two joined sentences from reading as one token.
             */
            t: (key: string, params?: Record<string, string | number>) =>
              key === 'import.currencySuggested' && params
                ? `Use ${params['currency']}?`
                : key === 'common.unknownCategory'
                  ? 'Unknown'
                  : params
                    ? `${key} ${Object.values(params).join(' ')}`
                    : STANDS_IN_EN.has(key) ? en(key) : echoKey(key),
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            getSupportedCurrencies: () => [
              { code: 'USD', nameKey: 'currencies.usd', symbol: '$' },
              { code: 'JPY', nameKey: 'currencies.jpy', symbol: '¥' },
            ],
            getCurrencyInfo: (code: string) =>
              code === 'MXN' ? { code, nameKey: 'currencies.mxn', symbol: '$' } : undefined,
            formatCurrency: (amount: number, code: string) =>
              new Intl.NumberFormat('en', { style: 'currency', currency: code }).format(amount),
          },
        },
        { provide: CurrencyChoiceSessionService, useValue: { remember: () => undefined, current: () => null, clear: () => undefined } },
        provideNoMotion(),
        provideNativeDateAdapter(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PreviewOverflowProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    TestBed.inject(FitTextRegistry).flush();
    clip = host.querySelector('.narrow') as HTMLElement;
    card = host.querySelector('.transaction-card') as HTMLElement;
  });

  afterEach(() => host.remove());

  function el(selector: string): HTMLElement {
    return host.querySelector(selector) as HTMLElement;
  }

  /**
   * True when `inner` sits within `outer`'s horizontal span, to the nearest
   * pixel. Horizontal only: the clipping container really does cut off the
   * bottom of a long card, and that is the scroller doing its job.
   */
  function withinWidthOf(outer: HTMLElement, inner: HTMLElement): boolean {
    const o = outer.getBoundingClientRect();
    const i = inner.getBoundingClientRect();
    return i.left >= o.left - 1 && i.right <= o.right + 1;
  }

  /**
   * A chip's tap target, expanded by its own `::after` overhang — the box a
   * tap actually lands in, not just the button's own border box. Only
   * `.extra-remove`/`.extra-accept`/`.extra-country` carry that overhang, so
   * this is not something every chip-like control on the card can share —
   * `.extra-add` reads its plain `getBoundingClientRect()` instead.
   * Under `root` alone when one is given, such as one chip's own controls.
   */
  function chipHitBoxes(root: ParentNode = host): { top: number; bottom: number; left: number; right: number }[] {
    return Array.from(root.querySelectorAll<HTMLElement>('.extra-remove, .extra-accept, .extra-country')).map(button => {
      const r = button.getBoundingClientRect();
      const after = getComputedStyle(button, '::after');
      return {
        top: r.top + parseFloat(after.top),
        bottom: r.bottom - parseFloat(after.bottom),
        left: r.left + parseFloat(after.left),
        right: r.right - parseFloat(after.right),
      };
    });
  }

  /**
   * Fails unless every pair in `boxes` is disjoint on at least one axis.
   * `label(i, j)` builds the failure message — the pair's own indices say
   * nothing on their own about which two controls collided.
   */
  function expectDisjoint(
    boxes: { top: number; bottom: number; left: number; right: number }[],
    label: (i: number, j: number) => string,
  ): void {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        expect(Math.min(overlapX, overlapY)).withContext(label(i, j)).toBeLessThanOrEqual(0.5);
      }
    }
  }

  /**
   * Fails unless every one of `triggers` stays disjoint from every box in
   * `hits`. Kept apart from `expectDisjoint` rather than sharing it: a
   * trigger is not one of the hits, so there is no self-pairing to skip.
   */
  function expectClearOf(
    triggers: { top: number; bottom: number; left: number; right: number }[],
    hits: { top: number; bottom: number; left: number; right: number }[],
  ): void {
    for (const trigger of triggers) {
      for (const hit of hits) {
        const overlapX = Math.min(trigger.right, hit.right) - Math.max(trigger.left, hit.left);
        const overlapY = Math.min(trigger.bottom, hit.bottom) - Math.max(trigger.top, hit.top);
        expect(Math.min(overlapX, overlapY))
          .withContext('add trigger and a chip\'s hit area below it are disjoint')
          .toBeLessThanOrEqual(0.5);
      }
    }
  }

  it('keeps the card inside the width it was given', () => {
    expect(card.scrollWidth)
      .withContext('nothing hiding past the card\'s right edge')
      .toBeLessThanOrEqual(card.clientWidth + 1);
    expect(card.getBoundingClientRect().width)
      .withContext('card no wider than its container')
      .toBeLessThanOrEqual(256);
  });

  /** Each card's content box: where its padding ends at the start, and how wide it is, in px. */
  function contentBoxes(root: HTMLElement = host): { id: string; card: HTMLElement; start: number; width: number }[] {
    return Array.from(root.querySelectorAll<HTMLElement>('.transaction-card')).map(each => {
      const style = getComputedStyle(each);
      const start = parseFloat(style.paddingInlineStart);
      return {
        id: each.dataset['rowId'] ?? '',
        card: each,
        start: each.getBoundingClientRect().left + parseFloat(style.borderInlineStartWidth) + start,
        width: each.clientWidth - start - parseFloat(style.paddingInlineEnd),
      };
    });
  }

  it('stands the checkbox beside the top row and the rows under it across the card', () => {
    for (const { id, card: each, start, width } of contentBoxes()) {
      const part = (selector: string) => (each.querySelector(selector) as HTMLElement).getBoundingClientRect();
      expect(getComputedStyle(each).display).withContext(`${id}: the card lays its parts on a grid`).toBe('grid');
      const select = part('.card-select');
      const top = part('.card-top-row');
      expect(Math.abs(top.top - select.top))
        .withContext(`${id}: the checkbox's top and the top row's, px apart`)
        .toBeLessThanOrEqual(1);
      expect(top.left).withContext(`${id}: the top row starts past the checkbox`).toBeGreaterThanOrEqual(select.right - 1);
      for (const selector of ['.card-bottom-row', '.card-extras', '.notes-section']) {
        const under = part(selector);
        expect(Math.abs(under.left - start))
          .withContext(`${id}: ${selector}'s start against the card's content edge, px apart`)
          .toBeLessThanOrEqual(1);
        expect(Math.abs(under.width - width))
          .withContext(`${id}: ${selector}'s width against the card's content box, px apart`)
          .toBeLessThanOrEqual(1);
      }
    }

    const lone = TestBed.createComponent(LoneCardProbeComponent);
    const loneHost = lone.nativeElement as HTMLElement;
    document.body.appendChild(loneHost);
    try {
      lone.detectChanges();
      TestBed.inject(FitTextRegistry).flush();
      const refused = contentBoxes(loneHost);
      expect(refused.length).withContext('the lone probe\'s one card').toBe(1);
      for (const { card: each, start, width } of refused) {
        expect(getComputedStyle(each).display).withContext('the refused row\'s card lays its parts on a grid').toBe('grid');
        const reason = each.querySelector('.import-failure-reason') as HTMLElement;
        expect(reason).withContext('a row a confirm refused says why on its card').not.toBeNull();
        const box = reason.getBoundingClientRect();
        expect(Math.abs(box.left - start))
          .withContext('the refusal\'s start against the card\'s content edge, px apart')
          .toBeLessThanOrEqual(1);
        expect(Math.abs(box.width - width))
          .withContext('the refusal\'s width against the card\'s content box, px apart')
          .toBeLessThanOrEqual(1);
      }
    } finally {
      loneHost.remove();
    }
  });

  it('keeps the checkbox beside one column of rows where the table is 900px wide', () => {
    clip.style.width = '900px';
    fixture.detectChanges();

    for (const { id, card: each } of contentBoxes()) {
      const part = (selector: string) => (each.querySelector(selector) as HTMLElement).getBoundingClientRect();
      expect(getComputedStyle(each).display).withContext(`${id}: the card is a flex row`).toBe('flex');
      const select = part('.card-select');
      const main = part('.card-main');
      expect(main.left).withContext(`${id}: the rows' column starts past the checkbox`).toBeGreaterThanOrEqual(select.right - 1);
      for (const selector of ['.card-top-row', '.card-bottom-row', '.card-extras', '.notes-section']) {
        const row = part(selector);
        expect(Math.abs(row.left - main.left))
          .withContext(`${id}: ${selector}'s start against the rows' column, px apart`)
          .toBeLessThanOrEqual(1);
        expect(Math.abs(row.width - main.width))
          .withContext(`${id}: ${selector}'s width against the rows' column, px apart`)
          .toBeLessThanOrEqual(1);
      }
    }
  });

  it('changes between the desktop row and the phone card at once, with no part of the card sliding', () => {
    for (const [width, display] of [['900px', 'flex'], ['256px', 'grid']] as const) {
      clip.style.width = width;
      fixture.detectChanges();
      for (const { id, card: each } of contentBoxes()) {
        expect(getComputedStyle(each).display).withContext(`${id} at ${width}: the layout changed`).toBe(display);
        const sliding = each
          .getAnimations({ subtree: true })
          .filter((animation): animation is CSSTransition => animation instanceof CSSTransition);
        expect(sliding.map(transition => transition.transitionProperty))
          .withContext(`${id} at ${width}: properties still on their way to the new layout`)
          .toEqual([]);
        sliding.forEach(transition => transition.finish());
      }
    }
  });

  it('lays the phone card out by the same rules under the viewport query and the table\'s container query', () => {
    const rules = styleRules();
    const queries = new Set(
      rules
        .map(({ rule }) => rule.parentRule)
        .filter((parent): parent is CSSContainerRule => parent instanceof CSSContainerRule && parent.containerName === 'review-table')
    );
    expect(queries.size).withContext('a container query on the review table').toBeGreaterThan(0);
    for (const query of queries) {
      expect(query.containerQuery)
        .withContext('under the 456px a 601px viewport leaves the table beside a 17px scrollbar, so no viewport past the media query takes the phone card')
        .toBe('(max-width: 448px)');
      const viewport = rules
        .filter(({ media, rule }) => media === '(max-width: 600px)' && rule.parentStyleSheet === query.parentStyleSheet)
        .map(({ rule }) => rule.cssText);
      expect(viewport.length).withContext('the viewport query\'s rules in the same sheet').toBeGreaterThan(0);
      expect(Array.from(query.cssRules, rule => rule.cssText))
        .withContext('the container query\'s rules, in order, against the viewport query\'s')
        .toEqual(viewport);
      expect(viewport.some(text => /^\.transaction-card\[[^\]]+\] \{ display: grid;/.test(text)))
        .withContext('the card is a grid under both')
        .toBeTrue();
      expect(viewport.some(text => /^\.card-main\[[^\]]+\] \{ display: contents; \}$/.test(text)))
        .withContext('the rows\' column lets its rows stand on the card\'s grid under both')
        .toBeTrue();
    }
  });

  it('shows the amount in full rather than a shortened version of it', () => {
    const amount = el('.amount-text');
    expect(amount.textContent?.trim()).toBe('-\u2060¥1,234,567');
    expect(withinWidthOf(clip, amount)).withContext('amount inside the clip').toBeTrue();
  });

  it('stands the amount\'s flag clear of the amount it asks about, inside the card', () => {
    const flag = el('.amount-section .verify-flag');
    const amount = el('.amount-text');
    const gap = amount.getBoundingClientRect().left - flag.getBoundingClientRect().right;
    expect(gap)
      .withContext('room between the flag and the sign of the amount, or the flag reads as part of the number')
      .toBeGreaterThanOrEqual(4);
    expect(withinWidthOf(clip, flag)).withContext('flag inside the clip').toBeTrue();
    expect(amount.textContent?.trim()).withContext('the amount is still shown in full').toBe('-\u2060¥1,234,567');
  });

  for (const amount of [123456789, 1234567890, 12345678901, 123456789012, 1234567890123]) {
    it(`ends a flagged amount of ${String(amount).length} digits inside its cell, the flag beside it counted`, () => {
      const flagged = TestBed.createComponent(PreviewOverflowProbeComponent);
      const root = flagged.nativeElement as HTMLElement;
      root.style.fontFamily = "Verdana, 'DejaVu Sans', sans-serif";
      flagged.componentInstance.rows[0].amount = amount;
      document.body.appendChild(root);
      try {
        flagged.detectChanges();
        TestBed.inject(FitTextRegistry).flush();

        const section = root.querySelector<HTMLElement>('[data-row-id="r1"] .amount-section')!;
        const text = section.querySelector<HTMLElement>('.amount-text')!;
        const flag = section.querySelector<HTMLElement>('.verify-flag')!;
        expect(flag).withContext('the flag beside the amount').not.toBeNull();
        expect(text.getBoundingClientRect().right)
          .withContext("the amount's right edge against its cell's, px")
          .toBeLessThanOrEqual(section.getBoundingClientRect().right + 1);
        expect(text.getBoundingClientRect().left - flag.getBoundingClientRect().right)
          .withContext('the room between the flag and the amount, px')
          .toBeGreaterThanOrEqual(4);
        expect(parseFloat(getComputedStyle(text).fontSize)).withContext("the amount's size, px").toBeGreaterThanOrEqual(12);
        expect(text.textContent).withContext('every digit').toContain(amount.toLocaleString('en'));
      } finally {
        root.remove();
        flagged.destroy();
      }
    });
  }

  it('keeps the currency chip and its fallen-back marker on the card', () => {
    const chip = el('.currency-chip');
    expect(chip.querySelector('.verify-flag'))
      .withContext('a fallen-back currency wears the marker')
      .not.toBeNull();
    expect(withinWidthOf(clip, chip)).withContext('currency chip inside the clip').toBeTrue();
    expect(chip.getBoundingClientRect().bottom)
      .withContext('chip inside the card it belongs to, the one place a currency the source never read is corrected')
      .toBeLessThanOrEqual(card.getBoundingClientRect().bottom + 1);
  });

  it('says the currency was not read in the chip\'s own accessible name', () => {
    const chip = el('.currency-chip');
    expect(chip.getAttribute('aria-label'))
      .withContext('the marker leads the chip name')
      .toMatch(/^import\.currencyFellBack\. /);
    expect(chip.getAttribute('aria-label'))
      .withContext('and the chip still says what it does')
      .toContain('import.setCurrency');
    expect(chip.querySelector('.verify-flag')?.getAttribute('aria-hidden'))
      .withContext('the marker icon is decorative')
      .toBe('true');
  });

  it('says the type was doubted in the toggle\'s own accessible name, inside the table\'s width', () => {
    const [flagged, plain] = Array.from(host.querySelectorAll<HTMLElement>('.type-toggle'));
    expect(flagged.getAttribute('aria-label'))
      .withContext('the flag leads the toggle name')
      .toMatch(/^import\.verifyType\. /);
    expect(flagged.getAttribute('aria-label'))
      .withContext('and the toggle still says what it shows')
      .toContain('common.expense');
    expect(flagged.querySelector('.verify-flag')?.getAttribute('aria-hidden'))
      .withContext('the flag icon is decorative')
      .toBe('true');
    expect(withinWidthOf(clip, flagged)).withContext('type toggle inside the clip').toBeTrue();
    expect(flagged.getBoundingClientRect().height)
      .withContext('type toggle tap target')
      .toBeGreaterThanOrEqual(40);
    expect(plain.querySelector('.verify-flag')).withContext('r2\'s type is not doubted').toBeNull();
    expect(flagged.getBoundingClientRect().width)
      .withContext('the flag costs the toggle no width')
      .toBeCloseTo(plain.getBoundingClientRect().width, 0);
  });

  it('keeps every suggestion chip, and its remove button, inside the card', () => {
    const extras = el('.card-extras');
    const chips = Array.from(host.querySelectorAll<HTMLElement>('.extra-chip'));
    expect(chips.length)
      .withContext('r1\'s assumed-date question, two currency offers (r1 with-country, r2 country-less), location plus three tags, r2\'s not-today question and r2\'s receipt country')
      .toBe(9);
    for (const chip of chips) {
      const remove = chip.querySelector('.extra-remove') as HTMLElement;
      expect(withinWidthOf(clip, chip))
        .withContext(`${chip.textContent?.trim()} inside the clip`)
        .toBeTrue();
      expect(withinWidthOf(clip, remove))
        .withContext(`remove button for ${chip.textContent?.trim()} reachable`)
        .toBeTrue();
      expect(withinWidthOf(extras, chip))
        .withContext(`${chip.textContent?.trim()} inside the strip`)
        .toBeTrue();
    }

    const accept = el('.currency-offer .extra-accept');
    expect(withinWidthOf(clip, accept)).withContext('accept inside the clip').toBeTrue();
    const hit = getComputedStyle(accept, '::after');
    expect(accept.getBoundingClientRect().height - parseFloat(hit.top) - parseFloat(hit.bottom))
      .withContext('accept hit area, glyph plus overhang: the offer\'s second control, on a chip kept chip-sized')
      .toBeGreaterThanOrEqual(40);

    const shortAccept = host.querySelectorAll<HTMLElement>('.currency-offer .extra-accept')[1];
    expect(withinWidthOf(clip, shortAccept)).withContext('country-less accept inside the clip').toBeTrue();
    const shortHit = getComputedStyle(shortAccept, '::after');
    expect(shortAccept.getBoundingClientRect().height - parseFloat(shortHit.top) - parseFloat(shortHit.bottom))
      .withContext('country-less accept hit area, glyph plus overhang: the one-line offer a fixed overhang taken from r1\'s two-line label would leave short')
      .toBeGreaterThanOrEqual(40);

    const list = host.querySelector('.transactions-list') as HTMLElement;
    expect(list.scrollWidth)
      .withContext('review list does not scroll sideways for the offer chip\'s label')
      .toBeLessThanOrEqual(list.clientWidth + 1);
  });

  it('wraps a long rule name rather than carrying it past the card', () => {
    const field = el('.recurring-link .mdc-form-field');
    const box = card.getBoundingClientRect();
    const contentRight = box.right - parseFloat(getComputedStyle(card).paddingRight);
    expect(field.getBoundingClientRect().right)
      .withContext('the link label stays inside the card\'s content box')
      .toBeLessThanOrEqual(contentRight + 1);
  });

  it('gives every new control a 40px tap target without fattening the chips', () => {
    expect(el('.currency-chip').getBoundingClientRect().height)
      .withContext('currency chip tap target')
      .toBeGreaterThanOrEqual(40);
    expect(el('.bulk-currency').getBoundingClientRect().height)
      .withContext('bulk currency button tap target')
      .toBeGreaterThanOrEqual(40);
    expect(el('.keep-dates').getBoundingClientRect().height)
      .withContext('keep all dates button tap target')
      .toBeGreaterThanOrEqual(40);

    const removes = Array.from(host.querySelectorAll<HTMLElement>('.extra-remove'));
    expect(removes.length)
      .withContext('two date questions, two currency offers, the location and the receipt country, and three tags')
      .toBe(9);
    for (const [i, remove] of removes.entries()) {
      const box = remove.getBoundingClientRect();
      const hit = getComputedStyle(remove, '::after');
      const where = `${remove.getAttribute('aria-label')} (${i + 1})`;
      expect(hit.content).withContext(`${where}: the hit area is generated`).not.toBe('none');
      expect(hit.position).withContext(`${where}: the hit area is placed by its insets`).toBe('absolute');
      expect(getComputedStyle(remove).position)
        .withContext(`${where}: the hit area is placed against the button`)
        .not.toBe('static');
      expect(box.height - parseFloat(hit.top) - parseFloat(hit.bottom))
        .withContext(`${where}: hit area height, glyph plus overhang`)
        .toBeGreaterThanOrEqual(40);
      expect(box.width - parseFloat(hit.left) - parseFloat(hit.right))
        .withContext(`${where}: hit area width, box plus overhang`)
        .toBeGreaterThanOrEqual(40);
    }

    expect(el('.extra-chip.tag-chip').getBoundingClientRect().height)
      .withContext('tag chip stays chip-sized')
      .toBeLessThanOrEqual(28);

    const offerChip = el('.currency-offer');
    expect(offerChip.getBoundingClientRect().height)
      .withContext('offer chip taller than a one-line chip because its label wrapped')
      .toBeGreaterThan(28);
    const acceptText = el('.currency-offer .extra-accept .extra-text');
    expect(acceptText.getBoundingClientRect().height)
      .withContext('the label really did take a second line rather than spilling past the chip')
      .toBeGreaterThan(20);
  });

  it('gives Notes a 40px target, with room for its focus outline inside the card', () => {
    const notes = Array.from(host.querySelectorAll<HTMLElement>('.add-notes-btn'));
    expect(notes.length).withContext('one per row, neither row has notes').toBe(2);
    for (const [i, button] of notes.entries()) {
      const box = button.getBoundingClientRect();
      expect(box.height).withContext(`row ${i + 1}: Notes tap target height`).toBeGreaterThanOrEqual(40);
      expect(box.width).withContext(`row ${i + 1}: Notes tap target width`).toBeGreaterThanOrEqual(40);
      expect(textLines(button.querySelector('span') as HTMLElement)).withContext(`row ${i + 1}: Notes on one line`).toBe(1);

      const reach = 2 + 3;
      const owner = button.closest('.transaction-card') as HTMLElement;
      const card = owner.getBoundingClientRect();
      expect(box.left - reach).withContext(`row ${i + 1}: the outline's start inside the card`).toBeGreaterThanOrEqual(card.left);
      expect(box.right + reach).withContext(`row ${i + 1}: the outline's end inside the card`).toBeLessThanOrEqual(card.right);
      expect(box.bottom + reach).withContext(`row ${i + 1}: the outline's foot inside the card`).toBeLessThanOrEqual(card.bottom);
    }
  });

  it('keeps both of the location chip\'s controls reachable, and its editor inside the card', () => {
    const hitHeight = (control: HTMLElement) => {
      const after = getComputedStyle(control, '::after');
      return control.getBoundingClientRect().height - parseFloat(after.top) - parseFloat(after.bottom);
    };
    const name = host.querySelector('[data-row-id="r1"] .place-name') as HTMLElement;
    const country = host.querySelector('[data-row-id="r1"] .extra-country') as HTMLElement;
    for (const control of [name, country]) {
      expect(withinWidthOf(clip, control))
        .withContext(`${control.className} inside the clip`)
        .toBeTrue();
      expect(hitHeight(control))
        .withContext(`${control.className} hit area, glyph plus overhang`)
        .toBeGreaterThanOrEqual(40);
    }
    expect(host.querySelector('[data-row-id="r2"] .extra-chip.country-chip'))
      .withContext('a country with no name is still a chip of its own')
      .not.toBeNull();

    const nameless = host.querySelector('[data-row-id="r2"] .country-chip .place-name') as HTMLElement;
    expect(country.querySelector('.country-name')).withContext('r1\'s country control holds its glyph alone').toBeNull();
    expect(nameless.querySelector('.extra-text')).withContext('r2\'s place name control holds its glyph alone').toBeNull();
    const glyphOnly = [
      ['r1\'s country control, on a chip with a name and no country', country],
      ['r2\'s place name control, on a chip with a country and no name', nameless],
    ] as const;
    for (const [shape, control] of glyphOnly) {
      const hit = getComputedStyle(control, '::after');
      expect(hit.content).withContext(`${shape}: the hit area is generated`).not.toBe('none');
      expect(hit.position).withContext(`${shape}: the hit area is placed by its insets`).toBe('absolute');
      expect(getComputedStyle(control).position)
        .withContext(`${shape}: the hit area is placed against the button`)
        .not.toBe('static');
      expect(control.getBoundingClientRect().width - parseFloat(hit.left) - parseFloat(hit.right))
        .withContext(`${shape}: hit area width, the glyph's box plus overhang`)
        .toBeGreaterThanOrEqual(40);
    }

    name.click();
    fixture.detectChanges();

    const input = host.querySelector('[data-row-id="r1"] .place-input') as HTMLElement;
    expect(input).withContext('the trigger opened an input').not.toBeNull();
    expect(withinWidthOf(clip, input)).withContext('the place editor inside the clip').toBeTrue();
    expect(card.scrollWidth)
      .withContext('nothing hiding past the card\'s right edge while a place name is being typed')
      .toBeLessThanOrEqual(card.clientWidth + 1);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    (host.querySelector('[data-row-id="r1"] .extra-country') as HTMLElement).click();
    fixture.detectChanges();
    const japan = Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item'))
      .find(item => item.textContent?.trim() === 'Japan');
    expect(japan).withContext('Japan in r1\'s country menu').toBeDefined();
    japan?.click();
    fixture.detectChanges();

    const named = (host.querySelector('[data-row-id="r1"] .place-name') as HTMLElement).closest('.extra-chip') as HTMLElement;
    expect(named.querySelector('.place-name .extra-text'))
      .withContext('r1\'s chip still holds its name')
      .not.toBeNull();
    expect(named.querySelector('.extra-country .country-name')?.textContent?.trim())
      .withContext('r1\'s chip now names its country beside the name')
      .toBe('Japan');
    const both = chipHitBoxes(named);
    expect(both.length).withContext('r1\'s location chip: its place name, its country and its removal').toBe(3);
    const [, countryHit] = both;
    expect(countryHit.right - countryHit.left)
      .withContext('r1\'s country control, on a chip with a name and a country: hit area width, the name\'s box plus overhang')
      .toBeGreaterThanOrEqual(40);
    expectDisjoint(both, (i, j) => `r1's location chip with a name and a country: hit areas ${i} and ${j} are disjoint`);
  });

  it('gives the unset place and country buttons a 40px tap span both ways in a 320px box at text size 1.3', () => {
    const unset = () => [
      ['the place button of a chip with a country and no place', el('[data-row-id="r2"] .country-chip .place-name')],
      ['the country button of a chip with a place and no country', el('[data-row-id="r1"] .extra-country')],
    ] as const;
    const glyphSize = () =>
      unset().map(([, button]) => parseFloat(getComputedStyle(button.querySelector('mat-icon')!).fontSize));
    const unscaled = glyphSize();
    const toHundredth = (px: number) => Math.round(px * 100) / 100;
    try {
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      clip.style.width = '320px';
      fixture.detectChanges();
      TestBed.inject(FitTextRegistry).flush();

      expect(clip.getBoundingClientRect().width).withContext('the host\'s width').toBe(320);
      glyphSize().forEach((size, i) =>
        expect(size / unscaled[i]).withContext(`${unset()[i][0]}: its glyph at text size 1.3`).toBeCloseTo(1.3, 2));

      for (const [shape, button] of unset()) {
        const hit = getComputedStyle(button, '::after');
        expect(hit.content).withContext(`${shape}: the span is generated`).not.toBe('none');
        expect(hit.position).withContext(`${shape}: the span is placed by its insets`).toBe('absolute');
        expect(getComputedStyle(button).position)
          .withContext(`${shape}: the span is placed against the button`)
          .not.toBe('static');
        const box = button.getBoundingClientRect();
        expect(toHundredth(box.width - parseFloat(hit.left) - parseFloat(hit.right)))
          .withContext(`${shape}: span width, past the four decimals a computed inset is printed to`)
          .toBeGreaterThanOrEqual(40);
        expect(toHundredth(box.height - parseFloat(hit.top) - parseFloat(hit.bottom)))
          .withContext(`${shape}: span height, past the four decimals a computed inset is printed to`)
          .toBeGreaterThanOrEqual(40);
      }
    } finally {
      document.documentElement.style.removeProperty('--app-font-scale');
    }
  });

  it('carries the add trigger on every row, and its editor, inside the table\'s width', () => {
    const adds = Array.from(host.querySelectorAll<HTMLElement>('.extra-add'));
    expect(adds.length).withContext('three per row: add tag, split and remove').toBe(6);
    for (const add of adds) {
      expect(add.getBoundingClientRect().height)
        .withContext('add trigger tap target')
        .toBeGreaterThanOrEqual(40);
      expect(withinWidthOf(clip, add)).withContext('add trigger inside the clip').toBeTrue();
    }
    expect(host.querySelector('[data-row-id="r1"] .remove-trigger')).not.toBeNull();
    expect(host.querySelector('[data-row-id="r2"] .remove-trigger')).withContext('flagged too').not.toBeNull();

    (host.querySelector('[data-row-id="r1"] .tag-add') as HTMLElement).click();
    fixture.detectChanges();
    const input = host.querySelector('[data-row-id="r1"] .tag-input') as HTMLElement;
    expect(input).withContext('the trigger opened an input').not.toBeNull();
    expect(withinWidthOf(clip, input)).withContext('the tag input inside the clip').toBeTrue();
    expect(card.scrollWidth)
      .withContext('nothing hiding past the card\'s right edge while a tag is being typed')
      .toBeLessThanOrEqual(card.clientWidth + 1);
  });

  it('does not carry the chips beside it up to its own height', () => {
    clip.style.width = '2400px';
    fixture.detectChanges();

    const trigger = host.querySelector('[data-row-id="r1"] .tag-add') as HTMLElement;
    const beside = Array.from(host.querySelectorAll<HTMLElement>('[data-row-id="r1"] .extra-chip.tag-chip'))
      .filter(chip => Math.abs(chip.getBoundingClientRect().top - trigger.getBoundingClientRect().top) < 1);
    expect(beside.length)
      .withContext('the trigger really does share a line with a chip here, so there is something to stretch')
      .toBeGreaterThan(0);
    for (const chip of beside) {
      expect(chip.getBoundingClientRect().height)
        .withContext(`tag chip "${chip.textContent?.trim()}" stays chip-sized beside the trigger`)
        .toBeLessThanOrEqual(28);
    }

    const label = host.querySelector('[data-row-id="r1"] .category-name') as HTMLElement;
    const caret = host.querySelector('[data-row-id="r1"] .dropdown-icon') as HTMLElement;
    expect(!!(label.compareDocumentPosition(caret) & Node.DOCUMENT_POSITION_FOLLOWING))
      .withContext('caret after the category label in DOM order')
      .toBeTrue();
    expect(caret.getBoundingClientRect().left)
      .withContext('caret paints after the label')
      .toBeGreaterThanOrEqual(label.getBoundingClientRect().right - 1);

    expect(getComputedStyle(caret).display)
      .withContext('the caret shows where the card is wide')
      .not.toBe('none');
  });

  it('the caret trails the name under RTL too', () => {
    clip.style.width = '2400px';
    clip.setAttribute('dir', 'rtl');
    fixture.detectChanges();

    const label = host.querySelector('[data-row-id="r1"] .category-name') as HTMLElement;
    const caret = host.querySelector('[data-row-id="r1"] .dropdown-icon') as HTMLElement;
    const labelRect = label.getBoundingClientRect();
    const caretRect = caret.getBoundingClientRect();
    expect([labelRect.left, caretRect.right].every(Number.isFinite))
      .withContext('label and caret both resolve to real edges under rtl')
      .toBeTrue();
    expect(caretRect.right)
      .withContext('caret trails the name under rtl too')
      .toBeLessThanOrEqual(labelRect.left + 1);
  });

  it('puts the date on a control of its own without wedging the picker between the chips', () => {
    const dates = Array.from(host.querySelectorAll<HTMLElement>('.date-chip'));
    expect(dates.map(date => date.tagName)).withContext('one button per row').toEqual(['BUTTON', 'BUTTON']);
    expect(dates[0].classList.contains('not-today')).withContext('r1 is outside the attention set').toBeFalse();
    expect(dates[1].classList.contains('not-today')).withContext('r2 is the receipt row dated another day').toBeTrue();
    for (const date of dates) {
      expect(date.getBoundingClientRect().height).withContext('date button tap target').toBeGreaterThanOrEqual(40);
      expect(withinWidthOf(clip, date)).withContext('date button inside the clip').toBeTrue();
    }

    const meta = el('.meta-info');
    for (const selector of ['.date-chip', '.currency-chip', '.type-toggle']) {
      expect(withinWidthOf(clip, meta.querySelector(selector) as HTMLElement))
        .withContext(`${selector} inside the clip`)
        .toBeTrue();
    }
    expect(meta.scrollWidth)
      .withContext('the meta row wraps rather than overflowing')
      .toBeLessThanOrEqual(meta.clientWidth + 1);

    expect(meta.querySelector('.picker-anchor, mat-datepicker'))
      .withContext('the picker pair sits after the meta row, not in it')
      .toBeNull();
    for (const selector of ['.picker-anchor', 'mat-datepicker']) {
      expect((card.querySelector(selector) as HTMLElement).getClientRects().length)
        .withContext(`${selector} has no box`)
        .toBe(0);
    }
    const dateBox = dates[0].getBoundingClientRect();
    const currencyBox = (meta.querySelector('.currency-chip') as HTMLElement).getBoundingClientRect();
    const gap = currencyBox.top >= dateBox.bottom - 0.5
      ? currencyBox.top - dateBox.bottom
      : currencyBox.left - dateBox.right;
    expect(gap).withContext('date and currency chips 6px apart, nothing between them').toBeCloseTo(6, 0);
  });

  it('puts the description and the amount on controls without widening the card', () => {
    const description = el('.description-section .inline-edit');
    const amount = el('.amount-section .inline-edit');
    for (const [name, trigger] of [['description', description], ['amount', amount]] as const) {
      expect(trigger.tagName).withContext(`${name} is a control`).toBe('BUTTON');
      expect(trigger.getBoundingClientRect().height)
        .withContext(`${name} trigger tap target`)
        .toBeGreaterThanOrEqual(40);
      expect(withinWidthOf(clip, trigger)).withContext(`${name} trigger inside the clip`).toBeTrue();
    }
  });

  it('puts the overrule on the badge as a 40px control that stays clear of the description', () => {
    const clear = host.querySelector('[data-row-id="r2"] .duplicate-clear') as HTMLElement;
    expect(clear).withContext('r2 is the flagged row').not.toBeNull();
    expect(getComputedStyle(clear, '::after').content)
      .withContext('the box is the whole hit area: an overhang below the glyph would land on the description trigger beneath the badge')
      .toBe('none');
    expect(getComputedStyle(clear.querySelector('mat-icon')!).fontSize)
      .withContext('the overrule\'s glyph keeps its own size, its rule nested under the badge\'s: at equal specificity a reorder alone would hand it the badge\'s')
      .toBe('16px');
    const box = clear.getBoundingClientRect();
    expect(box.height).withContext('overrule tap target height').toBeGreaterThanOrEqual(40);
    expect(box.width).withContext('overrule tap target width').toBeGreaterThanOrEqual(40);
    expect(withinWidthOf(clip, clear)).withContext('overrule inside the clip').toBeTrue();

    const description = (host.querySelector('[data-row-id="r2"] .description-text') as HTMLElement).getBoundingClientRect();
    const overlapX = Math.min(box.right, description.right) - Math.max(box.left, description.left);
    const overlapY = Math.min(box.bottom, description.bottom) - Math.max(box.top, description.top);
    expect(Math.min(overlapX, overlapY))
      .withContext('the overrule and the description trigger are disjoint, measured here since the row-below pass reads only `.card-extras`')
      .toBeLessThanOrEqual(0.5);
  });

  it('marks both triggers as controls without waiting for a pointer', () => {
    for (const selector of ['.description-section .inline-edit', '.amount-section .inline-edit']) {
      const style = getComputedStyle(el(selector));
      expect(style.borderBlockEndStyle).withContext(`${selector} underline`).toBe('dotted');
      expect(style.borderBlockEndColor)
        .withContext(`${selector} underline is visible before anything is hovered`)
        .not.toBe('rgba(0, 0, 0, 0)');
    }
  });

  it('keeps the card inside its width with either editor open', () => {
    for (const selector of ['.description-section .inline-edit', '.amount-section .inline-edit', '.split-trigger']) {
      el(selector).click();
      fixture.detectChanges();

      const box = host.querySelector('.transaction-card .inline-input') as HTMLElement;
      expect(box).withContext(`${selector} opened an input`).not.toBeNull();
      expect(withinWidthOf(clip, box)).withContext(`${selector}'s input inside the clip`).toBeTrue();
      expect(card.scrollWidth)
        .withContext(`nothing hiding past the card's right edge while editing via ${selector}`)
        .toBeLessThanOrEqual(card.clientWidth + 1);

      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
    }
  });

  it('keeps the refusal under the split editor inside the table\'s width', () => {
    el('.split-trigger').click();
    fixture.detectChanges();
    const box = host.querySelector('.transaction-card .split-input') as HTMLInputElement;
    box.value = '9999999';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    const message = host.querySelector('.transaction-card .amount-error') as HTMLElement | null;
    expect(box.getAttribute('aria-invalid')).withContext('more than r1 carries, refused').toBe('true');
    expect(message).withContext('the refusal is standing').not.toBeNull();
    expect(withinWidthOf(clip, message!)).withContext('the message inside the clip').toBeTrue();
    expect(card.scrollWidth)
      .withContext('nothing hiding past the card\'s right edge with the refusal showing')
      .toBeLessThanOrEqual(card.clientWidth + 1);
  });

  it('never lets one chip\'s tap target reach into the row below', () => {
    const hits = chipHitBoxes();

    expect(new Set(hits.map(h => Math.round(h.top))).size)
      .withContext('the chips really did wrap, so there are rows to collide')
      .toBeGreaterThan(1);

    expectDisjoint(hits, (i, j) => `hit areas ${i} and ${j} are disjoint`);
  });

  it('keeps the add-tag and split triggers clear of the chip row below them', () => {
    const chipHits = chipHitBoxes();
    const triggers = Array.from(host.querySelectorAll<HTMLElement>('.extra-add')).map(add => add.getBoundingClientRect());
    expect(chipHits.length).withContext('there are chips here to stay clear of').toBeGreaterThan(0);
    expect(triggers.length).withContext('there are add triggers here to keep clear').toBeGreaterThan(0);

    expectClearOf(triggers, chipHits);
  });

  it('keeps every hit box apart under RTL too', () => {
    clip.setAttribute('dir', 'rtl');
    fixture.detectChanges();
    const registry = TestBed.inject(FitTextRegistry);
    fixture.debugElement
      .queryAll(By.directive(FitTextDirective))
      .forEach(d => registry.markDirty(d.injector.get(FitTextDirective)));
    registry.flush();

    const hits = chipHitBoxes();
    for (const hit of hits) {
      expect([hit.top, hit.bottom, hit.left, hit.right].every(Number.isFinite))
        .withContext('every hit box inset resolves to a real value under rtl too')
        .toBeTrue();
    }

    expectDisjoint(hits, (i, j) => `hit areas ${i} and ${j} are disjoint`);
    const triggers = Array.from(host.querySelectorAll<HTMLElement>('.extra-add')).map(add => add.getBoundingClientRect());
    expectClearOf(triggers, hits);

    const hitBox = (control: HTMLElement) => {
      const r = control.getBoundingClientRect();
      const after = getComputedStyle(control, '::after');
      return {
        top: r.top + parseFloat(after.top),
        bottom: r.bottom - parseFloat(after.bottom),
        left: r.left + parseFloat(after.left),
        right: r.right - parseFloat(after.right),
      };
    };
    const placeName = hitBox(host.querySelector('[data-row-id="r1"] .place-name') as HTMLElement);
    const country = hitBox(host.querySelector('[data-row-id="r1"] .extra-country') as HTMLElement);
    expectDisjoint([placeName, country], () => 'the location chip\'s place name and its country control are disjoint');
  });

  it('carries a merge trigger on every row once they share a currency, inside the table\'s width', () => {
    (host.querySelector('[data-row-id="r2"] .duplicate-clear') as HTMLElement).click();
    fixture.detectChanges();
    (host.querySelector('[data-row-id="r2"] .currency-chip') as HTMLElement).click();
    fixture.detectChanges();
    const jpyOption = Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item'))
      .find(item => item.textContent?.includes('JPY'));
    jpyOption!.click();
    fixture.detectChanges();

    const chipHits = chipHitBoxes();
    const triggers = Array.from(host.querySelectorAll<HTMLElement>('.merge-trigger'));
    expect(chipHits.length).withContext('there are chips here to stay clear of').toBeGreaterThan(0);
    expect(triggers.length).withContext('one per row now both are JPY').toBe(2);

    for (const trigger of triggers) {
      const box = trigger.getBoundingClientRect();
      expect(withinWidthOf(clip, trigger)).withContext('merge trigger inside the clip').toBeTrue();
      expect(box.height).withContext('merge trigger tap target').toBeGreaterThanOrEqual(40);
      for (const hit of chipHits) {
        const overlapX = Math.min(box.right, hit.right) - Math.max(box.left, hit.left);
        const overlapY = Math.min(box.bottom, hit.bottom) - Math.max(box.top, hit.top);
        expect(Math.min(overlapX, overlapY))
          .withContext('merge trigger and a chip\'s hit area are disjoint')
          .toBeLessThanOrEqual(0.5);
      }
    }

    expect(card.scrollWidth)
      .withContext('nothing hiding past the card\'s right edge with the merge trigger showing')
      .toBeLessThanOrEqual(card.clientWidth + 1);
  });

  it('marks the code the row is already on in the currency menu', () => {
    (el('.currency-chip')).click();
    fixture.detectChanges();

    const panel = document.querySelector('.mat-mdc-menu-panel') as HTMLElement;
    const items = Array.from(panel.querySelectorAll<HTMLElement>('.mat-mdc-menu-item'));
    const current = items.find(item => item.classList.contains('current'));
    const other = items.find(item => !item.classList.contains('current'));

    expect(current?.textContent).withContext('the row is on JPY').toContain('JPY');
    const weightOf = (item: HTMLElement | undefined) =>
      getComputedStyle(item?.querySelector('.option-label') as HTMLElement).fontWeight;
    expect(Number(weightOf(current)))
      .withContext('current code is weighted')
      .toBeGreaterThan(Number(weightOf(other)));
  });

  it('carries the add-a-row control under the list, inside the table\'s width', () => {
    const add = el('.add-row');
    expect(host.querySelectorAll('.add-row').length).withContext('one for the list').toBe(1);
    expect(add.getBoundingClientRect().height)
      .withContext('add a row tap target')
      .toBeGreaterThanOrEqual(40);
    expect(withinWidthOf(clip, add)).withContext('add a row inside the clip').toBeTrue();

    const list = host.querySelector('.transactions-list') as HTMLElement;
    expect(list.contains(add)).withContext('not inside the rows\' scroller').toBeFalse();
    expect(add.getBoundingClientRect().top)
      .withContext('under the list rather than inside a card')
      .toBeGreaterThanOrEqual(list.getBoundingClientRect().bottom - 1);
  });

  it('caps the list at its fold only where there is more than one card to scroll past', () => {
    const list = host.querySelector('.transactions-list') as HTMLElement;
    expect(getComputedStyle(list).maxHeight).withContext('two rows keep the fold').not.toBe('none');

    const lone = TestBed.createComponent(LoneCardProbeComponent);
    const loneHost = lone.nativeElement as HTMLElement;
    document.body.appendChild(loneHost);
    try {
      lone.detectChanges();
      TestBed.inject(FitTextRegistry).flush();
      const loneList = loneHost.querySelector('.transactions-list') as HTMLElement;
      expect(loneHost.querySelectorAll('.transaction-card').length).toBe(1);
      expect(getComputedStyle(loneList).maxHeight).withContext('one row has no fold').toBe('none');
      expect(loneList.scrollHeight)
        .withContext('the one card is shown whole, with nothing to scroll inside the list')
        .toBeLessThanOrEqual(loneList.clientHeight + 1);
    } finally {
      loneHost.remove();
    }
  });

  it('keeps the bulk currency button and the count badge on the header', () => {
    const header = el('.table-header');
    expect(header.scrollWidth)
      .withContext('nothing hiding past the header\'s right edge')
      .toBeLessThanOrEqual(header.clientWidth + 1);
    expect(withinWidthOf(clip, el('.bulk-currency')))
      .withContext('bulk currency button inside the clip')
      .toBeTrue();
    expect(withinWidthOf(clip, el('.keep-dates')))
      .withContext('keep all dates button inside the clip')
      .toBeTrue();
    expect(withinWidthOf(clip, el('.selected-badge')))
      .withContext('count badge inside the clip')
      .toBeTrue();
  });

  it('lets a long category name yield on the phone card', () => {
    fixture.componentInstance.categories.set([
      {
        id: 'food',
        userId: null,
        name: 'Groceries & household supplies',
        icon: 'shopping_cart',
        color: '#2e7d32',
        type: 'expense',
        order: 0,
        isActive: true,
        isDefault: true,
      },
    ]);
    fixture.detectChanges();
    const registry = TestBed.inject(FitTextRegistry);
    fixture.debugElement
      .queryAll(By.directive(FitTextDirective))
      .forEach(d => registry.markDirty(d.injector.get(FitTextDirective)));
    registry.flush();

    const label = host.querySelector('[data-row-id="r1"] .category-name') as HTMLElement;
    expect(label.textContent?.trim())
      .withContext('the long category name actually reached the chip rather than the Unknown fallback')
      .toBe('Groceries & household supplies');

    const list = host.querySelector('.transactions-list') as HTMLElement;
    const scrollbarWidth = list.getBoundingClientRect().width - list.clientWidth;
    expect(getComputedStyle(list).borderInlineStartWidth)
      .withContext('the scrollbar subtraction below only equals the scrollbar when the list has no border')
      .toBe('0px');
    expect(Math.abs(card.getBoundingClientRect().width - (234 - scrollbarWidth)))
      .withContext('the card at the 256px table less its two 1px borders, the list\'s 10px padding a side and the scrollbar the list reads back, so drift is visible')
      .toBeLessThanOrEqual(1);
    expect(card.scrollWidth)
      .withContext('nothing hiding past the card\'s right edge for a long category name')
      .toBeLessThanOrEqual(card.clientWidth + 1);
    expect(withinWidthOf(clip, el('[data-row-id="r1"] .category-button')))
      .withContext('category chip inside the clip')
      .toBeTrue();

    expect(label.scrollWidth)
      .withContext('the label\'s own box, appFitText\'s contract')
      .toBeLessThanOrEqual(label.clientWidth + 1);
    expect(parseFloat(getComputedStyle(label).fontSize))
      .withContext('scaled no further than the 12px floor')
      .toBeGreaterThanOrEqual(12);

    const caret = host.querySelector('[data-row-id="r1"] .dropdown-icon') as HTMLElement;
    expect(getComputedStyle(caret).display)
      .withContext('the caret yields at phone width')
      .toBe('none');

    const rects = document.createRange();
    rects.selectNodeContents(label);
    expect(rects.getClientRects().length)
      .withContext('the long name wraps on the chip in three lines at most')
      .toBeLessThanOrEqual(3);
  });
});

describe('overflow guard: the currency offer label\'s ink, not just its box', () => {
  @Component({
    standalone: true,
    imports: [TransactionPreviewTableComponent],
    template: `
      <div class="narrow">
        <app-transaction-preview-table [transactions]="rows" [categories]="[]" />
      </div>
    `,
    styles: ['.narrow { width: 256px; overflow: hidden; }'],
  })
  class InkOverflowProbeComponent {
    readonly rows: CategorizedImportTransaction[] = [
      {
        id: 'r1',
        description: 'Coffee',
        amount: 500,
        currency: 'USD',
        currencyFellBack: true,
        date: new Date('2026-06-01'),
        type: 'expense',
        suggestedCategoryId: 'food',
        categoryConfidence: 0.8,
        isDuplicate: false,
        selected: true,
        currencySuggestion: { code: 'EUR', reason: 'session' },
      },
    ];
  }

  const UNBREAKABLE_LABEL = 'unbreakable'.repeat(8);

  let fixture: ComponentFixture<InkOverflowProbeComponent>;
  let host: HTMLElement;
  let card: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InkOverflowProbeComponent],
      providers: [
        {
          provide: TranslationService,
          useValue: {
            t: (key: string, params?: Record<string, string | number>) =>
              key === 'import.currencySuggested' && params
                ? UNBREAKABLE_LABEL
                : key === 'common.unknownCategory'
                  ? 'Unknown'
                  : params
                    ? `${key} ${Object.values(params).join(' ')}`
                    : echoKey(key),
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            getSupportedCurrencies: () => [{ code: 'USD', nameKey: 'currencies.usd', symbol: '$' }],
            getCurrencyInfo: () => undefined,
            formatCurrency: (amount: number, code: string) =>
              new Intl.NumberFormat('en', { style: 'currency', currency: code }).format(amount),
          },
        },
        { provide: CurrencyChoiceSessionService, useValue: { remember: () => undefined, current: () => null, clear: () => undefined } },
        provideNoMotion(),
        provideNativeDateAdapter(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InkOverflowProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    TestBed.inject(FitTextRegistry).flush();
    card = host.querySelector('.transaction-card') as HTMLElement;
  });

  afterEach(() => host.remove());

  it('keeps the offer label\'s painted ink inside the card, not just its box', () => {
    const textEl = host.querySelector('.currency-offer .extra-accept .extra-text') as HTMLElement;
    expect(textEl.textContent?.trim())
      .withContext('the unbreakable token actually rendered, so a failure below is the wrap setting and nothing else')
      .toBe(UNBREAKABLE_LABEL);

    const textNode = textEl.firstChild as Text;
    const range = document.createRange();
    range.selectNodeContents(textNode);
    const inkRight = Math.max(...Array.from(range.getClientRects()).map(r => r.right));

    const box = card.getBoundingClientRect();
    const contentRight = box.right - parseFloat(getComputedStyle(card).paddingRight);

    expect(inkRight)
      .withContext('the label\'s painted text stays inside the card\'s content edge, not just its own box')
      .toBeLessThanOrEqual(contentRight + 1);
  });
});
