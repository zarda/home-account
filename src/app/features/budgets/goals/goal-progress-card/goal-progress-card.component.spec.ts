import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';

import { GoalProgressCardComponent } from './goal-progress-card.component';
import { CurrencyService } from '../../../../core/services/currency.service';
import { Goal } from '../../../../models';
import { INTL_LOCALES, TranslationService } from '../../../../core/services/translation.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import {
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  channels,
  createLocaleFormatStub,
  createTranslationStub,
  expectIndicatorInEveryPalette,
  expectPainted,
  headingOutline,
  holdsShownWords,
  iconBox,
  iconSquare,
  inPalette,
  keepThePageWhereFound,
  paintedBackground,
  paintedColor,
  PALETTES,
  pinToggleFace,
  provideNoMotion,
  ratio,
  settleAnimations,
  textLines,
  tokenValue,
  type TranslationStub,
  withTheme,
  expectToken,
} from '../../../../core/services/testing';

function goalOf(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'g1',
    userId: 'user123',
    kind: 'saving',
    name: 'Emergency fund',
    targetAmount: 3000,
    contributedAmount: 750,
    currency: 'USD',
    isActive: true,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides
  };
}

describe('GoalProgressCardComponent', () => {
  let fixture: ComponentFixture<GoalProgressCardComponent>;
  let component: GoalProgressCardComponent;

  function goal(overrides: Partial<Goal> = {}): Goal {
    return {
      id: 'g1',
      userId: 'user123',
      kind: 'saving',
      name: 'Emergency fund',
      targetAmount: 3000,
      contributedAmount: 750,
      currency: 'USD',
      isActive: true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      ...overrides
    };
  }

  beforeEach(async () => {
    const mockCurrency = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    mockCurrency.formatCurrency.and.callFake(
      (amount: number, code: string) => `${code} ${amount}`
    );

    await TestBed.configureTestingModule({
      imports: [GoalProgressCardComponent],
      providers: [{ provide: CurrencyService, useValue: mockCurrency }, provideNoMotion()],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(GoalProgressCardComponent, { set: { template: '<div></div>' } })
      .compileComponents();

    fixture = TestBed.createComponent(GoalProgressCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('goal', goal());
    fixture.detectChanges();
  });

  it('computes percentage, capped bar value, and remaining', () => {
    expect(component.percentage()).toBe(25);
    expect(component.barValue()).toBe(25);
    expect(component.remaining()).toBe(2250);
    expect(component.reached()).toBeFalse();
  });

  it('caps the bar at 100 but keeps the true percentage', () => {
    fixture.componentRef.setInput('goal', goal({ contributedAmount: 4500 }));
    fixture.detectChanges();

    expect(component.percentage()).toBe(150);
    expect(component.barValue()).toBe(100);
    expect(component.remaining()).toBe(0);
    expect(component.reached()).toBeTrue();
  });

  it('reads progress as manual plus linked, on every figure at once', () => {
    fixture.componentRef.setInput('goal', goal({ linkedAmount: 750 }));
    fixture.detectChanges();

    expect(component.progressAmount()).toBe(1500);
    expect(component.percentage()).toBe(50);
    expect(component.remaining()).toBe(1500);
    expect(component.reached()).toBeFalse();
  });

  it('reaches the target on linked money alone', () => {
    fixture.componentRef.setInput('goal', goal({ contributedAmount: 0, linkedAmount: 3000 }));
    fixture.detectChanges();

    expect(component.reached()).toBeTrue();
    expect(component.remaining()).toBe(0);
  });

  it('exposes the linked share only when there is one', () => {
    expect(component.linkedAmount()).toBe(0);

    fixture.componentRef.setInput('goal', goal({ linkedAmount: 120 }));
    fixture.detectChanges();
    expect(component.linkedAmount()).toBe(120);
  });

  it('counts checked items for a project', () => {
    fixture.componentRef.setInput(
      'goal',
      goal({
        kind: 'project',
        items: [
          { name: 'Flights', amount: 800, done: true },
          { name: 'Hotel', amount: 1200, done: false }
        ]
      })
    );
    fixture.detectChanges();

    expect(component.doneCount()).toBe(1);
    expect(component.kindIcon()).toBe('flag');
  });

  it('emits viewTransactions when the button is activated', () => {
    let emitted = 0;
    component.viewTransactions.subscribe(() => emitted++);

    component.viewTransactions.emit();

    expect(emitted).toBe(1);
  });

  it('emits toggleItem with the item position and next state', () => {
    const emitted: { index: number; done: boolean }[] = [];
    component.toggleItem.subscribe(event => emitted.push(event));

    component.onItemToggled(1, true);

    expect(emitted).toEqual([{ index: 1, done: true }]);
  });
});

describe('GoalProgressCardComponent, through its own template', () => {
  let fixture: ComponentFixture<GoalProgressCardComponent>;
  let component: GoalProgressCardComponent;
  let translation: TranslationStub;

  function card(overrides: Partial<Goal> = {}): void {
    fixture.componentRef.setInput('goal', goalOf(overrides));
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const button = (label: string): HTMLButtonElement | undefined =>
    (Array.from(el().querySelectorAll('button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );

  beforeEach(async () => {
    const mockCurrency = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    mockCurrency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount}`);
    translation = createTranslationStub();

    await TestBed.configureTestingModule({
      imports: [GoalProgressCardComponent],
      providers: [
        { provide: CurrencyService, useValue: mockCurrency },
        { provide: TranslationService, useValue: translation },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(GoalProgressCardComponent);
    component = fixture.componentInstance;
  });

  it('reads the goal on one line: contributed, target and percentage', () => {
    card();

    expect(text('.goal-name')).toBe('Emergency fund');
    expect(text('.contributed')).toBe('USD 750');
    expect(text('.target')).toBe('/ USD 3000');
    expect(text('.percentage')).toBe('25%');
    expect(text('.kind-icon')).toBe('savings');
  });

  it('names the goal in an h2, one level under the page', () => {
    card({ kind: 'project', items: [{ name: 'Deposit', amount: 100, done: false }] });

    const outline = headingOutline(el());
    expect(outline).toEqual(['h2 Emergency fund']);
    expect(el().querySelector('.goal-name')?.tagName).toBe('H2');
  });

  it('carries a project goal\'s own icon', () => {
    card({ kind: 'project' });

    expect(text('.kind-icon')).toBe('flag');
  });

  it('shows the remaining amount until the goal is reached, then the note', () => {
    card();
    expect(text('.status')).toBe('goal.remaining:{"amount":"USD 2250"}');
    expect(el().querySelector('.reached-note')).toBeNull();
    expect(el().querySelector('.goal-card')?.classList).not.toContain('reached');

    card({ contributedAmount: 3000 });
    expect(text('.reached-note')).toContain('goal.reached');
    expect(el().querySelector('.goal-card')?.classList).toContain('reached');
  });

  it('clamps the bar while the number keeps the overshoot', () => {
    card({ contributedAmount: 4500 });

    const bar = el().querySelector('mat-progress-bar') as HTMLElement;
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(text('.percentage')).toBe('150%');
  });

  it("names the progress bar with the goal's own name and percentage", () => {
    card();

    const bar = el().querySelector('mat-progress-bar') as HTMLElement;
    expect(bar.getAttribute('aria-label')).toBe('goals.progressLabel:{"name":"Emergency fund","percent":25}');
  });

  it('names the linked share and offers its transactions only once linked money exists', () => {
    card();
    expect(el().querySelector('.linked-breakdown')).toBeNull();
    expect(button('goal.viewTransactions')).toBeUndefined();

    card({ linkedAmount: 750 });
    expect(text('.linked-breakdown')).toBe(
      'goal.linkedBreakdown:{"manual":"USD 750","linked":"USD 750"}'
    );
    expect(button('goal.viewTransactions')).toBeDefined();
  });

  it('shows the target date only when the goal carries one', () => {
    card();
    expect(el().querySelector('.goal-date')).toBeNull();

    card({ targetDate: Timestamp.fromDate(new Date('2026-12-01T00:00:00Z')) });
    expect(text('.goal-date')).toContain('2026-12-01');
  });

  it('renders the checklist and reports its done count', () => {
    card({
      items: [
        { name: 'Deposit', amount: 100, done: true },
        { name: 'Transfer', amount: 200, done: false }
      ]
    });

    expect(text('.items-count')).toBe('goal.itemsDone:{"done":1,"total":2}');
    expect(
      Array.from(el().querySelectorAll('.item-label')).map(n => n.textContent?.trim())
    ).toEqual(['Deposit', 'Transfer']);
    expect(el().querySelectorAll('.item-label.done').length).toBe(1);
  });

  it('emits the item index and its new state when a checkbox is ticked', () => {
    const emitted: { index: number; done: boolean }[] = [];
    component.toggleItem.subscribe(e => emitted.push(e));
    card({
      items: [
        { name: 'Deposit', amount: 100, done: false },
        { name: 'Transfer', amount: 200, done: false }
      ]
    });

    const second = el().querySelectorAll('mat-checkbox input')[1] as HTMLInputElement;
    second.click();
    fixture.detectChanges();

    expect(emitted).toEqual([{ index: 1, done: true }]);
  });

  it('emits edit, delete and contribute from their own controls', () => {
    const seen: string[] = [];
    component.edit.subscribe(() => seen.push('edit'));
    component.delete.subscribe(() => seen.push('delete'));
    component.contribute.subscribe(() => seen.push('contribute'));
    card();

    const [edit, remove] = Array.from(el().querySelectorAll<HTMLButtonElement>('.goal-actions button'));
    edit.click();
    remove.click();
    button('goal.contribute')?.click();

    expect(seen).toEqual(['edit', 'delete', 'contribute']);
  });

  /**
   * The goals page stamps one card per goal, so each card's Edit and Delete,
   * and the View Transactions and Contribute at its foot, name the goal they
   * act on, in the words the card's header shows. The two at the foot show
   * words of their own, and a name that a voice user speaks has to hold
   * those words whole (WCAG 2.5.3), read without regard to case in the
   * reader's own locale; so tc reads 檢視交易：「…」 rather than wrapping the
   * name inside 檢視…的交易. The card carries linked money, so View
   * Transactions renders. The catalog stub goes in before the first render,
   * so the pipe never caches an echoed key.
   */
  const footNames = {
    en: ['View Transactions for Japan trip', 'Contribute to Japan trip'],
    ja: ['「Japan trip」の取引を表示', '「Japan trip」に積み立てる'],
    tc: ['檢視交易：「Japan trip」', '存入「Japan trip」'],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names its Edit, Delete, View Transactions and Contribute by the goal in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      Object.assign(translation, catalogTranslationStub(locale));
      card({ name: 'Japan trip', linkedAmount: 120 });

      expect(text('.goal-name')).toBe('Japan trip');
      expect(Array.from(el().querySelectorAll('.goal-actions button')).map(accessibleName)).toEqual([
        t('goal.editNamed', { name: 'Japan trip' }),
        t('goal.deleteNamed', { name: 'Japan trip' }),
      ]);

      const foot = Array.from(el().querySelectorAll<HTMLButtonElement>('mat-card-actions button'));
      expect(foot.length).withContext('View Transactions and Contribute').toBe(2);
      const shown = [t('goal.viewTransactions'), t('goal.contribute')];
      const names = foot.map(accessibleName);
      foot.forEach((button, i) => {
        expect(button.textContent).withContext(`the foot's button ${i} shows its words`).toContain(shown[i]);
        expect(names[i]).withContext(`"${names[i]}" names the goal`).toContain('Japan trip');
        expect(holdsShownWords(names[i], shown[i], locale)).withContext(`"${names[i]}" holds "${shown[i]}" whole`).toBeTrue();
      });
      expect(names).withContext('pinned').toEqual([...footNames[locale]]);
      expect(names).toEqual([
        t('goal.viewTransactionsNamed', { name: 'Japan trip' }),
        t('goal.contributeNamed', { name: 'Japan trip' }),
      ]);
    });
  }

  it('shows the note only when the goal carries one', () => {
    card();
    expect(el().querySelector('.goal-note')).toBeNull();

    card({ note: 'Three months of expenses' });
    expect(text('.goal-note')).toBe('Three months of expenses');
  });

  it('strikes a done item through without fading it', () => {
    card({
      items: [
        { name: 'Deposit', amount: 100, done: true },
        { name: 'Transfer', amount: 200, done: false }
      ]
    });

    const done = el().querySelector<HTMLElement>('.item-label.done')!;
    expect(getComputedStyle(done).textDecorationLine).toBe('line-through');
    expect(getComputedStyle(done).opacity).toBe('1');
  });

  it('rests every secondary line in the muted token, at AA on the card, in all four palettes', () => {
    card({
      targetDate: Timestamp.fromDate(new Date('2026-12-01T00:00:00Z')),
      linkedAmount: 250,
      items: [{ name: 'Deposit', amount: 100, done: false }],
      note: 'Three months of expenses',
    });
    const lines = [
      '.goal-date',
      '.goal-date mat-icon',
      '.target',
      '.linked-breakdown',
      '.status',
      '.items-count',
      '.item-amount',
      '.goal-note',
    ];
    const muted = new Map<string, string>();

    for (const palette of PALETTES) {
      inPalette(palette.classes, () => {
        muted.set(palette.name, tokenValue('--text-muted'));
        expect(paintedBackground(el().querySelector('.goal-card')!))
          .withContext(`${palette.name} card`)
          .toEqual(channels(tokenValue('--mat-sys-surface-container-low')).rgb);
        for (const selector of lines) {
          const node = el().querySelector(selector);
          const label = `${palette.name} ${selector}`;
          expect(node ? getComputedStyle(node).opacity : null).withContext(`${label} opacity`).toBe('1');
          expectPainted(node, '--text-muted', label);
        }
      });
    }

    expect(muted.get('high contrast')).withContext('light high contrast').not.toBe(muted.get('plain'));
    expect(muted.get('dark high contrast')).withContext('dark high contrast').not.toBe(muted.get('dark'));
  });

  it('lets the reached note keep the card\'s own colour, unfaded and at AA, in all four palettes', () => {
    card({ contributedAmount: 3000 });
    const note = el().querySelector<HTMLElement>('.status.reached-note');
    expect(note).withContext('the reached note renders').not.toBeNull();
    if (!note) return;

    for (const palette of PALETTES) {
      inPalette(palette.classes, () => {
        settleAnimations(document);
        expect(getComputedStyle(note).opacity).withContext(`${palette.name} opacity`).toBe('1');
        expect(getComputedStyle(note).color)
          .withContext(`${palette.name} colour`)
          .toBe(getComputedStyle(note.parentElement!).color);
        expect(ratio(paintedColor(note), paintedBackground(note)))
          .withContext(`${palette.name} on the card`)
          .toBeGreaterThanOrEqual(4.5);
      });
    }
  });

  it("draws a reached goal's bar apart from one in progress, at 3:1 or better on its track and the card, in both themes", () => {
    const part = (selector: string) => el().querySelector<HTMLElement>(selector)!;
    const states = [
      { name: 'in progress', contributedAmount: 750, token: '--mat-sys-primary' },
      { name: 'reached', contributedAmount: 3000, token: '--color-success-text' },
    ];

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        const painted = new Map<string, string>();
        for (const state of states) {
          card({ contributedAmount: state.contributedAmount });
          settleAnimations(document);
          const label = `${theme} ${state.name} bar`;
          expectToken(part('.mdc-linear-progress__bar-inner'), state.token, label, 'border-top-color');
          const indicator = getComputedStyle(part('.mdc-linear-progress__bar-inner')).borderTopColor;
          painted.set(state.name, indicator);
          expect(ratio(channels(indicator).rgb, paintedBackground(part('.mdc-linear-progress__buffer-bar'))))
            .withContext(`${label} on its track`)
            .toBeGreaterThanOrEqual(3);
          expect(ratio(channels(indicator).rgb, paintedBackground(part('.goal-card'))))
            .withContext(`${label} on the card`)
            .toBeGreaterThanOrEqual(3);
        }
        expect(painted.get('reached'))
          .withContext(`${theme} a reached bar paints apart from one in progress`)
          .not.toBe(painted.get('in progress'));
      });
    }
  });

  it("paints the kind icon in the theme's primary, at 3:1 or better on the card, in both themes", () => {
    card();
    const icon = el().querySelector<HTMLElement>('.kind-icon')!;
    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        const primary = tokenValue('--mat-sys-primary');
        expect(getComputedStyle(icon).color).withContext(theme).toBe(primary);
        expect(ratio(paintedColor(icon), paintedBackground(icon)))
          .withContext(`${theme} on the card`)
          .toBeGreaterThanOrEqual(3);
      });
    }
  });

  it("sets its type in the app's scale, so every size it sets follows the account's text size", () => {
    const lines: [string, string][] = [
      ['.goal-date', '--text-xs'],
      ['.linked-breakdown', '--text-xs'],
      ['.status', '--text-sm'],
      ['.items-count', '--text-xs'],
      ['.item-amount', '--text-xs'],
      ['.goal-note', '--text-sm'],
    ];
    const expectSquare = (icon: Element | null, token: string, label: string) => {
      expect(icon).withContext(label).not.toBeNull();
      if (!icon) return;
      const shown = iconBox(icon);
      const square = iconSquare(token);
      for (const key of ['fontSize', 'lineHeight', 'width', 'height'] as const) {
        expect(shown[key]).withContext(`${label}: ${key}`).toBeCloseTo(square[key], 1);
      }
    };
    const root = document.documentElement;
    const before = root.style.getPropertyValue('--app-font-scale');

    try {
      for (const scale of ['1', '1.3']) {
        root.style.setProperty('--app-font-scale', scale);
        card({
          targetDate: Timestamp.fromDate(new Date('2026-12-01T00:00:00Z')),
          linkedAmount: 250,
          items: [{ name: 'Deposit', amount: 100, done: false }],
          note: 'Three months of expenses',
        });
        for (const [selector, token] of lines) {
          const node = el().querySelector(selector);
          expect(node ? getComputedStyle(node).fontSize : null)
            .withContext(`${selector} at scale ${scale}`)
            .toBe(tokenValue(token, 'font-size'));
        }
        expectSquare(el().querySelector('.goal-date mat-icon'), '--text-sm', `the date's glyph at scale ${scale}`);

        card({ contributedAmount: 3000 });
        expectSquare(el().querySelector('.reached-note mat-icon'), '--text-lg', `the reached note's glyph at scale ${scale}`);
      }
    } finally {
      if (before) root.style.setProperty('--app-font-scale', before);
      else root.style.removeProperty('--app-font-scale');
    }
  });

  describe("at 248px, 32px under the card the Goals tab gives in a 320px window", () => {
    const face = "Verdana, 'DejaVu Sans', sans-serif";

    beforeEach(() => {
      const host = el();
      host.style.display = 'block';
      host.style.width = '248px';
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
    });

    const box = (node: Element) => node.getBoundingClientRect();

    it('holds Edit and Delete apart: each a 40px target, and the touch spans round them clear of each other', () => {
      card();
      const [edit, remove] = Array.from(el().querySelectorAll<HTMLElement>('.goal-actions button'));
      for (const [name, button] of [['Edit', edit], ['Delete', remove]] as const) {
        expect(box(button).width).withContext(`${name} width vs the 40px floor`).toBeGreaterThanOrEqual(40);
        expect(box(button).height).withContext(`${name} height vs the 40px floor`).toBeGreaterThanOrEqual(40);
        expect(box(button).right).withContext(`${name} inside the card`).toBeLessThanOrEqual(box(el()).right + 0.5);
      }

      const span = (button: HTMLElement) => box(button.querySelector('.mat-mdc-button-touch-target')!);
      expect(span(edit).width).withContext("Edit's touch span").toBeGreaterThanOrEqual(48);
      expect(span(edit).right).withContext("Edit's touch span ends before Delete's begins").toBeLessThanOrEqual(span(remove).left + 0.5);
      expect(box(edit).right).withContext('a gap between the two buttons').toBeLessThan(box(remove).left);
    });

    it('still draws the focus indicator of Edit and Delete whole, inside each, in every palette', () => {
      card();
      const [edit, remove] = Array.from(el().querySelectorAll<HTMLElement>('.goal-actions button'));
      expectIndicatorInEveryPalette(edit ?? null, 'Edit on the goal card');
      expectIndicatorInEveryPalette(remove ?? null, 'Delete on the goal card');
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`keeps View Transactions and Contribute whole on the card, each label on one line, in ${locale}`, () => {
        Object.assign(translation, catalogTranslationStub(locale));
        card({ name: 'Japan trip', linkedAmount: 120 });

        const goalCard = box(el().querySelector('.goal-card')!);
        const row = el().querySelector<HTMLElement>('mat-card-actions')!;
        const foot = Array.from(row.querySelectorAll<HTMLElement>('button'));
        expect(foot.length).withContext('View Transactions and Contribute').toBe(2);
        expect(row.scrollWidth).withContext('the row holds its buttons').toBeLessThanOrEqual(row.clientWidth);
        for (const button of foot) {
          const name = button.textContent?.trim();
          expect(textLines(button.querySelector('.mdc-button__label')!)).withContext(`"${name}" lines`).toBe(1);
          expect(box(button).left).withContext(`"${name}" starts on the card`).toBeGreaterThanOrEqual(goalCard.left - 0.5);
          expect(box(button).right).withContext(`"${name}" ends on the card`).toBeLessThanOrEqual(goalCard.right + 0.5);
          expect(box(button).height).withContext(`"${name}" height vs the 40px floor`).toBeGreaterThanOrEqual(40);
        }
        const [view, contribute] = foot.map(box);
        const apart = view.right <= contribute.left || view.bottom <= contribute.top;
        expect(apart).withContext('the two buttons do not overlap').toBeTrue();
      });
    }
  });

  describe('at the 280px the Goals tab gives a card in a 320px window, at the largest text', () => {
    const face = "Verdana, 'DejaVu Sans', sans-serif";
    const root = document.documentElement;
    let scaleBefore = '';

    /** Figures as the tc locale writes US dollars, the longest prefix the three languages give. */
    const prefixed = (amount: number) => `US$${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

    beforeEach(() => {
      const host = el();
      host.style.display = 'block';
      host.style.width = '280px';
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      scaleBefore = root.style.getPropertyValue('--app-font-scale');
      root.style.setProperty('--app-font-scale', '1.3');
      expect(getComputedStyle(root).fontSize).withContext('the root at text size 1.3').toBe('20.8px');
      (TestBed.inject(CurrencyService) as jasmine.SpyObj<CurrencyService>).formatCurrency.and.callFake(prefixed);
    });

    afterEach(() => {
      if (scaleBefore) root.style.setProperty('--app-font-scale', scaleBefore);
      else root.style.removeProperty('--app-font-scale');
    });

    const figures: [number, number][] = [[300, 300], [6250, 10000], [1200, 4800], [1250000, 2000000]];

    for (const [contributed, target] of figures) {
      it(`keeps ${prefixed(contributed)} of ${prefixed(target)} and its percentage on the card, each figure whole`, () => {
        card({ contributedAmount: contributed, targetAmount: target });

        const line = el().querySelector<HTMLElement>('.progress-line')!;
        const edge = line.getBoundingClientRect();
        expect(line.scrollWidth).withContext('the line holds its figures').toBeLessThanOrEqual(line.clientWidth);
        for (const part of Array.from(line.children)) {
          const name = part.textContent?.trim();
          const box = part.getBoundingClientRect();
          expect(textLines(part)).withContext(`"${name}" lines`).toBe(1);
          expect(box.left).withContext(`"${name}" starts on the line`).toBeGreaterThanOrEqual(edge.left - 0.5);
          expect(box.right).withContext(`"${name}" ends on the line`).toBeLessThanOrEqual(edge.right + 0.5);
        }
        expect(line.querySelector('.percentage')!.getBoundingClientRect().right)
          .withContext("the percentage ends its line at the card's edge")
          .toBeCloseTo(edge.right, 0);
      });
    }
  });

  describe("the checklist's checkboxes, which stand flush in a column, each wrapped by Material in a 48px touch span (real template)", () => {
    keepThePageWhereFound();

    const root = document.documentElement;
    let scaleBefore = '';

    beforeEach(() => {
      scaleBefore = root.style.getPropertyValue('--app-font-scale');
    });

    afterEach(() => {
      if (scaleBefore) root.style.setProperty('--app-font-scale', scaleBefore);
      else root.style.removeProperty('--app-font-scale');
    });

    for (const scale of ['1', '1.3']) {
      it(`holds each item's touch span to its 40px box, clear of the next item's, and gives a press 2px inside a row's top and bottom edge to that row, at text size ${scale}`, () => {
        root.style.setProperty('--app-font-scale', scale);
        const host = el();
        host.style.display = 'block';
        host.style.width = '280px';
        host.style.margin = '24px';
        card({
          kind: 'project',
          items: [
            { name: 'Cabinets', amount: 1200, done: true },
            { name: 'Countertop', amount: 800, done: false },
            { name: 'Appliances', amount: 950, done: false },
          ],
        });

        const box = (node: Element) => node.getBoundingClientRect();
        const rows = Array.from(host.querySelectorAll<HTMLElement>('.goal-items mat-checkbox'));
        expect(rows.length).withContext('three items').toBe(3);
        const nameOf = (row: HTMLElement) => row.querySelector('.item-label')?.textContent?.trim();
        const span = (row: HTMLElement) => box(row.querySelector('.mat-mdc-checkbox-touch-target')!);
        const input = (row: HTMLElement) => box(row.querySelector('input')!);

        for (const row of rows) {
          expect([input(row).width, input(row).height]).withContext(`${nameOf(row)}: its checkbox, px`).toEqual([40, 40]);
          expect([span(row).width, span(row).height]).withContext(`${nameOf(row)}: its touch span, px`).toEqual([40, 40]);
        }
        for (const [before, after] of [[rows[0], rows[1]], [rows[1], rows[2]]]) {
          expect(span(before).bottom)
            .withContext(`${nameOf(before)}: its touch span ends where ${nameOf(after)}'s begins, or before`)
            .toBeLessThanOrEqual(span(after).top + 0.5);
        }

        for (const row of rows) {
          row.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          const own = box(row);
          const check = input(row);
          const others = rows.filter(each => each !== row);
          for (const [edge, y] of [['top', own.top + 2], ['bottom', own.bottom - 2]] as const) {
            const inside: readonly (readonly [string, number])[] = [
              ["2px inside its checkbox's left edge", check.left + 2],
              ["at its checkbox's centre", check.left + check.width / 2],
              ["2px inside its checkbox's right edge", check.right - 2],
            ];
            for (const [column, x] of inside) {
              const hit = document.elementFromPoint(x, y);
              expect(!!hit && row.contains(hit))
                .withContext(`${nameOf(row)}: a press 2px inside the row's ${edge} edge, ${column}, reaches the row`)
                .toBeTrue();
            }
            const beside: readonly (readonly [string, number])[] = [
              ['2px before its checkbox, where a 48px span reaches', check.left - 2],
              ['2px after its checkbox, where a 48px span reaches', check.right + 2],
            ];
            for (const [column, x] of beside) {
              const hit = document.elementFromPoint(x, y);
              expect(others.some(other => !!hit && other.contains(hit)))
                .withContext(`${nameOf(row)}: a press 2px inside the row's ${edge} edge, ${column}, reaches another item`)
                .toBeFalse();
            }
          }
        }
      });
    }
  });
});

describe('GoalProgressCardComponent, its header at the largest text, each date as the language writes it', () => {
  type Locale = 'en' | 'ja' | 'tc';
  const root = document.documentElement;
  let scaleBefore = '';
  let fixture: ComponentFixture<GoalProgressCardComponent>;

  const box = (node: Element) => node.getBoundingClientRect();
  const part = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement;

  beforeEach(() => {
    scaleBefore = root.style.getPropertyValue('--app-font-scale');
    root.style.setProperty('--app-font-scale', '1.3');
    expect(getComputedStyle(root).fontSize).withContext('the root at text size 1.3').toBe('20.8px');
  });

  afterEach(() => {
    if (scaleBefore) root.style.setProperty('--app-font-scale', scaleBefore);
    else root.style.removeProperty('--app-font-scale');
  });

  async function cardAt(widthPx: number, locale: Locale, overrides: Partial<Goal>): Promise<void> {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount}`);
    await TestBed.configureTestingModule({
      imports: [GoalProgressCardComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        {
          provide: TranslationService,
          useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] },
        },
        provideNoMotion(),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GoalProgressCardComponent);
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.width = `${widthPx}px`;
    pinToggleFace(host);
    fixture.componentRef.setInput('goal', goalOf(overrides));
    fixture.detectChanges();
    settleAnimations(document);
  }

  /** The last day of a December, whose month and day take two figures each: the longest date a language writes. */
  const LONG_DATE = new Date(2027, 11, 31);
  const NAMES = ['Trip', 'Emergency fund for the whole family'];

  /** The box of the date's own words, without its glyph. */
  function dateWords(): DOMRect {
    const words = Array.from(part('.goal-date').childNodes).find(
      node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
    )!;
    const range = document.createRange();
    range.selectNodeContents(words);
    return range.getBoundingClientRect();
  }

  function expectInsideCard(): void {
    const card = box(part('.goal-card'));
    for (const selector of ['.kind-icon', '.goal-name', '.goal-date', '.goal-actions']) {
      const node = part(selector);
      if (!node) continue;
      expect(box(node).left).withContext(`${selector} starts on the card`).toBeGreaterThanOrEqual(card.left - 0.5);
      expect(box(node).right).withContext(`${selector} ends on the card`).toBeLessThanOrEqual(card.right + 0.5);
    }
  }

  function expectDateClear(locale: Locale): void {
    const date = part('.goal-date');
    const actions = box(part('.goal-actions'));
    const words = dateWords();
    expect(date.textContent)
      .withContext("the date in the language's own words")
      .toContain(new Intl.DateTimeFormat(INTL_LOCALES[locale], { year: 'numeric', month: 'short', day: 'numeric' }).format(LONG_DATE));
    expect(textLines(date)).withContext("the date's lines").toBe(1);
    expect(box(date).top).withContext('the date under the name').toBeGreaterThanOrEqual(box(part('.goal-name')).bottom - 0.5);
    for (const [name, edges] of [['the date', box(date)], ["the date's words", words]] as const) {
      const clear = edges.right <= actions.left + 0.5 || edges.top >= actions.bottom - 0.5;
      expect(clear).withContext(`${name} end before the actions or stand under them`).toBeTrue();
      expect(edges.right).withContext(`${name} end on the card`).toBeLessThanOrEqual(box(part('.goal-card')).right + 0.5);
    }
    expectInsideCard();
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    for (const width of [280, 320]) {
      for (const name of NAMES) {
        it(`holds the date of "${name}" on one line, clear of Edit and Delete, on a ${width}px card in ${locale}`, async () => {
          await cardAt(width, locale, { name, targetDate: Timestamp.fromDate(LONG_DATE) });

          expectDateClear(locale);
        });
      }
    }

    it(`keeps the date beside Edit and Delete, right under the name, on a 480px card in ${locale}`, async () => {
      await cardAt(480, locale, { name: 'Trip', targetDate: Timestamp.fromDate(LONG_DATE) });

      expectDateClear(locale);
      expect(box(part('.goal-date')).top).withContext("the date's row starts where the name ends").toBeCloseTo(box(part('.goal-name')).bottom, 0);
      expect(box(part('.goal-date')).top).withContext('the date starts beside the actions').toBeLessThan(box(part('.goal-actions')).bottom);
    });
  }

  for (const width of [280, 320, 480]) {
    for (const name of NAMES) {
      it(`gives "${name}" with no date the icon, the name and the actions on one row, 12px apart, on a ${width}px card`, async () => {
        await cardAt(width, 'en', { name });

        const [header, icon, title, actions] = ['.goal-header', '.kind-icon', '.goal-name', '.goal-actions'].map(each => box(part(each)));
        expect(part('.goal-date')).withContext('no date').toBeNull();
        expect(title.left - icon.right).withContext('from the icon to the name').toBeCloseTo(12, 0);
        expect(actions.left - title.right).withContext('from the name to the actions').toBeCloseTo(12, 0);
        expect(title.top).withContext("the name's top").toBeCloseTo(header.top, 0);
        expect(actions.top).withContext("the actions' top").toBeCloseTo(header.top, 0);
        expect(actions.right).withContext("the actions end the header").toBeCloseTo(header.right, 0);
        expect(header.height).withContext('the header is as tall as its tallest part').toBeCloseTo(Math.max(title.height, actions.height), 0);
        expectInsideCard();
      });
    }
  }
});
