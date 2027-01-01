/**
 * The import wizard against the emulators, with only what has no local
 * emulator stood in, the cloud provider and the device's Vision and Apple
 * Intelligence bridges among them, and some reviews handed over in router
 * state as the capture dialog and the form hand one over. The unit suite
 * stands the import service, the duplicate detector and the writes in, so only
 * these cases can follow a reader's answer, or a correction made on the real
 * card, into the documents the rules accepted.
 *
 * Firebase is imported through @angular/fire, not the root `firebase/*`
 * packages, whose separate copy builds instances the app's services cannot
 * take.
 */
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FocusMonitor } from '@angular/cdk/a11y';
import { By } from '@angular/platform-browser';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../../../core/config/datepicker.config';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject, firstValueFrom, switchMap, take } from 'rxjs';
import { openDB } from 'idb';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  addDoc,
  doc,
  deleteDoc,
  getDoc,
  getDocs,
  setDoc,
  terminate,
  Timestamp,
  Firestore
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, getBytes, ref, Storage } from '@angular/fire/storage';
import { ImportWizardComponent } from './import-wizard.component';
import { AuthService } from '../../../../core/services/auth.service';
import {
  MockAuthService,
  accessibleName,
  catalogTranslator,
  createMockUser,
  dragByHandle,
  fileRowOf,
  getDocumentAsOwner,
  keepTheThemeWhereFound,
  pressKey,
  provideNoMotion,
  stringField,
  tokenValue,
} from '../../../../core/services/testing';
import { AIImportService, IMPORT_NOT_STARTED } from '../../../../core/services/ai-import.service';
import { CategoryMemoryService } from '../../../../core/services/category-memory.service';
import { ImportHistoryService } from '../../../../core/services/import-history.service';
import { CloudLLMProviderService } from '../../../../core/services/cloud-llm-provider.service';
import { AIStrategyService } from '../../../../core/services/ai-strategy.service';
import { NativeReceiptService } from '../../../../core/services/native-receipt.service';
import { VisionOcrService } from '../../../../core/services/vision-ocr.service';
import { AppleIntelligenceService } from '../../../../core/services/apple-intelligence.service';
import { PwaService } from '../../../../core/services/pwa.service';
import { AnalyticsService } from '../../../../core/services/analytics.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { CategoryService } from '../../../../core/services/category.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import { DuplicateDetectionService } from '../../../../core/services/duplicate-detection.service';
import { ReceiptQuotaService } from '../../../../core/services/receipt-quota.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { ShareIntakeService } from '../../../../core/services/share-intake.service';
import {
  SHARE_STASH_DB,
  SHARE_STASH_STORE,
  ShareStashStore,
  StashedShare
} from '../../../../core/services/share-stash.store';
import { INVALID_AMOUNT_ERROR } from '../../../../core/services/transaction.service';
import { MultiImageExtractedTransaction, ParsedReceipt } from '../../../../core/services/gemini.service';
import {
  CategorizedImportTransaction,
  DEFAULT_USER_PREFERENCES,
  ImportHistory,
  ImportResult,
  ImportSource
} from '../../../../models';
import { dayKey, parseDateInput } from '../../../../core/utils/transaction-date.utils';
import { errorCode } from '../../../../core/utils/firebase-error.utils';
import { countryDisplayName } from '../../../../core/utils/currency-suggestion.utils';
import { MODEL_INCOME_GRADE } from '../../../../core/utils/receipt-extraction.utils';
import {
  applyCategorizations,
  fallbackCategoryFor,
  UNCATEGORIZED_CATEGORY_CONFIDENCE,
  UNRESOLVED_CATEGORY_CONFIDENCE
} from '../../../../core/utils/categorization.utils';
import { TransactionPreviewTableComponent } from '../transaction-preview-table/transaction-preview-table.component';
import { CategorySuggestionComponent } from '../category-suggestion/category-suggestion.component';
import { silenceFirebaseWarnings } from '../../../../core/services/testing/silence-firebase-warnings';

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();

/**
 * Step until the wizard has settled, rather than sleeping a guessed span.
 * The cases above wait out a known macrotask; a re-check is a Firestore round
 * trip behind an edit, so this polls the state it is waiting for and fails
 * loudly when it never arrives instead of asserting against a half-applied
 * verdict.
 */
async function until(
  fixture: ComponentFixture<ImportWizardComponent>,
  predicate: () => boolean,
  timeoutMs = 10000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error('the wizard never reached the expected state');
    }
    await new Promise(resolve => setTimeout(resolve, 50));
    fixture.detectChanges();
  }
  fixture.detectChanges();
}

/**
 * Waits for the turn a visit takes at the share source: a wizard starts no
 * run until it has answered, and says nothing of a run it did not start.
 */
async function shareSourceRead(wizard: ImportWizardComponent): Promise<void> {
  const deadline = Date.now() + 10000;
  while (wizard.shareDraining()) {
    if (Date.now() > deadline) throw new Error('the share source never answered');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

/**
 * The single-receipt seam the review-correction cases share: the cloud
 * provider (the only thing with no local emulator), the two services it is
 * always stubbed alongside, and the exchange-rate fetch. Everything the import
 * itself does — the strategy, the categorization fallback, duplicate
 * detection, the Firestore writes — runs for real.
 *
 * CurrencyService is stubbed wider here than in the cases above, which never
 * render the review step: the card asks for the whole currency picker at
 * construction and formats every row's amount from its template, so the
 * narrow { getExchangeRate, ensureRatesLoaded } stub throws before a row can
 * be corrected. One copy, so the widening cannot drift between them.
 * The rate stays 1, which keeps the JPY rows off the network without touching
 * the figures under test — nothing here converts.
 *
 * A case that reads no receipt at all — one that hands over a payload built
 * the way the capture dialog builds it, or one that opens a backup — passes
 * nothing: it still needs the card's currency picker and it still must not
 * let a real provider reach the network, but there is no answer to stub, and
 * a receipt invented to fill the parameter would read as one under test.
 *
 * A case that reads its photo through the multi-photo reader passes the rows
 * that reader answers as `items`. The answer is complete, and the categorizer
 * answers each row with its own side's catch-all at the tried-and-failed
 * grade, as a model that named nothing usable leaves it. The analytics stub
 * carries trackReceiptImport because the wizard's own file picker opens a
 * receipt attempt, which reports through it, and trackReceiptConfirm because
 * a confirmed receipt batch reports its type counts through that.
 */
function stubReceiptSeams(parsed?: ParsedReceipt, items?: MultiImageExtractedTransaction[]): void {
  const cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService> = jasmine.createSpyObj(
    'CloudLLMProviderService',
    [
      'hasAnyCloudProvider',
      'parseReceipt',
      'extractTransactionsFromMultipleImages',
      'answerWasIncomplete',
      'categorizeTransactions',
      'initializeProviders',
      'resetProviders',
      'setOpenAIModel',
      'setClaudeModel',
      'setOpenRouterModel',
      'availableProviders',
      'providerStatus',
      'resolveProvider'
    ]
  );
  cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
  if (parsed) {
    cloudLLMProvider.parseReceipt.and.resolveTo(parsed);
  }
  if (items) {
    cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(items);
    cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
    cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
      raws.map(r => ({
        ...r,
        suggestedCategoryId: fallbackCategoryFor(r.type),
        confidence: UNRESOLVED_CATEGORY_CONFIDENCE
      }))
    );
  }
  cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
  cloudLLMProvider.resetProviders.and.resolveTo(undefined);
  cloudLLMProvider.availableProviders.and.returnValue([]);
  cloudLLMProvider.providerStatus.and.returnValue({
    gemini: false,
    openai: false,
    claude: false,
    openrouter: false
  });
  cloudLLMProvider.resolveProvider.and.returnValue(null);

  const pwa: jasmine.SpyObj<PwaService> = jasmine.createSpyObj('PwaService', ['isOnline']);
  pwa.isOnline.and.returnValue(true);

  const analytics: jasmine.SpyObj<AnalyticsService> = jasmine.createSpyObj(
    'AnalyticsService',
    ['trackAiAssistUsed', 'trackReceiptImport', 'trackReceiptConfirm']
  );

  TestBed.configureTestingModule({
    providers: [
      { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
      { provide: PwaService, useValue: pwa },
      { provide: AnalyticsService, useValue: analytics },
      {
        provide: CurrencyService,
        useValue: {
          getExchangeRate: () => 1,
          ensureRatesLoaded: () => Promise.resolve(),
          getSupportedCurrencies: () => [
            { code: 'USD', nameKey: 'currencies.usd', symbol: '$' },
            { code: 'JPY', nameKey: 'currencies.jpy', symbol: '¥' }
          ],
          getCurrencyInfo: (code: string) => ({
            code,
            nameKey: `currencies.${code.toLowerCase()}`,
            symbol: code
          }),
          formatCurrency: (amount: number, code: string) => `${code} ${amount}`
        }
      }
    ],
    teardown: { destroyAfterEach: false }
  });
}

/**
 * Answers the stubbed categorizer through the adapters' own mapper,
 * `applyCategorizations`: `answer` is what the model said of one row. The
 * catalogue is loaded first, since an empty one places no answer. Call it
 * once the TestBed is configured, before the import service reads a photo.
 */
async function answerThroughTheMapper(
  cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService>,
  answer: () => { categoryId: string; confidence?: unknown }
): Promise<void> {
  const categoryService = TestBed.inject(CategoryService);
  await firstValueFrom(categoryService.loadCategories());
  cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
    applyCategorizations(raws, raws.map((_, index) => ({ index, ...answer() })), categoryService.categories())
  );
}

/** What a review row's category came to: its id, its grade and where the grade came from. */
function categoryAnswerOf(row: CategorizedImportTransaction): unknown[] {
  return [row.suggestedCategoryId, row.categoryConfidence, row.categorySource];
}

/** `categoryAnswerOf` a row the categorizer placed in `other_expense` with a number of its own, 0.9. */
const REPORTED_OTHER = ['other_expense', 0.9, 'reported'];

/**
 * The sentence of the amount's flag in `scope`, as a screen reader has it:
 * what the amount button's name leads with, before the words the button had
 * without a flag. The flag itself is a hidden mark inside the button and
 * carries no name; where the button holds none, this is undefined.
 */
function amountFlagSentence(scope: Element | null | undefined): string | undefined {
  const button = scope?.querySelector('.amount-section .inline-edit');
  if (!button?.querySelector('.verify-flag[aria-hidden="true"]')) return undefined;
  const t = TestBed.inject(TranslationService);
  const own = t.t('import.editAmount', { amount: button.querySelector('.amount-text')?.textContent?.trim() ?? '' });
  const rest = `${t.t('common.sentenceSeparator')}${own}`;
  const name = button.getAttribute('aria-label') ?? '';
  return name.endsWith(rest) ? name.slice(0, name.length - rest.length) : name;
}

/**
 * The sentence of the category dot in `scope`, as a screen reader has it:
 * the description of the category button the dot stands beside. The dot
 * itself is hidden and carries no name.
 */
function dotSentence(scope: Element | null | undefined): string | undefined {
  const described = scope?.querySelector('.category-button')?.getAttribute('aria-describedby');
  return described ? document.getElementById(described)?.textContent?.trim() : undefined;
}

/** The page a finished, a refused or a left review goes to, with nothing of its own on it. */
@Component({
  selector: 'app-transactions-stand-in',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class TransactionsStandIn {}

describe('ImportWizardComponent camera handoff (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let mockAuth: MockAuthService;

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `wizard-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    await addDoc(collection(firestore, `users/${uid}/categories`), {
      userId: uid,
      name: 'Groceries',
      icon: 'shopping_cart',
      color: '#FF9800',
      type: 'expense',
      order: 0,
      isActive: true,
      isDefault: false
    });
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  const recordOf = async (landedIds: string[]): Promise<ImportHistory | undefined> => {
    const records = await getDocs(collection(firestore, `users/${uid}/imports`));
    return records.docs
      .map(d => d.data() as ImportHistory)
      .find(record => landedIds.some(id => record.transactionIds?.includes(id)));
  };

  beforeEach(() => {
    mockAuth = new MockAuthService();
    mockAuth.setMockUser(createMockUser(uid));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth }
      ],
      teardown: { destroyAfterEach: false }
    });
  });

  it(
    'renders the review step with one labeled row per detected receipt',
    async () => {
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'receipts.jpg',
        fileSize: 1234,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: [
          {
            id: 'r1',
            description: 'Coffee Corner',
            amount: 12.5,
            currency: 'USD',
            date: new Date('2026-07-01'),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: {
              imageIndex: 0,
              imageId: 'image_0',
              confidenceScore: 0.9,
              receiptId: 1,
              mergedFromImages: [0]
            }
          },
          {
            id: 'r2',
            description: 'Corner Bakery',
            amount: 8.25,
            currency: 'USD',
            date: new Date('2026-07-01'),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.85,
            isDuplicate: false,
            selected: true,
            imageMetadata: {
              imageIndex: 0,
              imageId: 'image_0',
              confidenceScore: 0.85,
              receiptId: 2
            }
          }
        ],
        multiImageMetadata: {
          totalImages: 1
        }
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const component = fixture.componentInstance;
      expect(component.stepper.selectedIndex).toBe(2);
      expect(component.receiptsDetectedCount()).toBe(2);

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain('Coffee Corner');
      expect(text).toContain('Corner Bakery');
      const badges = (fixture.nativeElement as HTMLElement).querySelectorAll('.receipt-badge');
      expect(badges.length).toBe(2);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    "names each card's Add location, Add tag and Notes by its own row",
    async () => {
      stubReceiptSeams();
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));

      const receipt = (id: string, description: string, amount: number, receiptId: number) => ({
        id,
        description,
        amount,
        currency: 'USD',
        date: new Date(),
        type: 'expense' as const,
        suggestedCategoryId: 'other_expense',
        categoryConfidence: 0.9,
        isDuplicate: false,
        selected: true,
        imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId }
      });
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'receipts.jpg',
        fileSize: 1234,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: [receipt('n1', 'Coffee Corner', 12.5, 1), receipt('n2', 'Corner Bakery', 8.25, 2)],
        multiImageMetadata: { totalImages: 1 }
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      await until(fixture, () => cards().length === 2);

      const adds = ['.location-add', '.tag-add', '.add-notes-btn'];
      const namesOn = (card: HTMLElement): string[] =>
        adds.map(selector => {
          const button = card.querySelector(selector);
          expect(button).withContext(`${selector} on the card`).not.toBeNull();
          return button ? accessibleName(button) : '';
        });
      const named = Object.fromEntries(
        cards().map(card => [card.querySelector('.description-text')?.textContent?.trim(), namesOn(card)])
      );
      expect(named)
        .withContext('en\'s words, from a translator spied before the wizard rendered, since the pipe keeps the first answer it renders for a key and its params')
        .toEqual({
          'Coffee Corner': ['Add location to Coffee Corner', 'Add tag to Coffee Corner', 'Notes for Coffee Corner'],
          'Corner Bakery': ['Add location to Corner Bakery', 'Add tag to Corner Bakery', 'Notes for Corner Bakery']
        });
      adds.forEach((selector, i) =>
        expect(named['Coffee Corner']?.[i])
          .withContext(`${selector} reads the two rows apart`)
          .not.toBe(named['Corner Bakery']?.[i])
      );

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'holds Continue and Import until a receipt dated before today is answered',
    async () => {
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'july-receipt.jpg',
        fileSize: 1234,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: [
          {
            id: 'r1',
            description: 'Corner Store',
            amount: 12.5,
            currency: 'USD',
            date: new Date('2026-07-01'),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const continueButton = () =>
        host.querySelector<HTMLButtonElement>('.review-step .action-button')!;
      const importButton = () =>
        host.querySelector<HTMLButtonElement>('.confirm-step .import-button')!;

      expect(component.stepper.selectedIndex).toBe(2);
      expect(continueButton().getAttribute('aria-disabled')).toBe('true');
      expect(host.querySelector('.dates-hint')).not.toBeNull();

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(
        host.querySelector('.confirm-step .dates-card .card-value')?.textContent?.trim()
      ).toBe('1');
      expect(importButton().disabled).toBeTrue();

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      host.querySelector<HTMLButtonElement>('.keep-dates')!.click();
      fixture.detectChanges();

      expect(host.querySelector('.dates-hint')).toBeNull();
      expect(continueButton().getAttribute('aria-disabled')).toBeNull();

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(host.querySelector('.confirm-step .dates-card')).toBeNull();
      expect(importButton().disabled).toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    "reads an expense-only receipt's summary as a signed expense joined to its figure and a bare zero for income",
    async () => {
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'expense-only.jpg',
        fileSize: 1234,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: [
          {
            id: 'e1',
            description: 'Hardware Store',
            amount: 37.4,
            currency: 'USD',
            date: new Date(),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      expect(component.stepper.selectedIndex).toBe(2);
      component.stepper.selectedIndex = 3;
      fixture.detectChanges();

      const currency = TestBed.inject(CurrencyService);
      const lines = (card: string): string[] =>
        Array.from(host.querySelectorAll(`.confirm-step .${card} .card-value`)).map(el => el.textContent?.trim() ?? '');
      expect(lines('expense-card'))
        .withContext('the sign, a word joiner, then the figure, so a narrow card cannot break between them')
        .toEqual([`-\u2060${currency.formatCurrency(37.4, 'USD')}`]);
      expect(lines('income-card'))
        .withContext('the side nothing is on: a zero in the base currency, with no sign')
        .toEqual([currency.formatCurrency(0, component.baseCurrency)]);
      expect(lines('income-card')[0]).not.toMatch(/^[+\-\u2212]/);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'says on the review step when the reader ran out of room mid-answer',
    async () => {
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'long-receipt.jpg',
        fileSize: 2048,
        confidence: 0.9,
        warnings: [{ type: 'parse_error', message: 'ran out of room mid-answer' }],
        duplicates: [],
        transactions: [
          {
            id: 'r1',
            description: 'Corner Store',
            amount: 12.5,
            currency: 'USD',
            date: new Date('2026-07-01'),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(host.querySelector('.incomplete-notice')).not.toBeNull();
      expect(host.textContent ?? '').toContain('Corner Store');

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'says on the review step when a PDF was read only in part',
    async () => {
      stubReceiptSeams();

      history.replaceState({}, '');

      const translation = TestBed.inject(TranslationService);
      const partRead: ImportResult = {
        source: 'pdf',
        fileType: 'bank_pdf',
        fileName: 'statement.pdf',
        fileSize: 4096,
        confidence: 0.9,
        warnings: [{ type: 'pages_truncated', read: 15, total: 40 }],
        duplicates: [],
        transactions: [
          {
            id: 'p1',
            description: 'Corner Store',
            amount: 12.5,
            currency: 'USD',
            date: new Date('2026-07-01'),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true
          }
        ]
      };
      const importFromFile = spyOn(TestBed.inject(AIImportService), 'importFromFile').and.resolveTo(partRead);

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;

      const statement = new File(['%PDF-1.4'], 'statement.pdf', { type: 'application/pdf' });
      component.onFilesSelected([statement]);
      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 1);

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(2);

      expect(importFromFile).toHaveBeenCalledOnceWith(statement);
      const notice = host.querySelector('.review-step .truncated-notice');
      expect(notice).withContext('the notice reaches the review step').not.toBeNull();
      expect(notice!.getAttribute('role')).toBe('status');
      expect(notice!.textContent).toContain(translation.t('import.pdfPagesTruncated', { read: 15, total: 40 }));
      expect(notice!.querySelectorAll('p').length)
        .withContext('one PDF, so no line counting others')
        .toBe(1);
      expect(host.querySelector('.incomplete-notice')).toBeNull();
      expect(host.textContent ?? '').toContain('Corner Store');

      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'imports a receipt at its printed total, not its item sum, into Firestore',
    async () => {
      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-07-01',
          description: 'Latte',
          amount: 10,
          type: 'expense',
          currency: 'USD',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        },
        {
          date: '2026-07-01',
          description: 'Muffin',
          amount: 5,
          type: 'expense',
          currency: 'USD',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1,
          receiptDetails: 'Latte — USD 10.00\nMuffin — USD 5.00\nTotal — USD 16.20',
          receiptTotal: 16.2
        }
      ];

      const cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService> = jasmine.createSpyObj(
        'CloudLLMProviderService',
        [
          'hasAnyCloudProvider',
          'answerWasIncomplete',
          'extractTransactionsFromMultipleImages',
          'categorizeTransactions',
          'initializeProviders',
          'resetProviders',
          'setOpenAIModel',
          'setClaudeModel',
          'setOpenRouterModel',
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false,
        openrouter: false
      });
      cloudLLMProvider.resolveProvider.and.returnValue(null);

      const pwa: jasmine.SpyObj<PwaService> = jasmine.createSpyObj('PwaService', ['isOnline']);
      pwa.isOnline.and.returnValue(true);

      const analytics: jasmine.SpyObj<AnalyticsService> = jasmine.createSpyObj(
        'AnalyticsService',
        ['trackAiAssistUsed', 'trackReceiptConfirm']
      );

      TestBed.configureTestingModule({
        providers: [
          { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
          { provide: PwaService, useValue: pwa },
          { provide: AnalyticsService, useValue: analytics },
          {
            provide: CurrencyService,
            useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
          }
        ],
        teardown: { destroyAfterEach: false }
      });
      await answerThroughTheMapper(cloudLLMProvider, () => ({ categoryId: 'other_expense', confidence: 0.9 }));

      const importService = TestBed.inject(AIImportService);
      const result = await importService.importFromMultipleImages([
        new File([new Uint8Array([1])], 'r.jpg', { type: 'image/jpeg' })
      ]);

      expect(result.transactions.length).toBe(1);
      expect(result.transactions.map(categoryAnswerOf)).withContext('the category, by its own number').toEqual([REPORTED_OTHER]);
      expect(result.transactions[0].amount)
        .withContext('the printed total, not 10 + 5; the stubbed rate is 1, so no conversion can have moved it')
        .toBe(16.2);
      expect(result.transactions[0].fieldConfidence).toBeUndefined();

      const importHistory = await importService.confirmImport(
        result.transactions,
        'r.jpg',
        1234,
        'image',
        'receipt_image'
      );
      expect(importHistory.successCount).toBe(1);

      const snapshot = await getDocs(collection(firestore, `users/${uid}/transactions`));
      expect(snapshot.docs.length).toBe(1);
      const landed = snapshot.docs[0].data();
      expect(landed['amount']).toBe(16.2);
      expect(landed['currency']).toBe('USD');
    },
    30000
  );

  it(
    'names where a cloud row\'s category and its doubted amount came from on the card, and writes neither mark',
    async () => {
      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-07-02',
          description: 'Flat white',
          amount: 10,
          type: 'expense',
          currency: 'USD',
          merchant: 'Smoke Sourced Cafe',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        },
        {
          date: '2026-07-02',
          description: 'Scone',
          amount: 5,
          type: 'expense',
          currency: 'USD',
          merchant: 'Smoke Sourced Cafe',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        }
      ];

      stubReceiptSeams(undefined, extractedRows);
      const cloudLLMProvider = TestBed.inject(CloudLLMProviderService) as jasmine.SpyObj<CloudLLMProviderService>;
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      await TestBed.inject(CategoryMemoryService).remember('Smoke Sourced Cafe', 'food');

      const importService = TestBed.inject(AIImportService);
      const photo = new File([new Uint8Array([1])], 'sourced.jpg', { type: 'image/jpeg' });
      const result = await importService.importFromMultipleImages([photo]);

      expect(result.transactions.length).toBe(1);
      const [read] = result.transactions;
      expect([read.amount, read.fieldConfidence?.amount, read.fieldDoubt?.amount])
        .withContext('the sum of the lines, graded for review, and why')
        .toEqual([15, 0.5, 'itemSum']);
      expect([read.suggestedCategoryId, read.categoryConfidence, read.categorySource])
        .withContext('answered from memory')
        .toEqual(['food', 0.95, 'memory']);
      expect(cloudLLMProvider.categorizeTransactions)
        .withContext('memory answered, so no model was asked about the category')
        .not.toHaveBeenCalled();

      history.replaceState({ importResult: result, fromCamera: true, door: 'camera', multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const t = TestBed.inject(TranslationService);
      const dot = () => host.querySelector('.confidence-dot');
      const flag = () => host.querySelector('.amount-section .verify-flag');

      expect(flag()).withContext('the amount is still flagged').not.toBeNull();
      expect(amountFlagSentence(host)).toBe(t.t('import.verifyAmountItemSum'));
      expect(amountFlagSentence(host)).not.toMatch(/[0-9%]/);
      expect(dot()?.classList.contains('high-confidence')).withContext('the band is the grade\'s, as before').toBeTrue();
      expect(dot()?.getAttribute('aria-hidden')).withContext('the dot, a mark beside the button that says its sentence').toBe('true');
      expect(dotSentence(host)).toBe(t.t('import.categoryFromMemory'));
      expect(dotSentence(host)).not.toMatch(/[0-9%]/);

      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      card.updateCategory(card.transactions[0], 'transport');
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(dotSentence(host)).toBe(t.t('import.categoryByYou'));
      expect(card.transactions[0].categorySource).toBe('reviewer');
      expect(card.transactions[0].fieldDoubt)
        .withContext('the mark is on the row, so its absence from the stored document below is the write\'s doing')
        .toEqual({ amount: 'itemSum' });

      const component = fixture.componentInstance;
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );
      await until(fixture, () => component.rechecksInFlight() === 0);
      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect([stored['amount'], stored['categoryId']]).toEqual([15, 'transport']);
      expect('categorySource' in stored).withContext('the source of the grade is not written').toBeFalse();
      expect('fieldDoubt' in stored).withContext('nor is the reason for the flag').toBeFalse();
      expect('fieldConfidence' in stored).toBeFalse();

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'takes the reason off a doubted amount the reviewer retypes, writes the typed figure with no mark of the doubt, and records two photos by a name and a count',
    async () => {
      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-07-03',
          description: 'Flat white',
          amount: 10,
          type: 'expense',
          currency: 'USD',
          merchant: 'Smoke Retyped Cafe',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        },
        {
          date: '2026-07-03',
          description: 'Scone',
          amount: 5,
          type: 'expense',
          currency: 'USD',
          merchant: 'Smoke Retyped Cafe',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        }
      ];
      stubReceiptSeams(undefined, extractedRows);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await TestBed.inject(CategoryMemoryService).remember('Smoke Retyped Cafe', 'food');

      const photos = ['retyped-top.jpg', 'retyped-foot.jpg'].map(name => new File([new Uint8Array([1])], name, { type: 'image/jpeg' }));
      const result = await TestBed.inject(AIImportService).importFromMultipleImages(photos);
      expect([result.fileName, result.imageCount])
        .withContext('two photos, named by the first and counted, in no language of their own')
        .toEqual(['retyped-top.jpg', 2]);
      expect(result.transactions.map(row => [row.amount, row.fieldDoubt?.amount]))
        .withContext('one row, its amount the sum of the lines and marked so')
        .toEqual([[15, 'itemSum']]);

      history.replaceState({ importResult: result, fromCamera: true, door: 'camera', multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const t = TestBed.inject(TranslationService);
      const amountButton = () => host.querySelector<HTMLButtonElement>('.amount-section .inline-edit');
      expect(amountFlagSentence(host))
        .withContext("the amount button's name leads with the reason, its flag a hidden mark inside it")
        .toBe(t.t('import.verifyAmountItemSum'));
      expect(amountButton()?.hasAttribute('appopenflagtooltip'))
        .withContext('the button opens its flag for the keyboard')
        .toBeTrue();

      amountButton()!.click();
      fixture.detectChanges();
      const field = host.querySelector<HTMLInputElement>('.amount-input')!;
      expect(host.querySelector('.amount-section .verify-flag')?.getAttribute('aria-label'))
        .withContext('beside the open field the flag is named by its reason')
        .toBe(t.t('import.verifyAmountItemSum'));
      field.value = '16.50';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();

      const [row] = fixture.componentInstance.extractedTransactions();
      expect([row.amount, row.fieldDoubt, row.fieldConfidence?.amount])
        .withContext('the typed figure, with the doubt and its grade gone from the row')
        .toEqual([16.5, undefined, undefined]);
      expect(host.querySelector('.amount-section .verify-flag')).withContext('no flag on an amount the reviewer typed').toBeNull();
      expect(amountButton()?.getAttribute('aria-label'))
        .withContext('the button, named by its own words alone')
        .toBe(t.t('import.editAmount', { amount: amountButton()?.querySelector('.amount-text')?.textContent?.trim() ?? '' }));
      const shown = amountButton()?.querySelector('.amount-text')?.textContent?.trim() ?? '';
      expect(shown.startsWith('-\u2060')).withContext(`"${shown}": the sign, joined to the figure`).toBeTrue();
      expect(shown).toContain('16.5');

      const description = row.description;
      host.querySelector<HTMLButtonElement>('.split-trigger')!.click();
      fixture.detectChanges();
      const split = host.querySelector<HTMLInputElement>('.split-input')!;
      expect(split.getAttribute('aria-label'))
        .withContext('the split field, named in the words its hint shows')
        .toBe(t.t('import.splitAmountLabel', { description }));
      split.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(host.querySelector('.notes-input')?.getAttribute('aria-label'))
        .withContext('the notes box, which holds the lines the amount was added up from, named in the words its hint shows')
        .toBe(t.t('import.notesBoxLabel', { description }));

      const component = fixture.componentInstance;
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );
      await until(fixture, () => component.rechecksInFlight() === 0);
      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect(stored['amount']).withContext('the figure the reviewer typed').toBe(16.5);
      expect('fieldDoubt' in stored).toBeFalse();
      expect('fieldConfidence' in stored).toBeFalse();
      const record = await recordOf([landed[0].id]);
      expect([record?.fileName, record?.imageCount])
        .withContext("the import's record, through the rules: the first photo's name and the count its heading words")
        .toEqual(['retyped-top.jpg', 2]);

      await leaveReview(fixture);
    },
    30000
  );

  it(
    "names a categorizer's own number, and an answer with none, on the card",
    async () => {
      /**
       * Two receipts on one photo, from merchants no memory holds, so the
       * categorizer is asked about both. The adapters' own mapper,
       * applyCategorizations, stands behind the stubbed provider: one answer
       * carries a number of its own and the other carries none. It reads the
       * catalogue the adapter reads, `categories()`, which stays empty until
       * a listener answers, and an empty catalogue places neither answer, so
       * the case loads it first through `loadCategories`, the read every page
       * that shows categories makes.
       */
      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-07-03',
          description: 'Smoke Numbered Deli',
          amount: 12,
          type: 'expense',
          currency: 'USD',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        },
        {
          date: '2026-07-03',
          description: 'Smoke Unnumbered Kiosk',
          amount: 7,
          type: 'expense',
          currency: 'USD',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 2
        }
      ];
      stubReceiptSeams(undefined, extractedRows);
      const categoryService = TestBed.inject(CategoryService);
      await firstValueFrom(categoryService.loadCategories());
      const cloudLLMProvider = TestBed.inject(CloudLLMProviderService) as jasmine.SpyObj<CloudLLMProviderService>;
      cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
        applyCategorizations(
          raws,
          raws.map((raw, index) =>
            raw.description === 'Smoke Numbered Deli'
              ? { index, categoryId: 'food', confidence: 0.72 }
              : { index, categoryId: 'transport' }
          ),
          categoryService.categories()
        )
      );
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const en = catalogTranslator('en');
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(en);

      const importService = TestBed.inject(AIImportService);
      const photo = new File([new Uint8Array([1])], 'categorized.jpg', { type: 'image/jpeg' });
      const result = await importService.importFromMultipleImages([photo]);

      const answered = Object.fromEntries(
        result.transactions.map(row => [
          row.description,
          [row.suggestedCategoryId, row.categoryConfidence, row.categorySource]
        ])
      );
      expect(answered)
        .withContext("the answer with a number is graded at it and reported; the other is the model's, at the default")
        .toEqual({
          'Smoke Numbered Deli': ['food', 0.72, 'reported'],
          'Smoke Unnumbered Kiosk': ['transport', 0.8, 'model']
        });
      expect(cloudLLMProvider.categorizeTransactions)
        .withContext('no memory answered either merchant, so the categorizer was asked once, about both')
        .toHaveBeenCalledTimes(1);

      history.replaceState({ importResult: result, fromCamera: true, door: 'camera', multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      await until(fixture, () => cards().length === 2);

      const dots = Object.fromEntries(
        cards().map(card => {
          const dot = card.querySelector('.confidence-dot');
          return [
            card.querySelector('.description-text')?.textContent?.trim(),
            [dotSentence(card), dot?.classList.contains('high-confidence')]
          ];
        })
      );
      expect(dots)
        .withContext("each dot names where its grade came from, and its band stays the grade's")
        .toEqual({
          'Smoke Numbered Deli': [en('import.confidenceMedium', { percent: 72 }), false],
          'Smoke Unnumbered Kiosk': [en('import.categoryFromModel'), true]
        });
      expect(dots['Smoke Numbered Deli']?.[0])
        .withContext('the number the categorizer reported is the one quoted')
        .toContain('72%');
      expect(dots['Smoke Unnumbered Kiosk']?.[0])
        .withContext('an answer with no number quotes none')
        .not.toMatch(/[0-9%]/);

      await leaveReview(fixture);
    },
    30000
  );

  it(
    "grades a categorizer's answer of 72 as the model's suggestion, with no percent on the card, and stores its category without where it came from",
    async () => {
      const description = 'Smoke Percent Grill';
      stubReceiptSeams(undefined, [
        {
          date: '2026-07-03',
          description,
          amount: 31,
          type: 'expense',
          currency: 'USD',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        }
      ]);
      const cloudLLMProvider = TestBed.inject(CloudLLMProviderService) as jasmine.SpyObj<CloudLLMProviderService>;
      await answerThroughTheMapper(cloudLLMProvider, () => ({ categoryId: 'food', confidence: 72 }));
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const en = catalogTranslator('en');
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(en);

      const result = await TestBed.inject(AIImportService).importFromMultipleImages([
        new File([new Uint8Array([1])], 'percent.jpg', { type: 'image/jpeg' })
      ]);
      expect(cloudLLMProvider.categorizeTransactions).withContext('the categorizer, asked').toHaveBeenCalledTimes(1);
      expect(result.transactions.map(categoryAnswerOf))
        .withContext('a figure off the 0 to 1 scale is no number: the default grade, as an answer with none has')
        .toEqual([['food', 0.8, 'model']]);

      history.replaceState({ importResult: result, fromCamera: true, door: 'camera', multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      try {
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        await until(fixture, () => host.querySelectorAll('.transaction-card').length === 1);
        const sentence = dotSentence(host.querySelector('.transaction-card'));
        expect(sentence).withContext("the card's sentence").toBe(en('import.categoryFromModel'));
        expect(sentence).withContext("the card's sentence, quoting no figure").not.toMatch(/[0-9%]/);

        const component = fixture.componentInstance;
        await until(fixture, () => component.rechecksInFlight() === 0);
        await component.confirmImport();

        const landed = (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.filter(
          d => d.data()['description'] === description
        );
        expect(landed.length).withContext('the rows stored').toBe(1);
        const stored = await getDocumentAsOwner(`users/${uid}/transactions/${landed[0].id}`);
        expect(stored?.['categoryId']).withContext('the category on the server').toEqual(stringField('food'));
        const record = (await getDocs(collection(firestore, `users/${uid}/imports`))).docs.find(d =>
          (d.data() as ImportHistory).transactionIds?.includes(landed[0].id)
        );
        expect(record).withContext("the import's record").toBeDefined();
        const recorded = await getDocumentAsOwner(`users/${uid}/imports/${record!.id}`);
        expect(recorded?.['successCount']?.['integerValue']).withContext('the rows the record counts').toBe('1');
        for (const [where, written] of [['the row', stored], ['the record', recorded]] as const) {
          expect(Object.keys(written ?? {}).filter(key => key === 'categorySource' || key === 'categoryConfidence'))
            .withContext(`${where} on the server: the review step's marks, never written`)
            .toEqual([]);
        }
      } finally {
        await leaveReview(fixture);
      }
    },
    30000
  );

  it(
    'stores a confirmed receipt with its photo and its widened fields under the real rules',
    async () => {
      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-07-02',
          description: 'Beans',
          amount: 9.4,
          type: 'expense',
          currency: 'USD',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        }
      ];

      const cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService> = jasmine.createSpyObj(
        'CloudLLMProviderService',
        [
          'hasAnyCloudProvider',
          'answerWasIncomplete',
          'extractTransactionsFromMultipleImages',
          'categorizeTransactions',
          'initializeProviders',
          'resetProviders',
          'setOpenAIModel',
          'setClaudeModel',
          'setOpenRouterModel',
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false,
        openrouter: false
      });
      cloudLLMProvider.resolveProvider.and.returnValue(null);

      const pwa: jasmine.SpyObj<PwaService> = jasmine.createSpyObj('PwaService', ['isOnline']);
      pwa.isOnline.and.returnValue(true);

      const analytics: jasmine.SpyObj<AnalyticsService> = jasmine.createSpyObj(
        'AnalyticsService',
        ['trackAiAssistUsed', 'trackReceiptConfirm']
      );

      TestBed.configureTestingModule({
        providers: [
          { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
          { provide: PwaService, useValue: pwa },
          { provide: AnalyticsService, useValue: analytics },
          {
            provide: CurrencyService,
            useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
          },
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });
      await answerThroughTheMapper(cloudLLMProvider, () => ({ categoryId: 'other_expense', confidence: 0.9 }));

      const importService = TestBed.inject(AIImportService);
      const photo = new File([new Uint8Array([1, 2, 3])], 'beans.jpg', { type: 'image/jpeg' });
      const result = await importService.importFromMultipleImages([photo]);
      expect(result.transactions.length).toBe(1);
      expect(result.transactions.map(categoryAnswerOf)).withContext('the category, by its own number').toEqual([REPORTED_OTHER]);
      expect(result.sourceFiles?.length).toBe(1);

      const reviewed = {
        ...result.transactions[0],
        tags: ['coffee'],
        location: { name: 'Coffee Corner' },
        period: 'monthly' as const
      };

      const importHistory = await importService.confirmImport(
        [reviewed],
        'beans.jpg',
        photo.size,
        'image',
        'receipt_image',
        result.sourceFiles
      );

      expect(importHistory.successCount).toBe(1);
      expect(importHistory.source).toBe('image');
      expect(importHistory.fileType).toBe('receipt_image');
      expect(importHistory.receiptsSkipped).toBeUndefined();

      const snapshot = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const doc = snapshot.docs.map(d => d.data()).find(d => d['description'] === 'Beans');
      expect(doc).toBeDefined();
      expect(doc!['tags']).toEqual(['coffee']);
      expect(doc!['location']).toEqual({ name: 'Coffee Corner' });
      expect(doc!['period']).toBe('monthly');
      expect(typeof doc!['receiptUrl']).toBe('string');
      expect(doc!['receiptUrl'] as string).toMatch(/^https?:\/\//);
      expect((doc!['receiptUrls'] as string[]).length).toBe(1);
      expect(doc!['receiptCount']).toBe(1);
    },
    30000
  );

  it(
    "stores a row's printed location, vocabulary-checked tags and accepted rule link under the real rules",
    async () => {
      const ruleId = 'smoke-suggested-rule';

      mockAuth.setMockUser(
        createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, ragInsightsLevel: 'standard' }
        })
      );

      /**
       * The day of the one transaction this account already tagged, the
       * vocabulary a suggestion has to come from: thirty days back, well outside
       * the duplicate window, and at an amount no row here shares, so it never
       * reads as a match.
       */
      const tagged = new Date();
      tagged.setDate(tagged.getDate() - 30);
      await setDoc(doc(firestore, `users/${uid}/transactions/smoke-suggested-history`), {
        userId: uid,
        type: 'expense',
        amount: 3.5,
        currency: 'USD',
        amountInBaseCurrency: 3.5,
        exchangeRate: 1,
        categoryId: 'other_expense',
        description: 'Morning cup',
        date: Timestamp.fromDate(tagged),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        isRecurring: false,
        tags: ['coffee']
      });

      await setDoc(doc(firestore, `users/${uid}/recurring/${ruleId}`), {
        userId: uid,
        name: 'Beans',
        type: 'expense',
        amount: 9.4,
        currency: 'USD',
        categoryId: 'food_dining',
        description: 'Monthly beans',
        frequency: { type: 'monthly', interval: 1 },
        startDate: Timestamp.now(),
        nextOccurrence: Timestamp.now(),
        isActive: true
      });

      await deleteDoc(doc(firestore, `users/${uid}/tagMemory/beans`));
      await deleteDoc(doc(firestore, `users/${uid}/categoryMemory/beans`));

      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-08-05',
          description: 'Beans',
          merchant: 'Beans',
          amount: 9.4,
          type: 'expense',
          currency: 'USD',
          location: { name: '渋谷店 1-2-3' },
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        }
      ];

      const cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService> = jasmine.createSpyObj(
        'CloudLLMProviderService',
        [
          'hasAnyCloudProvider',
          'answerWasIncomplete',
          'extractTransactionsFromMultipleImages',
          'categorizeTransactions',
          'suggestTags',
          'initializeProviders',
          'resetProviders',
          'setOpenAIModel',
          'setClaudeModel',
          'setOpenRouterModel',
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.suggestTags.and.resolveTo([['coffee', 'invented']]);
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false,
        openrouter: false
      });
      cloudLLMProvider.resolveProvider.and.returnValue(null);

      const pwa: jasmine.SpyObj<PwaService> = jasmine.createSpyObj('PwaService', ['isOnline']);
      pwa.isOnline.and.returnValue(true);

      const analytics: jasmine.SpyObj<AnalyticsService> = jasmine.createSpyObj(
        'AnalyticsService',
        ['trackAiAssistUsed', 'trackReceiptConfirm']
      );

      TestBed.configureTestingModule({
        providers: [
          { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
          { provide: PwaService, useValue: pwa },
          { provide: AnalyticsService, useValue: analytics },
          {
            provide: CurrencyService,
            useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
          }
        ],
        teardown: { destroyAfterEach: false }
      });
      await answerThroughTheMapper(cloudLLMProvider, () => ({ categoryId: 'other_expense', confidence: 0.9 }));

      const importService = TestBed.inject(AIImportService);
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromMultipleImages([
        new File([new Uint8Array([1, 2, 3])], 'beans.jpg', { type: 'image/jpeg' })
      ]);

      expect(result.transactions.length).toBe(1);
      expect(result.transactions.map(categoryAnswerOf))
        .withContext('the category, by its own number, since the category memory an earlier case left for this merchant was deleted: memory answers first')
        .toEqual([REPORTED_OTHER]);
      const offered = result.transactions[0];
      expect(offered.location).toEqual({ name: '渋谷店 1-2-3' });
      expect(cloudLLMProvider.suggestTags)
        .withContext('the model asked, since the memory entry an earlier case left for this merchant was deleted: memory answers first')
        .toHaveBeenCalled();
      expect(offered.tags).toEqual(['coffee']);
      expect(offered.recurringMatch?.name).toBe('Beans');
      expect(offered.recurringId).toBeUndefined();
      expect(offered.selected).toBeTrue();

      const reviewed = {
        ...offered,
        recurringId: offered.recurringMatch!.id,
        isRecurring: true
      };

      const importHistory = await importService.confirmImport(
        [reviewed],
        'beans.jpg',
        1234,
        'image',
        'receipt_image'
      );
      expect(importHistory.successCount).toBe(1);

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect(stored['description']).toBe('Beans');
      expect(stored['location']).toEqual({ name: '渋谷店 1-2-3' });
      expect(stored['tags']).toEqual(['coffee']);
      expect(stored['recurringId']).toBe(ruleId);
      expect(stored['isRecurring']).toBeTrue();

      const memory =
        (await getDoc(doc(firestore, `users/${uid}/tagMemory/beans`))).data() ?? {};
      expect(memory['tags']).toEqual(['coffee']);
      expect(memory['suppressed']).toEqual([]);
      expect(memory['count']).toBe(1);
    },
    30000
  );

  it(
    'a doubted scan date reaches the review step marked and is stored dated today',
    async () => {
      const parsedReceipt: ParsedReceipt = {
        merchant: 'Doubtful Diner',
        amount: 12.5,
        type: 'expense',
        currency: 'USD',
        date: new Date(2026, 5, 1),
        suggestedCategory: 'other_expense',
        confidence: 0.9,
        fieldConfidence: { date: 0.3 }
      };

      const cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService> = jasmine.createSpyObj(
        'CloudLLMProviderService',
        [
          'hasAnyCloudProvider',
          'parseReceipt',
          'initializeProviders',
          'resetProviders',
          'setOpenAIModel',
          'setClaudeModel',
          'setOpenRouterModel',
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.parseReceipt.and.resolveTo(parsedReceipt);
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false,
        openrouter: false
      });
      cloudLLMProvider.resolveProvider.and.returnValue(null);

      const pwa: jasmine.SpyObj<PwaService> = jasmine.createSpyObj('PwaService', ['isOnline']);
      pwa.isOnline.and.returnValue(true);

      const analytics: jasmine.SpyObj<AnalyticsService> = jasmine.createSpyObj(
        'AnalyticsService',
        ['trackAiAssistUsed', 'trackReceiptConfirm']
      );

      TestBed.configureTestingModule({
        providers: [
          { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
          { provide: PwaService, useValue: pwa },
          { provide: AnalyticsService, useValue: analytics },
          {
            provide: CurrencyService,
            useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      const importService = TestBed.inject(AIImportService);
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const testStart = Date.now();

      const result = await importService.importFromImage(
        new File([new Uint8Array([1])], 'diner.jpg', { type: 'image/jpeg' })
      );

      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].dateAssumed).toBeTrue();

      const importHistory = await importService.confirmImport(
        result.transactions,
        'diner.jpg',
        1234,
        'image',
        'receipt_image'
      );
      expect(importHistory.successCount).toBe(1);

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect((stored['date'] as Timestamp).toMillis()).toBeGreaterThanOrEqual(testStart);
    },
    30000
  );

  it(
    'a confidently graded absurd date reaches the review step marked and is stored dated today',
    async () => {
      const today = new Date();
      const farFutureDate = new Date(today.getFullYear() + 2, today.getMonth(), today.getDate());
      const parsedReceipt: ParsedReceipt = {
        merchant: 'Time Traveler Diner',
        amount: 61.3,
        type: 'expense',
        currency: 'USD',
        date: farFutureDate,
        suggestedCategory: 'other_expense',
        confidence: 0.9,
        fieldConfidence: { date: 0.9 }
      };

      const cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService> = jasmine.createSpyObj(
        'CloudLLMProviderService',
        [
          'hasAnyCloudProvider',
          'parseReceipt',
          'initializeProviders',
          'resetProviders',
          'setOpenAIModel',
          'setClaudeModel',
          'setOpenRouterModel',
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.parseReceipt.and.resolveTo(parsedReceipt);
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false,
        openrouter: false
      });
      cloudLLMProvider.resolveProvider.and.returnValue(null);

      const pwa: jasmine.SpyObj<PwaService> = jasmine.createSpyObj('PwaService', ['isOnline']);
      pwa.isOnline.and.returnValue(true);

      const analytics: jasmine.SpyObj<AnalyticsService> = jasmine.createSpyObj(
        'AnalyticsService',
        ['trackAiAssistUsed', 'trackReceiptConfirm']
      );

      TestBed.configureTestingModule({
        providers: [
          { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
          { provide: PwaService, useValue: pwa },
          { provide: AnalyticsService, useValue: analytics },
          {
            provide: CurrencyService,
            useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      const importService = TestBed.inject(AIImportService);
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const testStart = Date.now();

      const result = await importService.importFromImage(
        new File([new Uint8Array([1])], 'timetravel.jpg', { type: 'image/jpeg' })
      );

      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].dateAssumed).toBeTrue();
      expect(result.transactions[0].dateImplausible).toBeTrue();

      const importHistory = await importService.confirmImport(
        result.transactions,
        'timetravel.jpg',
        1234,
        'image',
        'receipt_image'
      );
      expect(importHistory.successCount).toBe(1);

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect((stored['date'] as Timestamp).toMillis()).toBeGreaterThanOrEqual(testStart);
    },
    30000
  );

  it(
    'the completed record names the transactions it created',
    async () => {
      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-07-03',
          description: 'Newsstand',
          amount: 4.5,
          type: 'expense',
          currency: 'USD',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1
        }
      ];

      const cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService> = jasmine.createSpyObj(
        'CloudLLMProviderService',
        [
          'hasAnyCloudProvider',
          'answerWasIncomplete',
          'extractTransactionsFromMultipleImages',
          'categorizeTransactions',
          'initializeProviders',
          'resetProviders',
          'setOpenAIModel',
          'setClaudeModel',
          'setOpenRouterModel',
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false,
        openrouter: false
      });
      cloudLLMProvider.resolveProvider.and.returnValue(null);

      const pwa: jasmine.SpyObj<PwaService> = jasmine.createSpyObj('PwaService', ['isOnline']);
      pwa.isOnline.and.returnValue(true);

      const analytics: jasmine.SpyObj<AnalyticsService> = jasmine.createSpyObj(
        'AnalyticsService',
        ['trackAiAssistUsed', 'trackReceiptConfirm']
      );

      TestBed.configureTestingModule({
        providers: [
          { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
          { provide: PwaService, useValue: pwa },
          { provide: AnalyticsService, useValue: analytics },
          {
            provide: CurrencyService,
            useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
          }
        ],
        teardown: { destroyAfterEach: false }
      });
      await answerThroughTheMapper(cloudLLMProvider, () => ({ categoryId: 'other_expense', confidence: 0.9 }));

      const importService = TestBed.inject(AIImportService);
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromMultipleImages([
        new File([new Uint8Array([1])], 'newsstand.jpg', { type: 'image/jpeg' })
      ]);
      expect(result.transactions.length).toBe(1);
      expect(result.transactions.map(categoryAnswerOf)).withContext('the category, by its own number').toEqual([REPORTED_OTHER]);

      const importHistory = await importService.confirmImport(
        result.transactions,
        'newsstand.jpg',
        1234,
        'image',
        'receipt_image'
      );
      expect(importHistory.successCount).toBe(1);

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const createdIds = after.docs.map(d => d.id).filter(id => !before.has(id));

      expect(importHistory.transactionIds).toEqual(createdIds);
      expect(importHistory.transactionIds?.length).toBe(importHistory.successCount);
    },
    30000
  );

  it(
    'a receipt dated before today waits for its own answer, and the kept date is what is stored',
    async () => {
      stubReceiptSeams({
        merchant: 'セブン-イレブン',
        amount: 538,
        type: 'expense',
        currency: 'JPY',
        date: new Date(2026, 7, 14),
        suggestedCategory: 'other_expense',
        confidence: 0.9,
        fieldConfidence: { amount: 0.9, date: 0.9 }
      });

      const importService = TestBed.inject(AIImportService);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromImage(
        new File([new Uint8Array([1])], 'seven.jpg', { type: 'image/jpeg' })
      );

      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].dateAssumed).toBeUndefined();
      expect(result.transactions[0].description).toBe('セブン-イレブン');

      history.replaceState({ importResult: result, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      expect(component.stepper.selectedIndex).toBe(2);
      expect(host.querySelector('.date-chip.not-today')).not.toBeNull();

      const keep = host.querySelector<HTMLButtonElement>('.extra-chip.date-check .extra-accept');
      expect(keep).withContext('the row carries its own Keep, not just the batch one').not.toBeNull();
      keep!.click();
      fixture.detectChanges();

      expect(host.querySelector('.extra-chip.date-check')).toBeNull();
      expect(host.querySelector('.date-chip.not-today')).toBeNull();
      expect(component.unansweredDates()).toBe(0);
      expect(
        host.querySelector<HTMLButtonElement>('.review-step .action-button')!.disabled
      ).toBeFalse();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect((stored['date'] as Timestamp).toMillis())
        .toBe(parseDateInput('2026-08-14')!.getTime());
      expect(stored['amount']).toBe(538);
      expect(stored['currency']).toBe('JPY');
      expect('dateReviewed' in stored).toBeFalse();
      expect('dateAssumed' in stored).toBeFalse();
      expect('fieldConfidence' in stored).toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'an on-device scan of a refund slip reaches the review card as income under other_income, and is written so',
    async () => {
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const { rows, fixture } = await reviewOnDevice('Harbour Supplies\n2026-01-15\nTotal: -$120.50', 'refund.jpg');

      expect(rows.length).toBe(1);
      const [row] = rows;
      expect(row.type).toBe('income');
      expect(row.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });
      expect({
        suggestedCategoryId: row.suggestedCategoryId,
        categoryConfidence: row.categoryConfidence
      }).toEqual({
        suggestedCategoryId: fallbackCategoryFor('income'),
        categoryConfidence: UNCATEGORIZED_CATEGORY_CONFIDENCE
      });

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      expect(component.stepper.selectedIndex).toBe(2);
      expect(component.extractedTransactions()[0].type).toBe('income');

      const keep = host.querySelector<HTMLButtonElement>('.extra-chip.date-check .extra-accept');
      expect(keep)
        .withContext('the date question, asked since the receipt was printed in January')
        .not.toBeNull();
      keep!.click();
      fixture.detectChanges();
      expect(component.unansweredDates()).toBe(0);

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect(stored['type']).toBe('income');
      expect(stored['categoryId']).toBe('other_income');
      expect(stored['amount']).toBe(120.5);
      expect(stored['currency']).toBe('USD');
      expect('fieldConfidence' in stored).toBeFalse();

      await leaveReview(fixture);
    },
    30000
  );

  /**
   * An on-device scan of `text`, in a photo named `name`, through the
   * camera's door on an iPhone with no Apple Intelligence, handed to the
   * review card as the capture dialog hands it: its converter, its duplicate
   * check against the real ledger, its router state. It imports nothing; a
   * case that imports does so on the card it returns.
   */
  const reviewOnDevice = async (text: string, name = 'receipt.jpg') => {
    stubReceiptSeams();
    const vision = jasmine.createSpyObj<VisionOcrService>('VisionOcrService', [
      'detectEnvironment',
      'isAvailable',
      'recognizeText',
      'isMacEnvironment'
    ]);
    vision.isAvailable.and.resolveTo({ available: true });
    vision.recognizeText.and.resolveTo({
      text,
      blocks: [],
      confidence: 0.9,
      blockCount: text.split('\n').length
    });
    const apple = jasmine.createSpyObj<AppleIntelligenceService>('AppleIntelligenceService', [
      'detectAvailability',
      'isModelAvailable',
      'parseReceiptText'
    ]);
    apple.isModelAvailable.and.returnValue(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: VisionOcrService, useValue: vision },
        { provide: AppleIntelligenceService, useValue: apple }
      ],
      teardown: { destroyAfterEach: false }
    });

    const native = TestBed.inject(NativeReceiptService);
    const strategy = TestBed.inject(AIStrategyService);
    spyOn(strategy, 'processMultipleImages').and.callFake(files => native.processImages(files));
    const importService = TestBed.inject(AIImportService);
    const duplicateService = TestBed.inject(DuplicateDetectionService);
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    const photo = new File([new Uint8Array([1])], name, { type: 'image/jpeg' });
    const read = await strategy.processMultipleImages([photo]);
    const rows = importService.convertStrategyResultToCategories(read);
    const duplicates = await duplicateService.checkDuplicates(rows);
    const importResult: ImportResult = {
      source: 'image',
      fileType: 'receipt_image',
      fileName: photo.name,
      fileSize: photo.size,
      confidence: read.confidence,
      warnings: [],
      duplicates,
      transactions: duplicateService.markDuplicates(rows, duplicates)
    };

    history.replaceState({ importResult, fromCamera: true, door: 'camera', multiImage: false }, '');
    const fixture = TestBed.createComponent(ImportWizardComponent);
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 100));
    fixture.detectChanges();
    return { rows, fixture };
  };

  /** Leave the review card without importing anything. */
  const leaveReview = async (fixture: ComponentFixture<ImportWizardComponent>) => {
    history.replaceState({}, '');
    fixture.destroy();
    await new Promise(resolve => setTimeout(resolve, 300));
  };

  it(
    'an on-device scan of a priced line with its sign before the price reaches the review card with the price as its amount and no flag on it',
    async () => {
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\nRope 1 $10.00\nTotal: $10.00\n01/15/2026'
      );
      expect(rows[0].amount).toBe(10);
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(10);
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the price was read off the print, at the tier grade').toBeNull();

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan whose total sits over a regular price in parentheses reaches the review card with its amount flagged',
    async () => {
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\n2026-01-15\nTotal: $120.50\n(Reg $150.00)'
      );
      expect(rows[0].amount).toBe(120.5);
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.9, type: 0.3 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(120.5);
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the total was read past a labelled aside, under the bar').not.toBeNull();
      expect(amountFlagSentence(host))
        .toBe(TestBed.inject(TranslationService).t('import.verifyAmountAside'));

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan whose total sits under a coupon and a larger item reaches the review card as that total, with its amount flagged',
    async () => {
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\n2026-01-15\nRope 1 $3.00\nCoupon -$1.00\nTotal: $2.00'
      );
      expect(rows[0].amount).toBe(2);
      expect(rows[0].type).toBe('expense');
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.9 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(2);
      expect(amountFlagSentence(host))
        .withContext('the total was read under a discount, under the bar')
        .toBe(TestBed.inject(TranslationService).t('import.verifyAmountDiscount'));

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan of cash over a round total reaches the review card as the total, with its amount flagged',
    async () => {
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\n2026-01-15\nTotal: $15.00\nCash $20.00\nChange $5.00'
      );
      expect(rows[0].amount).toBe(15);
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.9 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(15);
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the total was read past the cash handed over, under the bar').not.toBeNull();
      expect(amountFlagSentence(host))
        .toBe(TestBed.inject(TranslationService).t('import.verifyAmountTender'));

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan whose total prints no currency mark under marked lines reaches the review card as that total, with its amount flagged',
    async () => {
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\n2026-01-15\nEggs $10.86\nTax $0.87\nTotal 11.73'
      );
      expect(rows[0].amount).toBe(11.73);
      expect(rows[0].type).toBe('expense');
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.9 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(11.73);
      expect(amountFlagSentence(host))
        .withContext('the total was read on a sum, under the bar')
        .toBe(TestBed.inject(TranslationService).t('import.verifyAmountUnmarked'));

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan of a refund whose total is printed as a labelled aside reaches the review card as an expense, with its type flagged',
    async () => {
      const { rows, fixture } = await reviewOnDevice('REFUND\n2026-01-15\n(Total $64.79)', 'refund-aside.jpg');
      expect(rows[0].amount).toBe(64.79);
      expect(rows[0].type).toBe('expense');
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.3 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(host.querySelector('.type-toggle .verify-flag'))
        .withContext('the total is an aside, so the type is asked about').not.toBeNull();
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the amount was read off the print').toBeNull();

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan whose date wrapped onto two lines reaches the review card dated, with no flag on the amount',
    async () => {
      const { rows, fixture } = await reviewOnDevice('Harbour Supplies\n15.01.\n2026\nTotal: $12.50');
      expect(rows[0].amount).toBe(12.5);
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9 });
      const date = new Date(rows[0].date as unknown as string | Date);
      expect([date.getFullYear(), date.getMonth() + 1, date.getDate()]).toEqual([2026, 1, 15]);

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(host.querySelector('.amount-section .verify-flag')).toBeNull();

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan of a refund slip whose total stands in accounting parentheses, a space after its sign, reaches the review card as income, with its type flagged and its amount not',
    async () => {
      const { rows, fixture } = await reviewOnDevice('Harbour Supplies\n2026-01-15\nTotal ($ 12.50)', 'refund-spaced.jpg');
      expect(rows[0].amount).toBe(12.5);
      expect(rows[0].type).toBe('income');
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].type).toBe('income');
      expect(host.querySelector('.type-toggle')?.classList.contains('income'))
        .withContext('the toggle stands on income').toBeTrue();
      expect(host.querySelector('.type-toggle .verify-flag'))
        .withContext('the parentheses are no measurement, so the type is asked about').not.toBeNull();
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the amount was read off the print').toBeNull();

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan of a refund slip whose total alone is printed and groups its digits with a plain space in accounting parentheses reaches the review card as income for the whole figure, with its type flagged and its amount not',
    async () => {
      const { rows, fixture } = await reviewOnDevice(
        'REFUND\n2026-01-15\nTotal (1 234,56 €)',
        'refund-grouped.jpg'
      );
      const host = fixture.nativeElement as HTMLElement;
      const t = TestBed.inject(TranslationService);
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(host.querySelectorAll('.transaction-card').length).toBe(1);

      expect(host.querySelector('.amount-text')?.textContent?.trim())
        .withContext('the figure the card shows, whole and led by an income sign').toMatch(/^\+\D*1,?234\.56$/);
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the amount was read off the print').toBeNull();

      const toggle = host.querySelector('.type-toggle');
      expect(toggle?.classList.contains('income')).withContext('the toggle stands on income').toBeTrue();
      expect(toggle?.textContent).toContain(t.t('common.income'));
      expect(toggle?.querySelector('.verify-flag'))
        .withContext('the parentheses are no measurement, so the type is asked about').not.toBeNull();
      expect(toggle?.getAttribute('aria-label')?.startsWith(t.t('import.verifyType')))
        .withContext("the toggle is named by the flag's sentence first").toBeTrue();

      expect(rows[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });

      await leaveReview(fixture);
    },
    30000
  );

  it(
    "an on-device scan of a refund slip whose total stands in parentheses with the receipt's own currency code reaches the review card as an expense, with its type flagged and asked about",
    async () => {
      const { rows, fixture } = await reviewOnDevice('REFUND\n2026-01-15\nTotal (16.04 EUR)', 'refund-code.jpg');
      const host = fixture.nativeElement as HTMLElement;
      const t = TestBed.inject(TranslationService);
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(host.querySelectorAll('.transaction-card').length).toBe(1);

      expect(host.querySelector('.amount-text')?.textContent?.trim())
        .withContext('the figure the card shows, led by a spending sign').toMatch(/^-\D*16\.04$/);
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the amount was read off the print').toBeNull();

      const toggle = host.querySelector('.type-toggle');
      expect(toggle?.classList.contains('expense'))
        .withContext('a purchase prints the same, so the row is filed as one').toBeTrue();
      expect(toggle?.querySelector('.verify-flag'))
        .withContext('the spending is not silent: its type is asked about').not.toBeNull();
      expect(toggle?.getAttribute('aria-label')?.startsWith(t.t('import.verifyType')))
        .withContext("the toggle is named by the flag's sentence first").toBeTrue();

      expect(rows[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.3 });

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan whose date is printed before a time of hours and minutes reaches the review card on the day printed, 15 January 2026',
    async () => {
      const { rows, fixture } = await reviewOnDevice('Harbour Supplies\n01/15/2026 10:15\nTotal: $12.50');
      expect(rows[0].amount).toBe(12.5);
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9 });
      const dayOf = (value: unknown): number[] => {
        const date = new Date(value as string | Date);
        return [date.getFullYear(), date.getMonth() + 1, date.getDate()];
      };
      expect(dayOf(rows[0].date)).withContext('10:15 is a time, and no 15 October').toEqual([2026, 1, 15]);

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(dayOf(fixture.componentInstance.extractedTransactions()[0].date))
        .withContext('the day the card holds').toEqual([2026, 1, 15]);
      expect(host.querySelector('.amount-section .verify-flag')).toBeNull();

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device refund and a doubted purchase reach review flagged on the toggle, and a flip files the category on the new side',
    async () => {
      stubReceiptSeams();
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const today = new Date();
      const rows = TestBed.inject(AIImportService).convertStrategyResultToCategories({
        source: 'native',
        confidence: 0.9,
        processingTimeMs: 0,
        transactions: [
          {
            date: today,
            description: 'Smoke refund slip',
            amount: 1280,
            type: 'income',
            currency: 'JPY',
            confidence: 0.9,
            source: 'native',
            categoryAttempted: false,
            fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 }
          },
          {
            date: today,
            description: 'Smoke doubted purchase',
            amount: 640,
            type: 'expense',
            currency: 'JPY',
            confidence: 0.9,
            source: 'native',
            suggestedCategoryId: 'food',
            fieldConfidence: { amount: 0.8, date: 0.8, type: 0.3 }
          }
        ]
      });
      const duplicateService = TestBed.inject(DuplicateDetectionService);
      const duplicates = await duplicateService.checkDuplicates(rows);
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: '2 images',
        fileSize: 2,
        confidence: 0.9,
        warnings: [],
        duplicates,
        transactions: duplicateService.markDuplicates(rows, duplicates)
      };

      history.replaceState({ importResult, fromCamera: true, door: 'camera', multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      const toggle = (index: number) => cards()[index].querySelector<HTMLButtonElement>('.type-toggle')!;
      const card = () => fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      await until(
        fixture,
        () => TestBed.inject(CategoryService).categories().length > 0 && cards().length === 2
      );

      expect(component.stepper.selectedIndex).toBe(2);
      const [refund, purchase] = card().transactions;
      expect({ type: refund.type, category: refund.suggestedCategoryId, grade: refund.fieldConfidence?.type })
        .withContext('the refund lands on the income side\'s floor, its type doubted')
        .toEqual({ type: 'income', category: fallbackCategoryFor('income'), grade: 0.5 });
      expect({ type: purchase.type, category: purchase.suggestedCategoryId, grade: purchase.fieldConfidence?.type })
        .withContext('the purchase keeps the category the model named, its type doubted')
        .toEqual({ type: 'expense', category: 'food', grade: 0.3 });

      const sentence = TestBed.inject(TranslationService).t('import.verifyType');
      for (const index of [0, 1]) {
        expect(toggle(index).querySelector('.verify-flag'))
          .withContext(`card ${index + 1}'s toggle is flagged`)
          .not.toBeNull();
        expect(toggle(index).getAttribute('aria-label')?.startsWith(sentence))
          .withContext(`card ${index + 1}'s toggle is named by the flag first`)
          .toBeTrue();
      }
      expect(dotSentence(cards()[1]))
        .withContext("the category the device named is the scan's, by the device's own sentence")
        .toBe(TestBed.inject(TranslationService).t('import.categoryFromDevice'));

      const menu = (index: number) =>
        (fixture.debugElement.queryAll(By.css('.transaction-card'))[index]
          .query(By.directive(CategorySuggestionComponent)).componentInstance as CategorySuggestionComponent)
          .sortedCategories();
      const offeredBefore = menu(1).map(c => c.id);
      expect(offeredBefore).withContext('an expense row is offered food').toContain('food');
      expect(offeredBefore).withContext('and not the income side').not.toContain('other_income');

      toggle(1).click();
      fixture.detectChanges();
      const flipped = card().transactions[1];
      expect({ type: flipped.type, category: flipped.suggestedCategoryId, grade: flipped.categoryConfidence })
        .withContext('the flipped purchase is filed on the income side')
        .toEqual({ type: 'income', category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
      expect(toggle(1).querySelector('.verify-flag')).withContext('the flip answers the flag').toBeNull();

      const offeredAfter = menu(1);
      expect(offeredAfter.filter(c => c.type === 'expense').map(c => c.id))
        .withContext('the flipped purchase is offered no expense category')
        .toEqual([]);
      expect(offeredAfter.map(c => c.id)).withContext('the catch-all it was filed on').toContain('other_income');

      await until(fixture, () => component.rechecksInFlight() === 0);
      expect(card().transactions.map(row => row.readOnDevice))
        .withContext('both rows reach the confirm marked as read on the device, so the mark\'s absence from the documents below is the write\'s doing')
        .toEqual([true, true]);
      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landedDocs = after.docs.filter(d => !before.has(d.id));
      const landed = landedDocs
        .map(d => d.data())
        .map(stored => ({
          description: stored['description'],
          type: stored['type'],
          categoryId: stored['categoryId'],
          graded: 'fieldConfidence' in stored
        }))
        .sort((a, b) => String(a.description).localeCompare(String(b.description)));
      expect(landed).toEqual([
        { description: 'Smoke doubted purchase', type: 'income', categoryId: 'other_income', graded: false },
        { description: 'Smoke refund slip', type: 'income', categoryId: 'other_income', graded: false }
      ]);

      expect(landedDocs.map(d => 'typeFlaggedAs' in d.data()))
        .withContext('the reader\'s verdict is not written onto either transaction')
        .toEqual([false, false]);
      expect(landedDocs.map(d => 'readOnDevice' in d.data()))
        .withContext('the device mark is not written onto either transaction')
        .toEqual([false, false]);
      const record = await recordOf(landedDocs.map(d => d.id));
      expect(record).withContext('the import wrote a record naming the rows it landed').not.toBeUndefined();
      expect({ typesFlagged: record?.typesFlagged, typesFlipped: record?.typesFlipped })
        .withContext('two flags raised, one overturned')
        .toEqual({ typesFlagged: 2, typesFlipped: 1 });
      expect(TestBed.inject(AnalyticsService).trackReceiptConfirm)
        .withContext('the confirm reports what the record counted')
        .toHaveBeenCalledOnceWith({ path: 'camera', engine: 'none', type_flagged: 'several', type_flipped: 'one' });

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a doubted date, a currency not read and a doubted type each open their sentence when the keyboard reaches their control on the review, and Escape and leaving close it',
    async () => {
      stubReceiptSeams();
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const en = catalogTranslator('en', { strict: true });
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));

      const rows = TestBed.inject(AIImportService).convertStrategyResultToCategories({
        source: 'native',
        confidence: 0.9,
        processingTimeMs: 0,
        transactions: [
          {
            date: new Date(),
            description: 'Smoke thrice doubted',
            amount: 640,
            type: 'expense',
            currency: '',
            confidence: 0.9,
            source: 'native',
            categoryAttempted: false,
            fieldConfidence: { amount: 0.8, date: 0.3, type: 0.3 }
          }
        ]
      });
      expect({
        dateAssumed: rows[0].dateAssumed,
        currencyFellBack: rows[0].currencyFellBack,
        type: rows[0].fieldConfidence?.type
      })
        .withContext('the row as the converter hands it over: its date not trusted, its currency the base one, its type doubted')
        .toEqual({ dateAssumed: true, currencyFellBack: true, type: 0.3 });
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'doubted.jpg',
        fileSize: 1,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: rows
      };

      history.replaceState({ importResult, fromCamera: true, door: 'camera', multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      await until(fixture, () => host.querySelectorAll('.transaction-card').length === 1);
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);

      const card = host.querySelector<HTMLElement>('.transaction-card')!;
      const elsewhere = card.querySelector<HTMLButtonElement>('button.description-text')!;
      const surfaces = (): HTMLElement[] =>
        Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-tooltip-surface'));
      const open = (): string[] =>
        surfaces()
          .filter(surface => surface.getBoundingClientRect().height > 0)
          .map(surface => surface.textContent?.trim() ?? '');
      const settled = async (label: string, done: () => boolean): Promise<void> => {
        const deadline = Date.now() + 5000;
        while (!done()) {
          if (Date.now() > deadline) {
            throw new Error(`${label}: ${surfaces().length} tooltip surfaces, open ${JSON.stringify(open())}`);
          }
          await new Promise(resolve => setTimeout(resolve, 20));
          fixture.detectChanges();
          TestBed.tick();
        }
      };
      const reach = (target: HTMLElement, label: string): void => {
        TestBed.inject(FocusMonitor).focusVia(target, 'keyboard');
        expect(document.activeElement === target).withContext(`${label}: focus took`).toBeTrue();
        expect(target.matches(':focus-visible'))
          .withContext(`${label}: the focus indicator shows, as after a key press`)
          .toBeTrue();
      };

      const CONTROLS = [
        ['the date button', 'button.date-chip', en('import.dateAssumedTooltip')],
        ['the currency button', 'button.currency-chip', en('import.currencyFellBack')],
        ['the type toggle', '.type-toggle', en('import.verifyType')]
      ] as const;
      for (const [name, selector, sentence] of CONTROLS) {
        const control = card.querySelector<HTMLButtonElement>(selector)!;
        expect(control.querySelector('.verify-flag[aria-hidden="true"]'))
          .withContext(`${name} holds a hidden flag`)
          .not.toBeNull();
        reach(elsewhere, `${name}: the description button`);
        await settled(`${name}: nothing open before the keyboard arrives`, () => surfaces().length === 0);

        reach(control, name);
        await settled(`${name}: its sentence, open`, () => open().length === 1);
        expect(open()).withContext(`${name}: the one sentence open, in the catalog's words`).toEqual([sentence]);
        expect(control.hasAttribute('aria-describedby'))
          .withContext(`${name}: no description added to a name that already says the sentence`)
          .toBeFalse();

        const escape = pressKey(control, 'Escape', { legacyKeyCode: true });
        await settled(`${name}: closed by Escape`, () => surfaces().length === 0);
        expect(escape.defaultPrevented).withContext(`${name}: the press is spent on the sentence`).toBeTrue();
        expect(document.activeElement === control).withContext(`${name}: focus stays where it was`).toBeTrue();
        expect(document.querySelector('.mat-datepicker-content, .mat-mdc-menu-panel'))
          .withContext(`${name}: the press opened nothing`)
          .toBeNull();

        reach(elsewhere, `${name}: the description button`);
        reach(control, `${name}, reached again`);
        await settled(`${name}: its sentence, open again`, () => open().length === 1);
        expect(open()).withContext(`${name}: open again once the keyboard comes back`).toEqual([sentence]);

        reach(elsewhere, `${name}: the description button`);
        await settled(`${name}: closed when focus leaves`, () => surfaces().length === 0);
        expect(surfaces().length).withContext(`${name}: no surface left once focus has left`).toBe(0);
      }
      expect(fixture.componentInstance.stepper.selectedIndex).withContext('the review, still shown').toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].type)
        .withContext('nothing was pressed: the type stands as read')
        .toBe('expense');

      elsewhere.blur();
      await leaveReview(fixture);
    },
    30000
  );

  it(
    'a hand-off row filed before the categories loaded moves to its side when the wizard\'s catalogue arrives, and says so once',
    async () => {
      stubReceiptSeams();
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const categoryService = TestBed.inject(CategoryService);
      const load = categoryService.loadCategories.bind(categoryService);
      const gate = new Subject<void>();
      spyOn(categoryService, 'loadCategories').and.returnValue(gate.pipe(take(1), switchMap(() => load())));

      const today = new Date();
      const rows = TestBed.inject(AIImportService).convertStrategyResultToCategories({
        source: 'native',
        confidence: 0.9,
        processingTimeMs: 0,
        transactions: [
          {
            date: today,
            description: 'Smoke refund filed on food',
            amount: 1280,
            type: 'income',
            currency: 'JPY',
            confidence: 0.9,
            source: 'native',
            suggestedCategoryId: 'food',
            fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 }
          },
          {
            date: today,
            description: 'Smoke purchase on food',
            amount: 640,
            type: 'expense',
            currency: 'JPY',
            confidence: 0.9,
            source: 'native',
            suggestedCategoryId: 'food',
            fieldConfidence: { amount: 0.8, date: 0.8 }
          }
        ]
      });
      expect({ type: rows[0].type, category: rows[0].suggestedCategoryId })
        .withContext('with no catalogue to judge it by, the income row still holds food')
        .toEqual({ type: 'income', category: 'food' });

      const duplicateService = TestBed.inject(DuplicateDetectionService);
      const duplicates = await duplicateService.checkDuplicates(rows);
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: '2 images',
        fileSize: 2,
        confidence: 0.9,
        warnings: [],
        duplicates,
        transactions: duplicateService.markDuplicates(rows, duplicates)
      };
      const announce = spyOn(TestBed.inject(AnnouncerService), 'announce');

      history.replaceState({ importResult, fromCamera: true, door: 'camera', multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const cards = () => host.querySelectorAll('.transaction-card').length;
      await until(fixture, () => cards() === 2);
      expect(categoryService.categories())
        .withContext('precondition: the catalogue is still held back')
        .toEqual([]);
      expect(component.extractedTransactions()[0].suggestedCategoryId)
        .withContext('precondition: the income row painted on food')
        .toBe('food');

      gate.next();
      const filed = () => {
        const [refund] = component.extractedTransactions();
        return { type: refund.type, suggestedCategoryId: refund.suggestedCategoryId, categoryConfidence: refund.categoryConfidence };
      };
      await until(fixture, () => filed().suggestedCategoryId === 'other_income');

      expect(filed()).toEqual({
        type: 'income',
        suggestedCategoryId: 'other_income',
        categoryConfidence: UNRESOLVED_CATEGORY_CONFIDENCE
      });
      expect(component.extractedTransactions()[1].suggestedCategoryId)
        .withContext('the purchase already sat on its side')
        .toBe('food');
      const said = TestBed.inject(TranslationService).t('import.announceCategoriesRefiledOnLoad');
      expect(announce.calls.allArgs().filter(([message]) => message === said).length)
        .withContext('the arrival is said once for the batch')
        .toBe(1);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a refund merged into its purchase writes the net on the side it points, without the reader\'s doubt about the type',
    async () => {
      stubReceiptSeams();
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const duplicateService = TestBed.inject(DuplicateDetectionService);

      const mergeAndImport = async (
        purchase: { description: string; amount: number },
        refund: { description: string; amount: number }
      ) => {
        const before = new Set(
          (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
        );
        const today = new Date();
        const rows = TestBed.inject(AIImportService).convertStrategyResultToCategories({
          source: 'native',
          confidence: 0.9,
          processingTimeMs: 0,
          transactions: [
            {
              date: today,
              description: purchase.description,
              amount: purchase.amount,
              type: 'expense',
              currency: 'JPY',
              confidence: 0.9,
              source: 'native',
              suggestedCategoryId: 'food',
              fieldConfidence: { amount: 0.8, date: 0.8, type: 0.3 }
            },
            {
              date: today,
              description: refund.description,
              amount: refund.amount,
              type: 'income',
              currency: 'JPY',
              confidence: 0.9,
              source: 'native',
              categoryAttempted: false,
              fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 }
            }
          ]
        });
        const duplicates = await duplicateService.checkDuplicates(rows);
        const transactions = duplicateService.markDuplicates(rows, duplicates);
        expect(transactions.map(t => t.isDuplicate))
          .withContext('neither row matches anything the ledger holds, so both can merge')
          .toEqual([false, false]);
        const importResult: ImportResult = {
          source: 'image',
          fileType: 'receipt_image',
          fileName: '2 images',
          fileSize: 2,
          confidence: 0.9,
          warnings: [],
          duplicates,
          transactions
        };

        history.replaceState({ importResult, fromCamera: true, door: 'camera', multiImage: true }, '');
        const fixture = TestBed.createComponent(ImportWizardComponent);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const component = fixture.componentInstance;
        const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
        const flagged = (card: HTMLElement) => card.querySelector('.type-toggle .verify-flag') !== null;
        await until(
          fixture,
          () => TestBed.inject(CategoryService).categories().length > 0 && cards().length === 2
        );
        expect(cards().map(flagged)).withContext('both rows reach review with their type doubted').toEqual([true, true]);

        cards()[1].querySelector<HTMLButtonElement>('.merge-trigger')!.click();
        fixture.detectChanges();
        const items = Array.from(
          document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')
        );
        expect(items.length).withContext('the purchase is the only other JPY row on offer').toBe(1);
        items[0].click();
        fixture.detectChanges();

        expect(cards().length).toBe(1);
        const survivor = component.extractedTransactions()[0];
        const reviewed = {
          description: survivor.description,
          type: survivor.type,
          amount: survivor.amount,
          category: survivor.suggestedCategoryId,
          grade: survivor.fieldConfidence?.type,
          flagged: flagged(cards()[0])
        };

        await until(fixture, () => component.rechecksInFlight() === 0);
        await component.confirmImport();

        const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
        const landedDocs = after.docs.filter(d => !before.has(d.id));
        const landed = landedDocs
          .map(d => d.data())
          .map(stored => ({
            description: stored['description'],
            type: stored['type'],
            amount: stored['amount'],
            categoryId: stored['categoryId'],
            graded: 'fieldConfidence' in stored
          }));

        history.replaceState({}, '');
        fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
        return { reviewed, landed, landedIds: landedDocs.map(d => d.id) };
      };

      const typeCountKeys = async (landedIds: string[]) => {
        const record = await recordOf(landedIds);
        expect(record).withContext('the import wrote a record naming the row it landed').not.toBeUndefined();
        return Object.keys(record ?? {}).filter(key => key === 'typesFlagged' || key === 'typesFlipped');
      };

      const partly = await mergeAndImport(
        { description: 'Smoke partly refunded purchase', amount: 2000 },
        { description: 'Smoke partial refund', amount: 500 }
      );
      expect(partly.reviewed)
        .withContext('the purchase survives as the net expense, its food kept and its type no longer doubted')
        .toEqual({
          description: 'Smoke partly refunded purchase',
          type: 'expense',
          amount: 1500,
          category: 'food',
          grade: undefined,
          flagged: false
        });
      expect(partly.landed).toEqual([
        { description: 'Smoke partly refunded purchase', type: 'expense', amount: 1500, categoryId: 'food', graded: false }
      ]);
      expect(await typeCountKeys(partly.landedIds))
        .withContext('the net expense\'s record counts no type flag')
        .toEqual([]);

      const over = await mergeAndImport(
        { description: 'Smoke overrefunded purchase', amount: 400 },
        { description: 'Smoke larger refund', amount: 2000 }
      );
      expect(over.reviewed)
        .withContext('the purchase survives as the net income, filed on the income side\'s catch-all')
        .toEqual({
          description: 'Smoke overrefunded purchase',
          type: 'income',
          amount: 1600,
          category: 'other_income',
          grade: undefined,
          flagged: false
        });
      expect(over.landed).toEqual([
        { description: 'Smoke overrefunded purchase', type: 'income', amount: 1600, categoryId: 'other_income', graded: false }
      ]);
      expect(await typeCountKeys(over.landedIds))
        .withContext('the net income\'s record counts no type flag')
        .toEqual([]);
    },
    60000
  );

  it(
    'a refund photo the cloud itemized reaches review as income, flagged on its toggle, and is written on the income catch-all',
    async () => {
      stubReceiptSeams(undefined, [
        {
          date: '2026-08-21',
          dateConfidence: 0.95,
          description: 'Smoke cloud refund',
          amount: 1280,
          type: 'income',
          currency: 'JPY',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1,
          receiptTotal: 1280
        }
      ]);
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      history.replaceState({}, '');
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;

      component.onFilesSelected([
        new File([new Uint8Array([1, 2, 3])], 'cloud-refund.jpg', { type: 'image/jpeg' })
      ]);
      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 1);

      const [row] = component.extractedTransactions();
      expect(row.type).toBe('income');
      expect(row.fieldConfidence).toEqual({ date: 0.95, type: MODEL_INCOME_GRADE });
      expect(row.suggestedCategoryId).toBe('other_income');
      expect(TestBed.inject(AnalyticsService).trackReceiptImport)
        .toHaveBeenCalledOnceWith(jasmine.objectContaining({ outcome: 'ok', path: 'wizard' }));

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      await until(
        fixture,
        () => TestBed.inject(CategoryService).categories().length > 0 &&
          host.querySelectorAll('.transaction-card').length === 1
      );
      expect(host.querySelector('.type-toggle .verify-flag'))
        .withContext('the refund\'s toggle is flagged')
        .not.toBeNull();

      const keep = host.querySelector<HTMLButtonElement>('.extra-chip.date-check .extra-accept');
      expect(keep)
        .withContext('the date question, asked since the receipt was printed in August')
        .not.toBeNull();
      keep!.click();
      fixture.detectChanges();
      expect(component.unansweredDates()).toBe(0);

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect(stored['type']).toBe('income');
      expect(stored['categoryId']).toBe('other_income');
      expect(stored['amount']).toBe(1280);
      expect(stored['currency']).toBe('JPY');
      expect('fieldConfidence' in stored).toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a refund the cloud read through the camera reaches review as income, flagged, and is written on the income catch-all',
    async () => {
      stubReceiptSeams(undefined, [
        {
          date: '2026-08-22',
          dateConfidence: 0.9,
          description: 'Smoke camera cloud refund',
          amount: 2480,
          type: 'income',
          currency: 'JPY',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1,
          receiptTotal: 2480
        }
      ]);
      const strategy = TestBed.inject(AIStrategyService);
      const importService = TestBed.inject(AIImportService);
      const duplicateService = TestBed.inject(DuplicateDetectionService);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const photo = new File([new Uint8Array([1])], 'camera-cloud-refund.jpg', { type: 'image/jpeg' });
      const read = await strategy.processMultipleImages([photo]);
      const rows = importService.convertStrategyResultToCategories(read);

      expect(rows.length).toBe(1);
      const [row] = rows;
      expect(row.type).toBe('income');
      expect(row.fieldConfidence).toEqual({ date: 0.9, type: MODEL_INCOME_GRADE });
      expect(row.suggestedCategoryId).toBe(fallbackCategoryFor('income'));

      const duplicates = await duplicateService.checkDuplicates(rows);
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: photo.name,
        fileSize: photo.size,
        confidence: read.confidence,
        warnings: [],
        duplicates,
        transactions: duplicateService.markDuplicates(rows, duplicates)
      };

      history.replaceState({ importResult, fromCamera: true, door: 'camera', multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      await until(
        fixture,
        () => TestBed.inject(CategoryService).categories().length > 0 &&
          host.querySelectorAll('.transaction-card').length === 1
      );
      expect(component.stepper.selectedIndex).toBe(2);
      expect(component.extractedTransactions()[0].type).toBe('income');
      expect(host.querySelector('.type-toggle .verify-flag'))
        .withContext('the refund\'s toggle is flagged')
        .not.toBeNull();

      const keep = host.querySelector<HTMLButtonElement>('.extra-chip.date-check .extra-accept');
      expect(keep)
        .withContext('the date question, asked since the receipt was printed in August')
        .not.toBeNull();
      keep!.click();
      fixture.detectChanges();
      expect(component.unansweredDates()).toBe(0);

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect(stored['type']).toBe('income');
      expect(stored['categoryId']).toBe('other_income');
      expect(stored['amount']).toBe(2480);
      expect(stored['currency']).toBe('JPY');
      expect('fieldConfidence' in stored).toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a date, an amount and a description corrected on the review card are what the import writes',
    async () => {
      stubReceiptSeams({
        merchant: 'セブン-イレブン',
        amount: 539,
        type: 'expense',
        currency: 'JPY',
        date: new Date(NaN),
        suggestedCategory: 'other_expense',
        confidence: 0.9,
        fieldConfidence: { amount: 0.5, date: 0 },
        fieldDoubt: { date: 'unread' }
      });

      const importService = TestBed.inject(AIImportService);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromImage(
        new File([new Uint8Array([1])], 'dogenzaka.jpg', { type: 'image/jpeg' })
      );

      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].dateAssumed).toBeTrue();

      history.replaceState({ importResult: result, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      const row = () => card.transactions[0];

      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the figure was graded under the bar').not.toBeNull();
      expect(row().fieldDoubt)
        .withContext('the reader says why it graded the date: it could not read one')
        .toEqual({ date: 'unread' });

      card.updateDate(row(), new Date(2026, 7, 14));
      fixture.detectChanges();
      expect(row().fieldDoubt)
        .withContext("a picked day takes the reason for the date's doubt with its grade")
        .toBeUndefined();

      card.startEdit(row(), 'description');
      fixture.detectChanges();
      const description = host.querySelector<HTMLInputElement>('.description-input')!;
      description.value = 'Seven-Eleven Dogenzaka';
      description.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      card.startEdit(row(), 'amount');
      fixture.detectChanges();
      const amount = host.querySelector<HTMLInputElement>('.amount-input')!;
      amount.value = '540';
      amount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      await until(fixture, () => component.rechecksInFlight() === 0);

      const reviewed = component.extractedTransactions()[0];
      expect(reviewed.date.getTime()).toBe(parseDateInput('2026-08-14')!.getTime());
      expect(reviewed.description).toBe('Seven-Eleven Dogenzaka');
      expect(reviewed.amount).toBe(540);
      expect(component.unansweredDates()).toBe(0);
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('a hand-typed figure settles the grade').toBeNull();
      expect(
        host.querySelector<HTMLButtonElement>('.review-step .action-button')!.disabled
      ).toBeFalse();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect((stored['date'] as Timestamp).toMillis())
        .toBe(parseDateInput('2026-08-14')!.getTime());
      expect(stored['description']).toBe('Seven-Eleven Dogenzaka');
      expect(stored['amount']).toBe(540);
      expect('fieldConfidence' in stored).toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a corrected date is checked against the ledger again, and a verdict can be overruled',
    async () => {
      const seeded = await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        amount: 541,
        currency: 'JPY',
        amountInBaseCurrency: 541,
        exchangeRate: 1,
        categoryId: 'other_expense',
        description: 'セブン-イレブン',
        date: Timestamp.fromDate(new Date(2026, 7, 14)),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        isRecurring: false
      });

      stubReceiptSeams({
        merchant: 'セブン-イレブン',
        amount: 541,
        type: 'expense',
        currency: 'JPY',
        date: new Date(NaN),
        suggestedCategory: 'other_expense',
        confidence: 0.9,
        fieldConfidence: { date: 0 }
      });

      const importService = TestBed.inject(AIImportService);
      const checkDuplicates = spyOn(
        TestBed.inject(DuplicateDetectionService), 'checkDuplicates'
      ).and.callThrough();

      const result = await importService.importFromImage(
        new File([new Uint8Array([1])], 'recheck.jpg', { type: 'image/jpeg' })
      );

      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].dateAssumed).toBeTrue();
      expect(result.transactions[0].isDuplicate).toBeFalse();

      history.replaceState({ importResult: result, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      const row = () => card.transactions[0];

      expect(component.duplicateInfos().length).toBe(0);
      expect(host.querySelector('.duplicate-badge')).toBeNull();

      card.updateDate(row(), new Date(2026, 7, 14));
      fixture.detectChanges();
      await until(fixture, () => component.duplicateInfos().length === 1);

      expect(host.querySelector('app-duplicate-warning')).not.toBeNull();
      expect(host.querySelector('.duplicate-badge')).not.toBeNull();
      expect(row().selected).withContext('the verdict deselects the row').toBeFalse();

      host.querySelector<HTMLButtonElement>('.duplicate-clear')!.click();
      fixture.detectChanges();

      expect(component.duplicateInfos().length).toBe(0);
      expect(host.querySelector('app-duplicate-warning')).toBeNull();
      expect(host.querySelector('.duplicate-badge')).toBeNull();
      expect(row().selected).withContext('the overrule selects it again').toBeTrue();

      const checksBefore = checkDuplicates.calls.count();
      card.startEdit(row(), 'amount');
      fixture.detectChanges();
      const amount = host.querySelector<HTMLInputElement>('.amount-input')!;
      amount.value = '542';
      amount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      await until(
        fixture,
        () => checkDuplicates.calls.count() > checksBefore && component.rechecksInFlight() === 0
      );

      expect(row().amount).toBe(542);
      expect(component.duplicateInfos().length).toBe(0);
      expect(host.querySelector('.duplicate-badge')).toBeNull();
      expect(row().selected).toBeTrue();

      await deleteDoc(seeded);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a tag added and a location edited on the review card are what the import writes, and the tag is remembered',
    async () => {
      stubReceiptSeams();

      mockAuth.setMockUser(
        createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, ragInsightsLevel: 'standard' }
        })
      );

      const localeFormat = TestBed.inject(LocaleFormatService);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'dogenzaka.jpg',
        fileSize: 1234,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: [
          {
            id: 'r1',
            description: 'セブン-イレブン',
            amount: 542,
            currency: 'JPY',
            date: new Date(),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            location: { name: '道玄坂1-2-3', country: 'JP' }
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      expect(component.stepper.selectedIndex).toBe(2);

      await until(fixture, () => component.tagVocabulary().length > 0);
      const list = host.querySelector<HTMLDataListElement>('datalist')!;
      expect(Array.from(list.options).map(option => option.value))
        .withContext('the card offers exactly what the wizard read')
        .toEqual([...component.tagVocabulary()]);
      expect(component.tagVocabulary())
        .withContext('what the confirms earlier in this file filed under this account')
        .toContain('coffee');

      host.querySelector<HTMLButtonElement>('.tag-add')!.click();
      fixture.detectChanges();
      const tagInput = host.querySelector<HTMLInputElement>('.tag-input')!;
      expect(tagInput.getAttribute('list'))
        .withContext('the field is pointed at that list')
        .toBe(card.vocabularyListId);
      tagInput.value = 'lunch';
      tagInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      expect(host.querySelector('.tag-chip .extra-text')?.textContent?.trim()).toBe('lunch');

      host.querySelector<HTMLButtonElement>('.place-name')!.click();
      fixture.detectChanges();
      const placeInput = host.querySelector<HTMLInputElement>('.place-input')!;
      expect(placeInput.value).withContext('the editor starts from what was printed').toBe('道玄坂1-2-3');
      placeInput.value = 'Seven-Eleven Dogenzaka';
      placeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      expect(host.querySelector('.place-name .extra-text')?.textContent?.trim())
        .toBe('Seven-Eleven Dogenzaka');

      const korea = countryDisplayName('KR', localeFormat.locale);
      host.querySelector<HTMLButtonElement>('.extra-country')!.click();
      fixture.detectChanges();
      const option = Array.from(
        document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')
      ).find(item => item.textContent?.trim() === korea);
      expect(option).withContext(`the picker offers ${korea}`).toBeDefined();
      option!.click();
      fixture.detectChanges();

      expect(host.querySelector('.extra-country .country-name')?.textContent?.trim()).toBe(korea);
      expect(component.rechecksInFlight())
        .withContext('a tag and a place are not detection inputs')
        .toBe(0);

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(1);
      const stored = landed[0].data();
      expect(stored['amount']).toBe(542);
      expect(stored['tags']).toEqual(['lunch']);
      expect(stored['location']).toEqual({ name: 'Seven-Eleven Dogenzaka', country: 'KR' });
      expect('receiptCountry' in stored).toBeFalse();

      const memory = await getDocs(collection(firestore, `users/${uid}/tagMemory`));
      const remembered = memory.docs
        .map(d => d.data())
        .filter(d => ((d['tags'] as string[] | undefined) ?? []).includes('lunch'));
      expect(remembered.length).toBe(1);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a row added by hand holds Continue until it is filled in, and is written once it is',
    async () => {
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const photo = new File([new Uint8Array([1, 2, 3])], 'seven.jpg', { type: 'image/jpeg' });
      const scannedOn = new Date();
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'seven.jpg',
        fileSize: photo.size,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        sourceFiles: [photo],
        transactions: [
          {
            id: 'r1',
            description: 'セブン-イレブン',
            amount: 543,
            currency: 'JPY',
            date: scannedOn,
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: {
              imageIndex: 0,
              imageId: 'image_0',
              confidenceScore: 0.9,
              receiptId: 1
            }
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      const continueButton = () =>
        host.querySelector<HTMLButtonElement>('.review-step .action-button')!;
      const importButton = () =>
        host.querySelector<HTMLButtonElement>('.confirm-step .import-button')!;

      expect(component.stepper.selectedIndex).toBe(2);
      expect(continueButton().getAttribute('aria-disabled'))
        .withContext('the scanned row is complete')
        .toBeNull();

      host.querySelector<HTMLButtonElement>('.add-row')!.click();
      fixture.detectChanges();

      expect(cards().length).toBe(2);
      expect(document.activeElement)
        .withContext('the tap that added the row starts the typing')
        .toBe(cards()[1].querySelector('.inline-input'));
      expect(component.unfilledRows()).toBe(1);
      expect(host.querySelector('.rows-hint')).not.toBeNull();
      expect(continueButton().getAttribute('aria-disabled')).toBe('true');

      (document.activeElement as HTMLElement).blur();
      continueButton().click();
      fixture.detectChanges();

      expect(component.stepper.selectedIndex).withContext('a held press does not advance').toBe(2);
      const revealedAmount = cards()[1].querySelector<HTMLInputElement>('.amount-input')!;
      expect(document.activeElement)
        .withContext('the amount is the field the row is missing')
        .toBe(revealedAmount);

      revealedAmount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(
        host.querySelector('.confirm-step .rows-card .card-value')?.textContent?.trim()
      ).toBe('1');
      expect(importButton().disabled).toBeTrue();

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();

      expect(cards()[1].querySelector('.inline-input'))
        .withContext('the editor closed behind the reviewer')
        .toBeNull();
      cards()[1].querySelector<HTMLButtonElement>('.description-section .inline-edit')!.click();
      fixture.detectChanges();

      const description = cards()[1].querySelector<HTMLInputElement>('.inline-input')!;
      description.value = 'Bottled water';
      description.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      cards()[1].querySelector<HTMLButtonElement>('.amount-section .inline-edit')!.click();
      fixture.detectChanges();
      const amount = cards()[1].querySelector<HTMLInputElement>('.amount-input')!;
      amount.value = '544';
      amount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      await until(fixture, () => component.rechecksInFlight() === 0);

      expect(component.unfilledRows()).toBe(0);
      expect(host.querySelector('.rows-hint')).toBeNull();
      expect(continueButton().getAttribute('aria-disabled')).toBeNull();

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(host.querySelector('.confirm-step .rows-card')).toBeNull();
      expect(importButton().disabled).toBeFalse();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.map(d => d['amount']).sort())
        .withContext('the scan and the row the reviewer typed')
        .toEqual([543, 544]);
      const added = landed.find(d => d['amount'] === 544)!;
      const scanned = landed.find(d => d['amount'] === 543)!;
      expect(added['description']).toBe('Bottled water');
      expect(added['currency']).toBe('JPY');
      expect(dayKey((added['date'] as Timestamp).toDate())).toBe(dayKey(scannedOn));
      expect('receiptUrl' in added).withContext('no photo of a row nobody scanned').toBeFalse();
      expect('receiptUrls' in added).toBeFalse();
      expect('receiptCount' in added).toBeFalse();
      expect(typeof scanned['receiptUrl'])
        .withContext('the photo went to the row that came from it')
        .toBe('string');

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'the stepper header cannot leave Confirm while the import writes, and the wizard returns to Review when a row fails',
    async () => {
      stubReceiptSeams();

      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'sealed.jpg',
        fileSize: 1234,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: [
          {
            id: 'r1',
            description: 'セブン-イレブン',
            amount: 545,
            currency: 'JPY',
            date: new Date(),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const translation = TestBed.inject(TranslationService);
      const steps = () => component.stepper.steps.toArray();
      const headers = () => Array.from(host.querySelectorAll<HTMLElement>('.mat-step-header'));
      const lockIcons = () =>
        headers().map(header => header.querySelector<HTMLElement>('mat-icon.seal-icon'));

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();

      let settle!: (record: ImportHistory) => void;
      const pending = new Promise<ImportHistory>(resolve => { settle = resolve; });
      spyOn(TestBed.inject(AIImportService), 'confirmImport').and.returnValue(pending);

      void component.confirmImport();
      fixture.detectChanges();

      expect(component.isImporting()).toBeTrue();
      expect(steps().every(step => !step.editable))
        .withContext('every step is sealed, not just the one behind')
        .toBeTrue();

      expect(lockIcons().every(icon => icon !== null))
        .withContext('every header shows the lock while the import writes')
        .toBeTrue();
      expect(lockIcons().every(icon => icon?.getAttribute('aria-label') === translation.t('import.stepSealed')))
        .withContext('the lock names itself for the reader, not just the eye')
        .toBeTrue();

      headers()[2].click();
      fixture.detectChanges();
      expect(component.stepper.selectedIndex)
        .withContext('the header refuses the move onto a sealed step')
        .toBe(3);

      headers()[3].focus();
      headers()[3].dispatchEvent(new KeyboardEvent('keydown', { keyCode: 37, bubbles: true }));
      fixture.detectChanges();
      expect(document.activeElement)
        .withContext('the arrow moved the active item onto Review')
        .toBe(headers()[2]);

      headers()[2].dispatchEvent(new KeyboardEvent('keydown', { keyCode: 13, bubbles: true }));
      fixture.detectChanges();
      expect(component.stepper.selectedIndex)
        .withContext('Enter on Review, the active item once the arrow moved it, is refused too: a bare Enter would re-select the step showing and pass with the seal gone')
        .toBe(3);

      settle({
        id: 'sealed-partial',
        userId: uid,
        importedAt: Timestamp.now(),
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'sealed.jpg',
        fileSize: 1234,
        transactionCount: 1,
        successCount: 0,
        skippedCount: 0,
        errorCount: 1,
        totalIncome: 0,
        totalExpenses: 0,
        status: 'partial',
        errors: [{ transactionId: component.extractedTransactions()[0].id, message: 'refused' }],
        duplicatesSkipped: 0
      });

      await until(fixture, () => component.stepper.selectedIndex === 2);

      expect(component.isImporting()).toBeFalse();
      expect(steps().every(step => step.editable)).toBeTrue();
      expect(lockIcons().every(icon => icon === null))
        .withContext('the lock is gone once every step reopens')
        .toBeTrue();
      expect(component.extractedTransactions().length).toBe(1);
      expect(component.extractedTransactions()[0].amount).toBe(545);
      expect(host.querySelectorAll('.transaction-card').length)
        .withContext('the refused row is back on the card to correct')
        .toBe(1);
      expect(host.textContent ?? '').toContain('セブン-イレブン');

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a row the rules refuse twice comes back deselected with its reason rendered',
    async () => {
      stubReceiptSeams();

      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'twice-refused.jpg',
        fileSize: 1234,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        transactions: [
          {
            id: 'r1',
            description: 'セブン-イレブン',
            amount: 545,
            currency: 'JPY',
            date: new Date(),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const translation = TestBed.inject(TranslationService);
      const rowId = component.extractedTransactions()[0].id;

      const confirmSpy = spyOn(TestBed.inject(AIImportService), 'confirmImport');
      const refusal = (): ImportHistory => ({
        id: 'twice-refused',
        userId: uid,
        importedAt: Timestamp.now(),
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'twice-refused.jpg',
        fileSize: 1234,
        transactionCount: 1,
        successCount: 0,
        skippedCount: 0,
        errorCount: 1,
        totalIncome: 0,
        totalExpenses: 0,
        status: 'partial',
        errors: [{
          transactionId: rowId,
          code: 'permission-denied', message: 'Missing or insufficient permissions.',
        }],
        duplicatesSkipped: 0
      });

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      confirmSpy.and.resolveTo(refusal());
      await component.confirmImport();
      await until(fixture, () => component.stepper.selectedIndex === 2);

      expect(component.extractedTransactions()[0].selected).toBeTrue();
      expect(component.extractedTransactions()[0].importAttempts).toBe(1);
      let reason = host.querySelector('.import-failure-reason span');
      expect(reason).withContext('a failed row explains itself on the card').not.toBeNull();
      expect(reason?.textContent?.trim()).toBe(translation.t('import.rowFailedConnection'));

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      confirmSpy.and.resolveTo(refusal());
      await component.confirmImport();
      await until(fixture, () => component.stepper.selectedIndex === 2);

      expect(component.extractedTransactions()[0].selected)
        .withContext('a second refusal sets the row aside rather than re-offering it forever')
        .toBeFalse();
      expect(component.extractedTransactions()[0].importAttempts).toBe(2);
      reason = host.querySelector('.import-failure-reason span');
      expect(reason).withContext('still explains itself once deselected').not.toBeNull();
      expect(reason?.textContent?.trim()).toBe(translation.t('import.rowFailedConnection'));
      const checkbox = host.querySelector('.transaction-card input[type="checkbox"]') as HTMLInputElement;
      expect(checkbox.checked)
        .withContext('the card\'s checkbox agrees with the deselected row, not only its reason line')
        .toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a backup row without a readable date reaches the review step marked, and a dated one keeps its day',
    async () => {
      stubReceiptSeams();

      history.replaceState({}, '');

      const localeFormat = TestBed.inject(LocaleFormatService);
      const translation = TestBed.inject(TranslationService);
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;

      const printedSeconds = 1723593600;
      const printed = new Date(printedSeconds * 1000);
      component.onFilesSelected([
        new File(
          [JSON.stringify({
            transactions: [
              { description: 'Rent', amount: -545, type: 'expense', date: { seconds: printedSeconds } },
              { description: 'Deposit', amount: 545, type: 'income' }
            ]
          })],
          'backup.json',
          { type: 'application/json' }
        )
      ]);
      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 2);

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(2);

      const rows = component.extractedTransactions();
      const cards = Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      expect(cards.length).toBe(2);
      expect(rows[0].description).toBe('Rent');
      expect(rows[1].description).toBe('Deposit');

      expect(cards[0].querySelector('.confidence-dot.low-confidence'))
        .withContext('Rent carries no categoryId')
        .not.toBeNull();
      expect(cards[1].querySelector('.confidence-dot.low-confidence'))
        .withContext('Deposit carries no categoryId')
        .not.toBeNull();

      expect(rows[0].dateAssumed).toBeUndefined();
      expect(dayKey(rows[0].date)).toBe(dayKey(printed));
      expect(cards[0].querySelector('.extra-chip.date-check'))
        .withContext('nothing to ask about a date the backup recorded')
        .toBeNull();
      expect(cards[0].querySelector('.date-chip')?.textContent)
        .toContain(localeFormat.formatDate(printed));

      expect(rows[1].dateAssumed).toBeTrue();
      expect(dayKey(rows[1].date)).toBe(dayKey(new Date()));
      const chip = cards[1].querySelector('.extra-chip.date-check');
      expect(chip).withContext('the row dated nothing is asked about').not.toBeNull();
      expect(chip!.querySelector('.extra-text')?.textContent?.trim())
        .toBe(translation.t('import.dateAssumedKeep'));
      expect(chip!.querySelector('.extra-change')?.getAttribute('aria-haspopup'))
        .withContext('the question\'s Change announces its dialog')
        .toBe('dialog');
      expect(cards[1].querySelector('.date-chip')?.textContent)
        .toContain(localeFormat.formatDate(new Date()));

      expect(component.unansweredDates()).toBe(0);
      expect(host.querySelector('.dates-hint')).toBeNull();
      expect(
        host.querySelector<HTMLButtonElement>('.review-step .action-button')!.disabled
      ).toBeFalse();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      expect(after.docs.filter(d => !before.has(d.id)).length)
        .withContext('nothing is confirmed here')
        .toBe(0);

      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a backup row naming a category the account lacks reaches review on its catch-all, and a stamped rate is the one written',
    async () => {
      stubReceiptSeams();

      history.replaceState({}, '');

      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const categoryService = TestBed.inject(CategoryService);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;

      await until(fixture, () => categoryService.categories().length > 0);

      component.onFilesSelected([
        new File(
          [JSON.stringify({
            transactions: [
              { description: 'Model railway club', amount: -42, currency: 'USD', type: 'expense',
                categoryId: 'deleted_hobby', date: { seconds: 1723593600 } },
              { description: 'Shinjuku ramen', amount: -2000, currency: 'JPY', type: 'expense',
                categoryId: 'food', date: { seconds: 1723593600 },
                exchangeRate: 0.0075, baseCurrency: 'USD', amountInBaseCurrency: 999 }
            ]
          })],
          'rate-backup.json',
          { type: 'application/json' }
        )
      ]);
      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 2);

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(2);

      const rows = component.extractedTransactions();
      const cards = Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      expect(cards.length).toBe(2);
      expect(rows[0].suggestedCategoryId).toBe('other_expense');
      expect(rows[0].categoryConfidence).toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
      expect(cards[0].querySelector('.confidence-dot.low-confidence'))
        .withContext('the file named a category this account does not have')
        .not.toBeNull();
      expect(rows[1].suggestedCategoryId).toBe('food');
      expect(cards[1].querySelector('.confidence-dot.low-confidence'))
        .withContext('the account has the category the file named, read once the catalogue had landed: before it, every row is graded against an empty list')
        .toBeNull();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.length).toBe(2);
      const club = landed.find(d => d['description'] === 'Model railway club');
      const ramen = landed.find(d => d['description'] === 'Shinjuku ramen');
      expect(club?.['categoryId']).toBe('other_expense');
      expect(ramen?.['exchangeRate']).toBe(0.0075);
      expect(ramen?.['baseCurrency']).toBe('USD');
      expect(ramen?.['amountInBaseCurrency']).toBe(2000 * 0.0075);
      expect('fileRate' in (ramen ?? {})).withContext('a review-step mark, never a field').toBeFalse();

      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a split part is written as its own transaction with its own copy of the photo',
    async () => {
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const photo = new File([new Uint8Array([1, 2, 3])], 'seven.jpg', { type: 'image/jpeg' });
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'seven.jpg',
        fileSize: photo.size,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        sourceFiles: [photo],
        transactions: [
          {
            id: 'r1',
            description: 'セブン-イレブン',
            amount: 546,
            currency: 'JPY',
            date: new Date(),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            notes: 'おにぎり, お茶',
            imageMetadata: {
              imageIndex: 0,
              imageId: 'image_0',
              confidenceScore: 0.9,
              receiptId: 1
            }
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      const continueButton = () =>
        host.querySelector<HTMLButtonElement>('.review-step .action-button')!;
      const importButton = () =>
        host.querySelector<HTMLButtonElement>('.confirm-step .import-button')!;

      expect(component.stepper.selectedIndex).toBe(2);
      expect(cards().length).toBe(1);

      cards()[0].querySelector<HTMLButtonElement>('.split-trigger')!.click();
      fixture.detectChanges();
      const splitInput = cards()[0].querySelector<HTMLInputElement>('.split-input')!;
      splitInput.value = '146.4';
      splitInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      expect(cards().length).toBe(2);
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect(document.activeElement)
        .withContext('the part opens straight into its own description editor')
        .toBe(cards()[1].querySelector('.description-input'));
      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      expect(cards().map(c => c.querySelector('.receipt-badge') !== null)).toEqual([true, true]);
      expect(component.extractedTransactions().map(t => [t.imageMetadata?.receiptId, card.receiptPhotos(t)]))
        .withContext('both halves name the one receipt and its one photo')
        .toEqual([[1, '1'], [1, '1']]);
      expect(continueButton().getAttribute('aria-disabled'))
        .withContext('the part is born filled, so nothing holds Continue')
        .toBeNull();

      cards()[1].querySelector<HTMLInputElement>('.description-input')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
      expect(cards()[1].querySelector('.description-input')).toBeNull();

      await until(fixture, () => component.rechecksInFlight() === 0);
      expect(component.extractedTransactions().map(t => t.isDuplicate))
        .withContext('the re-check flagged neither half')
        .toEqual([false, false]);

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(importButton().disabled).toBeFalse();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.map(d => d['amount']).sort())
        .withContext('146.4 rounds to whole yen before the split is written')
        .toEqual([146, 400]);
      const kept = landed.find(d => d['amount'] === 400)!;
      const part = landed.find(d => d['amount'] === 146)!;
      for (const [name, stored] of [['the original', kept], ['the part', part]] as const) {
        expect(typeof stored['receiptUrl']).withContext(`${name} carries the photo`).toBe('string');
        expect((stored['receiptUrls'] as string[]).length).withContext(name).toBe(1);
        expect(stored['receiptCount']).withContext(name).toBe(1);
      }
      expect(part['receiptUrl']).not.toBe(kept['receiptUrl']);
      expect(part['description']).toBe('セブン-イレブン');
      expect(part['currency']).toBe('JPY');
      expect(kept['note']).toBe('おにぎり, お茶');
      expect('note' in part)
        .withContext('a note about the whole receipt is not the part\'s')
        .toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a merged row keeps both receipts\' photos and is checked again before it is written',
    async () => {
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const seven = new File([new Uint8Array([1, 2, 3])], 'seven.jpg', { type: 'image/jpeg' });
      const lawson = new File([new Uint8Array([4, 5, 6])], 'lawson.jpg', { type: 'image/jpeg' });
      const scannedOn = new Date();
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: '2 images',
        fileSize: seven.size + lawson.size,
        confidence: 0.9,
        warnings: [],
        duplicates: [
          { transactionId: 'r1', isDuplicate: false, matchType: 'none', confidence: 0 },
          { transactionId: 'r2', isDuplicate: false, matchType: 'none', confidence: 0 }
        ],
        sourceFiles: [seven, lawson],
        transactions: [
          {
            id: 'r1',
            description: 'セブン-イレブン',
            amount: 547,
            currency: 'JPY',
            date: scannedOn,
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: {
              imageIndex: 0,
              imageId: 'image_0',
              confidenceScore: 0.9,
              receiptId: 1
            }
          },
          {
            id: 'r2',
            description: 'ローソン',
            amount: 548,
            currency: 'JPY',
            date: scannedOn,
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: {
              imageIndex: 1,
              imageId: 'image_1',
              confidenceScore: 0.9,
              receiptId: 2
            }
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      const importButton = () =>
        host.querySelector<HTMLButtonElement>('.confirm-step .import-button')!;

      expect(component.stepper.selectedIndex).toBe(2);
      expect(cards().length).toBe(2);
      expect(component.duplicateChecks().some(c => c.transactionId === 'r2'))
        .withContext('the row about to merge away holds a verdict to prune')
        .toBeTrue();

      const checkDuplicates = spyOn(TestBed.inject(DuplicateDetectionService), 'checkDuplicates')
        .and.callThrough();

      cards()[1].querySelector<HTMLButtonElement>('.merge-trigger')!.click();
      fixture.detectChanges();
      const items = Array.from(
        document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')
      );
      expect(items.length).withContext('the 547 row is the only other JPY row on offer').toBe(1);
      items[0].click();
      fixture.detectChanges();

      expect(cards().length).toBe(1);
      expect(component.extractedTransactions().map(t => t.id))
        .withContext('the source folded into the target the item named')
        .toEqual(['r1']);
      expect(cards()[0].querySelector('.amount-text')?.textContent).toContain('1095');
      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      const survivor = component.extractedTransactions()[0];
      expect(cards()[0].querySelector('.receipt-badge')).not.toBeNull();
      expect(survivor.imageMetadata?.mergedFromImages).toEqual([0, 1]);
      expect(card.receiptPhotos(survivor)).withContext('the badge names both photos').toBe('1–2');

      await until(fixture, () => component.rechecksInFlight() === 0);

      expect(checkDuplicates).toHaveBeenCalledTimes(1);
      expect(checkDuplicates.calls.argsFor(0)[0].map(t => t.id))
        .withContext('the survivor alone, never the row that merged away')
        .toEqual(['r1']);
      expect(component.duplicateChecks().some(c => c.transactionId === 'r2'))
        .withContext('no verdict is kept for a row that left the batch')
        .toBeFalse();

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(importButton().disabled).toBeFalse();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.length).withContext('one transaction, not two').toBe(1);
      const merged = landed[0];
      expect(merged['amount']).toBe(1095);
      expect((merged['receiptUrls'] as string[]).length)
        .withContext('both receipts\' photos, under the one id')
        .toBe(2);
      expect(merged['receiptCount']).toBe(2);
      expect(merged['description']).toBe('セブン-イレブン');

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'an edited row asks before it leaves, is never written once it has, and leaves no verdict behind',
    async () => {
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const secondId = 'r2';
      const seven = new File([new Uint8Array([1, 2, 3])], 'seven.jpg', { type: 'image/jpeg' });
      const lawson = new File([new Uint8Array([4, 5, 6])], 'lawson.jpg', { type: 'image/jpeg' });
      const scannedOn = new Date();
      const importResult: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: '2 images',
        fileSize: seven.size + lawson.size,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        sourceFiles: [seven, lawson],
        transactions: [
          {
            id: 'r1',
            description: 'セブン-イレブン',
            amount: 551,
            currency: 'JPY',
            date: scannedOn,
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: {
              imageIndex: 0,
              imageId: 'image_0',
              confidenceScore: 0.9,
              receiptId: 1
            }
          },
          {
            id: secondId,
            description: 'ローソン',
            amount: 552,
            currency: 'JPY',
            date: scannedOn,
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: {
              imageIndex: 1,
              imageId: 'image_1',
              confidenceScore: 0.9,
              receiptId: 2
            }
          }
        ]
      };

      history.replaceState({ importResult, fromCamera: true, multiImage: true }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const cards = () => Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      const continueButton = () =>
        host.querySelector<HTMLButtonElement>('.review-step .action-button')!;
      const importButton = () =>
        host.querySelector<HTMLButtonElement>('.confirm-step .import-button')!;

      expect(component.stepper.selectedIndex).toBe(2);
      expect(cards().length).toBe(2);

      cards()[1].querySelector<HTMLButtonElement>('.amount-section .inline-edit')!.click();
      fixture.detectChanges();
      const amount = cards()[1].querySelector<HTMLInputElement>('.amount-input')!;
      amount.value = '553';
      amount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      await until(fixture, () => component.rechecksInFlight() === 0);
      expect(component.duplicateChecks().some(c => c.transactionId === secondId))
        .withContext('the edit earned the row a genuine verdict to prune')
        .toBeTrue();

      const dialogButton = (label: string) =>
        Array.from(document.querySelectorAll<HTMLButtonElement>('app-confirm-dialog button'))
          .find(b => b.textContent?.trim() === label);

      cards()[1].querySelector<HTMLButtonElement>('.remove-trigger')!.click();
      await until(fixture, () => !!dialogButton('common.cancel'));
      expect(cards().length).withContext('nothing leaves while the question is open').toBe(2);
      dialogButton('common.cancel')!.click();
      await until(fixture, () => !document.querySelector('app-confirm-dialog'));
      expect(component.extractedTransactions().map(t => t.amount))
        .withContext('Cancel keeps the row and the edit on it')
        .toEqual([551, 553]);

      cards()[1].querySelector<HTMLButtonElement>('.remove-trigger')!.click();
      await until(fixture, () => !!dialogButton('common.remove'));
      dialogButton('common.remove')!.click();
      await until(fixture, () => cards().length === 1 && !document.querySelector('app-confirm-dialog'));

      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect(document.activeElement)
        .withContext('the removed row was last, so focus falls to the row before it')
        .toBe(cards()[0].querySelector('.remove-trigger'));
      expect(component.duplicateChecks().some(c => c.transactionId === secondId))
        .withContext('no verdict is kept for a row that left the batch')
        .toBeFalse();
      expect(continueButton().getAttribute('aria-disabled')).toBeNull();

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(importButton().disabled).toBeFalse();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.map(d => d['amount']))
        .withContext('the removed row was never written, at either its old figure or its edit')
        .toEqual([551]);
      expect((landed[0]['receiptUrls'] as string[]).length)
        .withContext('the removed row\'s own photo was never uploaded')
        .toBe(1);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'the confirm step\'s bar and line are the service\'s own, and they move once per row written',
    async () => {
      stubReceiptSeams();

      history.replaceState({}, '');

      const translation = TestBed.inject(TranslationService);
      const service = TestBed.inject(AIImportService);
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;

      component.onFilesSelected([
        new File(
          [JSON.stringify({
            transactions: [
              { description: 'Kerosene delivery', amount: -554, type: 'expense', date: { seconds: 1723593600 } },
              { description: 'Kettle refund', amount: 555, type: 'income', date: { seconds: 1723593600 } }
            ]
          })],
          'progress-backup.json',
          { type: 'application/json' }
        )
      ]);
      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 2);

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(3);

      const bar = () => host.querySelector('.importing-section mat-progress-bar');
      const line = () => host.querySelector('.importing-status');
      const readings: (string | boolean | null | undefined)[][] = [];

      const progressSpy = spyOn(service.processingProgress, 'set').and.callThrough();
      /**
       * The signal's own set, taken before the spy stands in for it: the fake
       * writes through it, or the template it feeds would render nothing.
       */
      const setRow = service.processingRow.set;
      /**
       * Reads the bar and the line a macrotask after each row is set: the row is
       * set before its Firestore write is awaited, so the reading lands while
       * that write is in flight, the only time either says anything. The rows
       * come from a backup, which uploads nothing between them, so the row loop
       * is the only thing that moves either figure.
       */
      const rowSpy = spyOn(service.processingRow, 'set').and.callFake(row => {
        setRow(row);
        if (row) {
          setTimeout(() => {
            fixture.detectChanges();
            readings.push([
              bar()?.getAttribute('aria-valuenow'),
              line()?.textContent?.trim(),
              component.stepper.steps.get(1)?.completed,
            ]);
          }, 0);
        }
      });

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.map(d => d['amount'] as number).sort((a, b) => a - b)).toEqual([554, 555]);

      expect(navigate).toHaveBeenCalledOnceWith(
        ['/transactions'],
        jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
      );

      expect(readings)
        .withContext('a step already passed does not un-complete while the rows are written')
        .toEqual([
          ['50', translation.t('import.importingRow', { done: 1, total: 2 }), true],
          ['100', translation.t('import.importingRow', { done: 2, total: 2 }), true]
        ]);
      expect(progressSpy.calls.allArgs())
        .withContext('reset once, then once per row — never per file or per batch')
        .toEqual([[0], [50], [100]]);
      expect(rowSpy.calls.mostRecent().args[0])
        .withContext('the row outlives no write')
        .toBeNull();

      expect(component.isImporting()).toBeFalse();
      fixture.detectChanges();
      expect(host.querySelector('.importing-section')).toBeNull();

      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a partial write\'s record names the failed row by its id, and the wizard re-offers exactly that row',
    async () => {
      stubReceiptSeams();

      history.replaceState({}, '');

      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const component = fixture.componentInstance;

      component.onFilesSelected([
        new File(
          [JSON.stringify({
            transactions: [
              { description: 'Firewood order', amount: -556, type: 'expense', date: { seconds: 1723593600 } },
              { description: 'Ash collection', amount: 557, type: 'income', date: { seconds: 1723593600 } },
              { description: 'Statement carry-over', amount: 0, type: 'expense', date: { seconds: 1723593600 } },
              { description: 'Chimney sweep', amount: -558, type: 'expense', date: { seconds: 1723593600 } }
            ]
          })],
          'partial-backup.json',
          { type: 'application/json' }
        )
      ]);
      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 4);

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(2);

      const rows = component.extractedTransactions();
      const second = rows[1];
      const zeroRow = rows[2];
      component.onTransactionsUpdated(
        rows.map(r => (r.id === second.id ? { ...r, selected: false } : r))
      );
      fixture.detectChanges();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.map(d => d['amount'] as number).sort((a, b) => a - b))
        .withContext('the deselected row and the unpriced one are both absent')
        .toEqual([556, 558]);

      expect(component.isImporting()).toBeFalse();
      expect(component.extractedTransactions().map(t => [t.id, t.selected]))
        .withContext('the refused row is back and ticked; the deselected one never left and is still unticked')
        .toEqual([[second.id, false], [zeroRow.id, true]]);
      expect(component.duplicateChecks())
        .withContext('the failed and saved rows\' checks left with them; the deselected row\'s own verdict stands')
        .toEqual([
          { transactionId: second.id, isDuplicate: false, matchType: 'none', confidence: 0 },
        ]);

      const imports = await getDocs(collection(firestore, `users/${uid}/imports`));
      const record = imports.docs
        .map(d => d.data())
        .find(d => d['fileName'] === 'partial-backup.json');
      expect(record?.['status']).toBe('partial');
      const errors = record?.['errors'] as ImportHistory['errors'];
      expect(errors?.length).toBe(1);
      expect(errors?.[0].transactionId).toBe(zeroRow.id);
      expect('row' in errors![0])
        .withContext('a failed row is named by its id; no position is recorded')
        .toBeFalse();
      expect(errors?.[0].message)
        .withContext('the service\'s own refusal, before any write: without that guard the rules would refuse the row and the message would be a denial')
        .toBe(INVALID_AMOUNT_ERROR);
      expect(record?.['totalsByCurrency'])
        .withContext('what landed, per currency')
        .toEqual([{ currency: 'USD', income: 0, expenses: 1114 }]);

      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'an import the rules refuse before its record opens says nothing was written',
    async () => {
      stubReceiptSeams();

      const importService = TestBed.inject(AIImportService);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const row: CategorizedImportTransaction = {
        id: 'not-started-1',
        description: 'Refused coffee',
        amount: 5,
        currency: 'USD',
        date: new Date(2026, 7, 14),
        type: 'expense',
        suggestedCategoryId: 'other_expense',
        categoryConfidence: 0.9,
        isDuplicate: false,
        selected: true
      };

      /**
       * The confirm, under a source importCreateValid does not list, so the
       * emulator itself turns the record away at the first write confirmImport
       * makes, before a single row is attempted.
       */
      const rejection = await importService
        .confirmImport([row], 'not-started.csv', 1, 'xml' as ImportSource, 'generic_csv')
        .then(() => undefined, (error: Error) => error);

      expect(rejection?.message).toBe(IMPORT_NOT_STARTED);
      expect(errorCode(rejection?.cause))
        .withContext('the emulator\'s refusal, which the two empty reads below lean on: they would hold too had the call never reached Firestore')
        .toBe('permission-denied');

      const imports = await getDocs(collection(firestore, `users/${uid}/imports`));
      expect(imports.docs.filter(d => d.data()['fileName'] === 'not-started.csv').length)
        .withContext('no history record opened for the refused import')
        .toBe(0);

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      expect(after.docs.filter(d => !before.has(d.id)).length)
        .withContext('no transaction was written behind the refusal')
        .toBe(0);
    },
    30000
  );

  it(
    'an import whose completion the rules refuse reads in the catalog, lands once, and leaves for its record',
    async () => {
      stubReceiptSeams();
      history.replaceState({}, '');

      const router = TestBed.inject(Router);
      const navigate = spyOn(router, 'navigate').and.resolveTo(true);
      const translation = TestBed.inject(TranslationService);
      const refusal = Object.assign(
        new Error('Missing or insufficient permissions.'),
        { code: 'permission-denied' }
      );
      spyOn(TestBed.inject(ImportHistoryService), 'completeImport').and.rejectWith(refusal);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      const importButton = () =>
        host.querySelector<HTMLButtonElement>('.confirm-step .import-button')!;
      const names = ['Refused kindling', 'Refused charcoal'];

      try {
        component.onFilesSelected([
          new File(
            [JSON.stringify({
              transactions: [
                { description: 'Refused kindling', amount: -561, type: 'expense', date: { seconds: 1709596800 } },
                { description: 'Refused charcoal', amount: -562, type: 'expense', date: { seconds: 1709596800 } }
              ]
            })],
            'refused-completion.json',
            { type: 'application/json' }
          )
        ]);
        await shareSourceRead(component);
        await component.processFiles();
        await until(fixture, () => component.extractedTransactions().length === 2);

        component.stepper.selectedIndex = 3;
        fixture.detectChanges();
        expect(component.selectedCount()).toBe(2);
        expect(importButton().disabled)
          .withContext('the reviewer can press Import before the refusal')
          .toBeFalse();

        importButton().click();
        expect(component.isImporting())
          .withContext('sealed in the press\'s own task, and lifted only once the confirm has run to its end, which the reads below wait for')
          .toBeTrue();
        await until(fixture, () => !component.isImporting());

        const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
        const landed = after.docs.filter(d => !before.has(d.id));
        expect(landed.map(d => d.data()['amount'] as number).sort((a, b) => a - b))
          .withContext('each row landed once')
          .toEqual([561, 562]);

        const imports = await getDocs(collection(firestore, `users/${uid}/imports`));
        const record = imports.docs.find(d => d.data()['fileName'] === 'refused-completion.json');
        expect(record?.data()['status']).toBe('failed');
        const errors = record?.data()['errors'] as ImportHistory['errors'];
        expect(errors?.length).toBe(1);
        expect(errors?.[0].code).toBe('permission-denied');

        const notice = (): string => document.querySelector('.snackbar-error')?.textContent ?? '';
        const wanted = translation.t('import.wholeFailedConnection');
        expect(wanted).withContext('an empty key would match any notice').not.toBe('');
        /**
         * The last notice read, kept once the snackbar has gone after its five
         * seconds, so a failure names what was on screen.
         */
        let seen = notice();
        const deadline = Date.now() + 5000;
        while (!seen.includes(wanted) && Date.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 50));
          fixture.detectChanges();
          seen = notice() || seen;
        }
        expect(seen).toContain(wanted);

        expect(navigate).toHaveBeenCalledOnceWith(
          ['/import/history'],
          jasmine.objectContaining({ replaceUrl: true })
        );
        expect(component.selectedCount()).toBe(0);
        expect(importButton().disabled).toBeTrue();
      } finally {
        TestBed.inject(MatSnackBar).dismiss();
        const [transactions, imports] = await Promise.all([
          getDocs(collection(firestore, `users/${uid}/transactions`)),
          getDocs(collection(firestore, `users/${uid}/imports`))
        ]);
        await Promise.all([
          ...transactions.docs
            .filter(d => !before.has(d.id) && names.includes(d.data()['description']))
            .map(d => deleteDoc(d.ref)),
          ...imports.docs
            .filter(d => d.data()['fileName'] === 'refused-completion.json')
            .map(d => deleteDoc(d.ref))
        ]);
        fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    },
    30000
  );

  it(
    'a scanned fraction is whole on the card and in the ledger',
    async () => {
      stubReceiptSeams({
        merchant: 'セブン-イレブン',
        amount: 559.4,
        type: 'expense',
        currency: 'JPY',
        date: new Date(2026, 7, 14),
        suggestedCategory: 'other_expense',
        confidence: 0.9,
        fieldConfidence: { amount: 0.9, date: 0.9 }
      });

      const importService = TestBed.inject(AIImportService);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromImage(
        new File([new Uint8Array([1])], 'fraction.jpg', { type: 'image/jpeg' })
      );
      expect(result.transactions.length).toBe(1);

      history.replaceState({ importResult: result, fromCamera: true, multiImage: false }, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      await new Promise(resolve => setTimeout(resolve, 100));
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      expect(component.stepper.selectedIndex).toBe(2);

      const card = host.querySelector<HTMLElement>('.transaction-card')!;
      expect(component.extractedTransactions()[0].amount).toBe(559);
      const amountText = card.querySelector('.amount-text')?.textContent ?? '';
      expect(amountText)
        .withContext('on the card; the row\'s 559 above is what tells it apart, since JPY formats an unrounded 559.4 as 559 too')
        .toContain('559');
      expect(card.querySelector('.split-trigger'))
        .withContext('the rounded figure clears the two-minor-unit floor')
        .not.toBeNull();

      card.querySelector<HTMLButtonElement>('.extra-chip.date-check .extra-accept')!.click();
      fixture.detectChanges();

      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(host.querySelector<HTMLButtonElement>('.confirm-step .import-button')!.disabled)
        .withContext('Import, released once the row answered its date: the receipt was printed on another day')
        .toBeFalse();

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id)).map(d => d.data());
      expect(landed.length).toBe(1);
      expect(landed[0]['amount']).toBe(559);
      expect(landed[0]['currency']).toBe('JPY');

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    "the processing step's line is the catalog's, not the service's sentence",
    async () => {
      stubReceiptSeams();

      history.replaceState({}, '');

      const translation = TestBed.inject(TranslationService);
      const service = TestBed.inject(AIImportService);

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;

      service.processingStep.set({ name: 'categorizing' });
      service.isProcessing.set(true);
      fixture.detectChanges();

      expect(host.querySelector('.processing-status')?.textContent?.trim())
        .toBe(translation.t('import.categorizingTransactions'));

      service.isProcessing.set(false);
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  const stashShares = async (
    ...rows: { id: string; name: string; type: string; blob: Blob }[]
  ): Promise<void> => {
    const db = await openDB(SHARE_STASH_DB);
    try {
      for (const row of rows) {
        await db.put(SHARE_STASH_STORE, {
          ...row,
          receivedAt: Date.now(),
          userId: uid
        } satisfies StashedShare);
      }
    } finally {
      db.close();
    }
  };

  const shareRows = (): string[] =>
    Array.from(
      document.querySelectorAll('app-file-dropzone .file-name'),
      row => row.textContent?.trim() ?? ''
    );

  /**
   * Steps until `rowCount` rows show and the share flags are off the URL. Both
   * are waited on: the sign-in effect's count runs before the wizard's consume,
   * sees the seeded rows and navigates to ?source=share again, which the
   * listening wizard strips and drains nothing from, so a wait on the URL alone
   * would end at the first strip.
   */
  const settleShare = async (harness: RouterTestingHarness, rowCount: number): Promise<void> => {
    const router = TestBed.inject(Router);
    const deadline = Date.now() + 10000;
    while (shareRows().length < rowCount || router.url !== '/import/file') {
      if (Date.now() > deadline) {
        throw new Error(
          `the share never settled: ${router.url}, rows ${JSON.stringify(shareRows())}`
        );
      }
      await new Promise(resolve => setTimeout(resolve, 50));
      harness.detectChanges();
    }
  };

  /**
   * Waits for the drain the second arrival asks for to end. The wizard keeps
   * Process disabled while any drain reads the share source, and this one
   * reads a stash the first has emptied for as long as the machine takes, so
   * a button read at the first row may be read under it.
   */
  const secondDrainRead = async (
    harness: RouterTestingHarness,
    wizard: ImportWizardComponent,
    consumeAll: jasmine.Spy
  ): Promise<void> => {
    const deadline = Date.now() + 10000;
    while (consumeAll.calls.count() < 2 || wizard.shareDraining()) {
      if (Date.now() > deadline) {
        throw new Error(
          `the second drain never ended: ${consumeAll.calls.count()} asked, draining ${wizard.shareDraining()}`
        );
      }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    harness.detectChanges();
  };

  const openOnShares = async () => {
    stubReceiptSeams();
    history.replaceState({}, '');

    TestBed.inject(Router).resetConfig([{ path: 'import/file', component: ImportWizardComponent }]);
    const stash = TestBed.inject(ShareStashStore);
    await stash.clearAll();
    await stashShares(
      {
        id: 'share-smoke-1',
        name: 'shared-receipt.png',
        type: 'image/png',
        blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
      },
      { id: 'share-smoke-2', name: 'empty.pdf', type: 'application/pdf', blob: new Blob([]) },
      {
        id: 'share-smoke-3',
        name: 'backup.json',
        type: 'application/json',
        blob: new Blob(['{}'], { type: 'application/json' })
      }
    );

    const consumeAll = spyOn(TestBed.inject(ShareIntakeService), 'consumeAll').and.callThrough();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/import/file?source=share');
    const wizard: ImportWizardComponent = harness.routeDebugElement?.componentInstance;
    expect(wizard).toEqual(jasmine.any(ImportWizardComponent));

    await settleShare(harness, 1);
    return { stash, consumeAll, harness, wizard };
  };

  it(
    'puts a stashed share on the dropzone and in the selection, and names the ones the gate refused',
    async () => {
      const { stash, consumeAll, harness, wizard } = await openOnShares();
      await secondDrainRead(harness, wizard, consumeAll);
      const translation = TestBed.inject(TranslationService);
      const host = harness.fixture.nativeElement as HTMLElement;

      expect(shareRows()).toEqual(['shared-receipt.png']);
      expect(wizard.selectedFiles().length).withContext('the selection').toBe(1);
      expect(wizard.selectedFiles()[0]).toBe(wizard.dropzone()!.selectedFiles()[0]);
      expect(host.querySelector('app-file-dropzone .error-message')?.textContent?.trim()).toBe(
        translation.t('import.fileEmpty', { name: 'empty.pdf' }) +
          translation.t('common.sentenceSeparator') +
          translation.t('import.shareBackup', { name: 'backup.json' })
      );
      const first = await consumeAll.calls.first().returnValue;
      expect({
        accepted: first.accepted.map(f => f.name),
        refused: first.refused.map(r => [r.file.name, r.reason])
      }).toEqual({
        accepted: ['shared-receipt.png'],
        refused: [['empty.pdf', 'empty'], ['backup.json', 'backup']]
      });
      expect(
        host.querySelector<HTMLButtonElement>('.upload-step .step-actions .action-button')!.disabled
      )
        .withContext('Process takes the shared photo')
        .toBeFalse();
      expect(TestBed.inject(Router).url).toBe('/import/file');
      expect(await stash.count()).toBe(0);
      expect(consumeAll.calls.count()).toBe(2);
      expect(await consumeAll.calls.mostRecent().returnValue).toEqual({
        accepted: [],
        refused: [],
        expired: 0
      });

      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'drains a second share into the wizard already open, beside the first',
    async () => {
      const { harness, wizard } = await openOnShares();

      await stashShares({
        id: 'share-smoke-4',
        name: 'second.png',
        type: 'image/png',
        blob: new Blob([new Uint8Array([4, 5, 6])], { type: 'image/png' })
      });
      await harness.navigateByUrl('/import/file?source=share');
      await settleShare(harness, 2);

      expect(shareRows()).toEqual(['shared-receipt.png', 'second.png']);
      expect(wizard.selectedFiles().map(f => f.name)).toEqual(['shared-receipt.png', 'second.png']);
      expect(harness.routeDebugElement?.componentInstance).toBe(wizard);

      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    "says once that shared files were lost when the sign-in navigation replaces the arrival that says so, held at its guard until the stash's count has answered, and still lists the earlier share",
    async () => {
      stubReceiptSeams();
      history.replaceState({}, '');
      const en = catalogTranslator('en', { strict: true });
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));

      const router = TestBed.inject(Router);
      const steps: string[] = [];
      let reachGuard: () => void = () => undefined;
      const guardReached = new Promise<void>(resolve => (reachGuard = resolve));
      let issue: () => void = () => undefined;
      const signInNavigationIssued = new Promise<void>(resolve => (issue = resolve));
      /**
       * The route's guard, standing where the app's sign-in guard stands. It
       * holds whatever reaches it until the sign-in navigation has been
       * issued, as a cold load holds the worker's redirect while the session
       * is still read, and gives up after ten seconds so that a navigation
       * never issued fails on the steps below and not on the case's timeout.
       */
      const heldUntilTheSignInNavigation = async (): Promise<boolean> => {
        steps.push(`at the guard: ${router.currentNavigation()?.extractedUrl.toString()}`);
        reachGuard();
        let patience: ReturnType<typeof setTimeout> | undefined;
        const gaveUp = await Promise.race([
          signInNavigationIssued.then(() => false),
          new Promise<boolean>(resolve => (patience = setTimeout(() => resolve(true), 10000)))
        ]);
        clearTimeout(patience);
        if (gaveUp) steps.push('the guard gave up waiting');
        return true;
      };
      router.resetConfig([
        { path: 'import/file', component: ImportWizardComponent, canActivate: [heldUntilTheSignInNavigation] }
      ]);

      const stash = TestBed.inject(ShareStashStore);
      await stash.clearAll();
      await stashShares({
        id: 'share-smoke-earlier',
        name: 'earlier-share.png',
        type: 'image/png',
        blob: new Blob([new Uint8Array([7, 8, 9])], { type: 'image/png' })
      });
      /**
       * The stash's own count, read once the arrival stands at the guard and
       * not before: the order of a cold load, made certain here so that the
       * case never turns on which of the two came first.
       */
      const count = stash.count.bind(stash);
      spyOn(stash, 'count').and.callFake(async () => {
        await guardReached;
        const waiting = await count();
        steps.push(`the stash's count answers ${waiting}`);
        return waiting;
      });
      const navigate = router.navigate.bind(router);
      spyOn(router, 'navigate').and.callFake((commands, extras) => {
        const navigated = navigate(commands, extras);
        if (commands[0] === '/import/file') {
          steps.push(`the sign-in navigation: ${JSON.stringify(extras?.queryParams)}`);
          issue();
        }
        return navigated;
      });
      const lost = spyOn(TestBed.inject(NotificationService), 'error').and.callThrough();
      const consumeAll = spyOn(TestBed.inject(ShareIntakeService), 'consumeAll').and.callThrough();

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/import/file?source=share&error=1');
      const wizard: ImportWizardComponent = harness.routeDebugElement?.componentInstance;
      expect(wizard).toEqual(jasmine.any(ImportWizardComponent));
      await settleShare(harness, 1);
      await new Promise(resolve => setTimeout(resolve, 300));
      harness.detectChanges();

      expect(steps)
        .withContext("the arrival held, the count answered under it, the navigation that replaces it carrying its flag, and that navigation let through")
        .toEqual([
          'at the guard: /import/file?source=share&error=1',
          "the stash's count answers 1",
          'the sign-in navigation: {"source":"share","error":"1"}',
          'at the guard: /import/file?source=share&error=1'
        ]);
      expect(lost).withContext('the lost notice, said once').toHaveBeenCalledOnceWith(en('import.shareLost'));
      const notices = document.querySelectorAll('.snackbar-error');
      expect(notices.length).withContext('one error notice on screen').toBe(1);
      expect(notices[0]?.textContent ?? '').toContain(en('import.shareLost'));
      expect(shareRows()).withContext('the share stashed before the lost one').toEqual(['earlier-share.png']);
      expect(wizard.selectedFiles().map(file => file.name)).toEqual(['earlier-share.png']);
      expect(consumeAll.calls.count()).withContext('one arrival landed, so one drain').toBe(1);
      expect(router.url).withContext('both flags stripped').toBe('/import/file');
      expect(await stash.count()).toBe(0);

      TestBed.inject(MatSnackBar).dismiss();
      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
      document.querySelector('.cdk-overlay-container')?.remove();
    },
    30000
  );

  for (const { ending, page, end } of [
    { ending: 'confirmed', page: '/transactions', end: (wizard: ImportWizardComponent) => wizard.confirmImport() },
    {
      ending: 'refused',
      page: '/import/history',
      end: (wizard: ImportWizardComponent) => {
        spyOn(wizard['importService'], 'confirmImport').and.rejectWith(new Error('refused'));
        return wizard.confirmImport();
      }
    },
    { ending: 'left', page: '/transactions', end: async (wizard: ImportWizardComponent) => wizard.goBack() }
  ]) {
    it(
      `says a share stashed during a held review waits, and lands it in the upload area once the review is ${ending}`,
      async () => {
        stubReceiptSeams();
        const router = TestBed.inject(Router);
        router.resetConfig([
          { path: 'import/file', component: ImportWizardComponent },
          { path: 'import/history', component: TransactionsStandIn },
          { path: 'transactions', component: TransactionsStandIn }
        ]);
        const visited: string[] = [];
        router.events.subscribe(event => {
          if (event instanceof NavigationEnd) visited.push(event.urlAfterRedirects.split('?')[0]);
        });
        const translation = TestBed.inject(TranslationService);
        const stash = TestBed.inject(ShareStashStore);
        await stash.clearAll();
        const review: ImportResult = {
          source: 'image',
          fileType: 'receipt_image',
          fileName: 'held-scan.png',
          fileSize: 3,
          confidence: 0.9,
          warnings: [],
          duplicates: [],
          sourceFiles: [new File([new Uint8Array([1, 2, 3])], 'held-scan.png', { type: 'image/png' })],
          transactions: [
            {
              id: 'import_1',
              description: `Held Review ${ending}`,
              amount: 12.5,
              currency: 'USD',
              date: new Date(),
              type: 'expense',
              suggestedCategoryId: 'other_expense',
              categoryConfidence: 0.9,
              isDuplicate: false,
              selected: true,
              imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 0 }
            }
          ],
          multiImageMetadata: { totalImages: 1 }
        };
        history.replaceState({ importResult: review, fromCamera: true, door: 'camera', multiImage: false }, '');

        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl('/import/file');
        const held: ImportWizardComponent = harness.routeDebugElement?.componentInstance;
        expect(held).toEqual(jasmine.any(ImportWizardComponent));
        /**
         * The router's location is a stand-in here that never writes the
         * browser's history, so the review's entry is left by hand, as the
         * app's navigation leaves it.
         */
        const leaveTheEntryBehind = (): void => history.replaceState({}, '');
        const settle = async (what: string, settled: () => boolean): Promise<void> => {
          const deadline = Date.now() + 10000;
          while (!settled()) {
            if (Date.now() > deadline) throw new Error(`never settled: ${what}`);
            await new Promise(resolve => setTimeout(resolve, 50));
            harness.detectChanges();
          }
        };
        await settle('the review on its step', () => held.extractedTransactions().length === 1);

        await stashShares({
          id: `share-smoke-waits-${ending}`,
          name: 'waited.png',
          type: 'image/png',
          blob: new Blob([new Uint8Array([4, 5, 6])], { type: 'image/png' })
        });
        await harness.navigateByUrl('/import/file?source=share');
        await settle('the notice', () => document.querySelector('.snackbar-info') !== null);

        expect(document.querySelector('.snackbar-info')?.textContent ?? '').toContain(translation.t('import.shareWaiting', { count: 1 }));
        expect(held.extractedTransactions().length).withContext('the review, untouched').toBe(1);
        expect(await stash.count()).withContext('the share, still in the stash').toBe(1);

        visited.length = 0;
        leaveTheEntryBehind();
        await end(held);
        await settle('the wizard that opens on the share', () =>
          harness.routeDebugElement?.componentInstance instanceof ImportWizardComponent
          && harness.routeDebugElement.componentInstance !== held);
        await settleShare(harness, 1);

        const fresh: ImportWizardComponent = harness.routeDebugElement?.componentInstance;
        expect(visited.slice(0, 2)).withContext('the pages, in order').toEqual([page, '/import/file']);
        expect(shareRows()).toEqual(['waited.png']);
        expect(fresh.selectedFiles().map(file => file.name)).toEqual(['waited.png']);
        expect(fresh.extractedTransactions()).toEqual([]);
        expect(fresh.stepper.selectedIndex).withContext('the upload step').toBe(0);
        expect(await stash.count()).toBe(0);

        TestBed.inject(MatSnackBar).dismiss();
        history.replaceState({}, '');
        harness.fixture.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
        document.querySelector('.cdk-overlay-container')?.remove();
      },
      30000
    );
  }

  it(
    "a second camera hand-off to the wizard already open ends with both receipts' rows on the review and one notice",
    async () => {
      stubReceiptSeams();
      history.replaceState({}, '');

      const scanOf = (description: string, amount: number, photoName: string): ImportResult => ({
        source: 'image',
        fileType: 'receipt_image',
        fileName: photoName,
        fileSize: 3,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        sourceFiles: [new File([new Uint8Array([1, 2, 3])], photoName, { type: 'image/png' })],
        transactions: [
          {
            id: 'import_1',
            description,
            amount,
            currency: 'USD',
            date: new Date(),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 0 }
          }
        ],
        multiImageMetadata: { totalImages: 1 }
      });
      const handOff = (importResult: ImportResult) =>
        router.navigate(['/import/file'], {
          onSameUrlNavigation: 'reload',
          state: { importResult, fromCamera: true, door: 'camera', multiImage: false }
        });

      const router = TestBed.inject(Router);
      router.resetConfig([{ path: 'import/file', component: ImportWizardComponent }]);
      const translation = TestBed.inject(TranslationService);
      const harness = await RouterTestingHarness.create();
      const host = harness.fixture.nativeElement as HTMLElement;
      const held = (): number =>
        (harness.routeDebugElement?.componentInstance as ImportWizardComponent | undefined)
          ?.extractedTransactions().length ?? 0;
      const settle = async (rows: number): Promise<void> => {
        const deadline = Date.now() + 10000;
        while (held() !== rows) {
          if (Date.now() > deadline) {
            throw new Error(`the review never held ${rows} rows: it holds ${held()}`);
          }
          await new Promise(resolve => setTimeout(resolve, 50));
          harness.detectChanges();
        }
        harness.detectChanges();
      };

      history.replaceState(
        {
          importResult: scanOf('Harbour Supplies', 12.5, 'first-scan.png'),
          fromCamera: true,
          door: 'camera',
          multiImage: false
        },
        ''
      );
      await harness.navigateByUrl('/import/file');
      const wizard: ImportWizardComponent = harness.routeDebugElement?.componentInstance;
      expect(wizard).toEqual(jasmine.any(ImportWizardComponent));
      await settle(1);
      expect(wizard.stepper.selectedIndex).toBe(2);

      expect(await handOff(scanOf('Sakura Mart', 8.25, 'second-scan.png')))
        .withContext('the navigation to the page already shown runs')
        .toBeTrue();
      await settle(2);

      expect(harness.routeDebugElement?.componentInstance).withContext('the same wizard').toBe(wizard);
      expect(wizard.stepper.selectedIndex).toBe(2);
      const text = host.textContent ?? '';
      expect(text).toContain('Harbour Supplies');
      expect(text).toContain('Sakura Mart');
      const rows = wizard.extractedTransactions();
      expect(new Set(rows.map(row => row.id)).size).withContext('two rows, two ids').toBe(2);
      expect(rows.map(row => row.selected)).toEqual([true, true]);
      expect(rows.map(row => row.imageMetadata?.imageIndex)).toEqual([0, 1]);

      const notices = document.querySelectorAll('.snackbar-info');
      expect(notices.length).withContext('one notice for one joined scan').toBe(1);
      expect(notices[0]?.textContent ?? '').toContain(translation.t('import.scanJoined', { count: 1 }));
      const restored = (history.state as { importResult?: ImportResult }).importResult;
      expect(restored?.transactions.map(row => row.description))
        .withContext('a reload restores both scans')
        .toEqual(['Harbour Supplies', 'Sakura Mart']);
      expect(restored?.sourceFiles?.map(file => file.name)).toEqual(['first-scan.png', 'second-scan.png']);

      TestBed.inject(MatSnackBar).dismiss();
      history.replaceState({}, '');
      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
      document.querySelector('.cdk-overlay-container')?.remove();
    },
    30000
  );

  it(
    "a CSV the wizard reads itself after a camera hand-off confirms under the CSV's name and size, with the hand-off's row left out of the ledger and the record",
    async () => {
      stubReceiptSeams();
      (TestBed.inject(CloudLLMProviderService) as jasmine.SpyObj<CloudLLMProviderService>)
        .hasAnyCloudProvider.and.returnValue(false);

      const handedOver: ImportResult = {
        source: 'image',
        fileType: 'receipt_image',
        fileName: 'handed-scan.png',
        fileSize: 3,
        confidence: 0.9,
        warnings: [],
        duplicates: [],
        sourceFiles: [new File([new Uint8Array([1, 2, 3])], 'handed-scan.png', { type: 'image/png' })],
        transactions: [
          {
            id: 'import_1',
            description: 'Smoke handed-over receipt',
            amount: 12.5,
            currency: 'USD',
            date: new Date(),
            type: 'expense',
            suggestedCategoryId: 'other_expense',
            categoryConfidence: 0.9,
            isDuplicate: false,
            selected: true,
            imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 0 }
          }
        ],
        multiImageMetadata: { totalImages: 1 }
      };
      const csv = new File(
        [
          'Date,Description,Amount,Type\n' +
            '2026-10-30,Smoke after hand-off row one,4321,expense\n' +
            '2026-10-31,Smoke after hand-off row two,8765,expense\n'
        ],
        'smoke-after-hand-off.csv',
        { type: 'text/csv' }
      );

      const router = TestBed.inject(Router);
      router.resetConfig([{ path: 'import/file', component: ImportWizardComponent }]);
      const harness = await RouterTestingHarness.create();
      const held = (): string[] =>
        ((harness.routeDebugElement?.componentInstance as ImportWizardComponent | undefined)
          ?.extractedTransactions() ?? []).map(row => row.description);
      const settle = async (label: string, predicate: () => boolean): Promise<void> => {
        const deadline = Date.now() + 10000;
        while (!predicate()) {
          if (Date.now() > deadline) {
            throw new Error(`the wizard never reached: ${label}; it holds ${JSON.stringify(held())}`);
          }
          await new Promise(resolve => setTimeout(resolve, 50));
          harness.detectChanges();
        }
        harness.detectChanges();
      };
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      history.replaceState(
        { importResult: handedOver, fromCamera: true, door: 'camera', multiImage: false },
        ''
      );
      await harness.navigateByUrl('/import/file');
      const wizard: ImportWizardComponent = harness.routeDebugElement?.componentInstance;
      expect(wizard).toEqual(jasmine.any(ImportWizardComponent));
      await settle("the hand-off's review", () => held().length === 1);
      expect(held()).withContext('the review the hand-off opened on').toEqual(['Smoke handed-over receipt']);
      expect(wizard.stepper.selectedIndex).toBe(2);
      spyOn(router, 'navigate').and.resolveTo(true);

      wizard.onFilesSelected([csv]);
      await shareSourceRead(wizard);
      await wizard.processFiles();
      await settle("the CSV's two rows alone", () => held().length === 2);
      expect(held().sort())
        .withContext("the rows the wizard holds after its own run, the hand-off's gone")
        .toEqual(['Smoke after hand-off row one', 'Smoke after hand-off row two']);
      wizard.stepper.selectedIndex = 2;
      await settle('the categories', () => TestBed.inject(CategoryService).categories().length > 0);

      await wizard.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.map(d => d.data()['description'] as string).sort())
        .withContext('what reached the ledger')
        .toEqual(['Smoke after hand-off row one', 'Smoke after hand-off row two']);
      const record = await recordOf(landed.map(d => d.id));
      expect(record).withContext('the import record of the rows that landed').toBeDefined();
      expect(record?.fileName).withContext("the record's name, the CSV's and not the hand-off's").toBe('smoke-after-hand-off.csv');
      expect(record?.fileSize).withContext("the record's size, the CSV's and not the hand-off's 3 bytes").toBe(csv.size);
      expect(record?.successCount).toBe(2);
      const records = await getDocs(collection(firestore, `users/${uid}/imports`));
      expect(records.docs.filter(d => d.data()['fileName'] === 'handed-scan.png').length)
        .withContext("records under the hand-off's name")
        .toBe(0);

      TestBed.inject(MatSnackBar).dismiss();
      history.replaceState({}, '');
      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
      document.querySelector('.cdk-overlay-container')?.remove();
    },
    30000
  );

  it(
    "an import a shut client never starts, after a scan joined the rows of a CSV, gives the entry back the scan alone, and a wizard built on that entry offers no CSV row",
    async () => {
      const lone = initializeApp(
        {
          apiKey: 'fake-api-key',
          projectId: 'demo-home-account',
          storageBucket: 'demo-home-account.appspot.com'
        },
        `wizard-shut-${Date.now()}`
      );
      try {
        const loneAuth = getAuth(lone);
        connectAuthEmulator(loneAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
        const loneFirestore = getFirestore(lone);
        connectFirestoreEmulator(loneFirestore, '127.0.0.1', 8080);
        const loneStorage = getStorage(lone);
        connectStorageEmulator(loneStorage, '127.0.0.1', 9199);
        const loneUid = (await signInAnonymously(loneAuth)).user.uid;
        mockAuth.setMockUser(createMockUser(loneUid));
        TestBed.overrideProvider(Firestore, { useValue: loneFirestore });
        TestBed.overrideProvider(Auth, { useValue: loneAuth });
        TestBed.overrideProvider(Storage, { useValue: loneStorage });

        stubReceiptSeams();
        (TestBed.inject(CloudLLMProviderService) as jasmine.SpyObj<CloudLLMProviderService>)
          .hasAnyCloudProvider.and.returnValue(false);
        history.replaceState({}, '');

        const scan: ImportResult = {
          source: 'image',
          fileType: 'receipt_image',
          fileName: 'joined-scan.png',
          fileSize: 3,
          confidence: 0.9,
          warnings: [],
          duplicates: [],
          sourceFiles: [new File([new Uint8Array([1, 2, 3])], 'joined-scan.png', { type: 'image/png' })],
          transactions: [
            {
              id: 'import_1',
              description: 'Smoke joined receipt',
              amount: 12.5,
              currency: 'USD',
              date: new Date(),
              type: 'expense',
              suggestedCategoryId: 'other_expense',
              categoryConfidence: 0.9,
              isDuplicate: false,
              selected: true,
              imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 0 }
            }
          ],
          multiImageMetadata: { totalImages: 1 }
        };
        const csv = new File(
          [
            'Date,Description,Amount,Type\n' +
              '2026-10-30,Smoke never started row one,4322,expense\n' +
              '2026-10-31,Smoke never started row two,8766,expense\n'
          ],
          'smoke-never-started.csv',
          { type: 'text/csv' }
        );

        const router = TestBed.inject(Router);
        router.resetConfig([{ path: 'import/file', component: ImportWizardComponent }]);
        const harness = await RouterTestingHarness.create();
        const held = (): string[] =>
          ((harness.routeDebugElement?.componentInstance as ImportWizardComponent | undefined)
            ?.extractedTransactions() ?? []).map(row => row.description);
        const settle = async (label: string, predicate: () => boolean): Promise<void> => {
          const deadline = Date.now() + 10000;
          while (!predicate()) {
            if (Date.now() > deadline) {
              throw new Error(`the wizard never reached: ${label}; it holds ${JSON.stringify(held())}`);
            }
            await new Promise(resolve => setTimeout(resolve, 50));
            harness.detectChanges();
          }
          harness.detectChanges();
        };
        const entry = (): { importResult?: ImportResult; door?: string; multiImage?: boolean } =>
          history.state as { importResult?: ImportResult; door?: string; multiImage?: boolean };

        await harness.navigateByUrl('/import/file');
        const wizard: ImportWizardComponent = harness.routeDebugElement?.componentInstance;
        expect(wizard).toEqual(jasmine.any(ImportWizardComponent));
        wizard.onFilesSelected([csv]);
        await shareSourceRead(wizard);
        await wizard.processFiles();
        await settle("the CSV's two rows", () => held().length === 2);
        wizard.stepper.selectedIndex = 2;
        harness.detectChanges();

        expect(
          await router.navigate(['/import/file'], {
            onSameUrlNavigation: 'reload',
            state: { importResult: scan, fromCamera: true, door: 'form', multiImage: false }
          })
        )
          .withContext('the navigation to the page already shown runs')
          .toBeTrue();
        await settle('the scan beside the CSV', () => held().length === 3);

        const confirm = spyOn(TestBed.inject(AIImportService), 'confirmImport').and.callThrough();
        await terminate(loneFirestore);
        await wizard.confirmImport();
        harness.detectChanges();

        const rejection = await (confirm.calls.mostRecent().returnValue as Promise<unknown>)
          .then(() => undefined, (error: Error) => error);
        expect(rejection?.message)
          .withContext("the real service's answer from a client that takes no call")
          .toBe(IMPORT_NOT_STARTED);
        expect(wizard.isImporting()).toBeFalse();
        expect(held().sort())
          .withContext('the review is whole, for a second try')
          .toEqual(['Smoke joined receipt', 'Smoke never started row one', 'Smoke never started row two']);
        expect(entry().importResult?.transactions.map(row => row.description))
          .withContext('what a reload may offer: the scan, and no row of the CSV')
          .toEqual(['Smoke joined receipt']);
        expect(entry().importResult?.fileName).toBe('joined-scan.png');
        expect(entry().importResult?.sourceFiles?.map(file => file.name)).toEqual(['joined-scan.png']);
        expect([entry().door, entry().multiImage]).toEqual(['form', false]);

        TestBed.inject(MatSnackBar).dismiss();
        harness.fixture.destroy();
        const reloaded = TestBed.createComponent(ImportWizardComponent);
        reloaded.detectChanges();
        await until(reloaded, () => reloaded.componentInstance.extractedTransactions().length > 0);
        expect(reloaded.componentInstance.extractedTransactions().map(row => row.description))
          .withContext('a wizard built on that entry')
          .toEqual(['Smoke joined receipt']);

        TestBed.inject(MatSnackBar).dismiss();
        history.replaceState({}, '');
        reloaded.destroy();
        await new Promise(resolve => setTimeout(resolve, 300));
        document.querySelector('.cdk-overlay-container')?.remove();
      } finally {
        history.replaceState({}, '');
        await deleteApp(lone).catch(() => undefined);
      }
    },
    30000
  );

  it(
    "says a lost share and takes the worker's flags off the URL",
    async () => {
      stubReceiptSeams();
      history.replaceState({}, '');

      const router = TestBed.inject(Router);
      router.resetConfig([{ path: 'import/file', component: ImportWizardComponent }]);
      const translation = TestBed.inject(TranslationService);
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/import/file?source=share&error=1');
      const wizard = harness.routeDebugElement?.componentInstance;
      expect(wizard).toEqual(jasmine.any(ImportWizardComponent));

      const notice = (): string =>
        document.querySelector('.snackbar-error')?.textContent ?? '';
      const deadline = Date.now() + 10000;
      while (router.url !== '/import/file' || !notice()) {
        if (Date.now() > deadline) {
          throw new Error(`the share never settled: ${router.url}, notice "${notice()}"`);
        }
        await new Promise(resolve => setTimeout(resolve, 50));
        harness.detectChanges();
      }

      expect(notice()).toContain(translation.t('import.shareLost'));
      expect(document.querySelectorAll('.snackbar-error').length)
        .withContext('one notice for one lost share')
        .toBe(1);
      expect(router.url).toBe('/import/file');
      expect(harness.routeDebugElement?.componentInstance).toBe(wizard);

      TestBed.inject(MatSnackBar).dismiss();
      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
      document.querySelector('.cdk-overlay-container')?.remove();
    },
    30000
  );

  const dropOnTheZone = (host: HTMLElement, files: readonly File[]): void => {
    const zone = host.querySelector('app-file-dropzone .dropzone');
    expect(zone).withContext('the upload area').not.toBeNull();
    const data = new DataTransfer();
    files.forEach(file => data.items.add(file));
    zone!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  };

  it(
    'a CSV dropped on the empty upload area imports into the ledger',
    async () => {
      stubReceiptSeams();
      (TestBed.inject(CloudLLMProviderService) as jasmine.SpyObj<CloudLLMProviderService>)
        .hasAnyCloudProvider.and.returnValue(false);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      history.replaceState({}, '');
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;
      expect(host.querySelector('app-file-dropzone .dropzone-content'))
        .withContext('the upload area is empty')
        .not.toBeNull();

      const csv = new File(
        [
          'Date,Description,Amount,Type\n' +
            '2026-10-30,Smoke dropped row one,1234,expense\n' +
            '2026-10-31,Smoke dropped row two,5678,expense\n'
        ],
        'smoke-dropped.csv',
        { type: 'text/csv' }
      );
      dropOnTheZone(host, [csv]);
      fixture.detectChanges();
      expect(component.selectedFiles().map(f => f.name))
        .withContext('the dropped file, selected')
        .toEqual(['smoke-dropped.csv']);

      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 2);

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      await until(
        fixture,
        () => TestBed.inject(CategoryService).categories().length > 0 &&
          host.querySelectorAll('.transaction-card').length === 2
      );
      expect(component.stepper.selectedIndex).toBe(2);

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs
        .filter(d => !before.has(d.id))
        .map(d => [d.data()['description'], d.data()['amount'], d.data()['type']])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      expect(landed).toEqual([
        ['Smoke dropped row one', 1234, 'expense'],
        ['Smoke dropped row two', 5678, 'expense']
      ]);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a mixed pick confirms its photos in the order their badges show',
    async () => {
      /** The day both receipts are dated, so neither asks about its date before Import. */
      const today = dayKey(new Date());
      stubReceiptSeams(undefined, [
        {
          date: today,
          dateConfidence: 0.95,
          description: 'Smoke badge photo one',
          amount: 410,
          type: 'expense',
          currency: 'JPY',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1,
          receiptTotal: 410
        },
        {
          date: today,
          dateConfidence: 0.95,
          description: 'Smoke badge photo two',
          amount: 520,
          type: 'expense',
          currency: 'JPY',
          imageIndex: 1,
          confidence: 0.9,
          receiptId: 2,
          receiptTotal: 520
        }
      ]);
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const read = spyOn(TestBed.inject(AIImportService), 'importFromMultipleImages').and.callThrough();
      const translation = TestBed.inject(TranslationService);

      history.replaceState({}, '');
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;

      const a = new File([new Uint8Array([0xff, 0xd8, 0x61, 0xd9])], 'smoke-badge-a.jpg', { type: 'image/jpeg' });
      const csv = new File(
        ['Date,Description,Amount,Type\n2026-10-30,Smoke mixed pick row,3456,expense\n'],
        'smoke-mixed.csv',
        { type: 'text/csv' }
      );
      const b = new File([new Uint8Array([0xff, 0xd8, 0x62, 0xd9])], 'smoke-badge-b.jpg', { type: 'image/jpeg' });
      dropOnTheZone(host, [a, csv, b]);
      fixture.detectChanges();

      const names = (): string[] =>
        Array.from(host.querySelectorAll('app-file-dropzone .file-name'), n => n.textContent?.trim() ?? '');
      const badges = (): string[] =>
        Array.from(host.querySelectorAll('app-file-dropzone .image-number'), n => n.textContent?.trim() ?? '');
      expect(names())
        .withContext('the rows as dropped, the photos listed above the CSV picked between them')
        .toEqual([a.name, b.name, csv.name]);
      expect(badges()).withContext('the photos numbered among photos, in the order they are listed').toEqual(['1', '2']);

      const rowOf = (name: string): HTMLElement | undefined =>
        Array.from(host.querySelectorAll<HTMLElement>('app-file-dropzone .file-item'))
          .find(item => item.querySelector('.file-name')?.textContent?.trim() === name);
      const menu = rowOf(b.name)?.querySelector<HTMLButtonElement>('.move-menu-btn') ?? null;
      expect(menu).withContext("photo 2's menu button").not.toBeNull();
      expect(menu!.getAttribute('aria-label'))
        .toBe(translation.t('import.movePhotoMenuLabel', { position: 2, name: b.name }));
      menu!.click();
      fixture.detectChanges();
      const up = document.getElementById(menu!.getAttribute('aria-controls') ?? '')
        ?.querySelector<HTMLButtonElement>('button[mat-menu-item]') ?? null;
      expect(up).withContext("photo 2's Move up").not.toBeNull();
      expect(up!.disabled).withContext("photo 2's Move up is live").toBeFalse();
      up!.click();
      fixture.detectChanges();

      expect(names()).withContext('photo 2 moved up, the CSV kept below the photos').toEqual([b.name, a.name, csv.name]);
      expect(badges()).toEqual(['1', '2']);
      expect(component.selectedFiles().map(f => f.name)).toEqual([b.name, a.name, csv.name]);

      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 3);

      expect(read).toHaveBeenCalledTimes(1);
      expect(read.calls.mostRecent().args[0].map(f => f.name))
        .withContext('the photos read, in badge order')
        .toEqual([b.name, a.name]);

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      await until(
        fixture,
        () => TestBed.inject(CategoryService).categories().length > 0 &&
          host.querySelectorAll('.transaction-card').length === 3
      );
      expect(component.unansweredDates()).toBe(0);

      await component.confirmImport();

      const after = await getDocs(collection(firestore, `users/${uid}/transactions`));
      const landed = after.docs.filter(d => !before.has(d.id));
      expect(landed.length).toBe(3);
      const storedAs = (description: string) => landed.find(d => d.data()['description'] === description);
      const bytesAt = async (id: string): Promise<number[]> =>
        [...new Uint8Array(await getBytes(ref(storage, `users/${uid}/receipts/${id}`)))];
      const bytesOf = async (file: File): Promise<number[]> => [...new Uint8Array(await file.arrayBuffer())];

      const first = storedAs('Smoke badge photo one');
      const second = storedAs('Smoke badge photo two');
      expect(first?.data()['receiptCount']).withContext('receipt 1 keeps one photo').toBe(1);
      expect(second?.data()['receiptCount']).withContext('receipt 2 keeps one photo').toBe(1);
      expect(await bytesAt(first!.id)).withContext("receipt 1's stored photo").toEqual(await bytesOf(b));
      expect(await bytesAt(second!.id)).withContext("receipt 2's stored photo").toEqual(await bytesOf(a));
      const csvRow = storedAs('Smoke mixed pick row');
      expect(csvRow).withContext("the CSV's row").toBeDefined();
      expect('receiptUrls' in (csvRow?.data() ?? {})).withContext("the CSV's row holds no photo").toBeFalse();

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'a photo dragged by its handle onto the taller photo above it, in the wizard\'s own layout, is read where it was dropped, the CSV below the photos met by no photo',
    async () => {
      const today = dayKey(new Date());
      stubReceiptSeams(undefined, [
        {
          date: today,
          dateConfidence: 0.95,
          description: 'Smoke dragged photo one',
          amount: 610,
          type: 'expense',
          currency: 'JPY',
          imageIndex: 0,
          confidence: 0.9,
          receiptId: 1,
          receiptTotal: 610
        },
        {
          date: today,
          dateConfidence: 0.95,
          description: 'Smoke dragged photo two',
          amount: 720,
          type: 'expense',
          currency: 'JPY',
          imageIndex: 1,
          confidence: 0.9,
          receiptId: 2,
          receiptTotal: 720
        }
      ]);
      const read = spyOn(TestBed.inject(AIImportService), 'importFromMultipleImages').and.callThrough();

      history.replaceState({}, '');
      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const component = fixture.componentInstance;

      const a = new File(
        [new Uint8Array([0xff, 0xd8, 0x61, 0xd9])],
        'smoke-drag-a-receipt-from-the-corner-shop-on-the-high-street-photographed-twice-and-kept-for-the-end-of-year-tax-folder.jpg',
        { type: 'image/jpeg' }
      );
      const csv = new File(
        ['Date,Description,Amount,Type\n2026-10-29,Smoke dragged pick row,4567,expense\n'],
        'smoke-drag.csv',
        { type: 'text/csv' }
      );
      const b = new File([new Uint8Array([0xff, 0xd8, 0x62, 0xd9])], 'smoke-drag-b.jpg', { type: 'image/jpeg' });
      dropOnTheZone(host, [a, csv, b]);
      fixture.detectChanges();

      const list = host.querySelector<HTMLElement>('app-file-dropzone .file-list');
      expect(list).withContext("the upload area's list").not.toBeNull();
      const names = (): string[] =>
        Array.from(host.querySelectorAll('app-file-dropzone .file-name'), n => n.textContent?.trim() ?? '');
      const badges = (): string[] =>
        Array.from(host.querySelectorAll('app-file-dropzone .image-number'), n => n.textContent?.trim() ?? '');
      expect(names())
        .withContext('the rows as dropped, the photos listed above the CSV picked between them')
        .toEqual([a.name, b.name, csv.name]);
      /** Where the row that shows `name` is drawn, from the list's top: what a user sees move. */
      const offsetOf = (name: string): number =>
        (fileRowOf(host, name)?.getBoundingClientRect().top ?? NaN) - (list?.getBoundingClientRect().top ?? NaN);
      const csvBefore = offsetOf(csv.name);
      const aBefore = offsetOf(a.name);
      const gap = parseFloat(list ? getComputedStyle(list).rowGap : 'NaN');
      const taller = fileRowOf(host, a.name)?.getBoundingClientRect().height ?? NaN;
      const shorter = fileRowOf(host, b.name)?.getBoundingClientRect().height ?? NaN;
      expect(taller - shorter)
        .withContext(`a's row, its long name wrapped, ${taller}px, against b's, ${shorter}px: a difference past the list's ${gap}px gap, or the CSV's reading mid-drag holds under any order`)
        .toBeGreaterThan(gap);

      await dragByHandle(fixture, b.name, a.name, () => {
        expect(fileRowOf(host, csv.name)?.style.transform).withContext("the CSV's transform, mid-drag").toBe('');
        expect(offsetOf(csv.name)).withContext("the CSV's offset from the list, mid-drag").toBe(csvBefore);
        expect(offsetOf(a.name)).withContext('a, drawn lower where it slid aside for b').toBeGreaterThan(aBefore);
        const csvRect = fileRowOf(host, csv.name)?.getBoundingClientRect();
        expect(csvRect).withContext("the CSV's row, mid-drag").toBeDefined();
        const drawn: [string, Element | null | undefined][] = [
          [a.name, fileRowOf(host, a.name)],
        ];
        for (const [what, node] of drawn) {
          const r = node?.getBoundingClientRect();
          expect(r).withContext(`${what}, mid-drag`).toBeDefined();
          if (!r || !csvRect) continue;
          const meets = Math.min(r.bottom, csvRect.bottom) - Math.max(r.top, csvRect.top) > 0
            && Math.min(r.right, csvRect.right) - Math.max(r.left, csvRect.left) > 0;
          expect(meets)
            .withContext(`${what}, drawn from ${Math.round(r.top)} to ${Math.round(r.bottom)}px, against the CSV's row from ${Math.round(csvRect.top)} to ${Math.round(csvRect.bottom)}px`)
            .toBeFalse();
        }

        const slot = list?.querySelector<HTMLElement>(':scope > .cdk-drag-placeholder');
        expect(slot).withContext("the dragged photo's slot").not.toBeNull();
        if (slot) {
          const edge = tokenValue('--color-primary-text');
          expect(getComputedStyle(slot).borderStyle).withContext("the slot's edge").toBe('dashed');
          expect(getComputedStyle(slot).borderColor).withContext("the slot's edge colour").toBe(edge);
        }
        expect(document.querySelector('.cdk-drag-preview')?.parentElement)
          .withContext("the lifted row's parent")
          .toBe(list);
      });

      expect(names()).withContext('b dropped on a, the CSV kept below the photos').toEqual([b.name, a.name, csv.name]);
      expect(badges()).toEqual(['1', '2']);
      expect(component.selectedFiles().map(f => f.name)).toEqual([b.name, a.name, csv.name]);

      await shareSourceRead(component);
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 3);

      expect(read).toHaveBeenCalledTimes(1);
      expect(read.calls.mostRecent().args[0].map(f => f.name))
        .withContext('the photos read, in badge order once b is dropped on a; the mixed pick\'s case above follows that order into the stored photos')
        .toEqual([b.name, a.name]);

      history.replaceState({}, '');
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );
});
