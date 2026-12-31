import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';

import {
  ReceiptViewerDialogComponent,
  ReceiptViewerDialogData,
  openReceiptViewer,
} from './receipt-viewer-dialog.component';
import { ReceiptTranslationService } from '../../../core/services/receipt-translation.service';
import { TranslationService } from '../../../core/services/translation.service';
import { NoteTranslation } from '../../../core/services/llm-provider.interface';
import { createTransaction } from '../../../core/services/testing/test-data';
import {
  catalogTranslator,
  provideNoMotion,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
} from '../../../core/services/testing';
import { Transaction } from '../../../models';
import { dialogSize } from '../../../core/config/dialog.config';

describe('ReceiptViewerDialogComponent', () => {
  let fixture: ComponentFixture<ReceiptViewerDialogComponent>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<ReceiptViewerDialogComponent>>;
  let available: ReturnType<typeof signal<boolean>>;
  let translate: jasmine.Spy;
  let failureKey: jasmine.Spy;
  let dialogData: ReceiptViewerDialogData;

  const FIRST = 'https://example.com/receipt-0.jpg';
  const SECOND = 'https://example.com/receipt-2.jpg';
  const THIRD = 'https://example.com/receipt-3.jpg';

  const answer: NoteTranslation = {
    text: 'Rice ball 150\nGreen tea 120',
    sourceLanguage: 'Japanese',
  };

  /** Two live images with a tombstone between them: slots 0 and 2, never 0 and 1. */
  function twoImages(): Transaction {
    return createTransaction({ description: 'Family Mart', receiptUrls: [FIRST, '', SECOND] });
  }

  /** The same shape one image longer: slots 0, 2 and 3. */
  function threeImages(): Transaction {
    return createTransaction({
      description: 'Family Mart',
      receiptUrls: [FIRST, '', SECOND, THIRD],
    });
  }

  /** A translation held open, so the in-flight state can be asserted. */
  function pendingTranslation(): {
    resolve: (value: NoteTranslation) => void;
    reject: (error: unknown) => void;
  } {
    let resolve!: (value: NoteTranslation) => void;
    let reject!: (error: unknown) => void;
    translate.and.returnValue(
      new Promise<NoteTranslation>((res, rej) => {
        resolve = res;
        reject = rej;
      })
    );
    return { resolve, reject };
  }

  function open(data: ReceiptViewerDialogData): void {
    dialogData = data;
    fixture = TestBed.createComponent(ReceiptViewerDialogComponent);
    fixture.detectChanges();
  }

  function query(selector: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(selector);
  }

  function imageSource(): string | null {
    return query('img.receipt-image')?.getAttribute('src') ?? null;
  }

  function click(selector: string): void {
    (query(selector) as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj<MatDialogRef<ReceiptViewerDialogComponent>>('MatDialogRef', [
      'close',
    ]);
    available = signal(true);
    translate = jasmine.createSpy('translate').and.resolveTo(answer);
    failureKey = jasmine.createSpy('failureKey').and.returnValue('noteTranslation.failed');

    const translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string, params?: Record<string, string | number>) =>
      params ? `${key}|${JSON.stringify(params)}` : key
    );

    await TestBed.configureTestingModule({
      imports: [ReceiptViewerDialogComponent],
      providers: [
        provideNoMotion(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useFactory: () => dialogData },
        {
          provide: ReceiptTranslationService,
          useValue: { available, translate, failureKey },
        },
        { provide: TranslationService, useValue: translation },
      ],
    }).compileComponents();
  });

  it('shows the first stored image, named by its place in the set', () => {
    open({ transaction: twoImages() });

    expect(imageSource()).toBe(FIRST);
    expect(query('img.receipt-image')?.getAttribute('alt'))
      .toBe('receiptImages.imageNumber|{"index":1,"total":2}');
    expect(query('.viewer-subtitle')?.textContent).toContain('Family Mart');
  });

  describe('its subtitle, read in the catalog\'s words', () => {
    const t = catalogTranslator('en', { strict: true });

    beforeEach(() => {
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(t);
    });

    function subtitleFor(description: string): string | undefined {
      open({ transaction: createTransaction({ description, receiptUrls: [FIRST] }) });
      return query('.viewer-subtitle')?.textContent?.trim();
    }

    it('names a transaction with no description by the words the list names it with', () => {
      expect(subtitleFor('')).withContext('an empty description').toBe(t('transactions.untitledRow'));
      expect(subtitleFor('   ')).withContext('a blank description').toBe(t('transactions.untitledRow'));
    });

    it('still names a titled transaction by its description (pin)', () => {
      expect(subtitleFor('Family Mart')).toBe('Family Mart');
    });

    it('follows a language switch made while the viewer is open (pin)', () => {
      const locale = signal<'en' | 'ja'>('en');
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(
        (key: string, params?: Record<string, string | number>) => catalogTranslator(locale(), { strict: true })(key, params),
      );
      expect(subtitleFor('')).withContext('in en').toBe(t('transactions.untitledRow'));

      locale.set('ja');
      fixture.detectChanges();

      expect(query('.viewer-subtitle')?.textContent?.trim())
        .withContext('in ja, with the viewer still open')
        .toBe(catalogTranslator('ja', { strict: true })('transactions.untitledRow'));
    });
  });

  it('opens on the slot it was asked for, which is not the index of that number', () => {
    open({ transaction: threeImages(), slot: 3 });

    expect(imageSource()).toBe(THIRD);
    expect(query('img.receipt-image')?.getAttribute('alt'))
      .toBe('receiptImages.imageNumber|{"index":3,"total":3}');
  });

  it('opens on the first image when the slot it was given is no longer stored', () => {
    open({ transaction: twoImages(), slot: 1 });

    expect(imageSource()).toBe(FIRST);
  });

  it('walks the live slots and stops at each end', () => {
    open({ transaction: threeImages() });

    expect((query('.previous-button') as HTMLButtonElement).disabled).toBeTrue();
    expect(query('.previous-button')?.getAttribute('aria-label')).toBe('receiptViewer.previous');
    expect(query('.next-button')?.getAttribute('aria-label')).toBe('receiptViewer.next');
    expect(query('.image-counter')?.textContent)
      .toContain('receiptImages.imageNumber|{"index":1,"total":3}');
    expect(query('.image-counter')?.getAttribute('aria-hidden')).toBe('true');

    click('.next-button');
    expect(imageSource()).toBe(SECOND);
    expect((query('.previous-button') as HTMLButtonElement).disabled).toBeFalse();

    click('.next-button');
    expect(imageSource()).toBe(THIRD);
    expect((query('.next-button') as HTMLButtonElement).disabled).toBeTrue();

    click('.previous-button');
    expect(imageSource()).toBe(SECOND);
    expect(query('.image-counter')?.textContent)
      .toContain('receiptImages.imageNumber|{"index":2,"total":3}');
  });

  it('moves focus onto Previous when Next reaches the last image and disables itself', async () => {
    open({ transaction: threeImages() });
    (query('.next-button') as HTMLButtonElement).focus();

    click('.next-button');
    click('.next-button');
    await settle();

    expect(document.activeElement).toBe(query('.previous-button'));
  });

  it('moves focus onto Next when Previous reaches the first image and disables itself', async () => {
    open({ transaction: threeImages() });
    click('.next-button');
    (query('.previous-button') as HTMLButtonElement).focus();

    click('.previous-button');
    await settle();

    expect(document.activeElement).toBe(query('.next-button'));
  });

  it('leaves the arrows out when there is nowhere to go', () => {
    open({ transaction: createTransaction({ receiptUrl: FIRST }) });

    expect(query('.image-nav')).toBeNull();
    expect(query('.previous-button')).toBeNull();
    expect(query('.next-button')).toBeNull();
    expect(imageSource()).toBe(FIRST);
  });

  it('renders nothing but the header and close button for a transaction with no live image', () => {
    open({ transaction: createTransaction({ receiptUrls: ['', ''] }) });

    expect(query('img.receipt-image')).toBeNull();
    expect(query('.image-nav')).toBeNull();
    expect(query('.receipt-lens')).toBeNull();
    expect(query('.open-in-new-tab-link')).toBeNull();
    expect(query('.close-button')).not.toBeNull();
  });

  it('names the dialog through the header', () => {
    open({ transaction: twoImages() });

    expect(query('.dialog-header-text')?.textContent).toContain('receiptViewer.title');
    expect(query('.dialog-header-icon')?.textContent).toContain('receipt_long');
  });

  it('hides the decorative arrow and translate icons from assistive tech', () => {
    open({ transaction: threeImages() });

    const icons = Array.from(fixture.nativeElement.querySelectorAll('mat-icon')) as HTMLElement[];
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) {
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('asks for nothing until the user asks', () => {
    open({ transaction: twoImages() });

    expect(translate).not.toHaveBeenCalled();
    expect(query('.translate-button')).not.toBeNull();
  });

  it('describes the unavailable button of each viewer on the page by the hint in that viewer', () => {
    available.set(false);
    const [one, other] = [twoImages(), threeImages()].map(transaction => {
      open({ transaction });
      const id = query('.translate-button')?.getAttribute('aria-describedby');
      expect(id).withContext('the id the button is described by').toBeTruthy();
      expect(query('.no-provider-hint')?.id).withContext("its own viewer's hint").toBe(id!);
      return id;
    });

    expect(one).not.toBe(other);
  });

  it('keeps the unavailable button in the tab order, described by the fix, and asks for nothing on a press', () => {
    available.set(false);
    open({ transaction: twoImages() });

    const button = query('.translate-button') as HTMLButtonElement;
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.disabled).withContext('not natively disabled').toBeFalse();
    const hint = query('.no-provider-hint')!;
    expect(hint.textContent).toContain('receiptViewer.noVisionProvider');
    expect(hint.id).withContext('the hint carries an id').not.toBe('');
    expect(button.getAttribute('aria-describedby')).toBe(hint.id);

    click('.translate-button');

    expect(translate).not.toHaveBeenCalled();
    expect(query('app-loading-spinner')).toBeNull();
  });

  it('spins while the model reads the photo, then shows the text beside it', async () => {
    const transaction = twoImages();
    const pending = pendingTranslation();
    open({ transaction });

    click('.translate-button');
    expect(query('app-loading-spinner')).not.toBeNull();
    expect(query('app-loading-spinner')?.textContent).toContain('noteTranslation.translating');
    expect(translate).toHaveBeenCalledOnceWith(transaction, 0);

    pending.resolve(answer);
    await settle();

    expect(query('app-loading-spinner')).toBeNull();
    expect(query('.translation-panel')?.getAttribute('role')).toBe('status');
    expect(query('.translation-marker')?.textContent)
      .toContain('noteTranslation.marker|{"language":"Japanese"}');
    expect(query('.translated-text')?.textContent).toContain('Rice ball 150');
    expect(imageSource()).toBe(FIRST);
  });

  it('moves focus onto Hide translation when the panel replaces the button', async () => {
    open({ transaction: twoImages() });
    const button = query('.translate-button') as HTMLButtonElement;
    button.focus();

    button.click();
    fixture.detectChanges();
    await settle();

    expect(document.activeElement).toBe(query('.hide-translation-button'));
  });

  it('leaves focus alone when the reader moved it away while the model answered', async () => {
    const pending = pendingTranslation();
    open({ transaction: twoImages() });
    const button = query('.translate-button') as HTMLButtonElement;
    button.focus();

    button.click();
    fixture.detectChanges();

    const outside = document.createElement('input');
    document.body.appendChild(outside);
    outside.focus();

    pending.resolve(answer);
    await settle();

    const focused = document.activeElement;
    outside.remove();
    expect(focused).toBe(outside);
  });

  it('keeps the translation readable line by line', async () => {
    open({ transaction: twoImages() });
    click('.translate-button');
    await settle();

    expect(getComputedStyle(query('.translated-text')!).whiteSpace).toBe('pre-wrap');
  });

  it('translates the image the reader is looking at, not the one it opened on', async () => {
    const transaction = threeImages();
    open({ transaction });

    click('.next-button');
    click('.translate-button');
    await settle();

    expect(translate).toHaveBeenCalledOnceWith(transaction, 2);
  });

  it('puts the panel away on demand and leaves the photo where it was', async () => {
    open({ transaction: twoImages() });
    click('.translate-button');
    await settle();

    click('.hide-translation-button');

    expect(query('.translation-panel')).toBeNull();
    expect(query('.translate-button')).not.toBeNull();
    expect(imageSource()).toBe(FIRST);
  });

  it('hands focus back to Translate when the translation is hidden', async () => {
    open({ transaction: twoImages() });
    click('.translate-button');
    await settle();

    click('.hide-translation-button');

    expect(document.activeElement).toBe(query('.translate-button'));
  });

  it('shows the failure the service names and retries on demand', async () => {
    const failure = new Error('receipt image download failed');
    failureKey.and.returnValue('receiptViewer.failedDownload');
    translate.and.rejectWith(failure);
    open({ transaction: twoImages() });

    click('.translate-button');
    await settle();

    expect(failureKey).toHaveBeenCalledWith(failure);
    const error = query('.translation-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent).toContain('receiptViewer.failedDownload');
    expect(imageSource()).toBe(FIRST);

    translate.and.resolveTo(answer);
    click('.retry-button');
    await settle();

    expect(translate).toHaveBeenCalledTimes(2);
    expect(query('.translation-error')).toBeNull();
    expect(query('.translated-text')?.textContent).toContain('Rice ball 150');
  });

  it('holds Retry too when no provider can see, reachable and described by the fix', async () => {
    translate.and.rejectWith(new Error('offline'));
    open({ transaction: twoImages() });

    click('.translate-button');
    await settle();
    expect(query('.no-provider-hint')).withContext('no hint while a provider can see').toBeNull();
    expect(query('.retry-button')?.getAttribute('aria-describedby')).toBeNull();

    available.set(false);
    fixture.detectChanges();

    const retry = query('.retry-button') as HTMLButtonElement;
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    expect(retry.disabled).withContext('not natively disabled').toBeFalse();
    const hint = query('.no-provider-hint')!;
    expect(hint.textContent).toContain('receiptViewer.noVisionProvider');
    expect(hint.id).withContext('the hint carries an id').not.toBe('');
    expect(retry.getAttribute('aria-describedby')).toBe(hint.id);
    expect(query('.translation-error')).withContext('the failure stays on screen').not.toBeNull();

    click('.retry-button');
    await settle();

    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('moves focus onto Retry when the failure replaces the button', async () => {
    translate.and.rejectWith(new Error('offline'));
    open({ transaction: twoImages() });
    const button = query('.translate-button') as HTMLButtonElement;
    button.focus();

    button.click();
    fixture.detectChanges();
    await settle();

    expect(document.activeElement).toBe(query('.retry-button'));
  });

  it('leaves the translation behind with the image it was read from', async () => {
    open({ transaction: twoImages() });
    click('.translate-button');
    await settle();
    expect(query('.translation-panel')).not.toBeNull();

    click('.next-button');

    expect(query('.translation-panel')).toBeNull();
    expect(query('.translate-button')).not.toBeNull();
  });

  it('ignores an answer that arrives for an image the reader has moved off', async () => {
    const pending = pendingTranslation();
    open({ transaction: twoImages() });

    click('.translate-button');
    click('.next-button');
    pending.resolve(answer);
    await settle();

    expect(query('.translation-panel')).toBeNull();
    expect(query('app-loading-spinner')).toBeNull();
    expect(query('.translate-button')).not.toBeNull();
  });

  it('drops a superseded rejection instead of raising an alarm over the image now shown', async () => {
    const pending = pendingTranslation();
    open({ transaction: twoImages() });

    click('.translate-button');
    click('.next-button');
    pending.reject(new Error('stale rate limit'));
    await settle();

    expect(failureKey).not.toHaveBeenCalled();
    expect(query('.translation-error')).toBeNull();
  });

  it('offers the image it is showing in a new tab', () => {
    open({ transaction: twoImages() });

    const link = query('.open-in-new-tab-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(FIRST);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel'))
      .withContext('a tab opened from the app gets no handle back to it')
      .toBe('noopener');
    expect(link.textContent).toContain('receiptViewer.openInNewTab');

    click('.next-button');

    expect(query('.open-in-new-tab-link')?.getAttribute('href')).toBe(SECOND);
  });

  it('closes from the header', () => {
    open({ transaction: twoImages() });

    click('.dialog-header-close');

    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('closes from the actions row', () => {
    open({ transaction: twoImages() });

    click('.close-button');

    expect(dialogRef.close).toHaveBeenCalled();
  });

  describe('openReceiptViewer', () => {
    it('opens the viewer wide enough for a photo, and never wider than the screen', () => {
      const dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
      const data: ReceiptViewerDialogData = { transaction: twoImages(), slot: 2 };

      openReceiptViewer(dialog, data);

      expect(dialog.open).toHaveBeenCalledOnceWith(ReceiptViewerDialogComponent, {
        ...dialogSize('viewer'),
        data,
      });
    });
  });

  it("gives its actions the shared row, and stacks its link and Close on one edge under the phone rule", async () => {
    await readDialogActions(ReceiptViewerDialogComponent, { data: { transaction: twoImages() } }, container => {
      const look = actionRowLook(container);
      expectSharedRow(look, 'the receipt viewer');
      expect(look.buttons.map(button => button.kind)).withContext('a link and a button, both text').toEqual(['text', 'text']);
      expectStacked(stackedLook(container), 'the receipt viewer');
    });
  });
});
