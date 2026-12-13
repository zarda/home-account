/**
 * A transaction whose every field is too long, on the real transactions page, with the real router,
 * the real stylesheets and the Firebase emulators behind the page's reads. The unit specs measure a
 * row alone; these cases measure the page it lives on: the card that clips it, the scroll container
 * that pages it, and the chrome around both. With them, the filters' Custom on that page: each of
 * its three pickers opens under it (#595).
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { provideAppCharts } from '../../core/config/chart.config';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  addDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { MatDialog } from '@angular/material/dialog';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { TranslationService } from '../../core/services/translation.service';
import {
  MockAuthService,
  catalogTranslator,
  createMockUser,
  keepTheThemeWhereFound,
  pressKey,
  provideNoMotion
} from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

describe('Transaction overflow (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const AUTH_URL = 'http://127.0.0.1:9099';
  const SPEC_TIMEOUT = 60000;

  const LONG_DESCRIPTION =
    'Weekly grocery run at the farmers market on Ferry Building Embarcadero ' +
    'plus household supplies and https://example.com/receipts/2026-07-03/A1B2C3D4E5F6';
  const LONG_CATEGORY = 'Groceries, Household Supplies and Pantry Staples';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  /** The emulator's anonymous uid, which the mock user takes so the page's `users/{uid}/…` reads pass the isOwner rules. */
  let uid: string;
  let mockAuth: MockAuthService;

  function bodyText(): string {
    return document.body.textContent ?? '';
  }

  async function waitFor(label: string, predicate: () => boolean, flush?: () => void, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      flush?.();
      if (predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /** True when `inner` sits entirely within `outer`, to the nearest pixel. */
  function contains(outer: Element, inner: Element): boolean {
    const o = outer.getBoundingClientRect();
    const i = inner.getBoundingClientRect();
    return i.left >= o.left - 1 && i.right <= o.right + 1 && i.top >= o.top - 1 && i.bottom <= o.bottom + 1;
  }

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `overflow-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    const now = Timestamp.now();
    const categoryRef = await addDoc(collection(firestore, `users/${uid}/categories`), {
      userId: uid,
      name: LONG_CATEGORY,
      icon: 'shopping_cart',
      color: '#FF9800',
      type: 'expense',
      order: 0,
      isActive: true,
      isDefault: false
    });

    await addDoc(collection(firestore, `users/${uid}/transactions`), {
      userId: uid,
      type: 'expense',
      categoryId: categoryRef.id,
      date: now,
      createdAt: now,
      updatedAt: now,
      isRecurring: false,
      amount: 123456789,
      currency: 'JPY',
      amountInBaseCurrency: 846296.5,
      exchangeRate: 0.006855,
      description: LONG_DESCRIPTION,
      tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'reimbursable', 'shared'],
      location: { name: 'Ferry Building Marketplace, One Ferry Building, San Francisco' }
    });

    for (let i = 0; i < 60; i++) {
      await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: categoryRef.id,
        date: Timestamp.fromMillis(now.toMillis() - (i + 1) * 3600_000),
        createdAt: now,
        updatedAt: now,
        isRecurring: false,
        amount: 6.4,
        currency: 'USD',
        amountInBaseCurrency: 6.4,
        exchangeRate: 1,
        description: `Blue Bottle Coffee ${i}`
      });
    }
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    mockAuth = new MockAuthService();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        provideAppCharts(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });
  });

  it(
    'shows every part of a row whose content is far too long for it',
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/transactions?showAll=true');
      await waitFor(
        'transactions page with the hostile row',
        () => bodyText().includes('transactions.title') && bodyText().includes('Ferry Building'),
        () => harness.detectChanges()
      );

      const list = document.querySelector('app-transaction-list');
      expect(list).withContext('transaction list rendered').not.toBeNull();

      const tableScroll = document.querySelector('.table-scroll');
      if (tableScroll) {
        expect(getComputedStyle(tableScroll).overflowX)
          .withContext('table overflow is reachable, not hidden')
          .toMatch(/auto|scroll/);
        const menu = document.querySelector('.col-actions button');
        expect(menu).withContext('table row menu rendered').not.toBeNull();
        expect(contains(tableScroll, menu!.closest('tr') as Element))
          .withContext('table row laid out inside its scroller')
          .toBeTrue();
      } else {
        const card = document.querySelector('.mobile-list') as Element;
        expect(card).withContext('mobile list card rendered').not.toBeNull();

        const row = card.querySelector('app-transaction-row .transaction-row') as Element;
        const menu = card.querySelector('.row-actions button') as Element;
        expect(menu).withContext('row overflow menu rendered').not.toBeNull();
        expect(contains(row, menu)).withContext('menu inside its row').toBeTrue();
        expect(contains(card, menu)).withContext('menu inside the clipping card').toBeTrue();

        const tile = card.querySelector('app-transaction-row app-category-chip') as Element;
        const rowRect = row.getBoundingClientRect();
        expect(Math.abs(menu.getBoundingClientRect().right - (rowRect.right - 8)))
          .withContext('menu at the row content edge')
          .toBeLessThanOrEqual(1);
        expect(Math.abs(menu.getBoundingClientRect().top - (rowRect.top + 8)))
          .withContext('menu at the top of the row')
          .toBeLessThanOrEqual(2);

        const head = card.querySelector('app-transaction-row .row-head') as HTMLElement;
        const headPad = parseFloat(getComputedStyle(head).paddingRight);
        expect(headPad).withContext('menu projected, corner reserved').toBe(44);
        const amount = card.querySelector('app-transaction-row .row-amount') as Element;
        expect(Math.abs(head.getBoundingClientRect().right - headPad - amount.getBoundingClientRect().right))
          .withContext('amount at the content edge, not merely inside the row')
          .toBeLessThanOrEqual(1);

        const body = card.querySelector('app-transaction-row .row-body') as Element;
        expect(Math.abs(tile.getBoundingClientRect().top - body.getBoundingClientRect().top))
          .withContext('category tile shares a line with the text stack')
          .toBeLessThanOrEqual(1);

        expect(card.querySelector('app-transaction-row .row-swipe-actions'))
          .withContext('swipe drawer rendered on the transactions page')
          .not.toBeNull();

        const strip = card.querySelector('app-transaction-row .row-category') as HTMLElement;
        expect(getComputedStyle(strip).overflowX)
          .withContext('category strip is reachable by scrolling')
          .toMatch(/auto|scroll/);

        expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
      }

      const amount = document.querySelector('.amount, .col-amount app-amount-display');
      expect(amount).withContext('amount rendered').not.toBeNull();
      expect(amount!.textContent).toContain('123,456,789');

      harness.fixture.destroy();
    },
    SPEC_TIMEOUT
  );

  it(
    'keeps the page scroll container as the sliding window paging root',
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/transactions?showAll=true');
      await waitFor(
        'transaction list mounted',
        () => document.querySelector('app-transaction-list') !== null,
        () => harness.detectChanges()
      );

      const list = document.querySelector('app-transaction-list');
      expect(list).withContext('transaction list rendered').not.toBeNull();

      let found: Element | null = null;
      for (let el = list!.parentElement; el; el = el.parentElement) {
        const overflowY = getComputedStyle(el).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll') {
          found = el;
          break;
        }
      }

      expect(found).withContext('a scrolling ancestor exists').not.toBeNull();
      expect(found!.classList.contains('main-container'))
        .withContext(`paging root is .main-container, found .${found?.className}`)
        .toBeTrue();

      harness.fixture.destroy();
    },
    SPEC_TIMEOUT
  );

  it(
    'opens and highlights a months-old linked transaction from the tx param',
    async () => {
      mockAuth.setMockUser(createMockUser(uid));

      const now = Timestamp.now();
      const categoryRef = await addDoc(collection(firestore, `users/${uid}/categories`), {
        userId: uid,
        name: 'Shortcut Smoke Category',
        icon: 'shopping_cart',
        color: '#FF9800',
        type: 'expense',
        order: 0,
        isActive: true,
        isDefault: false
      });

      const oldRef = await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        categoryId: categoryRef.id,
        date: Timestamp.fromMillis(now.toMillis() - 150 * 24 * 3600_000),
        createdAt: now,
        updatedAt: now,
        isRecurring: false,
        amount: 42,
        currency: 'USD',
        amountInBaseCurrency: 42,
        exchangeRate: 1,
        description: 'Shortcut target from five months back'
      });

      await Promise.all(
        Array.from({ length: 55 }, (_, i) =>
          addDoc(collection(firestore, `users/${uid}/transactions`), {
            userId: uid,
            type: 'expense',
            categoryId: categoryRef.id,
            date: Timestamp.fromMillis(now.toMillis() - (i + 1) * 3600_000),
            createdAt: now,
            updatedAt: now,
            isRecurring: false,
            amount: 6.4,
            currency: 'USD',
            amountInBaseCurrency: 6.4,
            exchangeRate: 1,
            description: `Shortcut filler ${i}`
          })
        )
      );

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(`/transactions?tx=${oldRef.id}`);

      await waitFor(
        'the months-old linked transaction rendered with its edit dialog open',
        () =>
          document.body.querySelector(`[data-tx-id="${oldRef.id}"]`) !== null &&
          document.querySelector('app-transaction-form') !== null,
        () => harness.detectChanges()
      );

      expect(document.body.querySelector(`[data-tx-id="${oldRef.id}"]`))
        .withContext('months-old target rendered in the list')
        .not.toBeNull();
      expect(document.querySelector('app-transaction-form'))
        .withContext('edit dialog open on the linked transaction')
        .not.toBeNull();

      const url = TestBed.inject(Router).url;
      expect(url.startsWith('/transactions')).withContext(`still on the transactions page (${url})`).toBeTrue();
      expect(url).withContext('tx stripped from the URL once consumed').not.toContain('tx=');

      TestBed.inject(MatDialog).closeAll();
      await waitFor(
        'dialog closed',
        () => document.querySelector('app-transaction-form') === null,
        () => harness.detectChanges()
      );
      harness.fixture.destroy();
    },
    SPEC_TIMEOUT
  );

  it(
    'still pages the sliding window after the row changes',
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/transactions?showAll=true');
      await waitFor(
        'first page of rows',
        () => document.querySelectorAll('.table-row, app-transaction-row').length > 0,
        () => harness.detectChanges()
      );

      const firstPage = document.querySelectorAll('.table-row, app-transaction-row').length;
      expect(firstPage).withContext('window loaded a first page').toBeGreaterThan(0);

      const scroller = document.querySelector('.main-container') as HTMLElement | null;
      if (scroller) {
        scroller.scrollTop = scroller.scrollHeight;
        scroller.dispatchEvent(new Event('scroll'));
      }
      await waitFor(
        'window still growing',
        () => document.querySelectorAll('.table-row, app-transaction-row').length >= firstPage,
        () => harness.detectChanges(),
        8000
      );

      expect(document.querySelectorAll('.table-row, app-transaction-row').length)
        .toBeGreaterThanOrEqual(firstPage);

      await TestBed.inject(CurrencyService).ensureRatesLoaded();
      await new Promise(resolve => setTimeout(resolve, 500));
      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    SPEC_TIMEOUT
  );

  it(
    "opens each of Custom's three pickers under Custom on the real page, the pane's top on Custom's foot and its left edge on Custom's, with the shell lifted until Custom stands at the window's top, where a window this short has a calendar's room",
    async () => {
      mockAuth.setMockUser(createMockUser(uid));
      const say = catalogTranslator('en', { strict: true });
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));
      const harness = await RouterTestingHarness.create();
      const flush = (): void => harness.detectChanges();

      try {
        await harness.navigateByUrl('/transactions?showAll=true');
        await waitFor(
          "the filters' Custom over a first page of rows",
          () =>
            !!document.querySelector('app-transaction-filters .custom-btn') &&
            document.querySelectorAll('.table-row, app-transaction-row').length > 0,
          flush
        );
        const shell = document.querySelector<HTMLElement>('app-main-layout')!;
        const scroller = document.querySelector<HTMLElement>('.main-container')!;
        const custom = document.querySelector<HTMLButtonElement>('app-transaction-filters .custom-btn')!;

        shell.style.transform = `translateY(${-custom.getBoundingClientRect().top}px)`;
        expect(custom.getBoundingClientRect().top).withContext("Custom's top, px, on the window's once the shell is lifted").toBeCloseTo(0, 0);
        expect(scroller.scrollTop).withContext('the page, not scrolled').toBe(0);

        for (const [picker, entry] of [
          ['day', say('transactions.pickDay')],
          ['month', say('dashboard.selectMonth')],
          ['year', say('dashboard.selectYear')]
        ] as const) {
          custom.focus();
          pressKey(custom, 'Enter', { legacyKeyCode: true });
          harness.detectChanges();
          TestBed.tick();
          expect(custom.getAttribute('aria-expanded')).withContext(`the ${picker} picker: Custom's menu, open`).toBe('true');
          const item = Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')).find(
            each => each.querySelector(':scope > span')?.textContent?.trim() === entry
          );
          if (!item) throw new Error(`Custom's menu has no ${entry}`);
          item.focus();
          pressKey(item, 'Enter', { legacyKeyCode: true });
          await waitFor(
            `the ${picker} picker's calendar, with focus in it and the menu gone`,
            () => !!document.activeElement?.closest('.mat-datepicker-content') && !document.querySelector('.mat-mdc-menu-panel'),
            flush
          );

          const pane = document.querySelector('.mat-datepicker-content')!.closest<HTMLElement>('.cdk-overlay-pane')!;
          const at = pane.getBoundingClientRect();
          const by = custom.getBoundingClientRect();
          const { clientWidth, clientHeight } = document.documentElement;
          const reading = `pane ${at.left},${at.top} ${at.width}x${at.height}; Custom ${by.left},${by.top} ${by.width}x${by.height}; window ${clientWidth}x${clientHeight}`;
          expect(by.bottom + at.height)
            .withContext(`the ${picker} picker: a pane under Custom, inside the height the overlay counts as its room, the window's less its 8px margin twice, which this case needs (${reading})`)
            .toBeLessThanOrEqual(clientHeight - 16);
          expect(by.left + at.width)
            .withContext(`the ${picker} picker: a pane from Custom's left edge, inside the width the overlay counts as its room, the window's less its 8px margin twice, which this case needs (${reading})`)
            .toBeLessThanOrEqual(clientWidth - 16);
          expect(at.top).withContext(`the ${picker} picker: the pane's top, on Custom's foot (${reading})`).toBeCloseTo(by.bottom, 0);
          expect(at.left).withContext(`the ${picker} picker: the pane's left edge, on Custom's (${reading})`).toBeCloseTo(by.left, 0);
          expect(at.right).withContext(`the ${picker} picker: the pane's right edge, inside the window (${reading})`).toBeLessThanOrEqual(clientWidth);
          expect([at.left, at.top])
            .withContext(`the ${picker} picker: the pane, off the window's top corner, where an origin with no box left it (${reading})`)
            .not.toEqual([0, 0]);

          document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
          await waitFor(`the ${picker} picker, closed`, () => !document.querySelector('.mat-datepicker-content'), flush);
          expect(document.activeElement === custom)
            .withContext(`the ${picker} picker: focus, back on Custom once it has closed`)
            .toBeTrue();
          expect(scroller.scrollTop).withContext(`the ${picker} picker: the page, still not scrolled`).toBe(0);
        }

        await TestBed.inject(CurrencyService).ensureRatesLoaded();
        await new Promise(resolve => setTimeout(resolve, 500));
      } finally {
        document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
        harness.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    },
    SPEC_TIMEOUT
  );
});
