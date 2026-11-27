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
  catalogTranslationStub,
  catalogTranslator,
  createTransaction,
  createCategory,
  createUser,
  createTranslationStub,
  expectPainted,
  holdsShownWords,
  hoverValue,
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
        // The drawer's labels go through the translate pipe, which tolerates
        // a partial mock that stubs only t().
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
    expect(amount.textContent).toContain('-USD 42.00');
    expect(amount.classList).toContain('expense');
  });

  it('marks income rows with a plus sign and income tone', () => {
    setTransaction({ type: 'income', amount: 100, currency: 'USD' });

    const amount = fixture.nativeElement.querySelector('.amount')!;
    expect(amount.textContent).toContain('+USD 100.00');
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
    // Informative, not decorative: the field is the only signal a screen
    // reader has that this row is one part of a larger purchase.
    expect(indicator!.getAttribute('role')).toBe('img');
    expect(indicator!.getAttribute('aria-label')).toBe('transactions.splitPart');
    // MatIcon hides itself from assistive technology unless the template
    // says otherwise; without a literal override the label above is never read.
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

    // A single image needs no count — including on a legacy row that
    // predates receiptUrls and carries only the url.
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

    // A name-only location renders as plain text — a typed name must not
    // become a confidently wrong maps destination.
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
    // Neuter navigation, keep propagation semantics.
    link.addEventListener('click', event => event.preventDefault());
    link.click();

    expect(emitted.length).toBe(0);
  });

  it('leaves the wrapper a plain container: no role, no tab stop, no listeners of its own', () => {
    setTransaction({});
    const emitted: Transaction[] = [];
    component.activate.subscribe((t: Transaction) => emitted.push(t));

    // A role="button" wrapper around the drawer's buttons, the projected menu
    // and the maps link is axe's nested-interactive: a screen reader flattens
    // a button's descendants away, and those controls with them.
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

    // The date sits on the meta line, outside the button, so the name carries
    // it; a button's name otherwise stops at its own content.
    expect(button.getAttribute('aria-label')).toBe('transactions.rowLabel');
    expect(translate).toHaveBeenCalledWith('transactions.rowLabel', {
      description: 'Weekly shop',
      amount: '-USD 42.00',
      date: component.relativeDate(),
    });
  });

  it('describes a split row by its split badge, which the name overrides', () => {
    setTransaction({ id: 'tx-split', splitGroupId: 'group-1' } as Partial<Transaction>);

    // aria-label replaces the button's content as its name, so the badge's own
    // label inside it would go unread without this reference.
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

    // The slot is absolutely positioned against the surface, so wherever the
    // text stack reflows, the menu sits at the same corner of every row. The
    // old leading column bought that same property by stacking the menu under
    // the tile — at the price of setting every row's height (issue #219).
    expect(fixture.nativeElement.querySelector('.row-leading'))
      .withContext('leading column dismantled')
      .toBeNull();
    const actions = fixture.nativeElement.querySelector('.row-surface > .row-actions') as HTMLElement;
    expect(actions).withContext('actions slot on the surface').not.toBeNull();
    expect(getComputedStyle(actions).position).toBe('absolute');
    // Where it ends up on screen is measured in overflow-guard.spec.ts,
    // against the real cascade at a real width. This one is the structure the
    // guarantee rests on.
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
    expect(root.querySelector('.row-body > .row-category')).withContext('strip is line 2').not.toBeNull();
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

    // `.row-category` scrolls horizontally, and on a platform with classic
    // scrollbars that scrollbar sits inside the row's hit area. Dragging it is
    // a scroll, not a tap, but the click still bubbles to the row — which
    // would open the editor under the reader's cursor. offsetY past the
    // content box is what identifies it.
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

    // A synthetic key event has no default action, so the click a native
    // button fires for Enter (on keydown) and Space (on keyup) is dispatched
    // by hand. What this pins is that nothing else answers the keys: a key
    // handler anywhere between the button and the host would count every
    // press twice.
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

    // The slot exists so this component can promise the overflow menu is
    // never squeezed out — projected content carries the *host's*
    // encapsulation attribute, so the guarantee cannot live in the caller's
    // stylesheet. The dashboard card projects nothing, and an empty pinned
    // box must not sit over the amount as a dead hover target — nor keep the
    // reserved corner alive, which the :not(:empty) reserve rules key off.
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

  // A row sits on a list card and lifts to --surface-hover under the
  // pointer, so whatever is hovered inside it is read on that lift.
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

    // The split mark is the only way the row says it is one part of a larger
    // purchase, and the receipt mark that a photo is attached: information,
    // so each owes a graphic's 3:1, at rest and on the hovered row.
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

/**
 * A row that only shows: the household list mixes every member's rows, the
 * viewer's own among them, and none of them opens, is edited or is deleted
 * from there. Rendered in full
 * (ADR 0144): everything under test here is what the template leaves out.
 */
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
    expect(head.querySelector('.row-amount .amount')?.textContent).toContain('-JPY 42.00');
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

    // Enter and Space press what has focus, and nothing here can take it:
    // line 1 is no control and holds no tab stop, and neither does the host.
    const head = root().querySelector('.row-head') as HTMLElement;
    expect(head.matches('button, a, [tabindex], [role="button"]')).withContext('line 1 is no control').toBeFalse();
    expect(head.tabIndex).withContext('line 1 takes no focus').toBe(-1);
    expect(root().tabIndex).withContext('the host takes no focus').toBe(-1);

    // A synthetic key has no default action, so these only pin that no key
    // handler of the row's own answers them.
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
    // The width a household row gets on a 320px phone: less the app shell's
    // 16px gutters, the page's 16px gutters and its card's 16px padding.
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

  // A household member's row on the household page is a copy, and a copy
  // carries no sharedWith: it is a private row as far as this chip goes.
  it('shows no chip for a private row', () => {
    render({});

    expect(chip()).toBeNull();
  });

  it('names the one household a row is shared with, on line 3', () => {
    render({ sharedWith: ['households/h1'] });

    expect(chipText()).toBe('transactions.share.chip:{"name":"Home"}');
    // Read as one thing, named for every household it stands for.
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
      // The width a transactions row gets on a 320px phone: less the app
      // shell's 16px gutters on each side.
      host.style.width = '288px';
      // Karma serves none of the app's fonts, so each platform measures in its
      // own fallback. The Linux runner's is DejaVu Sans, which Verdana matches
      // to within a few pixels.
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
      [transaction]="transaction"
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
  transaction = createTransaction({ categoryId: 'food', description: 'Weekly shop' });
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
    // Closed, the buttons sit clipped off-canvas. The pinned menu is the
    // keyboard and screen-reader route; reachable-but-invisible buttons
    // would be a focus trap into nothing.
    for (const button of Array.from(host.querySelectorAll('.swipe-action'))) {
      expect(button.getAttribute('tabindex')).toBe('-1');
      expect(button.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('reserves the head corner for the projected menu', () => {
    const head = host.querySelector('.row-head') as HTMLElement;
    expect(getComputedStyle(head).paddingRight).toBe('44px');
  });

  it('emits edit and delete from the drawer without activating the row', () => {
    (host.querySelector('.swipe-action-edit') as HTMLElement).click();
    expect(component.edited).withContext('edit reached the parent').toEqual([component.transaction]);

    (host.querySelector('.swipe-action-delete') as HTMLElement).click();
    expect(component.deleted).withContext('delete reached the parent').toEqual([component.transaction]);

    expect(component.activated)
      .withContext('an action tap must never double as opening the editor')
      .toEqual([]);
  });

  it('never opens the row from the projected menu button', () => {
    // The list stops the menu click itself, but the row cannot lean on every
    // caller remembering to: a control inside the row answers its own click.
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
      // A synthetic key event has no default action: the click a native
      // button fires for Enter is dispatched by hand.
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
    expect(component.activated).withContext('the second Enter opens it').toEqual([component.transaction]);
  });

  it('paints each swipe label at AA or better on its fill at a phone width, in both themes', () => {
    // The row a 375px phone renders, opened the way a thumb opens it.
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

/**
 * The lists stamp one row per transaction, so the drawer's Edit and Delete
 * name the transaction they act on, around the words they show: a speech
 * user says what they see (WCAG 2.5.3), read without regard to case in the
 * reader's own locale. The transaction is named as the row's other per-item
 * controls name it (quotedTransactionName): in tc's quotation marks when it
 * has a description, and as the catalog's words, bare, when it has none.
 * The catalog stub goes in before the first render, so the pipe never caches
 * an echoed key.
 */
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
});
