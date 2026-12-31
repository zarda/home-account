import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { of } from 'rxjs';

import { ReceiptImageManagerComponent } from './receipt-image-manager.component';
import { ReceiptViewerDialogComponent } from '../receipt-viewer/receipt-viewer-dialog.component';
import { TransactionService } from '../../../core/services/transaction.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import {
  ReceiptToNoteService,
  RECEIPT_TO_NOTE_AI_UNAVAILABLE,
} from '../../../core/services/receipt-to-note.service';
import { TranslationService } from '../../../core/services/translation.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';
import {
  accessibleDescription,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  channels,
  createTimestamp,
  createTransaction,
  createTranslationStub,
  createLocaleFormatStub,
  echoTranslation,
  expectPainted,
  expectTapsWithin,
  keepThePageWhereFound,
  paintedBackground,
  paintedColor,
  ratio,
  settleAnimations,
  tokenValue,
  withTheme,
  provideNoMotion,
  actionRowLook,
  expectNotStacked,
  expectSharedRow,
  readDialogActions,
  stackedLook,
} from '../../../core/services/testing';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { CurrencyService } from '../../../core/services/currency.service';

/**
 * One moment for every row a case does not date itself: the dialog lists
 * newest first and rows of one moment by id, so rows stamped a millisecond
 * apart as they were built would not stay in the order they are written in.
 */
const managedAt = createTimestamp();

const managedTransactions = [
  createTransaction({
    id: 't1',
    date: managedAt,
    description: 'Cafe',
    receiptUrl: 'https://x/1a.jpg',
    receiptUrls: ['https://x/1a.jpg', 'https://x/1b.jpg'],
    receiptCount: 2,
  }),
  createTransaction({ id: 't2', date: managedAt, description: 'Market', receiptUrl: 'https://x/2.jpg' }),
];

describe('ReceiptImageManagerComponent', () => {
  let transactionService: jasmine.SpyObj<TransactionService>;
  let receiptToNote: jasmine.SpyObj<ReceiptToNoteService>;
  let quota: jasmine.SpyObj<ReceiptQuotaService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let dialog: jasmine.SpyObj<MatDialog>;

  const transactions = [
    createTransaction({
      id: 't1',
      date: managedAt,
      description: 'Cafe',
      receiptUrl: 'https://x/1a.jpg',
      receiptUrls: ['https://x/1a.jpg', 'https://x/1b.jpg'],
      receiptCount: 2,
    }),
    createTransaction({ id: 't2', date: managedAt, description: 'Market', receiptUrl: 'https://x/2.jpg' }),
  ];

  function build() {
    const fixture = TestBed.createComponent(ReceiptImageManagerComponent);
    return fixture.componentInstance;
  }

  beforeEach(async () => {
    transactionService = jasmine.createSpyObj('TransactionService', [
      'getTransactionsWithReceiptsOnce', 'removeReceiptAt', 'removeAllReceipts',
    ]);
    transactionService.getTransactionsWithReceiptsOnce.and.resolveTo(transactions);
    transactionService.removeReceiptAt.and.resolveTo(undefined);
    transactionService.removeAllReceipts.and.resolveTo(undefined);

    receiptToNote = jasmine.createSpyObj('ReceiptToNoteService', ['convertReceiptToNote']);
    receiptToNote.convertReceiptToNote.and.resolveTo('details');

    quota = jasmine.createSpyObj(
      'ReceiptQuotaService',
      ['refreshCount', 'hasUnlimitedImages', 'imageLimit', 'isAtLimit'],
      { imageCount: signal<number | null>(3) }
    );
    quota.refreshCount.and.resolveTo(3);
    quota.hasUnlimitedImages.and.returnValue(false);
    quota.imageLimit.and.returnValue(200);
    quota.isAtLimit.and.returnValue(false);

    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [ReceiptImageManagerComponent],
      providers: [
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MatDialog, useValue: dialog },
        { provide: TransactionService, useValue: transactionService },
        { provide: ReceiptToNoteService, useValue: receiptToNote },
        { provide: ReceiptQuotaService, useValue: quota },
        { provide: TranslationService, useValue: translation },
        { provide: NotificationService, useValue: notifications },
      ],
    })
      .overrideComponent(ReceiptImageManagerComponent, { set: { imports: [], template: '' } })
      .compileComponents();
  });

  it('groups one entry per image and refreshes the quota count', async () => {
    const component = build();
    await component.ngOnInit();

    expect(component.groups().length).toBe(2);
    expect(component.groups()[0].images).toEqual([
      { url: 'https://x/1a.jpg', slot: 0 },
      { url: 'https://x/1b.jpg', slot: 1 },
    ]);
    expect(component.groups()[1].images).toEqual([{ url: 'https://x/2.jpg', slot: 0 }]);
    expect(component.isLoading()).toBeFalse();
    expect(quota.refreshCount).toHaveBeenCalled();
  });

  it('loads with no live listener to fall back to', async () => {
    const component = build();
    await component.ngOnInit();

    expect(component.groups().length)
      .withContext('the groups, read once: the mock stubs no listener, so a call to one would throw before ngOnInit resolved')
      .toBe(2);
  });

  it('opens the receipt viewer on the image the thumbnail belongs to', async () => {
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    component.openReceipt(group, group.images[1]);

    expect(dialog.open).toHaveBeenCalledWith(
      ReceiptViewerDialogComponent,
      jasmine.objectContaining({ data: { transaction: group.transaction, slot: 1 } })
    );
  });

  it('removes one image by slot and keeps its siblings and group', async () => {
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.removeImage(group, group.images[1]);

    expect(transactionService.removeReceiptAt).toHaveBeenCalledWith('t1', 1);
    expect(component.groups()[0].images).toEqual([{ url: 'https://x/1a.jpg', slot: 0 }]);
    expect(component.groups().length).toBe(2);
    expect(notifications.success).toHaveBeenCalledWith('receiptImages.removed');
  });

  it('drops the whole group when its last image is removed', async () => {
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[1];

    await component.removeImage(group, group.images[0]);

    expect(transactionService.removeReceiptAt).toHaveBeenCalledWith('t2', 0);
    expect(component.groups().map(g => g.transaction.id)).toEqual(['t1']);
  });

  it('keeps the image when the removal is not confirmed', async () => {
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.removeImage(group, group.images[0]);

    expect(transactionService.removeReceiptAt).not.toHaveBeenCalled();
    expect(component.groups()[0].images.length).toBe(2);
  });

  it('says the images could not be loaded when the read fails, and stops the spinner', async () => {
    transactionService.getTransactionsWithReceiptsOnce.and.rejectWith(new Error('unavailable'));
    const component = build();

    await component.ngOnInit();

    expect(notifications.error.calls.allArgs()).toEqual([['receiptImages.loadFailed']]);
    expect(component.isLoading()).toBeFalse();
    expect(component.groups()).toEqual([]);
  });

  it('says the image could not be removed when its removal fails, keeps it, and lets it be pressed again', async () => {
    transactionService.removeReceiptAt.and.rejectWith(new Error('permission-denied'));
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.removeImage(group, group.images[1]);

    expect(notifications.error.calls.allArgs()).toEqual([['receiptImages.removeFailed']]);
    expect(notifications.success).not.toHaveBeenCalled();
    expect(component.groups()[0].images.length).withContext("the group's images").toBe(2);
    expect(component.isBusy('t1', 1)).withContext('the image, still held').toBeFalse();
  });

  it('says to reload when a shut-down client refuses to remove an image (#675)', async () => {
    transactionService.removeReceiptAt.and.rejectWith(new ClientShutDownError());
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.removeImage(group, group.images[1]);

    expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    expect(notifications.success).not.toHaveBeenCalled();
    expect(component.groups()[0].images.length).withContext("the group's images").toBe(2);
  });

  it('says how many images could not be removed when removing a whole group fails, and keeps the group', async () => {
    transactionService.removeAllReceipts.and.rejectWith(new Error('permission-denied'));
    const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
    translation.t.and.callFake(echoTranslation);
    const component = build();
    await component.ngOnInit();

    await component.removeAllImages(component.groups()[0]);

    expect(notifications.error.calls.allArgs()).toEqual([[echoTranslation('receiptImages.removeAllFailed', { count: 2 })]]);
    expect(notifications.success).not.toHaveBeenCalled();
    expect(component.groups().map(g => g.transaction.id)).toEqual(['t1', 't2']);
  });

  it('says to reload when a shut-down client refuses to remove a whole group (#675)', async () => {
    transactionService.removeAllReceipts.and.rejectWith(new ClientShutDownError());
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.removeAllImages(group);

    expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    expect(notifications.success).not.toHaveBeenCalled();
    expect(component.groups()[0].images.length).withContext("the group's images").toBe(2);
  });

  for (const [locale, words] of [
    ['en', ["Couldn't load your receipt images.", "Couldn't remove the receipt image.", "Couldn't remove the 2 receipt images."]],
    ['ja', ['レシート画像を読み込めませんでした。', 'レシート画像を削除できませんでした。', 'レシート画像 2 枚を削除できませんでした。']],
    ['tc', ['無法載入收據圖片。', '無法刪除收據圖片。', '無法刪除 2 張收據圖片。']],
  ] as const) {
    it(`names the read and each removal that failed in the catalog's words, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });

      expect([
        t('receiptImages.loadFailed'),
        t('receiptImages.removeFailed'),
        t('receiptImages.removeAllFailed', { count: 2 }),
      ]).toEqual([...words]);
    });
  }

  it('removes a whole group at once after a count-aware confirmation', async () => {
    const component = build();
    await component.ngOnInit();

    await component.removeAllImages(component.groups()[0]);

    expect(transactionService.removeAllReceipts).toHaveBeenCalledWith('t1');
    expect(component.groups().map(g => g.transaction.id)).toEqual(['t2']);
    expect(notifications.success).toHaveBeenCalledWith('receiptImages.removedAll');
  });

  it('converts one image by slot, leaving the first untouched', async () => {
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.convertToNote(group, group.images[1]);

    expect(receiptToNote.convertReceiptToNote).toHaveBeenCalledWith(group.transaction, 1);
    expect(component.groups()[0].images).toEqual([{ url: 'https://x/1a.jpg', slot: 0 }]);
    expect(notifications.success).toHaveBeenCalledWith('receiptImages.converted');
  });

  it('carries the appended note into a second conversion of the same transaction', async () => {
    receiptToNote.convertReceiptToNote.and.resolveTo('first details');
    const component = build();
    await component.ngOnInit();

    await component.convertToNote(component.groups()[0], component.groups()[0].images[0]);

    receiptToNote.convertReceiptToNote.calls.reset();
    receiptToNote.convertReceiptToNote.and.resolveTo('first details\n\nsecond details');
    await component.convertToNote(component.groups()[0], component.groups()[0].images[0]);

    const passed = receiptToNote.convertReceiptToNote.calls.mostRecent().args[0];
    expect(passed.note).toBe('first details');
  });

  it('reports a missing AI provider without dropping the image', async () => {
    receiptToNote.convertReceiptToNote.and.rejectWith(new Error(RECEIPT_TO_NOTE_AI_UNAVAILABLE));
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.convertToNote(group, group.images[0]);

    expect(component.groups()[0].images.length).toBe(2);
    expect(notifications.error).toHaveBeenCalledWith('receiptImages.convertFailedNoAi');
  });

  it('says to reload when a shut-down client refuses the write of a conversion (#675)', async () => {
    receiptToNote.convertReceiptToNote.and.rejectWith(new ClientShutDownError());
    const component = build();
    await component.ngOnInit();
    const group = component.groups()[0];

    await component.convertToNote(group, group.images[0]);

    expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    expect(notifications.success).not.toHaveBeenCalled();
    expect(component.groups()[0].images.length).withContext("the group's images").toBe(2);
  });

  it('busy state is per image, not per transaction', async () => {
    const component = build();
    await component.ngOnInit();

    expect(component.isBusy('t1', 0)).toBeFalse();
    let release!: (value: string) => void;
    receiptToNote.convertReceiptToNote.and.returnValue(
      new Promise<string>(resolve => (release = resolve))
    );
    const group = component.groups()[0];
    const conversion = component.convertToNote(group, group.images[1]);

    expect(component.isBusy('t1', 1)).toBeTrue();
    expect(component.isBusy('t1', 0)).toBeFalse();

    release('done');
    await conversion;
    expect(component.isBusy('t1', 1)).toBeFalse();
  });
});

describe('ReceiptImageManagerComponent, through its own template', () => {
  let fixture: ComponentFixture<ReceiptImageManagerComponent>;
  let component: ReceiptImageManagerComponent;
  let transactionsSpy: jasmine.SpyObj<TransactionService>;
  let quotaSpy: jasmine.SpyObj<ReceiptQuotaService>;
  let dialogRefSpy: jasmine.SpyObj<MatDialogRef<ReceiptImageManagerComponent>>;
  let atLimit: ReturnType<typeof signal<boolean>>;
  let formatCurrency: jasmine.Spy<(amount: number, code: string) => string>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const groups = () => Array.from(el().querySelectorAll('.receipt-group')) as HTMLElement[];
  const tiles = (group: HTMLElement) =>
    Array.from(group.querySelectorAll('.image-tile')) as HTMLElement[];

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(ReceiptImageManagerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await component.ngOnInit();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    atLimit = signal(false);
    transactionsSpy = jasmine.createSpyObj('TransactionService', [
      'getTransactionsWithReceiptsOnce', 'removeReceiptAt', 'removeAllReceipts',
    ]);
    transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo(managedTransactions);
    transactionsSpy.removeReceiptAt.and.resolveTo(undefined);
    transactionsSpy.removeAllReceipts.and.resolveTo(undefined);

    quotaSpy = jasmine.createSpyObj(
      'ReceiptQuotaService',
      ['refreshCount', 'hasUnlimitedImages', 'imageLimit'],
      { imageCount: signal<number | null>(3), isAtLimit: atLimit }
    );
    quotaSpy.refreshCount.and.resolveTo(3);
    quotaSpy.hasUnlimitedImages.and.returnValue(false);
    quotaSpy.imageLimit.and.returnValue(200);

    dialogRefSpy = jasmine.createSpyObj('MatDialogRef', ['close']);
    formatCurrency = jasmine.createSpy('formatCurrency').and.callFake((amount: number, code: string) =>
      new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount));
    const toNote = jasmine.createSpyObj('ReceiptToNoteService', ['convertReceiptToNote']);
    toNote.convertReceiptToNote.and.resolveTo('details');
    const dialogSpy = jasmine.createSpyObj('MatDialog', ['open']);
    dialogSpy.open.and.returnValue({ afterClosed: () => of(true) } as never);

    await TestBed.configureTestingModule({
      imports: [ReceiptImageManagerComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRefSpy },
        { provide: MatDialog, useValue: dialogSpy },
        { provide: TransactionService, useValue: transactionsSpy },
        { provide: ReceiptToNoteService, useValue: toNote },
        { provide: ReceiptQuotaService, useValue: quotaSpy },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        { provide: CurrencyService, useValue: { formatCurrency } },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  it('shows the spinner before the first read comes back', () => {
    fixture = TestBed.createComponent(ReceiptImageManagerComponent);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')).not.toBeNull();
    expect(el().querySelector('.receipt-list')).toBeNull();
    expect(el().querySelector('.empty-message')).toBeNull();
  });

  it('says the store is empty rather than showing a bare list', async () => {
    transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([]);
    await render();

    expect(text('.empty-message')).toBe('receiptImages.empty');
    expect(el().querySelector('.receipt-list')).toBeNull();
  });

  it('renders one group per row and one tile per image', async () => {
    await render();

    expect(groups().length).toBe(2);
    expect(tiles(groups()[0]).length).toBe(2);
    expect(tiles(groups()[1]).length).toBe(1);
    expect(groups()[0].querySelector('.item-description')?.textContent?.trim()).toBe('Cafe');
    expect(groups()[1].querySelector('.item-description')?.textContent?.trim()).toBe('Market');
  });

  it("writes each row's amount in its currency through the app's formatter, as the other screens print it, not a code and a bare number", async () => {
    transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([
      createTransaction({ id: 't5', date: managedAt, description: 'Ace Hardware', amount: 27.3, currency: 'USD', receiptUrl: 'https://x/5.jpg' }),
      createTransaction({ id: 't6', date: managedAt, description: 'Corner shop', amount: 42, currency: 'EUR', receiptUrl: 'https://x/6.jpg' }),
    ]);
    await render();

    const meta = groups().map(group => (group.querySelector('.item-meta')?.textContent ?? '').replace(/\s+/g, ' ').trim());
    const day = (row: number) => createLocaleFormatStub().formatDate(component.groups()[row].transaction.date);
    expect(meta).toEqual([`${day(0)} · $27.30`, `${day(1)} · €42.00`]);
    expect(formatCurrency).toHaveBeenCalledWith(27.3, 'USD');
    expect(formatCurrency).toHaveBeenCalledWith(42, 'EUR');
  });

  it('numbers each thumbnail and names its transaction, day and amount for a screen reader', async () => {
    await render();

    const alts = (group: HTMLElement) => tiles(group).map(t => (t.querySelector('img') as HTMLImageElement).alt);
    const [cafe, market] = managedTransactions.map(row => createLocaleFormatStub().formatDate(row.date));
    expect(alts(groups()[0])).toEqual([
      `receiptImages.imageNumberOf:{"index":1,"total":2,"description":"Cafe","date":"${cafe}","amount":"$100.00"}`,
      `receiptImages.imageNumberOf:{"index":2,"total":2,"description":"Cafe","date":"${cafe}","amount":"$100.00"}`,
    ]);
    expect(alts(groups()[1])).toEqual([
      `receiptImages.imageNumberOf:{"index":1,"total":1,"description":"Market","date":"${market}","amount":"$100.00"}`,
    ]);
    expect(tiles(groups()[0])[0].querySelector('img')?.getAttribute('loading')).toBe('lazy');
  });

  it('offers remove-all only on a row that has more than one image', async () => {
    await render();

    expect(groups()[0].querySelector('.remove-all-btn')).not.toBeNull();
    expect(groups()[1].querySelector('.remove-all-btn')).toBeNull();
  });

  it('gives every tile its own convert and remove actions', async () => {
    await render();

    const actions = Array.from(tiles(groups()[0])[0].querySelectorAll('.tile-actions button')) as HTMLButtonElement[];
    const cafe = createLocaleFormatStub().formatDate(managedTransactions[0].date);
    expect(actions.map(b => b.getAttribute('aria-label'))).toEqual([
      `receiptImages.convertImageOf:{"index":1,"description":"Cafe","date":"${cafe}","amount":"$100.00"}`,
      `receiptImages.removeImageOf:{"index":1,"description":"Cafe","date":"${cafe}","amount":"$100.00"}`,
    ]);
  });

  describe('every image control names its image and its transaction', () => {
    const untitled = createTransaction({
      id: 't3',
      date: managedAt,
      description: '',
      receiptUrl: 'https://x/3a.jpg',
      receiptUrls: ['https://x/3a.jpg', 'https://x/3b.jpg'],
      receiptCount: 2,
    });
    const gapped = createTransaction({
      id: 't4',
      date: managedAt,
      description: 'Bakery',
      receiptUrl: 'https://x/4c.jpg',
      receiptUrls: ['', '', 'https://x/4c.jpg', '', '', 'https://x/4f.jpg'],
      receiptCount: 2,
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`in ${locale}`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        const t = catalogTranslator(locale, { strict: true });
        transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([...managedTransactions, untitled, gapped]);
        await render();

        TestBed.tick();

        const removeAll = (group: HTMLElement) => {
          const button = group.querySelector('.remove-all-btn');
          return button ? accessibleName(button) : null;
        };
        const thumbnail = (tile: HTMLElement) => tile.querySelector('.thumbnail-link') as HTMLElement;
        const tileNames = (group: HTMLElement) => tiles(group).map(tile => [
          accessibleName(thumbnail(tile)),
          ...Array.from(tile.querySelectorAll('.tile-actions button')).map(button => accessibleName(button)),
        ]);
        const date = createLocaleFormatStub().formatDate(managedTransactions[0].date);
        const amount = '$100.00';
        const perTile = (description: string, images: number) =>
          Array.from({ length: images }, (_, i) => i + 1).map(index => [
            t('receiptImages.imageNumberOf', { index, total: images, description, date, amount }),
            t('receiptImages.convertImageOf', { index, description, date, amount }),
            t('receiptImages.removeImageOf', { index, description, date, amount }),
          ]);
        const nameless = t('transactions.untitledRow');
        const quoted = (name: string) => t('common.quotedName', { name });

        expect(groups().length).withContext('four rows').toBe(4);
        expect(component.groups()[3].images.map(image => image.slot))
          .withContext('Bakery\'s images sit at slots 2 and 5')
          .toEqual([2, 5]);
        expect(removeAll(groups()[0])).withContext('Cafe\'s remove-all')
          .toBe(t('receiptImages.removeAllImagesOf', { description: quoted('Cafe'), date, amount }));
        expect(tileNames(groups()[0])).withContext('Cafe, two images').toEqual(perTile(quoted('Cafe'), 2));
        expect(removeAll(groups()[1])).withContext('Market has one image and no remove-all').toBeNull();
        expect(tileNames(groups()[1])).withContext('Market, one image').toEqual(perTile(quoted('Market'), 1));
        expect(removeAll(groups()[2])).withContext('the untitled row\'s remove-all')
          .toBe(t('receiptImages.removeAllImagesOf', { description: nameless, date, amount }));
        expect(tileNames(groups()[2]))
          .withContext('the untitled row, named by the catalog\'s words so no name ends on "of"')
          .toEqual(perTile(nameless, 2));
        expect(tileNames(groups()[3]))
          .withContext('Bakery, at slots 2 and 5, its images numbered by their place in the row, as the alts are, never by their slots')
          .toEqual(perTile(quoted('Bakery'), 2));

        /**
         * Each row by the name it shows. The tile names above compare the catalog with itself and
         * would still pass if imageNumberOf lost its description, so each thumbnail's name is held
         * to its transaction here.
         */
        const named = [['Cafe', 2], ['Market', 1], [nameless, 2], ['Bakery', 2]] as const;
        named.forEach(([name, images], g) => {
          const thumbnails = tiles(groups()[g]).map(thumbnail);
          expect(thumbnails.length).withContext(`${name}: one thumbnail per image`).toBe(images);
          for (const [i, button] of thumbnails.entries()) {
            const at = `${name}, image ${i + 1}`;
            const tooltip = fixture.debugElement.query(debug => debug.nativeElement === button).injector.get(MatTooltip);
            const description = accessibleDescription(button);
            expect(accessibleName(button)).withContext(`${at}: the name carries the transaction`).toContain(name);
            expect(description).withContext(`${at}: the tooltip describes it`).not.toBe('');
            expect(description).withContext(`${at}: in the tooltip's own words`).toBe(tooltip.message);
            expect(description)
              .withContext(`${at}: which are the catalog's View image in ${locale}, not another control's words`)
              .toBe(t('receiptImages.viewImage'));
            expect(description).withContext(`${at}: and does not say the transaction again`).not.toContain(name);
          }
        });
      });
    }
  });

  describe('in tc, an untitled transaction\'s image controls', () => {
    for (const blank of ['', '   ']) {
      it(`name a transaction whose description is ${JSON.stringify(blank)} by the catalog's words, unquoted, and Cafe in quotes`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('tc') });
        const t = catalogTranslator('tc', { strict: true });
        transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([
          ...managedTransactions,
          createTransaction({
            id: 't3',
            date: managedAt,
            description: blank,
            receiptUrl: 'https://x/3a.jpg',
            receiptUrls: ['https://x/3a.jpg', 'https://x/3b.jpg'],
            receiptCount: 2,
          }),
        ]);
        await render();

        const names = (group: HTMLElement) =>
          [
            group.querySelector('.remove-all-btn'),
            ...Array.from(group.querySelectorAll('.thumbnail-link, .tile-actions button')),
          ].map(button => accessibleName(button as Element));
        const nameless = t('transactions.untitledRow');
        const date = createLocaleFormatStub().formatDate(managedTransactions[0].date);
        expect(names(groups()[0])).withContext('Cafe keeps its quotes (pin)').toEqual([
          `刪除「Cafe」（${date}，$100.00）的所有圖片`,
          `「Cafe」（${date}，$100.00）的第 1 張收據圖片（共 2 張）`,
          `將「Cafe」（${date}，$100.00）的第 1 張圖片轉換為備註`,
          `刪除「Cafe」（${date}，$100.00）的第 1 張圖片`,
          `「Cafe」（${date}，$100.00）的第 2 張收據圖片（共 2 張）`,
          `將「Cafe」（${date}，$100.00）的第 2 張圖片轉換為備註`,
          `刪除「Cafe」（${date}，$100.00）的第 2 張圖片`,
        ]);
        const untitled = names(groups()[2]);
        expect(untitled.length).withContext('remove-all and two images\' thumbnail, convert and remove').toBe(7);
        expect(untitled.filter(name => !name.includes(nameless))).withContext("each names it by the catalog's words")
          .toEqual([]);
        expect(untitled.filter(name => name.includes(`「${nameless}」`))).withContext("the catalog's words in quotes")
          .toEqual([]);
      });
    }
  });

  describe("two receipts from one shop, each control naming the day and the amount its row shows", () => {
    const receipt = (id: string, day: Date, amount: number) => createTransaction({
      id,
      description: 'Ace Hardware',
      date: createTimestamp(day),
      amount,
      currency: 'USD',
      receiptUrl: `https://x/${id}a.jpg`,
      receiptUrls: [`https://x/${id}a.jpg`, `https://x/${id}b.jpg`],
      receiptCount: 2,
    });
    const pairs = [
      {
        apart: 'a month apart at one amount',
        rows: [receipt('t-oct', new Date(2025, 9, 23, 12), 27.3), receipt('t-nov', new Date(2025, 10, 23, 12), 27.3)],
      },
      {
        apart: 'on one day at two amounts',
        rows: [receipt('t-am', new Date(2025, 10, 23, 9), 27.3), receipt('t-pm', new Date(2025, 10, 23, 17), 4.5)],
      },
    ];
    const cases = pairs.flatMap(pair => (['en', 'ja', 'tc'] as const).map(locale => ({ ...pair, locale })));

    for (const { apart, rows, locale } of cases) {
      it(`gives no two of the dialog's controls one name for two rows ${apart}, each holding the day and the amount its row shows, in ${locale}`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo(rows);
        await render();

        const controls = (group: HTMLElement) =>
          Array.from(group.querySelectorAll('.remove-all-btn, .thumbnail-link, .tile-actions button'));
        const names = groups().flatMap(group => controls(group).map(control => accessibleName(control)));
        expect(groups().length).withContext('two rows').toBe(2);
        expect(names.length).withContext('remove-all and two images\' thumbnail, convert and remove, per row').toBe(14);
        expect(names.filter((name, n) => names.indexOf(name) !== n))
          .withContext('names read twice in the dialog')
          .toEqual([]);

        for (const group of groups()) {
          const [day, amount] = (group.querySelector('.item-meta')?.textContent ?? '').split('·').map(part => part.trim());
          expect(day).withContext('the row shows its day').toMatch(/\d/);
          expect(amount).withContext('the row shows its amount').toMatch(/^\$\d/);
          for (const control of controls(group)) {
            const name = accessibleName(control);
            expect(name).withContext(`"${name}" names the shop`).toContain('Ace Hardware');
            expect(name).withContext(`"${name}" holds the day its row shows`).toContain(day);
            expect(name).withContext(`"${name}" holds the amount its row shows`).toContain(amount);
          }
        }
      });
    }
  });

  describe('receipts of one shop, day, amount and currency, each control naming its row\'s place among them', () => {
    const receipt = (id: string, at: Date, amount: number, currency = 'USD') => createTransaction({
      id,
      description: 'Ace Hardware',
      date: createTimestamp(at),
      amount,
      currency,
      receiptUrl: `https://x/${id}a.jpg`,
      receiptUrls: [`https://x/${id}a.jpg`, `https://x/${id}b.jpg`],
      receiptCount: 2,
    });
    const noon = new Date(2025, 10, 23, 12);
    const controls = (group: HTMLElement) =>
      Array.from(group.querySelectorAll('.remove-all-btn, .thumbnail-link, .tile-actions button'));
    const names = (group: HTMLElement) => controls(group).map(control => accessibleName(control));
    const ids = () => component.groups().map(group => group.transaction.id);

    for (const locale of ['en', 'ja', 'tc'] as const) {
      const t = catalogTranslator(locale, { strict: true });
      const plain = (amount: string, images: number) => {
        const description = t('common.quotedName', { name: 'Ace Hardware' });
        const date = createLocaleFormatStub().formatDate(createTimestamp(noon));
        return [
          ...(images > 1 ? [t('receiptImages.removeAllImagesOf', { description, date, amount })] : []),
          ...Array.from({ length: images }, (_, i) => i + 1).flatMap(index => [
            t('receiptImages.imageNumberOf', { index, total: images, description, date, amount }),
            t('receiptImages.convertImageOf', { index, description, date, amount }),
            t('receiptImages.removeImageOf', { index, description, date, amount }),
          ]),
        ];
      };
      const placed = (amount: string, images: number, place: number, count: number) =>
        plain(amount, images).map(name => t('receiptImages.amongAlike', { name, place, count }));

      it(`gives two alike rows different alts, remove-all, convert and remove names, and leaves a row of another amount its names as they were, in ${locale}`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([
          receipt('t-a', noon, 27.3), receipt('t-b', noon, 27.3), receipt('t-c', noon, 4.5),
        ]);
        await render();

        expect(ids()).withContext('three rows of one moment, in the order of their ids').toEqual(['t-a', 't-b', 't-c']);
        expect(names(groups()[0])).withContext('the first of the two alike').toEqual(placed('$27.30', 2, 1, 2));
        expect(names(groups()[1])).withContext('the second of the two alike').toEqual(placed('$27.30', 2, 2, 2));
        expect(names(groups()[2])).withContext('the row of another amount, byte for byte').toEqual(plain('$4.50', 2));
        const all = groups().flatMap(names);
        expect(all.length).withContext('remove-all and two images\' thumbnail, convert and remove, per row').toBe(21);
        expect(all.filter((name, n) => all.indexOf(name) !== n)).withContext('names read twice in the dialog').toEqual([]);
        const alts = Array.from(groups()[0].querySelectorAll('img')).map(image => image.alt);
        expect(alts).withContext('the alts are the thumbnails\' names')
          .toEqual(placed('$27.30', 2, 1, 2).filter((_, n) => n % 3 === 1));
      });

      it(`keeps two rows of one moment in one order, and so in their places, whichever way they were read and after one is converted, in ${locale}`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([
          receipt('t-b', noon, 27.3), receipt('t-a', noon, 27.3),
        ]);
        await render();

        expect(ids()).withContext('read b then a, shown a then b').toEqual(['t-a', 't-b']);
        expect(names(groups()[0])).withContext('a is the first').toEqual(placed('$27.30', 2, 1, 2));
        expect(names(groups()[1])).withContext('b is the second').toEqual(placed('$27.30', 2, 2, 2));

        await component.convertToNote(component.groups()[1], component.groups()[1].images[0]);
        fixture.detectChanges();

        expect(ids()).withContext('after b\'s first image became a note').toEqual(['t-a', 't-b']);
        expect(names(groups()[0])).withContext('a is still the first').toEqual(placed('$27.30', 2, 1, 2));
        expect(names(groups()[1])).withContext('b, one image left, is still the second')
          .toEqual(placed('$27.30', 1, 2, 2));
      });

      it(`counts two rows of one day at two hours as alike, the later first, and a row in another currency apart, in ${locale}`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([
          receipt('t-am', new Date(2025, 10, 23, 9), 27.3),
          receipt('t-eur', noon, 27.3, 'EUR'),
          receipt('t-pm', new Date(2025, 10, 23, 17), 27.3),
        ]);
        await render();

        expect(ids()).withContext('newest first').toEqual(['t-pm', 't-eur', 't-am']);
        expect(names(groups()[0])).withContext('the evening row').toEqual(placed('$27.30', 2, 1, 2));
        expect(names(groups()[1])).withContext('the row in euros').toEqual(plain('€27.30', 2));
        expect(names(groups()[2])).withContext('the morning row').toEqual(placed('$27.30', 2, 2, 2));
      });

      it(`gives a row its plain names back once the row it was alike with has left, in ${locale}`, async () => {
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([
          receipt('t-a', noon, 27.3), receipt('t-b', noon, 27.3),
        ]);
        await render();

        await component.convertToNote(component.groups()[0], component.groups()[0].images[0]);
        await component.convertToNote(component.groups()[0], component.groups()[0].images[0]);
        fixture.detectChanges();

        expect(ids()).toEqual(['t-b']);
        expect(names(groups()[0])).withContext('alone again').toEqual(plain('$27.30', 2));
      });
    }

    it('reads, in en, Remove all images of Ace Hardware with its day and amount, then receipt 1 of 2', async () => {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('en') });
      transactionsSpy.getTransactionsWithReceiptsOnce.and.resolveTo([
        receipt('t-a', noon, 27.3), receipt('t-b', noon, 27.3),
      ]);
      await render();

      const date = createLocaleFormatStub().formatDate(createTimestamp(noon));
      expect(accessibleName(groups()[0].querySelector('.remove-all-btn') as Element))
        .toBe(`Remove all images of Ace Hardware (${date}, $27.30), receipt 1 of 2`);
    });
  });

  it('replaces one busy slot\'s actions with a spinner, leaving its neighbour alone', async () => {
    await render();
    const busySlot = component.groups()[0].images[0].slot;
    component.busyKeys.set(new Set([`t1:${busySlot}`]));
    fixture.detectChanges();

    const spinner = tiles(groups()[0])[0].querySelector('mat-spinner');
    expect(spinner).not.toBeNull();
    expect(spinner?.getAttribute('aria-label')).toBe('receipts.loading');
    expect(tiles(groups()[0])[0].querySelector('.tile-actions button')).toBeNull();
    expect(tiles(groups()[0])[1].querySelector('mat-spinner')).toBeNull();
    expect(tiles(groups()[0])[1].querySelectorAll('.tile-actions button').length).toBe(2);
  });

  it('locks the whole row, remove-all included, while a row-wide action runs', async () => {
    await render();
    component.busyKeys.set(new Set(['t1:*']));
    fixture.detectChanges();

    const row = groups()[0];
    expect((row.querySelector('.remove-all-btn') as HTMLButtonElement).disabled).toBeTrue();
    expect(
      (Array.from(row.querySelectorAll('.tile-actions button')) as HTMLButtonElement[])
        .every(b => b.disabled)
    ).toBeTrue();
  });

  it('opens the viewer from a thumbnail a user clicks', async () => {
    await render();
    const opened = spyOn(component, 'openReceipt');

    (tiles(groups()[0])[0].querySelector('.thumbnail-link') as HTMLButtonElement).click();

    expect(opened).toHaveBeenCalled();
  });

  it('carries the usage line, and marks it when the quota is full', async () => {
    await render();
    expect(text('.usage-line span')).toBe(component.usageText());
    expect(el().querySelector('.usage-line')?.classList).not.toContain('at-limit');

    atLimit.set(true);
    fixture.detectChanges();

    expect(el().querySelector('.usage-line')?.classList).toContain('at-limit');
  });

  it('closes from the header X and from the actions bar', async () => {
    await render();

    (el().querySelector('.dialog-header-close') as HTMLButtonElement).click();
    expect(dialogRefSpy.close).toHaveBeenCalled();

    dialogRefSpy.close.calls.reset();
    (el().querySelector('mat-dialog-actions button') as HTMLButtonElement).click();
    expect(dialogRefSpy.close).toHaveBeenCalled();
  });

  describe("a tile's Convert and remove, 2px apart under a 72px thumbnail, each wrapped by Material in a 48px touch span", () => {
    keepThePageWhereFound();

    it("holds each one's touch span to its 40px box: clear of the other's, of the thumbnail above and of the next tile's, each of the three taking a press across its box", async () => {
      await render();
      el().style.display = 'block';
      el().style.width = '452px';
      el().style.margin = '24px';
      (el().querySelector('mat-dialog-content') as HTMLElement).style.display = 'block';

      const box = (node: Element) => node.getBoundingClientRect();
      const span = (button: HTMLElement) => box(button.querySelector('.mat-mdc-button-touch-target')!);
      const pair = tiles(groups()[0]);
      expect(pair.length).withContext("the first receipt's two tiles").toBe(2);
      const parts = pair.map((tile, i) => {
        const [convert, remove] = Array.from(tile.querySelectorAll<HTMLButtonElement>('.tile-actions button'));
        return { at: `tile ${i + 1}`, thumbnail: tile.querySelector<HTMLElement>('.thumbnail-link')!, convert, remove };
      });

      for (const { at, thumbnail, convert, remove } of parts) {
        for (const [name, button] of [['Convert', convert], ['remove', remove]] as const) {
          expect([box(button).width, box(button).height]).withContext(`${at}'s ${name}, px`).toEqual([40, 40]);
          expect([span(button).width, span(button).height]).withContext(`${at}'s ${name}, its touch span, px`).toEqual([40, 40]);
          expect(span(button).top)
            .withContext(`${at}'s ${name}: its touch span begins where the thumbnail ends, or after`)
            .toBeGreaterThanOrEqual(box(thumbnail).bottom - 0.5);
        }
        expect(span(convert).right)
          .withContext(`${at}: Convert's touch span ends where the remove's begins, or before`)
          .toBeLessThanOrEqual(span(remove).left + 0.5);
      }
      expect(box(parts[0].thumbnail).top)
        .withContext('the two tiles share a row')
        .toBeCloseTo(box(parts[1].thumbnail).top, 0);
      expect(span(parts[0].remove).right)
        .withContext("tile 1's remove: its touch span ends where tile 2's Convert's begins, or before")
        .toBeLessThanOrEqual(span(parts[1].convert).left + 0.5);

      for (const { at, thumbnail, convert, remove } of parts) {
        expectTapsWithin(convert, 38);
        expectTapsWithin(remove, 38);
        thumbnail.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const picture = box(thumbnail);
        const points: readonly (readonly [string, number, number])[] = [
          ['at its centre', picture.left + picture.width / 2, picture.top + picture.height / 2],
          ['1px inside its bottom left corner', picture.left + 1, picture.bottom - 1],
          ['1px inside its bottom edge, at the middle', picture.left + picture.width / 2, picture.bottom - 1],
          ['1px inside its bottom right corner', picture.right - 1, picture.bottom - 1],
        ];
        for (const [where, x, y] of points) {
          const hit = document.elementFromPoint(x, y);
          expect(!!hit && thumbnail.contains(hit))
            .withContext(`${at}'s thumbnail: a press ${where} reaches it`)
            .toBeTrue();
        }
      }
    });
  });

  describe('colours', () => {
    const THEMES = ['light', 'dark'] as const;

    /**
     * The manager, painted with the surface Material gives the dialog
     * container (`dialog-container-color` is `surface` in M3), which is what
     * it sits on in the app.
     */
    async function renderOnDialog(): Promise<void> {
      await render();
      el().style.display = 'block';
      el().style.background = 'var(--mat-sys-surface)';
    }

    it('paints the at-limit line in --color-error-text at AA on a tint of its own, in both themes', async () => {
      await renderOnDialog();
      atLimit.set(true);
      fixture.detectChanges();
      const line = el().querySelector('.usage-line.at-limit') as HTMLElement;
      const parts = [
        ['text', line.querySelector('span') as HTMLElement],
        ['icon', line.querySelector('.usage-icon') as HTMLElement],
      ] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(getComputedStyle(line).color).withContext(`${theme} line`).toBe(tokenValue('--color-error-text'));
          expect(channels(getComputedStyle(line).backgroundColor).alpha)
            .withContext(`${theme} the tint is opaque`)
            .toBe(1);
          expect(paintedBackground(line))
            .withContext(`${theme} the tint shows against the dialog`)
            .not.toEqual(paintedBackground(el()));
          for (const [name, node] of parts) {
            expect(ratio(paintedColor(node), paintedBackground(node)))
              .withContext(`${theme} ${name} on its tint`)
              .toBeGreaterThanOrEqual(4.5);
          }
        });
      }
    });

    it('paints remove and remove-all in --color-error-text at AA on the dialog, in both themes', async () => {
      await renderOnDialog();
      const icons = [
        ['remove', el().querySelector('.remove-btn mat-icon') as HTMLElement],
        ['remove all', el().querySelector('.remove-all-btn mat-icon') as HTMLElement],
      ] as const;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          for (const [name, icon] of icons) {
            expectPainted(icon, '--color-error-text', `${theme} ${name}`);
          }
        });
      }
    });

    it('draws the rule between rows and the thumbnail edge in --border-primary, in both themes', async () => {
      await renderOnDialog();
      const rule = getComputedStyle(groups()[0]);
      const thumbnail = getComputedStyle(el().querySelector('.thumbnail') as HTMLElement);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          const border = tokenValue('--border-primary');
          expect(rule.borderBottomStyle).withContext(`${theme} the rule is drawn`).toBe('solid');
          expect(rule.borderBottomColor).withContext(`${theme} rule between rows`).toBe(border);
          expect(thumbnail.borderTopColor).withContext(`${theme} thumbnail edge`).toBe(border);
        });
      }
    });
  });

  it('gives its lone action the shared row, and leaves it unstacked and unstretched under the phone rule', async () => {
    await readDialogActions(ReceiptImageManagerComponent, {}, container => {
      expectSharedRow(actionRowLook(container), 'the receipt images');
      expectNotStacked(stackedLook(container), 'the receipt images');
    });
  });

  it('its Close is a text button, and no button of its row is filled', async () => {
    await readDialogActions(ReceiptImageManagerComponent, {}, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['text']);
    });
  });
});
