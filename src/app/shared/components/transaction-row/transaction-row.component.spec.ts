import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { TransactionRowComponent } from './transaction-row.component';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { Transaction, Category, User } from '../../../models';
import {
  accessibleName,
  afterTwoFrames,
  atExtraLarge,
  catalogTranslationStub,
  catalogTranslator,
  createTransaction,
  createCategory,
  createUser,
  createTranslationStub,
  expectGlyphSquare,
  expectIconHeld,
  expectPainted,
  holdsShownWords,
  hoverValue,
  overflowOf,
  paintedBackground,
  paintedColor,
  ratio,
  runAxe,
  withTheme,
} from '../../../core/services/testing';

describe('TransactionRowComponent', () => {
  let fixture: ComponentFixture<TransactionRowComponent>;
  let component: TransactionRowComponent;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let translate: jasmine.Spy<(key: string, params?: Record<string, string | number>) => string>;

  const categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart', color: '#ff5722' })],
  ]);

  function setTransaction(overrides: Partial<Transaction> = {}): void {
    fixture.componentRef.setInput(
      'transaction',
      createTransaction({ categoryId: 'food', description: 'Weekly shop', ...overrides })
    );
    fixture.componentRef.setInput('categories', categories);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake(
      (amount: number, code: string) => `${code} ${amount.toFixed(2)}`
    );
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currentUser = signal<User | null>(
      createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })
    );
    translate = jasmine.createSpy('t').and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [TransactionRowComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser } },
        { provide: TranslationService, useValue: { t: translate } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionRowComponent);
    component = fixture.componentInstance;
  });

  it('renders description, category name, and a signed expense amount', () => {
    setTransaction({ type: 'expense', amount: 42, currency: 'USD' });

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.row-description')!.textContent).toContain('Weekly shop');
    expect(el.querySelector('.row-category')!.textContent).toContain('Groceries');
    const amount = el.querySelector('.amount')!;
    expect(amount.textContent).toContain('-\u2060USD 42.00');
    expect(amount.classList).toContain('expense');
  });

  it('marks income rows with a plus sign and income tone', () => {
    setTransaction({ type: 'income', amount: 100, currency: 'USD' });

    const amount = fixture.nativeElement.querySelector('.amount')!;
    expect(amount.textContent).toContain('+\u2060USD 100.00');
    expect(amount.classList).toContain('income');
  });

  it('shows a converted secondary line only for foreign-currency rows', () => {
    setTransaction({ currency: 'JPY', amount: 3800, amountInBaseCurrency: 25.42 } as Partial<Transaction>);
    expect(fixture.nativeElement.querySelector('.amount-converted')!.textContent)
      .toContain('≈ USD 25.42');

    setTransaction({ currency: 'USD', amount: 10 });
    expect(fixture.nativeElement.querySelector('.amount-converted')).toBeNull();
  });

  it('shows the receipt indicator only when the row has a receipt', () => {
    setTransaction({ receiptUrl: 'https://example.com/r.png' } as Partial<Transaction>);
    expect(fixture.nativeElement.querySelector('.receipt-indicator')).not.toBeNull();

    setTransaction({});
    expect(fixture.nativeElement.querySelector('.receipt-indicator')).toBeNull();
  });

  it('shows the split indicator only when the row is part of a split', () => {
    setTransaction({ splitGroupId: 'group-1' } as Partial<Transaction>);
    const indicator = fixture.nativeElement.querySelector('.split-indicator');
    expect(indicator).not.toBeNull();
    expect(indicator!.getAttribute('role')).toBe('img');
    expect(indicator!.getAttribute('aria-label')).toBe('transactions.splitPart');
    expect(indicator!.getAttribute('aria-hidden')).toBe('false');

    setTransaction({});
    expect(fixture.nativeElement.querySelector('.split-indicator')).toBeNull();
  });

  it('badges the indicator with the image count only past one image', () => {
    setTransaction({
      receiptUrl: 'https://example.com/r0.png',
      receiptUrls: ['https://example.com/r0.png', 'https://example.com/r1.png'],
      receiptCount: 2,
    } as Partial<Transaction>);
    expect(fixture.nativeElement.querySelector('.receipt-count-badge')?.textContent?.trim()).toBe('2');

    setTransaction({ receiptUrl: 'https://example.com/r0.png' } as Partial<Transaction>);
    expect(fixture.nativeElement.querySelector('.receipt-count-badge')).toBeNull();

    setTransaction({});
    expect(fixture.nativeElement.querySelector('.receipt-count-badge')).toBeNull();
  });

  it('renders up to three tag chips and folds the rest into +N', () => {
    setTransaction({ tags: ['a', 'b', 'c', 'd', 'e'] } as Partial<Transaction>);
    const chips = Array.from(
      fixture.nativeElement.querySelectorAll('.tag-chip')
    ).map(chip => (chip as HTMLElement).textContent?.trim());
    expect(chips).toEqual(['a', 'b', 'c', '+2']);

    setTransaction({ tags: ['solo'] } as Partial<Transaction>);
    expect(fixture.nativeElement.querySelectorAll('.tag-chip').length).toBe(1);

    setTransaction({});
    expect(fixture.nativeElement.querySelectorAll('.tag-chip').length).toBe(0);
  });

  it('links the location to a map only when coordinates exist', () => {
    setTransaction({
      location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 },
    } as Partial<Transaction>);
    const link = fixture.nativeElement.querySelector('.location-link') as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.href).toBe('https://www.google.com/maps/search/?api=1&query=35.66,139.71');

    setTransaction({ location: { name: 'Aoyama Market' } } as Partial<Transaction>);
    expect(fixture.nativeElement.querySelector('.location-link')).toBeNull();
    expect(
      fixture.nativeElement.querySelector('.location-chip')?.textContent
    ).toContain('Aoyama Market');

    setTransaction({});
    expect(fixture.nativeElement.querySelector('.location-chip')).toBeNull();
  });

  it('a maps link click does not activate the row', () => {
    setTransaction({
      location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 },
    } as Partial<Transaction>);
    const emitted: Transaction[] = [];
    component.activate.subscribe((t: Transaction) => emitted.push(t));

    const link = fixture.nativeElement.querySelector('.location-link') as HTMLAnchorElement;
    link.addEventListener('click', event => event.preventDefault());
    link.click();

    expect(emitted.length).toBe(0);
  });

  it('leaves the wrapper a plain container: no role, no tab stop, no listeners of its own', () => {
    setTransaction({});
    const emitted: Transaction[] = [];
    component.activate.subscribe((t: Transaction) => emitted.push(t));

    const wrapper = fixture.debugElement.query(By.css('.transaction-row'));
    const row = wrapper.nativeElement as HTMLElement;
    expect(row.getAttribute('role')).withContext('not a button').toBeNull();
    expect(row.getAttribute('tabindex')).withContext('not a tab stop').toBeNull();
    expect(wrapper.listeners.map(listener => listener.name))
      .withContext('the pointer is answered on the host, the keyboard by the row button')
      .toEqual([]);

    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(emitted.length).withContext('keys on the wrapper open nothing').toBe(0);
  });

  it("renders the row's primary line as a native button named for the whole row", () => {
    setTransaction({ type: 'expense', amount: 42, currency: 'USD' });

    const button = fixture.nativeElement.querySelector('button.row-activate') as HTMLButtonElement;
    expect(button).withContext('the row button').not.toBeNull();
    expect(button.getAttribute('type')).withContext('never a form submit').toBe('button');
    expect(button.querySelector('.row-description')).withContext('description inside').not.toBeNull();
    expect(button.querySelector('.row-amount .amount')).withContext('amount inside').not.toBeNull();
    expect(button.querySelector('button, a, input, select, textarea, [tabindex]'))
      .withContext('nothing interactive nested inside the button')
      .toBeNull();

    expect(button.getAttribute('aria-label')).toBe('transactions.rowLabel');
    expect(translate).toHaveBeenCalledWith('transactions.rowLabel', {
      description: 'Weekly shop',
      amount: '-\u2060USD 42.00',
      date: component.relativeDate(),
    });
  });

  it('describes a split row by its split badge, which the name overrides', () => {
    setTransaction({ id: 'tx-split', splitGroupId: 'group-1' } as Partial<Transaction>);

    const button = fixture.nativeElement.querySelector('.row-activate') as HTMLElement;
    const badge = fixture.nativeElement.querySelector('.split-indicator') as HTMLElement;
    expect(badge.id).withContext('badge addressable').toBeTruthy();
    expect(button.getAttribute('aria-describedby')).toBe(badge.id);

    setTransaction({ id: 'tx-whole' });
    expect(button.getAttribute('aria-describedby'))
      .withContext('a whole purchase is described by nothing')
      .toBeNull();
  });

  it('opens once on a click anywhere on the row', () => {
    setTransaction({});
    const emitted: Transaction[] = [];
    component.activate.subscribe((t: Transaction) => emitted.push(t));

    const root: HTMLElement = fixture.nativeElement;
    for (const selector of [
      '.row-activate',
      '.row-description',
      'app-category-chip',
      '.row-category',
      '.row-date',
      '.transaction-row',
    ]) {
      const before = emitted.length;
      (root.querySelector(selector) as HTMLElement).click();
      expect(emitted.length - before).withContext(`one activation from ${selector}`).toBe(1);
    }
  });

  it('pins the projected actions slot to the surface corner, out of the flow', () => {
    setTransaction({});

    expect(fixture.nativeElement.querySelector('.row-leading'))
      .withContext('leading column dismantled')
      .toBeNull();
    const actions = fixture.nativeElement.querySelector('.row-surface > .row-actions') as HTMLElement;
    expect(actions).withContext('actions slot on the surface').not.toBeNull();
    expect(getComputedStyle(actions).position).toBe('absolute');
  });

  it('stacks description, strip, and meta line inside the body', () => {
    setTransaction({ currency: 'JPY', amount: 3800, amountInBaseCurrency: 25.42 } as Partial<Transaction>);

    const root: HTMLElement = fixture.nativeElement;
    const head = root.querySelector('.row-body > .row-head') as HTMLElement;
    const meta = root.querySelector('.row-body > .row-meta') as HTMLElement;
    expect(head).withContext('first line present').not.toBeNull();
    expect(meta).withContext('meta line present').not.toBeNull();
    expect(head.querySelector('.row-description')).withContext('description on line 1').not.toBeNull();
    expect(head.querySelector('.row-amount .amount')).withContext('amount on line 1').not.toBeNull();
    expect(root.querySelector('.row-body > .row-strip > .row-category')).withContext('strip is line 2').not.toBeNull();
    expect(meta.querySelector('.row-date')).withContext('date on the meta line').not.toBeNull();
    expect(meta.querySelector('.amount-converted'))
      .withContext('converted amount rides the meta line, not the amount stack')
      .not.toBeNull();

    setTransaction({ currency: 'USD', amount: 10 });
    expect(fixture.nativeElement.querySelector('.row-meta .amount-converted'))
      .withContext('no converted line for base-currency rows')
      .toBeNull();
  });

  it('opens the transaction on an ordinary click on the category strip', () => {
    setTransaction({});
    const emitted: Transaction[] = [];
    component.activate.subscribe((t) => emitted.push(t));

    const strip = fixture.nativeElement.querySelector('.row-category') as HTMLElement;
    const onText = new MouseEvent('click');
    Object.defineProperty(onText, 'target', { value: strip });
    Object.defineProperty(onText, 'offsetY', { value: 2 });

    component.onActivate(onText);
    expect(emitted.length).withContext('a click on the strip itself still opens the row').toBe(1);
  });

  it('ignores a click on the category strip scrollbar', () => {
    setTransaction({});
    const emitted: Transaction[] = [];
    component.activate.subscribe((t) => emitted.push(t));

    const strip = fixture.nativeElement.querySelector('.row-category') as HTMLElement;
    const onScrollbar = new MouseEvent('click');
    Object.defineProperty(onScrollbar, 'target', { value: strip });
    Object.defineProperty(onScrollbar, 'offsetY', { value: strip.clientHeight + 4 });

    component.onActivate(onScrollbar);
    expect(emitted.length).withContext('scrollbar click swallowed').toBe(0);
  });

  it('opens once per Enter or Space on the row button', () => {
    setTransaction({});
    const emitted: Transaction[] = [];
    component.activate.subscribe((t) => emitted.push(t));
    const button = fixture.nativeElement.querySelector('.row-activate') as HTMLButtonElement;

    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    button.click();
    expect(emitted.length).withContext('Enter').toBe(1);

    button.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    button.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    button.click();
    expect(emitted.length).withContext('Space').toBe(2);
  });

  it('collapses the trailing actions slot when nothing is projected into it', () => {
    setTransaction({});

    const actions = fixture.nativeElement.querySelector('.row-actions') as HTMLElement;
    expect(actions).withContext('slot wrapper is present').not.toBeNull();
    expect(getComputedStyle(actions).display)
      .withContext('an empty slot, not drawn: no pinned box over the amount as a dead hover target, and no reserved corner')
      .toBe('none');
  });

  it('renders no swipe drawer and no reserved corner by default', () => {
    setTransaction({});

    expect(fixture.nativeElement.querySelector('.row-swipe-actions'))
      .withContext('drawer exists only for parents that opt in')
      .toBeNull();
    const head = fixture.nativeElement.querySelector('.row-head') as HTMLElement;
    expect(getComputedStyle(head).paddingRight)
      .withContext('no menu projected, no corner reserved')
      .toBe('0px');
  });

  it('is interactive and names no member by default', () => {
    setTransaction({ location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 } } as Partial<Transaction>);
    const emitted: Transaction[] = [];
    component.activate.subscribe((t: Transaction) => emitted.push(t));

    const root: HTMLElement = fixture.nativeElement;
    expect(component.interactive()).toBeTrue();
    expect(component.member()).toBeNull();
    expect(root.querySelector('button.row-head.row-activate')).withContext('line 1 is the row button').not.toBeNull();
    expect(root.querySelector('a.location-link')).withContext('the location links to a map').not.toBeNull();
    expect(root.querySelector('app-member-chip')).withContext('no member chip').toBeNull();

    (root.querySelector('.row-date') as HTMLElement).click();
    expect(emitted.length).withContext('a click opens the row').toBe(1);
  });

  describe('colours, as painted', () => {
    beforeEach(() => {
      (fixture.nativeElement as HTMLElement).style.backgroundColor = 'var(--surface-card)';
    });

    it('paints a hovered location link in --color-primary-text at AA on the hovered row, in both themes', () => {
      setTransaction({ location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 } } as Partial<Transaction>);
      const row = fixture.nativeElement.querySelector('.transaction-row') as HTMLElement;
      const link = fixture.nativeElement.querySelector('.location-link') as HTMLElement;
      const lift = hoverValue(row, '.transaction-row', 'background-color');
      const ink = hoverValue(link, '.location-link', 'color');

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          row.style.backgroundColor = lift;
          link.style.color = ink;
          try {
            expectPainted(link, '--color-primary-text', `${theme} hovered location link`);
          } finally {
            row.style.backgroundColor = '';
            link.style.color = '';
          }
        });
      }
    });

    it('paints the split and receipt marks in --text-muted at 3:1 or better, at rest and hovered, in both themes', () => {
      setTransaction({ splitGroupId: 'group-1', receiptUrl: 'https://example.com/r.png' } as Partial<Transaction>);
      const row = fixture.nativeElement.querySelector('.transaction-row') as HTMLElement;
      const lift = hoverValue(row, '.transaction-row', 'background-color');
      const marks = ['split', 'receipt'].map(name => [name, fixture.nativeElement.querySelector(`.${name}-indicator`)] as const);

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          for (const state of ['at rest', 'hovered']) {
            row.style.backgroundColor = state === 'hovered' ? lift : '';
            try {
              for (const [name, mark] of marks) {
                expectPainted(mark, '--text-muted', `${theme} ${name} mark ${state}`, 3);
              }
            } finally {
              row.style.backgroundColor = '';
            }
          }
        });
      }
    });
  });
});

describe('TransactionRowComponent, read-only', () => {
  let fixture: ComponentFixture<TransactionRowComponent>;
  let component: TransactionRowComponent;
  let emitted: Transaction[];

  const categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart', color: '#ff5722' })],
  ]);
  const kai = { uid: 'kai', displayName: 'Kai Lin' };
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  /** Everything a row can carry that could have been a control. */
  const busiest: Partial<Transaction> = {
    type: 'expense',
    amount: 42,
    currency: 'JPY',
    amountInBaseCurrency: 0.28,
    splitGroupId: 'group-1',
    receiptUrl: 'https://example.com/r.png',
    tags: ['a', 'b', 'c', 'd'],
    location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 },
  } as Partial<Transaction>;

  function render(overrides: Partial<Transaction> = {}, member: typeof kai | null = null): void {
    fixture.componentRef.setInput(
      'transaction',
      createTransaction({ id: 'tx-1', categoryId: 'food', description: 'Weekly shop', ...overrides })
    );
    fixture.componentRef.setInput('categories', categories);
    fixture.componentRef.setInput('interactive', false);
    fixture.componentRef.setInput('member', member);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake(
      (amount: number, code: string) => `${code} ${amount.toFixed(2)}`
    );
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );

    await TestBed.configureTestingModule({
      imports: [TransactionRowComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })),
          },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionRowComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.activate.subscribe((t: Transaction) => emitted.push(t));
  });

  it('renders line 1 as plain text, laid out as the row head, with no name of its own', () => {
    render(busiest);

    const head = root().querySelector('.row-body > .row-head') as HTMLElement;
    expect(head).withContext('line 1 is still the head').not.toBeNull();
    expect(head.tagName).toBe('DIV');
    expect(root().querySelector('button.row-activate, .row-activate'))
      .withContext('no row button')
      .toBeNull();
    expect(head.getAttribute('aria-label')).withContext('its content is its reading').toBeNull();
    expect(head.getAttribute('aria-describedby')).toBeNull();
    expect(head.querySelector('.row-description')?.textContent).toContain('Weekly shop');
    expect(head.querySelector('.row-amount .amount')?.textContent).toContain('-\u2060JPY 42.00');
    expect(getComputedStyle(head).display).withContext('the head flex line kept').toBe('flex');
    expect(head.querySelector('.split-indicator')?.getAttribute('aria-label'))
      .withContext('the split badge still reads, as content now')
      .toBe('transactions.splitPart');
  });

  it('answers no click, and offers no key anything to press', () => {
    render(busiest);

    for (const selector of ['.row-head', '.row-description', 'app-category-chip', '.row-category', '.row-date', '.transaction-row']) {
      (root().querySelector(selector) as HTMLElement).click();
    }
    (root() as HTMLElement).click();
    expect(emitted).withContext('clicks').toEqual([]);

    const head = root().querySelector('.row-head') as HTMLElement;
    expect(head.matches('button, a, [tabindex], [role="button"]')).withContext('line 1 is no control').toBeFalse();
    expect(head.tabIndex).withContext('line 1 takes no focus').toBe(-1);
    expect(root().tabIndex).withContext('the host takes no focus').toBe(-1);

    head.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    head.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    head.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    expect(emitted).withContext('keys').toEqual([]);
  });

  it('never links the location: the plain-text chip renders instead', () => {
    render(busiest);

    expect(component.mapsUrl()).toBeNull();
    expect(root().querySelector('a.location-link')).toBeNull();
    const chip = root().querySelector('.location-chip') as HTMLElement;
    expect(chip.tagName).toBe('SPAN');
    expect(chip.textContent).toContain('Aoyama Market');
  });

  it('holds nothing that is a button or a link, with swipeActions false and nothing projected', () => {
    fixture.componentRef.setInput('swipeActions', false);
    render(busiest, kai);

    expect(
      Array.from(
        root().querySelectorAll(
          'button, a, input, select, textarea, [tabindex], [href], [role="button"], [role="link"], [role="menuitem"]'
        )
      ).map(element => element.outerHTML.slice(0, 80))
    ).toEqual([]);
    expect(root().querySelector('.row-swipe-actions')).toBeNull();
  });

  it('wears no pointer affordance', () => {
    render(busiest);

    expect(getComputedStyle(root().querySelector('.transaction-row') as HTMLElement).cursor).toBe('auto');
  });

  it("names whose row it is on the meta line", () => {
    render(busiest, kai);

    const chip = root().querySelector('.row-body > .row-meta > app-member-chip');
    expect(chip).withContext('the chip on line 3').not.toBeNull();
    expect(chip?.textContent).toContain('Kai Lin');
    expect(root().querySelector('.row-meta .row-date')).withContext('the date stays').not.toBeNull();
    expect(root().querySelector('.row-meta .amount-converted')?.textContent).toContain('≈ USD 0.28');
  });

  it('keeps a long member name on line 3 inside the row at the narrowest phone width', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.width = '224px';
    document.body.appendChild(host);
    try {
      render(busiest, { uid: 'long', displayName: 'W'.repeat(100) });

      const meta = root().querySelector('.row-meta') as HTMLElement;
      const row = (root().querySelector('.transaction-row') as HTMLElement).getBoundingClientRect();
      expect(meta.scrollWidth).withContext('nothing overflows line 3').toBeLessThanOrEqual(meta.clientWidth);
      for (const selector of ['app-member-chip', '.row-date', '.amount-converted']) {
        const part = (meta.querySelector(selector) as HTMLElement).getBoundingClientRect();
        expect(part.left).withContext(`${selector} starts inside the row`).toBeGreaterThanOrEqual(row.left - 0.5);
        expect(part.right).withContext(`${selector} ends inside the row`).toBeLessThanOrEqual(row.right + 0.5);
      }
      expect(meta.querySelector('.member-name')?.textContent?.trim()).withContext('the name kept whole').toBe('W'.repeat(100));
    } finally {
      host.remove();
    }
  });

  it('names nobody without a member', () => {
    render(busiest, null);

    expect(root().querySelector('app-member-chip')).toBeNull();
  });

  it('names the member on an interactive row as well', () => {
    render({}, kai);
    fixture.componentRef.setInput('interactive', true);
    fixture.detectChanges();

    expect(root().querySelector('button.row-activate')).not.toBeNull();
    expect(root().querySelector('.row-meta app-member-chip')?.textContent).toContain('Kai Lin');
  });
});

describe('TransactionRowComponent, shared into households', () => {
  let fixture: ComponentFixture<TransactionRowComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const chip = (): HTMLElement | null => root().querySelector('.row-meta .row-shared');
  const chipText = (): string | undefined => chip()?.querySelector('.row-shared-text')?.textContent?.trim();

  const categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart', color: '#ff5722' })],
  ]);
  const names = new Map([['h1', 'Home'], ['h2', 'Office'], ['h3', 'Studio']]);

  function render(overrides: Partial<Transaction> = {}, options: { names?: ReadonlyMap<string, string> } = {}): void {
    fixture.componentRef.setInput(
      'transaction',
      createTransaction({ id: 'tx-1', categoryId: 'food', description: 'Weekly shop', currency: 'USD', ...overrides })
    );
    fixture.componentRef.setInput('categories', categories);
    fixture.componentRef.setInput('householdNames', options.names ?? names);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount.toFixed(2)}`);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    const stub = createTranslationStub();

    await TestBed.configureTestingModule({
      imports: [TransactionRowComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })),
          },
        },
        {
          provide: TranslationService,
          useValue: createTranslationStub({
            t: (key, params) => key === 'transactions.share.separator' ? ', ' : stub.t(key, params),
          }),
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionRowComponent);
  });

  it('shows no chip for a private row', () => {
    render({});

    expect(chip()).toBeNull();
  });

  it('names the one household a row is shared with, on line 3', () => {
    render({ sharedWith: ['households/h1'] });

    expect(chipText()).toBe('transactions.share.chip:{"name":"Home"}');
    expect(chip()?.getAttribute('role')).toBe('img');
    expect(chip()?.getAttribute('aria-label')).toBe('transactions.share.chipLabel:{"names":"Home"}');
  });

  it('names the first household and counts the rest, and lists them all in its name', () => {
    render({ sharedWith: ['households/h2', 'households/h1', 'households/h3'] });

    expect(chipText()).toBe('transactions.share.chipMore:{"name":"Office","count":2}');
    expect(chip()?.getAttribute('aria-label'))
      .toBe('transactions.share.chipLabel:{"names":"Office, Home, Studio"}');
  });

  it('names only the households the account is still a member of', () => {
    render({ sharedWith: ['households/gone', 'households/h2'] });
    expect(chipText()).toBe('transactions.share.chip:{"name":"Office"}');

    render({ sharedWith: ['households/gone'] });
    expect(chip()).withContext('no live membership named').toBeNull();
  });

  it('shows no chip when the list passes no names', () => {
    render({ sharedWith: ['households/h1'] }, { names: new Map() });

    expect(chip()).toBeNull();
  });

  describe('at a phone width', () => {
    let host: HTMLElement;

    beforeEach(() => {
      host = root();
      host.style.width = '288px';
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
    });

    afterEach(() => host.remove());

    it('keeps a long household name whole and inside the row, beside the date and the converted amount', () => {
      const longName = 'W'.repeat(100);
      render(
        { sharedWith: ['households/h1', 'households/h2'], currency: 'JPY', amount: 4200, amountInBaseCurrency: 28.4 } as Partial<Transaction>,
        { names: new Map([['h1', longName], ['h2', 'Office']]) }
      );

      const meta = root().querySelector('.row-meta') as HTMLElement;
      const row = (root().querySelector('.transaction-row') as HTMLElement).getBoundingClientRect();
      expect(chip()?.textContent).withContext('the whole name is shown').toContain(longName);
      expect(getComputedStyle(chip()!).textOverflow).not.toBe('ellipsis');
      expect(meta.scrollWidth).withContext('nothing overflows line 3').toBeLessThanOrEqual(meta.clientWidth);
      for (const selector of ['.row-shared', '.row-date', '.amount-converted']) {
        const part = (meta.querySelector(selector) as HTMLElement).getBoundingClientRect();
        expect(part.left).withContext(`${selector} starts inside the row`).toBeGreaterThanOrEqual(row.left - 0.5);
        expect(part.right).withContext(`${selector} ends inside the row`).toBeLessThanOrEqual(row.right + 0.5);
      }
    });
  });
});

/**
 * The swipe drawer needs a real host: projection cannot be exercised by
 * instantiating the row directly, and the gesture needs the row's own
 * stylesheet for the surface and drawer geometry.
 */
@Component({
  standalone: true,
  imports: [TransactionRowComponent],
  template: `
    <app-transaction-row
      [transaction]="transaction()"
      [categories]="categories"
      [swipeActions]="true"
      (activate)="activated.push($event)"
      (edit)="edited.push($event)"
      (delete)="deleted.push($event)"
    >
      <button class="menu-probe" type="button">⋮</button>
    </app-transaction-row>
  `,
})
class SwipeRowProbeComponent {
  transaction = signal(createTransaction({ categoryId: 'food', description: 'Weekly shop' }));
  categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart', color: '#ff5722' })],
  ]);
  activated: Transaction[] = [];
  edited: Transaction[] = [];
  deleted: Transaction[] = [];
}

describe('TransactionRowComponent with swipe actions', () => {
  let fixture: ComponentFixture<SwipeRowProbeComponent>;
  let component: SwipeRowProbeComponent;
  let host: HTMLElement;

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake(
      (amount: number, code: string) => `${code} ${amount.toFixed(2)}`
    );
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );

    await TestBed.configureTestingModule({
      imports: [SwipeRowProbeComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })),
          },
        },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SwipeRowProbeComponent);
    component = fixture.componentInstance;
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
  });

  afterEach(() => host.remove());

  function pointer(target: HTMLElement, type: string, x: number, y: number): void {
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        pointerType: 'touch',
        isPrimary: true,
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      })
    );
  }

  it('renders the drawer with translated edit and delete actions', () => {
    const drawer = host.querySelector('.row-swipe-actions') as HTMLElement;
    expect(drawer).withContext('drawer present for an opted-in parent').not.toBeNull();

    const edit = drawer.querySelector('.swipe-action-edit') as HTMLElement;
    const del = drawer.querySelector('.swipe-action-delete') as HTMLElement;
    expect(edit?.textContent).withContext('edit reuses the common key').toContain('common.edit');
    expect(del?.textContent).withContext('delete reuses the common key').toContain('common.delete');
  });

  it('keeps the closed drawer out of the keyboard and accessibility tree', () => {
    for (const button of Array.from(host.querySelectorAll('.swipe-action'))) {
      expect(button.getAttribute('tabindex')).toBe('-1');
      expect(button.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('reserves the head corner for the projected menu', () => {
    const head = host.querySelector('.row-head') as HTMLElement;
    expect(getComputedStyle(head).paddingRight).toBe('44px');
  });

  it('ends a strip whose chips run past it clear of the projected menu, and leaves an up or down drag on it to the page', () => {
    host.style.cssText = "display: block; width: 343px; font-family: Verdana, 'DejaVu Sans', sans-serif";
    component.transaction.set(createTransaction({
      categoryId: 'food',
      description: 'Weekly shop',
      tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'travel'],
    }));
    fixture.detectChanges();
    const strip = host.querySelector<HTMLElement>('.row-strip')!;
    const chips = host.querySelector<HTMLElement>('.row-category')!;
    expect(chips.scrollWidth).withContext('the premise: chips wider than what shows them').toBeGreaterThan(chips.clientWidth);

    expect(strip.getBoundingClientRect().right)
      .withContext("the strip's right edge against the menu's left, px")
      .toBeLessThanOrEqual(host.querySelector<HTMLElement>('.row-actions')!.getBoundingClientRect().left);
    expect(getComputedStyle(strip).touchAction).toBe('pan-y');
  });

  it('emits edit and delete from the drawer without activating the row', () => {
    (host.querySelector('.swipe-action-edit') as HTMLElement).click();
    expect(component.edited).withContext('edit reached the parent').toEqual([component.transaction()]);

    (host.querySelector('.swipe-action-delete') as HTMLElement).click();
    expect(component.deleted).withContext('delete reached the parent').toEqual([component.transaction()]);

    expect(component.activated)
      .withContext('an action tap must never double as opening the editor')
      .toEqual([]);
  });

  it('never opens the row from the projected menu button', () => {
    (host.querySelector('.menu-probe') as HTMLElement).click();

    expect(component.activated).toEqual([]);
  });

  it('closes the drawer on Escape from any control in the row', () => {
    const surface = host.querySelector('.row-surface') as HTMLElement;
    const row = host.querySelector('.transaction-row') as HTMLElement;
    const description = host.querySelector('.row-description') as HTMLElement;
    const swipeOpen = (): void => {
      pointer(description, 'pointerdown', 300, 20);
      pointer(surface, 'pointermove', 288, 21);
      pointer(surface, 'pointermove', 140, 22);
      pointer(surface, 'pointerup', 140, 22);
    };

    for (const selector of ['.row-activate', '.swipe-action-delete', '.menu-probe']) {
      swipeOpen();
      expect(row.classList).withContext(`opened before Escape on ${selector}`).toContain('swipe-open');

      (host.querySelector(selector) as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
      expect(row.classList).withContext(`Escape on ${selector} put it back`).not.toContain('swipe-open');
    }
    expect(component.activated).withContext('neither the drags nor the keys opened it').toEqual([]);
  });

  it('closes an open drawer on Enter on the row button, and opens the row on the next', () => {
    const surface = host.querySelector('.row-surface') as HTMLElement;
    const row = host.querySelector('.transaction-row') as HTMLElement;
    const description = host.querySelector('.row-description') as HTMLElement;
    const button = host.querySelector('.row-activate') as HTMLButtonElement;
    const enter = (): void => {
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      button.click();
    };

    pointer(description, 'pointerdown', 300, 20);
    pointer(surface, 'pointermove', 288, 21);
    pointer(surface, 'pointermove', 140, 22);
    pointer(surface, 'pointerup', 140, 22);
    expect(row.classList).withContext('swipe opened the drawer').toContain('swipe-open');

    enter();
    expect(row.classList).withContext('the first Enter put the drawer back').not.toContain('swipe-open');
    expect(component.activated).withContext('and did not open the row').toEqual([]);

    enter();
    expect(component.activated).withContext('the second Enter opens it').toEqual([component.transaction()]);
  });

  it('paints each swipe label at AA or better on its fill at a phone width, in both themes', () => {
    host.style.width = '375px';
    const surface = host.querySelector('.row-surface') as HTMLElement;
    const row = host.querySelector('.transaction-row') as HTMLElement;
    pointer(host.querySelector('.row-description') as HTMLElement, 'pointerdown', 300, 20);
    pointer(surface, 'pointermove', 288, 21);
    pointer(surface, 'pointermove', 140, 22);
    pointer(surface, 'pointerup', 140, 22);
    expect(row.classList).withContext('swipe opened the drawer').toContain('swipe-open');

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        for (const action of ['edit', 'delete']) {
          const label = host.querySelector(`.swipe-action-${action} span`) as HTMLElement;
          expect(ratio(paintedColor(label), paintedBackground(label)))
            .withContext(`${theme} ${action} label on its fill`)
            .toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  });

  it('opens on a left swipe and closes on Escape', () => {
    const surface = host.querySelector('.row-surface') as HTMLElement;
    const row = host.querySelector('.transaction-row') as HTMLElement;
    const description = host.querySelector('.row-description') as HTMLElement;

    pointer(description, 'pointerdown', 300, 20);
    pointer(surface, 'pointermove', 288, 21);
    pointer(surface, 'pointermove', 140, 22);
    pointer(surface, 'pointerup', 140, 22);

    expect(row.classList).withContext('swipe opened the drawer').toContain('swipe-open');
    expect(component.activated).withContext('the drag did not open the editor').toEqual([]);

    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(row.classList).withContext('Escape put it back').not.toContain('swipe-open');
  });
});

/**
 * Two rows as the transactions list stamps them, one with a description and
 * one without, each with the swipe drawer.
 */
@Component({
  standalone: true,
  imports: [TransactionRowComponent],
  template: `
    @for (transaction of transactions; track transaction.id) {
      <app-transaction-row [transaction]="transaction" [categories]="categories" [swipeActions]="true" />
    }
  `,
})
class SwipeRowsProbeComponent {
  transactions = [
    createTransaction({ id: 't1', categoryId: 'food', description: 'Weekly shop' }),
    createTransaction({ id: 't2', categoryId: 'food', description: '  ' }),
  ];
  categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart', color: '#ff5722' })],
  ]);
}

describe("TransactionRowComponent's swipe drawer, in three languages", () => {
  let translation: ReturnType<typeof createTranslationStub>;
  let host: HTMLElement;

  const drawerNames = {
    en: [
      ['Edit Weekly shop', 'Delete Weekly shop'],
      ['Edit an untitled transaction', 'Delete an untitled transaction'],
    ],
    ja: [
      ['Weekly shopを編集', 'Weekly shopを削除'],
      ['名前のない取引を編集', '名前のない取引を削除'],
    ],
    tc: [
      ['編輯「Weekly shop」', '刪除「Weekly shop」'],
      ['編輯未命名的交易', '刪除未命名的交易'],
    ],
  } as const;

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount.toFixed(2)}`);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    translation = createTranslationStub();

    await TestBed.configureTestingModule({
      imports: [SwipeRowsProbeComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })),
          },
        },
        { provide: TranslationService, useValue: translation },
      ],
    }).compileComponents();
  });

  afterEach(() => host?.remove());

  function pointer(target: HTMLElement, type: string, x: number, y: number): void {
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        pointerType: 'touch',
        isPrimary: true,
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      })
    );
  }

  /** Opens a row's drawer the way a thumb does, so its buttons join the accessibility tree. */
  function swipeOpen(row: HTMLElement): void {
    const surface = row.querySelector('.row-surface') as HTMLElement;
    pointer(row.querySelector('.row-description') as HTMLElement, 'pointerdown', 300, 20);
    pointer(surface, 'pointermove', 288, 21);
    pointer(surface, 'pointermove', 140, 22);
    pointer(surface, 'pointerup', 140, 22);
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each row's Edit and Delete by its transaction, around the words they show, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      Object.assign(translation, catalogTranslationStub(locale));
      const fixture = TestBed.createComponent(SwipeRowsProbeComponent);
      host = fixture.nativeElement as HTMLElement;
      document.body.appendChild(host);
      fixture.detectChanges();

      const rows = Array.from(host.querySelectorAll<HTMLElement>('.transaction-row'));
      expect(rows.length).withContext('one row per transaction').toBe(2);
      const items = ['Weekly shop', t('transactions.untitledRow')];
      const quoted = [t('common.quotedName', { name: 'Weekly shop' }), t('transactions.untitledRow')];
      const shown = [t('common.edit'), t('common.delete')];

      rows.forEach((row, r) => {
        swipeOpen(row);
        fixture.detectChanges();
        expect(row.classList).withContext(`row ${r}'s drawer opened`).toContain('swipe-open');

        const buttons = [row.querySelector('.swipe-action-edit')!, row.querySelector('.swipe-action-delete')!];
        const names = buttons.map(accessibleName);
        buttons.forEach((button, i) => {
          expect(button.textContent).withContext(`row ${r}'s button ${i} shows its words`).toContain(shown[i]);
          expect(names[i]).withContext(`"${names[i]}" names row ${r}'s transaction`).toContain(items[r]);
          expect(holdsShownWords(names[i], shown[i], locale))
            .withContext(`"${names[i]}" holds "${shown[i]}" whole`)
            .toBeTrue();
        });
        expect(names)
          .withContext(`row ${r}, pinned: the catalog stub went in before the first render, so the pipe cached no echoed key`)
          .toEqual([...drawerNames[locale][r]]);
        expect(names).toEqual([
          t('transactions.editNamed', { description: quoted[r] }),
          t('transactions.deleteNamed', { description: quoted[r] }),
        ]);
      });
    });
  }

  /** Both rows at a phone's width in `locale`'s words, each with its drawer swiped open. */
  function renderOpened(locale: 'en' | 'ja' | 'tc'): { fixture: ComponentFixture<SwipeRowsProbeComponent>; rows: HTMLElement[] } {
    Object.assign(translation, catalogTranslationStub(locale));
    const fixture = TestBed.createComponent(SwipeRowsProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.width = '375px';
    document.body.appendChild(host);
    fixture.detectChanges();

    const rows = Array.from(host.querySelectorAll<HTMLElement>('.transaction-row'));
    expect(rows.length).withContext('one row per transaction').toBe(2);
    rows.forEach((row, r) => {
      swipeOpen(row);
      fixture.detectChanges();
      expect(row.classList).withContext(`row ${r}'s drawer opened`).toContain('swipe-open');
    });
    return { fixture, rows };
  }

  const actionsOf = (row: HTMLElement) => Array.from(row.querySelectorAll<HTMLElement>('.swipe-action'));
  const glyphOf = (action: HTMLElement) => action.querySelector('mat-icon') as HTMLElement;

  it("draws each swipe action's glyph in a 20px square at the default text size and of 26px, 1.3 times it, at Extra large", () => {
    const { fixture, rows } = renderOpened('en');
    const glyphs = rows.flatMap(actionsOf).map(glyphOf);
    expect(glyphs.map(glyph => glyph.textContent?.trim())).withContext('the glyphs, by row').toEqual(['edit', 'delete', 'edit', 'delete']);
    for (const glyph of glyphs) expectGlyphSquare(glyph, 20, `${glyph.textContent?.trim()}, default text size`);

    atExtraLarge(fixture);

    for (const glyph of glyphs) expectGlyphSquare(glyph, 26, `${glyph.textContent?.trim()}, Extra large`);
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`holds each swipe action's glyph above its word, both whole inside the button, at Extra large in ${locale}`, () => {
      const { fixture, rows } = renderOpened(locale);
      const atDefault = rows.flatMap(actionsOf).map(action => overflowOf(action));

      atExtraLarge(fixture);

      rows.flatMap(actionsOf).forEach((action, index) => {
        const glyph = glyphOf(action);
        const word = action.querySelector('span') as HTMLElement;
        const name = `${locale}, row ${Math.floor(index / 2)}, ${word.textContent?.trim()}, Extra large`;
        const box = action.getBoundingClientRect();
        const drawn = glyph.getBoundingClientRect();
        const written = word.getBoundingClientRect();
        expectIconHeld(action, glyph, name, atDefault[index]);
        expect(written.top).withContext(`${name}: the word's top against its glyph's foot`).toBeGreaterThanOrEqual(drawn.bottom - 0.5);
        expect(written.bottom).withContext(`${name}: the word's foot against its button's`).toBeLessThanOrEqual(box.bottom + 0.5);
        expect(written.left).withContext(`${name}: the word's left edge against its button's`).toBeGreaterThanOrEqual(box.left - 0.5);
        expect(written.right).withContext(`${name}: the word's right edge against its button's`).toBeLessThanOrEqual(box.right + 0.5);
      });
    });
  }
});

describe("TransactionRowComponent's category strip, which the keys reach where it scrolls (real template)", () => {
  let fixture: ComponentFixture<TransactionRowComponent>;
  let host: HTMLElement;
  let translation: ReturnType<typeof createTranslationStub>;

  /** The face the cases measure in, since Karma serves none of the app's fonts; the Linux runner's DejaVu Sans matches Verdana. */
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";

  /** A phone's row on the transactions list: a 375px window, its card and the row's padding taken off. */
  const PHONE_ROW_PX = 343;

  const categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart', color: '#ff5722' })],
  ]);

  const strip = () => host.querySelector<HTMLElement>('.row-category')!;

  /** Renders `overrides`' transaction in a `width` px host and lets the row's render hooks run. */
  function render(width: number, overrides: Partial<Transaction>): void {
    host.style.width = `${width}px`;
    fixture.componentRef.setInput(
      'transaction',
      createTransaction({ id: 'tx-1', categoryId: 'food', description: 'Weekly grocery run', ...overrides })
    );
    fixture.componentRef.setInput('categories', categories);
    fixture.detectChanges();
    TestBed.tick();
  }

  const withPlaceAndTags: Partial<Transaction> = {
    location: { name: 'Ferry Building Marketplace, One Ferry Building, San Francisco' },
    tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'travel', 'reimbursable'],
  };

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount.toFixed(2)}`);
    currency.amountInBase.and.callFake((t: { amount: number }) => t.amount);
    translation = createTranslationStub();

    await TestBed.configureTestingModule({
      imports: [TransactionRowComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        {
          provide: AuthService,
          useValue: { currentUser: signal(createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })) },
        },
        { provide: TranslationService, useValue: translation },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionRowComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.fontFamily = FACE;
    document.body.appendChild(host);
  });

  afterEach(() => host?.remove());

  it(`makes a strip that runs past a phone's ${PHONE_ROW_PX}px row a Tab stop, a group named for its transaction`, async () => {
    render(PHONE_ROW_PX, withPlaceAndTags);
    expect(strip().scrollWidth).withContext("the strip's content, px, past its width").toBeGreaterThan(strip().clientWidth);

    expect(strip().getAttribute('tabindex')).withContext("the strip's tabindex").toBe('0');
    expect(strip().getAttribute('role')).withContext("the strip's role").toBe('group');
    expect(accessibleName(strip()))
      .withContext("the strip's name")
      .toBe('transactions.rowDetailsFor:{"description":"Weekly grocery run"}');
    const results = await runAxe(host);
    expect(results.violations.filter(rule => rule.id === 'scrollable-region-focusable').map(rule => rule.nodes.length))
      .withContext("axe's scrollable-region-focusable over the row")
      .toEqual([]);
  });

  it("makes a read-only row's strip that scrolls a Tab stop too, a scroller being no control the row would answer", () => {
    fixture.componentRef.setInput('interactive', false);
    render(PHONE_ROW_PX, withPlaceAndTags);

    expect(strip().getAttribute('tabindex')).withContext("the read-only row's strip").toBe('0');
    expect(host.querySelector('button, a')).withContext('a button or a link in the read-only row').toBeNull();
  });

  it('leaves a strip that shows all it holds out of the Tab order, and unnamed', () => {
    render(PHONE_ROW_PX, {});
    expect(strip().scrollWidth).withContext("the strip's content, px, inside its width").toBeLessThanOrEqual(strip().clientWidth);

    expect(strip().hasAttribute('tabindex')).withContext('a tabindex on the strip').toBeFalse();
    expect(strip().hasAttribute('aria-label')).withContext('a name on the strip').toBeFalse();
  });

  it('takes the strip into the Tab order once its row narrows past its chips, and out again once it widens', async () => {
    render(1200, withPlaceAndTags);
    expect(strip().hasAttribute('tabindex')).withContext('in a 1200px row, where every chip shows').toBeFalse();

    host.style.width = `${PHONE_ROW_PX}px`;
    await afterTwoFrames();
    fixture.detectChanges();
    expect(strip().getAttribute('tabindex')).withContext(`once the row is ${PHONE_ROW_PX}px`).toBe('0');

    host.style.width = '1200px';
    await afterTwoFrames();
    fixture.detectChanges();
    expect(strip().hasAttribute('tabindex')).withContext('once the row is 1200px again').toBeFalse();
  });

  it('takes the strip into the Tab order once its transaction gains chips past its width', () => {
    render(PHONE_ROW_PX, {});
    expect(strip().hasAttribute('tabindex')).withContext('the category alone').toBeFalse();

    render(PHONE_ROW_PX, withPlaceAndTags);
    expect(strip().getAttribute('tabindex')).withContext('with a place and five tags').toBe('0');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names a strip that scrolls in the catalog's words, in ${locale}`, () => {
      Object.assign(translation, catalogTranslationStub(locale));
      render(PHONE_ROW_PX, withPlaceAndTags);
      expect(accessibleName(strip()))
        .withContext("the strip's name")
        .toBe(catalogTranslator(locale, { strict: true })('transactions.rowDetailsFor', { description: 'Weekly grocery run' }));
    });
  }

  it("draws the app's focus indicator round a focused strip, inside the row's clipped box", () => {
    render(PHONE_ROW_PX, withPlaceAndTags);
    strip().focus();
    expect(document.activeElement).withContext('focus, on the strip').toBe(strip());

    const style = getComputedStyle(strip());
    expect(style.outlineStyle).withContext("the focused strip's outline").toBe('solid');
    const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const box = strip().getBoundingClientRect();
    const row = host.querySelector('.transaction-row')!.getBoundingClientRect();
    expect([box.left - reach >= row.left, box.right + reach <= row.right, box.top - reach >= row.top, box.bottom + reach <= row.bottom])
      .withContext("the outline's four edges inside the row, which clips")
      .toEqual([true, true, true, true]);
  });

  /** The least height WCAG 2.5.8 asks of a target, px. */
  const MIN_TARGET_PX = 24;

  for (const scale of [1, 1.3] as const) {
    it(`stands a strip that scrolls ${MIN_TARGET_PX}px tall or more, its chips at its middle, at text size ${scale}`, () => {
      render(PHONE_ROW_PX, withPlaceAndTags);
      if (scale === 1.3) {
        atExtraLarge(fixture);
        TestBed.tick();
      }
      expect(strip().getAttribute('tabindex')).withContext("the strip's tabindex").toBe('0');

      const box = strip().getBoundingClientRect();
      expect(box.height).withContext("the scrolling strip's height, px").toBeGreaterThanOrEqual(MIN_TARGET_PX);
      const place = strip().querySelector<HTMLElement>('.location-chip')!.getBoundingClientRect();
      expect(Math.abs(place.top - box.top - (box.top + strip().clientHeight - place.bottom)))
        .withContext("the room above the place against the room under it, in the strip's content box, px")
        .toBeLessThanOrEqual(1);
    });
  }

  it(`leaves a strip that shows all it holds its line's height, under ${MIN_TARGET_PX}px at text size 1, the floor being the Tab stop's alone`, () => {
    render(PHONE_ROW_PX, {});
    expect(strip().hasAttribute('tabindex')).withContext('a tabindex on the strip').toBeFalse();

    const height = strip().getBoundingClientRect().height;
    expect(height).withContext("the strip's height, px").toBeLessThan(MIN_TARGET_PX);
    expect(height)
      .withContext("the strip's height against its line's, px")
      .toBeCloseTo(parseFloat(getComputedStyle(strip()).lineHeight), 1);
  });

  describe('the maps link, a control of its own inside the strip', () => {
    const linked: Partial<Transaction> = { location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 } };
    const unlinked: Partial<Transaction> = { location: { name: 'Aoyama Market' } };
    const link = () => host.querySelector<HTMLElement>('a.location-link')!;

    /** The row's height and where its place stands in it, px from the row's top to the place's middle. */
    function placed(): { row: number; place: number } {
      const row = host.querySelector<HTMLElement>('.transaction-row')!.getBoundingClientRect();
      const place = host.querySelector<HTMLElement>('.location-chip')!.getBoundingClientRect();
      return { row: row.height, place: (place.top + place.bottom) / 2 - row.top };
    }

    for (const width of [PHONE_ROW_PX, 1200]) {
      for (const scale of [1, 1.3] as const) {
        it(`stands ${MIN_TARGET_PX}px tall or more in a ${width}px row at text size ${scale}, inside a strip that does not scroll up or down`, () => {
          render(width, linked);
          if (scale === 1.3) {
            atExtraLarge(fixture);
            TestBed.tick();
          }

          const box = link().getBoundingClientRect();
          const around = strip().getBoundingClientRect();
          expect(box.height).withContext("the link's height, px").toBeGreaterThanOrEqual(MIN_TARGET_PX);
          expect([box.top >= around.top - 0.01, box.bottom <= around.bottom + 0.01])
            .withContext("the link's top and bottom inside the strip, which clips")
            .toEqual([true, true]);
          expect(strip().scrollHeight).withContext("the strip's content, px, inside its height").toBeLessThanOrEqual(strip().clientHeight);
        });
      }

      it(`leaves a ${width}px row as tall, and its place where it stood, as a row whose place links nowhere`, () => {
        render(width, unlinked);
        expect(host.querySelector('a.location-link')).withContext('a link on a place with no coordinates').toBeNull();
        const plain = placed();

        render(width, linked);
        const withLink = placed();

        expect(withLink.row).withContext("the row's height, px").toBeCloseTo(plain.row, 1);
        expect(withLink.place).withContext("the place's middle, px from the row's top").toBeCloseTo(plain.place, 1);
      });
    }

    it("draws the link's focus indicator inside its own box, the strip clipping all that stands past it", () => {
      render(PHONE_ROW_PX, linked);
      link().focus();
      expect(document.activeElement).withContext('focus, on the link').toBe(link());

      const style = getComputedStyle(link());
      expect(style.outlineStyle).withContext("the focused link's outline").toBe('solid');
      expect(parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
        .withContext("how far past the link's box its outline reaches, px")
        .toBeLessThanOrEqual(0);
    });

    describe('beside the +N chip of a row with more tags than it shows, at 375px', () => {
      const chip = () => host.querySelector<HTMLElement>('.tag-overflow')!;

      /** The part of the link its strip shows, px from the window's edge. */
      function shownLink(): { left: number; right: number; height: number } {
        const box = link().getBoundingClientRect();
        const around = strip().getBoundingClientRect();
        return {
          left: Math.max(box.left, around.left),
          right: Math.min(box.right, around.right),
          height: Math.min(box.bottom, around.bottom) - Math.max(box.top, around.top),
        };
      }

      for (const [length, name] of [
        ['short', 'Aoyama Market'],
        ['long', withPlaceAndTags.location!.name],
      ] as const) {
        for (const scale of [1, 1.3] as const) {
          it(`stands clear of it at rest, a ${length} place at text size ${scale}, and stays a ${MIN_TARGET_PX}px target`, () => {
            render(PHONE_ROW_PX, { tags: withPlaceAndTags.tags, location: { name, lat: 35.66, lng: 139.71 } });
            if (scale === 1.3) {
              atExtraLarge(fixture);
              TestBed.tick();
            }
            expect(chip().textContent).withContext('the chip').toBe('+2');
            expect(strip().scrollLeft).withContext("the strip's scroll, at rest").toBe(0);

            host.scrollIntoView({ block: 'nearest' });
            const seen = shownLink();
            const over = chip().getBoundingClientRect();
            expect(seen.right).withContext("the shown link's right edge against the chip's left, px").toBeLessThanOrEqual(over.left);
            expect(seen.right - seen.left).withContext("the shown link's width, px").toBeGreaterThanOrEqual(MIN_TARGET_PX);
            expect(seen.height).withContext("the shown link's height, px").toBeGreaterThanOrEqual(MIN_TARGET_PX - 0.01);

            const hit = document.elementFromPoint(seen.right - 2, over.top + over.height / 2);
            expect(link().contains(hit)).withContext("a press just inside the shown link's right edge reaches the link").toBeTrue();
          });
        }
      }

      it('covers no part of the strip wherever the strip is scrolled, and stays inside the row, its middle on the strip\'s', () => {
        render(PHONE_ROW_PX, { tags: withPlaceAndTags.tags, location: { name: withPlaceAndTags.location!.name, lat: 35.66, lng: 139.71 } });
        const row = host.querySelector<HTMLElement>('.transaction-row')!.getBoundingClientRect();

        for (const at of [0, 120, strip().scrollWidth]) {
          strip().scrollLeft = at;
          const around = strip().getBoundingClientRect();
          const box = chip().getBoundingClientRect();
          expect(box.left).withContext(`the chip's left edge against the strip's right, scrolled to ${at}`).toBeGreaterThanOrEqual(around.right);
          expect(box.right).withContext(`the chip's right edge inside the row, scrolled to ${at}`).toBeLessThanOrEqual(row.right - 8 + 0.01);
          expect(Math.abs((box.top + box.bottom - around.top - around.bottom) / 2))
            .withContext("the chip's middle against the strip's, px")
            .toBeLessThanOrEqual(1);
        }
      });

      it('follows the last tag it shows where the row has room for them all', () => {
        render(1200, { tags: withPlaceAndTags.tags });
        const tags = host.querySelector<HTMLElement>('.row-tags')!.getBoundingClientRect();
        expect(chip().getBoundingClientRect().left - tags.right).withContext('the gap after the last tag, px').toBeCloseTo(6, 0);
        expect(strip().hasAttribute('tabindex')).withContext('a tabindex on the strip').toBeFalse();
      });
    });

    it('leaves a strip that scrolls, with a link in it, the height ADR 0273 gave it', () => {
      render(PHONE_ROW_PX, { ...withPlaceAndTags, location: { name: withPlaceAndTags.location!.name, lat: 37.79, lng: -122.39 } });
      expect(strip().getAttribute('tabindex')).withContext("the strip's tabindex").toBe('0');

      expect(getComputedStyle(strip()).marginTop).withContext("the scrolling strip's top margin").toBe('0px');
      expect(link().getBoundingClientRect().height).withContext("the link's height, px").toBeGreaterThanOrEqual(MIN_TARGET_PX);
    });
  });
});

/**
 * A row as a list stamps it, in a gutter so every point of the square round
 * its button lies on the page, with a menu projected on demand.
 */
@Component({
  standalone: true,
  imports: [TransactionRowComponent],
  template: `
    <div style="padding: 32px; inline-size: 480px; box-sizing: border-box">
      <app-transaction-row
        [transaction]="transaction()"
        [categories]="categories"
        [interactive]="interactive()"
        (activate)="activated.push($event)"
      >
        @if (menu()) {
          <button class="menu-probe" type="button" style="inline-size: 40px; block-size: 40px">⋮</button>
        }
      </app-transaction-row>
    </div>
  `,
})
class TapSquareProbeComponent {
  transaction = signal(createTransaction({ id: 'tx-tap', categoryId: 'food', description: 'Weekly shop' }));
  interactive = signal(true);
  menu = signal(false);
  categories = new Map<string, Category>([
    ['food', createCategory({ id: 'food', name: 'Groceries', icon: 'shopping_cart', color: '#ff5722' })],
  ]);
  activated: Transaction[] = [];
}

/**
 * The row's button is its first line, 24px tall, and the row's host answers
 * a press the button did not take. So the target a pointer has is the row,
 * and these cases hold it to that across the 40px square the house asks of
 * a target, centred on the button: the browser is asked what is painted on
 * top at each point, and that is what is clicked.
 *
 * The square's top edge is the row's own top edge, 8px of padding and half
 * of the 24px line, so the three points along it are taken 1px inside.
 */
const SQUARE_PX = 40;

describe("TransactionRowComponent's tap square", () => {
  let fixture: ComponentFixture<TapSquareProbeComponent>;
  let probe: TapSquareProbeComponent;
  let host: HTMLElement;
  let scrolledTo: number;

  const row = (): HTMLElement => host.querySelector('app-transaction-row')!;
  const button = (): HTMLElement => host.querySelector('.row-activate')!;

  /** The nine points of the square round the button's centre, the top three 1px inside it. */
  function squareOf(target: HTMLElement): readonly (readonly [string, number, number])[] {
    target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const box = target.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const half = SQUARE_PX / 2;
    const top = y - half + 1;
    return [
      ['at its centre', x, y],
      ['at the left edge', x - half, y],
      ['at the right edge', x + half, y],
      ['at the top edge', x, top],
      ['at the bottom edge', x, y + half],
      ['at the top left corner', x - half, top],
      ['at the top right corner', x + half, top],
      ['at the bottom left corner', x - half, y + half],
      ['at the bottom right corner', x + half, y + half],
    ];
  }

  /** Clicks what the browser paints on top at a point, and says what that was. */
  function tapAt(x: number, y: number): Element | null {
    const hit = document.elementFromPoint(x, y);
    hit?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    return hit;
  }

  function tapCentreOf(target: HTMLElement): Element | null {
    target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const box = target.getBoundingClientRect();
    return tapAt(box.left + box.width / 2, box.top + box.height / 2);
  }

  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount.toFixed(2)}`);
    currency.amountInBase.and.callFake((t: { amount: number }) => t.amount);

    await TestBed.configureTestingModule({
      imports: [TapSquareProbeComponent],
      providers: [
        { provide: CurrencyService, useValue: currency },
        {
          provide: AuthService,
          useValue: { currentUser: signal(createUser({ preferences: { baseCurrency: 'USD' } as User['preferences'] })) },
        },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
      ],
    }).compileComponents();

    scrolledTo = document.documentElement.scrollTop;
    fixture = TestBed.createComponent(TapSquareProbeComponent);
    probe = fixture.componentInstance;
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    host.addEventListener('click', event => event.preventDefault(), true);
  });

  afterEach(() => {
    host.remove();
    document.documentElement.scrollTop = scrolledTo;
  });

  function expectEveryPointOpensTheRow(): void {
    for (const [where, x, y] of squareOf(button())) {
      const before = probe.activated.length;
      const hit = tapAt(x, y);
      expect(!!hit && row().contains(hit)).withContext(`the point ${where} lies on the row`).toBeTrue();
      expect(probe.activated.length - before).withContext(`one opening from a tap ${where}`).toBe(1);
    }
  }

  it('opens the row once from a tap at each of the nine points of the 40px square round its button', () => {
    render();

    expect(button().getBoundingClientRect().height)
      .withContext("the button's own box, px, which is under the square")
      .toBeLessThan(SQUARE_PX);
    expectEveryPointOpensTheRow();
  });

  it('does so on a row whose strip scrolls, the points that fall on the strip included', () => {
    probe.transaction.set(createTransaction({
      id: 'tx-tap', categoryId: 'food', description: 'Weekly shop',
      location: { name: 'Ferry Building Marketplace, One Ferry Building, San Francisco' },
      tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'travel', 'reimbursable'],
    }));
    render();

    expect(host.querySelector('.row-category')!.getAttribute('tabindex')).withContext('the strip is a Tab stop').toBe('0');
    expectEveryPointOpensTheRow();
  });

  it('does so beside a projected menu, and leaves a tap on the menu to the menu', () => {
    probe.menu.set(true);
    render();

    expectEveryPointOpensTheRow();

    const before = probe.activated.length;
    const menu = host.querySelector<HTMLElement>('.menu-probe')!;
    const hit = tapCentreOf(menu);
    expect(hit).withContext('what a tap on the menu lands on').toBe(menu);
    expect(probe.activated.length).withContext('the menu opens no row').toBe(before);
  });

  it('leaves a tap on the maps link to the link', () => {
    probe.transaction.set(createTransaction({
      id: 'tx-tap', categoryId: 'food', description: 'Weekly shop',
      location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 },
    }));
    render();

    const link = host.querySelector<HTMLElement>('a.location-link')!;
    const hit = tapCentreOf(link);

    expect(!!hit && link.contains(hit)).withContext('what a tap on the link lands on is the link').toBeTrue();
    expect(probe.activated.length).withContext('the link opens no row').toBe(0);
  });

  it('opens nothing from any of the nine points on a row that only shows', () => {
    probe.interactive.set(false);
    render();

    for (const [, x, y] of squareOf(host.querySelector<HTMLElement>('.row-head')!)) tapAt(x, y);

    expect(probe.activated.length).toBe(0);
  });
});
