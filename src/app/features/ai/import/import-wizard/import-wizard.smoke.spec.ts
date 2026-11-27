// Wizard review smoke test: proves that a camera/scan handoff arriving via
// router state renders the review step with per-receipt labels — the full
// wizard template, real Material stepper, and real Firestore-backed
// category loading against the emulators. No AI provider exists here; the
// handoff payload is built directly, exactly as the capture dialog and the
// form's multi-receipt chooser hand it over. The case after it renders the
// same hand-off in English, so each card's Add location, Add tag and Notes
// are heard naming their own row.
//
// A second case stubs one seam deeper — CloudLLMProviderService, the only
// thing with no local emulator — so the real AIImportService runs its actual
// consolidation, categorization fallback and confirmImport against the
// emulators. That is the only path that can show a receipt's printed total
// surviving all the way from extraction into the stored transaction, rather
// than the item sum a naive merge would have written instead.
//
// The last case runs the same seam over the fields the review step now
// suggests — a printed location, tags drawn from the account's own
// vocabulary, and the recurring rule a row looks like. The unit suites mock
// addTransaction, so only this one can say the rules accept those fields, or
// that the tag memory the confirm writes passes tagMemoryValid.
//
// The last three cases combine both arrangements for the first time: the
// provider stub runs the real extraction, its result is handed over through
// router state, and the review step that renders it is the real card. That is
// the only place a correction made on the card — a kept date, a retyped
// amount or description, an overruled duplicate verdict — can be followed
// through the wizard's own confirmImport into the document the rules accepted,
// or a re-check watched against a ledger that actually holds the row it finds.
//
// One case reads its receipt on the device instead: the Vision and Apple
// Intelligence bridges stand in for the iPhone, the strategy's
// processMultipleImages is stepped over to the device reader it routes to on
// iOS, and the rows are handed over as the capture dialog hands them, so the
// on-device reader's verdict on which way the money moved is followed from
// the OCR text to the document. The case after it scans a priced line the
// same way and stops at the card, so the price read as the amount, with no
// flag on it, is seen on the real card. The next scans a total printed over
// a regular price in parentheses, so the flag on the amount read past it is
// seen there too. The one after that hands the card rows whose type the
// device doubted, built the same way, so the flag on the type toggle is seen
// on the real card, and a flip there is followed into the documents it
// writes. The next hands over a row filed before the categories loaded, so
// its move to its side when the wizard's catalogue arrives, said once, is
// followed through the camera's hand-off. The one after it folds a refund
// the device doubted into its purchase on the card, so the side the net
// points, and the doubt it settles, are followed the same way. The two after
// it read a refund in the cloud instead, through the provider stub's
// multi-photo answer: once through the wizard's own file picker, once through
// the strategy the camera calls. Each follows the reader's income verdict,
// and the doubt it carries, from the extraction to the toggle and into the
// document.
//
// The last three cases drop files on the real upload area, as a drag from the
// desktop does. A CSV dropped on the empty zone is followed into the ledger.
//
// Import the Firebase SDK through @angular/fire (not the root `firebase/*`
// packages) — see app.smoke.spec.ts for why the copies must match.
//
// Runs only under the emulators:
//   npm run smoke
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
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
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
  keepTheThemeWhereFound,
  provideNoMotion,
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
    claude: false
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

    // The wizard loads categories through the real CategoryService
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

  // The record a confirm wrote, found by the transactions it landed: earlier
  // cases in this file leave records of their own.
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
      // The exact payload shape handleImportResult / the form chooser pass:
      // one photo, two receipt groups → two transactions.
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

      // ngAfterViewInit defers the handoff population by a macrotask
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
      // Karma loads no catalog, so each name would be the bare key, alike on
      // every row; the English catalog, read as the app reads it, puts the
      // words in. It is spied before the wizard renders: the pipe keeps the
      // first answer it rendered for a key and its params. The card's suite
      // reads these names against a stubbed parent; here they are read on the
      // real wizard, over rows that came through the camera's hand-off.
      stubReceiptSeams();
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator('en'));

      // Dated today, so neither row asks about its date; no location, no tag
      // and no notes, so each card shows all three buttons.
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
      // The hand-off lands a macrotask after the view.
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
      // The gate's whole user-visible surface. The unit spec overrides the
      // template with a bare div, so this is the only place that can say the
      // two buttons are held, that the hint and the confirm card reach a
      // screen, and that answering the date releases both. Confirm is
      // reachable with the question still open because a camera handoff runs
      // the stepper non-linear — which is why Import carries a guard of its
      // own rather than leaning on the review step being incomplete.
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

      // The stepper header reaches Confirm from here with the question open.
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
    'says on the review step when the reader ran out of room mid-answer',
    async () => {
      // The rows are real and reviewable; what is missing is whatever came
      // after the break. Only this suite renders the actual review step —
      // the unit spec overrides the template with a bare div — so this is
      // the one place that can say the notice reaches a screen (#331).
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
      // And the row it did read is still there to review.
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
      // The file site of processFiles, where a PDF's result arrives. The
      // service suite proves importFromPDF pushes the figures past the page
      // cap; this is where they reach a rendered review step. The door is
      // spied to answer that shape, since no provider runs here.
      stubReceiptSeams();

      // No hand-off here, and the wizard reads whatever state stands.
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
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 1);

      // The stepper is linear with no hand-off; steps 0 and 1 are complete.
      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(2);

      expect(importFromFile).toHaveBeenCalledOnceWith(statement);
      const notice = host.querySelector('.review-step .truncated-notice');
      expect(notice).withContext('the notice reaches the review step').not.toBeNull();
      expect(notice!.getAttribute('role')).toBe('status');
      // Karma loads no catalog, so the line is the bare key on both sides of
      // the comparison: what this pins is which key the step renders.
      expect(notice!.textContent).toContain(translation.t('import.pdfPagesTruncated', { read: 15, total: 40 }));
      expect(notice!.querySelectorAll('p').length)
        .withContext('one PDF, so no line counting others')
        .toBe(1);
      expect(host.querySelector('.incomplete-notice')).toBeNull();
      // And the rows the read pages held are there to review.
      expect(host.textContent ?? '').toContain('Corner Store');

      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'imports a receipt at its printed total, not its item sum, into Firestore',
    async () => {
      // Two line items from the same receipt; only the printed grand total
      // (on the last item, matching the AI's own reporting convention) is the
      // number that must land — not 10 + 5.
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
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
        raws.map(r => ({ ...r, suggestedCategoryId: 'other_expense', confidence: 0.9 }))
      );
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false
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
          // Only the exchange-rate fetch is stubbed out — everything else the
          // import touches (consolidation, categorization fallback, the
          // Firestore writes) runs for real. USD-to-USD never converts, so
          // this cannot mask the amount under test.
          {
            provide: CurrencyService,
            useValue: { getExchangeRate: () => 1, ensureRatesLoaded: () => Promise.resolve() }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      const importService = TestBed.inject(AIImportService);
      const result = await importService.importFromMultipleImages([
        new File([new Uint8Array([1])], 'r.jpg', { type: 'image/jpeg' })
      ]);

      expect(result.transactions.length).toBe(1);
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
      // Two lines of one receipt and no printed total: consolidation sums
      // them and grades the amount 0.5 so the flag fires. The merchant is one
      // the account filed before, so the category is answered from memory at
      // 0.95, with no model asked. The card used to read "only 50% sure" of
      // the amount and "High confidence (95%)" of the category, figures no
      // model reported (#535).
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

      // The file's own seams: the multi-photo reader answers these rows, and
      // the categorizer would answer a row with its side's catch-all.
      stubReceiptSeams(undefined, extractedRows);
      const cloudLLMProvider = TestBed.inject(CloudLLMProviderService) as jasmine.SpyObj<CloudLLMProviderService>;
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      // The memory, written the way a confirmed import writes it.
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
      expect(flag()?.getAttribute('aria-label')).toBe(t.t('import.verifyAmountItemSum'));
      expect(flag()?.getAttribute('aria-label')).not.toMatch(/[0-9%]/);
      expect(dot()?.classList.contains('high-confidence')).withContext('the band is the grade\'s, as before').toBeTrue();
      expect(dot()?.getAttribute('aria-label')).toBe(t.t('import.categoryFromMemory'));
      expect(dot()?.getAttribute('aria-label')).not.toMatch(/[0-9%]/);

      // A pick on the card is the reviewer's own answer, and says so.
      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      card.updateCategory(card.transactions[0], 'transport');
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(dot()?.getAttribute('aria-label')).toBe(t.t('import.categoryByYou'));
      expect(card.transactions[0].categorySource).toBe('reviewer');
      // The precondition the pin below needs: without the marks on the row,
      // "never written" would hold on any tree.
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
      // Pins. Mutation: add either mark to ImportRowFields, so that
      // toCreateTransactionDTO forwards it.
      expect('categorySource' in stored).withContext('the source of the grade is not written').toBeFalse();
      expect('fieldDoubt' in stored).withContext('nor is the reason for the flag').toBeFalse();
      expect('fieldConfidence' in stored).toBeFalse();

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
            [dot?.getAttribute('aria-label'), dot?.classList.contains('high-confidence')]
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
    'stores a confirmed receipt with its photo and its widened fields under the real rules',
    async () => {
      // The unit suite mocks addTransaction, so nothing there proves the
      // Firestore rules accept a transaction carrying tags, a location map
      // and a period alongside receipt URLs, or that the storage upload
      // actually runs. This does, against the emulators.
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
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
        raws.map(r => ({ ...r, suggestedCategoryId: 'other_expense', confidence: 0.9 }))
      );
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false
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
          // The quota check reads Remote Config, which has no emulator; the
          // storage upload and the rules are what this case is about.
          {
            provide: ReceiptQuotaService,
            useValue: { canAddImages: async () => true, noteImagesAdded: () => undefined }
          }
        ],
        teardown: { destroyAfterEach: false }
      });

      const importService = TestBed.inject(AIImportService);
      const photo = new File([new Uint8Array([1, 2, 3])], 'beans.jpg', { type: 'image/jpeg' });
      const result = await importService.importFromMultipleImages([photo]);
      expect(result.transactions.length).toBe(1);
      expect(result.sourceFiles?.length).toBe(1);

      // What the review step lets the user leave on the row.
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
      // The read-back is the landed imports document, so this is the record
      // the history page will render.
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
      // The three fields the review step now suggests, each proved by the
      // stored document rather than by what the service returned: a location
      // the receipt printed, tags checked against this account's vocabulary,
      // and a link to the recurring rule the row was offered and the user
      // accepted. The unit suites mock addTransaction, so none of them can
      // tell an accepted field from one the rules reject.
      const ruleId = 'smoke-suggested-rule';

      // RAG on, so GroundingHistoryService reads the recent window and the
      // model rung of the tag ladder is reachable at all. Base currency stays
      // USD, so no conversion sits between the receipt and the document.
      mockAuth.setMockUser(
        createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, ragInsightsLevel: 'standard' }
        })
      );

      // The vocabulary a suggestion has to come from: one transaction this
      // account already tagged. Dated well outside the duplicate window, and
      // at an amount no row here shares, so it can never read as a match.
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

      // The active rule the row should be offered. listAll() enumerates the
      // collection, so seeding it with the raw SDK is all RecurringService
      // needs — no service call, and no scheduler run behind it.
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

      // The case above confirmed a row for this same merchant, which left its
      // tags in the memory. Memory answers before the model does, so the rung
      // under test is only reachable from an empty entry.
      await deleteDoc(doc(firestore, `users/${uid}/tagMemory/beans`));

      const extractedRows: MultiImageExtractedTransaction[] = [
        {
          date: '2026-08-05',
          description: 'Beans',
          merchant: 'Beans',
          amount: 9.4,
          type: 'expense',
          currency: 'USD',
          // The post-parse slot: the printed address is read into a location
          // inside the provider, which is what is stubbed out here.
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
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
        raws.map(r => ({ ...r, suggestedCategoryId: 'other_expense', confidence: 0.9 }))
      );
      // One tag this account uses and one the model invented. The adapter's
      // own vocabulary check is stubbed out along with the provider, so the
      // filter that has to drop 'invented' is the service's own.
      cloudLLMProvider.suggestTags.and.resolveTo([['coffee', 'invented']]);
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false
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
      // The rows already stored — earlier cases wrote some, and one of them
      // wrote a 'Beans' too — so the confirm's own document can be told apart
      // from them by id rather than by a field this case is here to check.
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromMultipleImages([
        new File([new Uint8Array([1, 2, 3])], 'beans.jpg', { type: 'image/jpeg' })
      ]);

      expect(result.transactions.length).toBe(1);
      const offered = result.transactions[0];
      expect(offered.location).toEqual({ name: '渋谷店 1-2-3' });
      expect(cloudLLMProvider.suggestTags)
        .withContext('the model asked, since the memory entry an earlier case left for this merchant was deleted: memory answers first')
        .toHaveBeenCalled();
      expect(offered.tags).toEqual(['coffee']);
      expect(offered.recurringMatch?.name).toBe('Beans');
      // Offered, never assumed: linking a row to a rule is a write, and the
      // review card leaves that decision to the user.
      expect(offered.recurringId).toBeUndefined();
      expect(offered.selected).toBeTrue();

      // The row as the review card hands it back once the link is accepted.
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

      // What the confirm remembered about the merchant, read back through the
      // rules that had to accept it: tagMemoryValid pins every key and type.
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
      // The single-receipt door: importFromImage routes through
      // AIStrategyService, which has no native engine on this platform, so
      // it lands on parseReceipt — the one producer that already reports a
      // dateConfidence today (readFieldConfidence). Task 3, not this one,
      // teaches a producer to zero it out on a date it had to invent.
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
        claude: false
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
      // Earlier cases in this file already wrote rows of their own, so the
      // confirm below is told apart by id rather than by count or field.
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      // Real clock: mocking it here would desync the Firebase SDK's own
      // timers, so "today" is read back against the wall clock instead.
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
      // Same single-receipt door as the doubted-date case above, but graded
      // 0.9 — clear of the verify threshold, so needsVerification would stay
      // quiet. The plausibility window, not the confidence check, is what
      // has to catch this one. The amount is deliberately unlike any other
      // fixture in this file: both this row and the doubted-date row above
      // land dated "today" against the real wall clock, and a shared amount
      // would trip duplicate detection's same-day-same-amount match.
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
        claude: false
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
      // Earlier cases in this file already wrote rows of their own, so the
      // confirm below is told apart by id rather than by count or field.
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      // Real clock: mocking it here would desync the Firebase SDK's own
      // timers, so "today" is read back against the wall clock instead.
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
      // Only the real confirmImport path can prove this: the unit suite
      // mocks addTransaction and can only assert what the service *passes*
      // to it, never the id a real write returns or that the rules accept
      // it back on the completed record.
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
          'availableProviders',
          'providerStatus',
          'resolveProvider'
        ]
      );
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
      cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(extractedRows);
      cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
        raws.map(r => ({ ...r, suggestedCategoryId: 'other_expense', confidence: 0.9 }))
      );
      cloudLLMProvider.initializeProviders.and.resolveTo({ keyReadFailed: false });
      cloudLLMProvider.resetProviders.and.resolveTo(undefined);
      cloudLLMProvider.availableProviders.and.returnValue([]);
      cloudLLMProvider.providerStatus.and.returnValue({
        gemini: false,
        openai: false,
        claude: false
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
      // Earlier cases in this file already wrote rows of their own, so the
      // ids this confirm creates are told apart by set difference.
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromMultipleImages([
        new File([new Uint8Array([1])], 'newsstand.jpg', { type: 'image/jpeg' })
      ]);
      expect(result.transactions.length).toBe(1);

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
      // The gate case above hands over a result built by hand, answers the
      // batch with the header's bulk Keep and never confirms. This one runs
      // the real extraction, answers the one row on its own chip, and presses
      // the wizard's own Import: what it adds is the per-row half of the
      // question — the marked date button, the chip whose Keep settles a
      // single receipt — and the document that comes out the far end still
      // dated the day the receipt was printed, not the day it was scanned.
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
      // The wizard's own confirm ends in router.navigate, and provideRouter([])
      // has nowhere to send it.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      // Earlier cases in this file already wrote rows of their own, so this
      // confirm's document is told apart by id.
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const result = await importService.importFromImage(
        new File([new Uint8Array([1])], 'seven.jpg', { type: 'image/jpeg' })
      );

      expect(result.transactions.length).toBe(1);
      // Read clearly, off a real day: nothing was assumed, and the merchant is
      // what the row is called — parseReceipt reports no description of its own.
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
      // The review's own bookkeeping stays on the review step.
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
      // The camera's door on an iPhone with no Apple Intelligence, which
      // hands every scan to the regex lane. On top of the shared receipt
      // seams, the two Capacitor bridges stand in for the iPhone. The capture
      // dialog sends any number of photos to the strategy's
      // processMultipleImages, which is stepped over to the device reader it
      // routes to on iOS: its routing (iOS only, unit-tested), the engine
      // diagnostics and timing it stamps for the Import History record, and
      // the base-currency fallback at its exit, which does nothing for a
      // receipt that prints its currency. What the dialog then does with the
      // answer is done here as it does it: its converter, its duplicate check
      // against the real ledger, its router state. The photo is left out of
      // the hand-off, as the next two cases leave it, so Import attaches
      // nothing, and so are the engine diagnostics, so its history record
      // names only the door. The rest is real: the minus read on the total,
      // the type grade carried to the card, the category held to the income
      // side, and the document the rules accept.
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      const { rows, fixture } = await reviewOnDevice('Harbour Supplies\n2026-01-15\nTotal: -$120.50', 'refund.jpg');

      expect(rows.length).toBe(1);
      const [row] = rows;
      expect(row.type).toBe('income');
      expect(row.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });
      // Nothing on this lane categorizes, so the row lands on the floor of
      // the side its type puts it on.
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

      // Printed in January, so the row asks about its date before Import.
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
      // A priced line whose sign stands before its price is money, never a
      // date: the price is read at the tier's grade and the date printed
      // under it is kept (ADR 0186).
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
      // The total is read past the labelled aside and graded under the bar
      // (ADR 0186), so the card asks about the figure.
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\n2026-01-15\nTotal: $120.50\n(Reg $150.00)'
      );
      expect(rows[0].amount).toBe(120.5);
      // A reading that passed an aside asks about its type as well (ADR 0189).
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.9, type: 0.3 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(120.5);
      expect(host.querySelector('.amount-section .verify-flag'))
        .withContext('the total was read past a labelled aside, under the bar').not.toBeNull();
      // The grade is the parser's policy for a total read past an aside, and
      // no model read this receipt: the flag names the scan, with no
      // percentage.
      expect(host.querySelector('.amount-section .verify-flag')?.getAttribute('aria-label'))
        .toBe(TestBed.inject(TranslationService).t('import.verifyAmountOnDevice'));

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan whose total sits under a coupon and a larger item reaches the review card as that total, with its amount flagged',
    async () => {
      // The item above the coupon is the largest figure beside a currency
      // mark; the total the coupon leaves is read, under the bar, so the card
      // shows the total and asks about it (ADR 0188).
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\n2026-01-15\nRope 1 $3.00\nCoupon -$1.00\nTotal: $2.00'
      );
      expect(rows[0].amount).toBe(2);
      expect(rows[0].type).toBe('expense');
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.9 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(2);
      expect(host.querySelector('.amount-section .verify-flag')?.getAttribute('aria-label'))
        .withContext('the total was read under a discount, under the bar')
        .toBe(TestBed.inject(TranslationService).t('import.verifyAmountOnDevice'));

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan of cash over a round total reaches the review card as the total, with its amount flagged',
    async () => {
      // 15 and 5 add up to the 20 handed over, and the 20 stands between
      // them: the total printed before the cash is read, graded as cash
      // tendered (ADR 0188).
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

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan whose total prints no currency mark under marked lines reaches the review card as that total, with its amount flagged',
    async () => {
      // The item and the tax are the figures the receipt marks as money; the
      // total they add up to is read, under the bar, so the card shows the
      // total and asks about it (ADR 0189).
      const { rows, fixture } = await reviewOnDevice(
        'Harbour Supplies\n2026-01-15\nEggs $10.86\nTax $0.87\nTotal 11.73'
      );
      expect(rows[0].amount).toBe(11.73);
      expect(rows[0].type).toBe('expense');
      expect(rows[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.9 });

      const host = fixture.nativeElement as HTMLElement;
      expect(fixture.componentInstance.stepper.selectedIndex).toBe(2);
      expect(fixture.componentInstance.extractedTransactions()[0].amount).toBe(11.73);
      expect(host.querySelector('.amount-section .verify-flag')?.getAttribute('aria-label'))
        .withContext('the total was read on a sum, under the bar')
        .toBe(TestBed.inject(TranslationService).t('import.verifyAmountOnDevice'));

      await leaveReview(fixture);
    },
    30000
  );

  it(
    'an on-device scan of a refund whose total is printed as a labelled aside reaches the review card as an expense, with its type flagged',
    async () => {
      // Labelled parentheses mark no credit, so the slip reads as a purchase;
      // the type is graded under the bar and the toggle asks (ADR 0189).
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
      // The year OCR wrapped is read with its day and month, so neither half
      // is left in the amount hunt as money (ADR 0189).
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
    'an on-device refund and a doubted purchase reach review flagged on the toggle, and a flip files the category on the new side',
    async () => {
      // Two photos the camera read on the device, handed over the way the
      // capture dialog hands them: its converter, its duplicate check against
      // the real ledger, its router state. One is a refund the regex lane
      // read off a total printed as a negative; nothing on that lane
      // categorizes. The other is a purchase the model named a category for
      // over a total that printed as a credit, so its type is doubted too.
      // The card's suite renders the flag against a stubbed parent; only here
      // does a graded row travel the camera's own hand-off onto the card, and
      // only here is a flip on it followed into the document it writes.
      stubReceiptSeams();
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const before = new Set(
        (await getDocs(collection(firestore, `users/${uid}/transactions`))).docs.map(d => d.id)
      );

      // Dated today, so neither row asks about its date.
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
      // The hand-off lands a macrotask after the view, and the catalogue the
      // card's category menu offers arrives on its own Firestore round trip.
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

      // The flag sits on the toggle a reviewer answers it with, and its
      // sentence leads the toggle's name in the reviewer's own language.
      const sentence = TestBed.inject(TranslationService).t('import.verifyType');
      for (const index of [0, 1]) {
        expect(toggle(index).querySelector('.verify-flag'))
          .withContext(`card ${index + 1}'s toggle is flagged`)
          .not.toBeNull();
        expect(toggle(index).getAttribute('aria-label')?.startsWith(sentence))
          .withContext(`card ${index + 1}'s toggle is named by the flag first`)
          .toBeTrue();
      }
      expect(cards()[1].querySelector('.confidence-dot')?.getAttribute('aria-label'))
        .withContext("the category the device named is the scan's, by the device's own sentence")
        .toBe(TestBed.inject(TranslationService).t('import.categoryFromDevice'));

      // The purchase's category menu, over the merged catalogue the account
      // actually holds: the defaults beside the Groceries this suite seeded.
      const menu = (index: number) =>
        (fixture.debugElement.queryAll(By.css('.transaction-card'))[index]
          .query(By.directive(CategorySuggestionComponent)).componentInstance as CategorySuggestionComponent)
          .sortedCategories();
      const offeredBefore = menu(1).map(c => c.id);
      expect(offeredBefore).withContext('an expense row is offered food').toContain('food');
      expect(offeredBefore).withContext('and not the income side').not.toContain('other_income');

      // The reviewer answers the purchase's flag by flipping it. The food the
      // model named cannot ride onto an income row, so it moves to the income
      // side's catch-all, graded as an answer that resolved to nothing.
      toggle(1).click();
      fixture.detectChanges();
      const flipped = card().transactions[1];
      expect({ type: flipped.type, category: flipped.suggestedCategoryId, grade: flipped.categoryConfidence })
        .withContext('the flipped purchase is filed on the income side')
        .toEqual({ type: 'income', category: 'other_income', grade: UNRESOLVED_CATEGORY_CONFIDENCE });
      expect(toggle(1).querySelector('.verify-flag')).withContext('the flip answers the flag').toBeNull();

      // And its menu follows it there, so food cannot be picked straight back
      // onto an income row.
      const offeredAfter = menu(1);
      expect(offeredAfter.filter(c => c.type === 'expense').map(c => c.id))
        .withContext('the flipped purchase is offered no expense category')
        .toEqual([]);
      expect(offeredAfter.map(c => c.id)).withContext('the catch-all it was filed on').toContain('other_income');

      // A type change re-runs the duplicate check. Import waits on it; so does
      // this, because confirmImport() called directly would not.
      await until(fixture, () => component.rechecksInFlight() === 0);
      // The precondition the pin below needs: without the mark on both rows,
      // "never written" would hold on any tree. Red before the converter
      // marked a device row.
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

      // Both rows had their type doubted and the reviewer flipped one of
      // them, so the record counts two flags and one flip. The verdict that
      // makes the flip countable is a review-step mark and never reaches a
      // document.
      expect(landedDocs.map(d => 'typeFlaggedAs' in d.data()))
        .withContext('the reader\'s verdict is not written onto either transaction')
        .toEqual([false, false]);
      // So is the mark that the device read both rows, which names the scan
      // on their flags. A pin. Mutation: forward the mark through
      // toCreateTransactionDTO and TransactionService.composeRow.
      expect(landedDocs.map(d => 'readOnDevice' in d.data()))
        .withContext('the device mark is not written onto either transaction')
        .toEqual([false, false]);
      const record = await recordOf(landedDocs.map(d => d.id));
      expect(record).withContext('the import wrote a record naming the rows it landed').not.toBeUndefined();
      expect({ typesFlagged: record?.typesFlagged, typesFlipped: record?.typesFlipped })
        .withContext('two flags raised, one overturned')
        .toEqual({ typesFlagged: 2, typesFlipped: 1 });
      // The confirm reports the same counts, bucketed, and the engine as none:
      // the capture handed over no diagnostics to time.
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
    'a hand-off row filed before the categories loaded moves to its side when the wizard\'s catalogue arrives, and says so once',
    async () => {
      // The capture dialog converts its rows against whatever catalogue the
      // app holds, and on a cold start that is none: an income row naming
      // food keeps it, since nothing yet shows food is an expense category.
      // The wizard reads the catalogue on its own round trip, which is held
      // here until the rows have painted, so the card's suite's host is not
      // the only place the late arrival is followed: here it travels the
      // camera's hand-off, the wizard's own read and its own binding.
      stubReceiptSeams();
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const categoryService = TestBed.inject(CategoryService);
      const load = categoryService.loadCategories.bind(categoryService);
      const gate = new Subject<void>();
      spyOn(categoryService, 'loadCategories').and.returnValue(gate.pipe(take(1), switchMap(() => load())));

      // Dated today, so neither row asks about its date.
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
      // Two pairs of photos the camera read on the device, each a purchase
      // the model named food for and a refund against it, both doubted on
      // their type, handed over the way the capture dialog hands them. The
      // reviewer folds each refund into its purchase from the refund's own
      // merge menu. The two sat on opposite sides, so the net decides the
      // type and the reader's doubt goes with it: the first nets to an
      // expense that keeps its food, the second to income, where food cannot
      // follow. The card's suite and the pure merge say what the survivor
      // carries; only here is it followed through the wizard's re-check and
      // confirm into the document it writes. The second pair is imported
      // after the first is written, at figures the first's stored row cannot
      // match as a duplicate.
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
        // Dated today, so neither row asks about its date.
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

        // The survivor's amount changed, which is a detection input, so a
        // re-check is in flight behind the merge. Import waits on it; so does
        // this, because confirmImport() called directly would not.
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

      // The merge ended each pair's doubt, so nothing is left to count: the
      // record carries neither figure, rather than a zero for each.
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
      // The wizard's own file picker, which sends receipt photos of any count
      // through the multi-photo reader. Only the reader is stubbed: it
      // itemized one line, a refund, with its printed total. Consolidation
      // decides a lone line's type and grades the income it finds, and the
      // categorizer keeps the row on that side. A pin written after the fix:
      // without consolidation's grade the row still reaches review as
      // income, but nothing on the card asks about it.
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
      // Import attaches the photo picked, and the quota check reads Remote
      // Config, which has no emulator.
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

      // No hand-off here, and the wizard reads whatever state stands.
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
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 1);

      const [row] = component.extractedTransactions();
      expect(row.type).toBe('income');
      expect(row.fieldConfidence).toEqual({ date: 0.95, type: MODEL_INCOME_GRADE });
      expect(row.suggestedCategoryId).toBe('other_income');
      expect(TestBed.inject(AnalyticsService).trackReceiptImport)
        .toHaveBeenCalledOnceWith(jasmine.objectContaining({ outcome: 'ok', path: 'wizard' }));

      // The stepper is linear with no hand-off; steps 0 and 1 are complete.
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

      // Printed in August, so the row asks about its date before Import.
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
      // The camera's door where the scan goes to the cloud. The capture
      // dialog sends its photos to the strategy's processMultipleImages,
      // which runs for real here over the stubbed reader: one refund line
      // with its printed total. What the dialog then does with the answer is
      // done here as it does it: its converter, its duplicate check against
      // the real ledger, its router state. The photo is left out of the
      // hand-off, as the on-device case above leaves it. A pin written after
      // the fix: the strategy's own copy of the grades carried the amount and
      // the date only, so the refund reached the card as income with nothing
      // asking about it.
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

      // Printed in August, so the row asks about its date before Import.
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
      // The row arrives with nothing readable where the date was and a graded
      // amount — the state a reviewer corrects from. The card's own suite
      // drives these three editors against a stubbed parent and can only say
      // what the card emitted; only here do the corrections travel through the
      // wizard's confirm into a document written under the real rules.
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
      // Every editor replaces the row it edits, so the object to hand the next
      // one is read again each time.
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

      // All three are detection inputs, so re-checks are in flight behind
      // these assertions. Import waits on them; so does this, because a
      // verdict landing mid-confirm would rewrite the rows being submitted.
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
      // The re-check with a real ledger behind it. The wizard's unit suite
      // stubs DuplicateDetectionService, so nothing there can say that a
      // corrected date finds a document the first check's window never
      // covered, that the badge and the panel follow the verdict onto a
      // screen, or that an overrule survives the re-check the next correction
      // starts. Nothing is confirmed here — the seeded row is the ledger, and
      // it is removed again at the end.
      const seeded = await addDoc(collection(firestore, `users/${uid}/transactions`), {
        userId: uid,
        type: 'expense',
        amount: 541,
        currency: 'JPY',
        // The rules require both. Nothing here converts, so the base figure is
        // the printed one.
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
      // The real service, watched rather than replaced: its call count is how
      // the waits below know a re-check ran at all — including the last one,
      // whose answer is "no longer a duplicate" and changes nothing on screen.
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

      // Assumed onto today, the row was checked against a window the seeded
      // document sits weeks outside of.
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

      // Nothing in the ledger is dated that day at that figure, so the row the
      // reviewer cleared is not put back under the badge by their own edit.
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
      // The card's own suite drives these two controls against a stubbed
      // parent and can only say what the card emitted. This is the rest of
      // the path: the wizard's `[tagVocabulary]` binding, which only this
      // case pins — the card's suite sets that input by hand and the wizard's
      // own spec blanks its template — reaching the field the reviewer types
      // into, and the tag and the corrected place travelling through the
      // wizard's own confirm into a document written under the real rules,
      // and into the memory the next import answers from.
      //
      // Nothing is extracted here: the payload is built exactly as the
      // capture dialog hands one over.
      stubReceiptSeams();

      // The vocabulary offered is what this account already files by, and
      // only a RAG level above 'off' lets the grounding read the window it
      // comes from.
      mockAuth.setMockUser(
        createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, ragInsightsLevel: 'standard' }
        })
      );

      const localeFormat = TestBed.inject(LocaleFormatService);
      // The wizard's own confirm ends in router.navigate, and provideRouter([])
      // has nowhere to send it.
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
            // Today and read clearly, so no date answer is owed and the gate
            // the earlier case covers is out of this one's way.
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

      // The vocabulary read is not awaited by the wizard — the field takes a
      // hand-typed tag before it answers — so the list fills a moment later.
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
      // The concluded-country mark is review bookkeeping and the picked
      // country replaced it; the document carries the answer, not the working.
      expect('receiptCountry' in stored).toBeFalse();

      // What the confirm remembered about the merchant, read back through the
      // rules that had to accept it (tagMemoryValid).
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
      // The unfilled-row gate's whole user-visible surface, which only this
      // suite can reach: the wizard's unit spec overrides the template with a
      // bare div, so `.rows-hint`, `.rows-card` and the two [disabled]
      // expressions are pinned by nothing else. Confirm is reachable with the
      // row still empty because a camera handoff runs the stepper non-linear —
      // which is why Import carries a guard of its own rather than leaning on
      // the review step being incomplete.
      //
      // The photo is what tells the two rows apart at the write: the plan
      // attaches it to the row that came from it, and a hand-added row has no
      // imageMetadata for the planner to match.
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          // The quota check reads Remote Config, which has no emulator.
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

      // disabledInteractive keeps the button clickable at aria-disabled, so
      // the press below reaches onReviewContinue rather than being eaten —
      // and lands on the row that is still holding it (#430).
      (document.activeElement as HTMLElement).blur();
      continueButton().click();
      fixture.detectChanges();

      expect(component.stepper.selectedIndex).withContext('a held press does not advance').toBe(2);
      const revealedAmount = cards()[1].querySelector<HTMLInputElement>('.amount-input')!;
      expect(document.activeElement)
        .withContext('the amount is the field the row is missing')
        .toBe(revealedAmount);

      // Escape rather than leaving 0 in the field: a blur on an unreadable
      // amount holds the editor open (commitAmount's own refusal), which
      // would otherwise survive the trip to Confirm and back below.
      revealedAmount.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      // The stepper header reaches Confirm from here with the row still empty.
      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(
        host.querySelector('.confirm-step .rows-card .card-value')?.textContent?.trim()
      ).toBe('1');
      expect(importButton().disabled).toBeTrue();

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();

      // The trip to Confirm took focus off the field, and a departing editor
      // commits what is in it — nothing — so the row is back to its
      // placeholder and the reviewer opens it again to type.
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

      // Both are detection inputs, so a re-check is in flight behind them.
      // Import waits on it; so does this, because a verdict landing
      // mid-confirm would rewrite the rows being submitted.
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
      // It takes the day and the currency of the row it follows, which is the
      // scan's — the account's base is USD.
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
      // The seal, against the real Material stepper. The wizard's unit spec
      // blanks the template, so it can only prove the order the unlock and
      // the move back happen in — no header exists there to refuse a press.
      // Both ways in are pressed here, because they are not the same code
      // path: a click calls the step's own select, while Enter selects the
      // key manager's active item.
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

      // Held open by hand, so the whole seal can be pressed on while the
      // write is genuinely in flight. Nothing is written: the case is about
      // what the wizard does with the record it gets back.
      let settle!: (record: ImportHistory) => void;
      const pending = new Promise<ImportHistory>(resolve => { settle = resolve; });
      spyOn(TestBed.inject(AIImportService), 'confirmImport').and.returnValue(pending);

      void component.confirmImport();
      fixture.detectChanges();

      expect(component.isImporting()).toBeTrue();
      expect(steps().every(step => !step.editable))
        .withContext('every step is sealed, not just the one behind')
        .toBeTrue();

      // The seal is visible, not just enforced: every step header carries a
      // named lock icon while the write is in flight.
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

      // The keyboard is a second path, not the same one: the CDK selects the
      // key manager's *active* item on Enter and reads `event.keyCode`, and a
      // refused click never moves that item — so a bare Enter here would
      // re-select the step already showing and pass with the seal gone.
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

      // The one row submitted, refused: the record the confirm hands back on
      // a partial write, in the shape the wizard reads it in.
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

      // The move back is deferred past the unlock's own render, because the
      // stepper would refuse it in the same task — which is exactly what the
      // presses above just demonstrated.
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
      // The same handoff shape as the sealed-step case above, and the same
      // stubbed confirmImport: what is under test is what the wizard and the
      // real card do with the record they get back on a second refusal, not
      // the write itself.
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
        // A rules denial, the way a security-rules refusal actually reaches
        // this app: a stable code, kept apart from the message, which is
        // prose the card could not put on screen as-is.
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

      // Re-offered once, still ticked, and now says why — Karma loads no
      // catalog, so the reason's own reading is the bare key on both sides.
      expect(component.extractedTransactions()[0].selected).toBeTrue();
      expect(component.extractedTransactions()[0].importAttempts).toBe(1);
      let reason = host.querySelector('.import-failure-reason span');
      expect(reason).withContext('a failed row explains itself on the card').not.toBeNull();
      expect(reason?.textContent?.trim()).toBe(translation.t('import.rowFailedConnection'));

      // Ticked again by the wizard's own re-offer, refused a second time.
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
      // Deselected, so the checkbox on the card reads unchecked too — the
      // reason line is not the only surface that must agree with the model.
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
      // The JSON door through the wizard, with the real checkDuplicates
      // behind it. The service's own suite reads the rows it returns; this is
      // the review step those rows land on — the question chip on the row the
      // backup dated nothing, and no chip on the row it dated, which is the
      // half a silent `.seconds` read used to get wrong in the other
      // direction.
      //
      // The picker takes a backup now, but this case still hands the file
      // straight to onFilesSelected: whether the dropzone itself accepts a
      // .json is that component's own spec's concern, not this one's.
      stubReceiptSeams();

      // No hand-off here, and the wizard reads whatever state stands.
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

      // 2024-08-14 in UTC. Asserted through dayKey against the same instant,
      // so the case does not depend on the runner's zone.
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
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 2);

      // The stepper is linear with no handoff and nothing has moved it, and
      // Material renders every unselected step inert. Steps 0 and 1 are
      // complete by now — files were selected, rows exist.
      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(2);

      const rows = component.extractedTransactions();
      const cards = Array.from(host.querySelectorAll<HTMLElement>('.transaction-card'));
      expect(cards.length).toBe(2);
      expect(rows[0].description).toBe('Rent');
      expect(rows[1].description).toBe('Deposit');

      // Neither row names a categoryId, so both are the defaulted category —
      // graded the way every other door grades a default, which is what puts
      // the low-confidence dot on the chip instead of the shine a backup's
      // own category earns.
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
      // The assumed wording, which is what tells this chip from the one a
      // receipt dated on another day carries.
      expect(chip!.querySelector('.extra-text')?.textContent?.trim())
        .toBe(translation.t('import.dateAssumedKeep'));
      // Its Change opens the same touch dialog the date button does, and
      // says so before the press.
      expect(chip!.querySelector('.extra-change')?.getAttribute('aria-haspopup'))
        .withContext('the question\'s Change announces its dialog')
        .toBe('dialog');
      expect(cards[1].querySelector('.date-chip')?.textContent)
        .toContain(localeFormat.formatDate(new Date()));

      // Asked, never gated: the date question holds Continue for receipt rows
      // only, and a backup's rows are not receipts.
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
      // The JSON door against the catalog the wizard itself loads and the
      // write the rules accept. The service's suite stubs the catalog and
      // mocks addTransaction, so only this case can say the category check
      // reads the real signal and the snapshot built from the file's rate
      // reaches the document. The stubbed CurrencyService answers 1 for every
      // pair: a row converted at today's rate would store 1 and 2000, so the
      // file's rate is the only way 0.0075 lands.
      stubReceiptSeams();

      // No hand-off here, and the wizard reads whatever state stands.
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

      // The wizard subscribes to the catalog when it is created; a file read
      // before the first snapshot lands is graded against an empty list,
      // which is the unit suite's own case.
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
      // The card's suite proves the split emits two rows, and the planner's
      // that a part is keyed apart from its original's receipt group. What
      // neither can reach is the upload: one File in sourceFiles landing on
      // the storage emulator twice, under two transaction ids, so each half
      // carries a receiptUrl of its own rather than the part borrowing the
      // original's. The re-check the split fires is real here too, against
      // a ledger the cases above left holding this merchant on this day at
      // other figures.
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          // The quota check reads Remote Config, which has no emulator.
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
            // The item list the reader writes into the note: about the whole
            // receipt, so the original keeps it and the part must not.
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
      // The part's editor is focused by an afterNextRender hook, and in this
      // zone-run suite those hooks run in the zone's own tick, not inside
      // detectChanges(): addRow's lands within the same call because nothing
      // is pending when the zone settles, but the split's emission starts a
      // re-check whose promise chain holds the zone unstable until this task
      // yields once.
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
      expect(document.activeElement)
        .withContext('the part opens straight into its own description editor')
        .toBe(cards()[1].querySelector('.description-input'));
      // Nothing here loads a catalog — init() runs only under the app's
      // initializer, and the Karma target serves public/, not src/assets —
      // so the translate pipe echoes keys and a badge's text says nothing
      // about the receipt or its photos. What the badge binds is read
      // instead: the receipt id and receiptPhotos, per row.
      const card = fixture.debugElement.query(By.directive(TransactionPreviewTableComponent))
        .componentInstance as TransactionPreviewTableComponent;
      expect(cards().map(c => c.querySelector('.receipt-badge') !== null)).toEqual([true, true]);
      expect(component.extractedTransactions().map(t => [t.imageMetadata?.receiptId, card.receiptPhotos(t)]))
        .withContext('both halves name the one receipt and its one photo')
        .toEqual([[1, '1'], [1, '1']]);
      expect(continueButton().getAttribute('aria-disabled'))
        .withContext('the part is born filled, so nothing holds Continue')
        .toBeNull();

      // Enter with the original's description left standing: the editor
      // closes and the row keeps what it was born with.
      cards()[1].querySelector<HTMLInputElement>('.description-input')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
      expect(cards()[1].querySelector('.description-input')).toBeNull();

      // Both halves are detection inputs the split just changed — one a new
      // amount, the other a new row — so a re-check is in flight behind
      // them, and Import waits on it.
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
      // The object is keyed per transaction id (storage.service.ts,
      // receiptPath), so one File became two objects, not one URL shared.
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
      // The card's suite proves the merge emits one row wearing the union
      // badge, and the wizard's spec, over a mocked detector, that the gone
      // row's verdict is pruned. Only here does the real checkDuplicates run
      // behind the merge — a Firestore round trip over the survivor alone,
      // not a resolved stub — and only here can the union in
      // mergedFromImages be followed through planReceiptAttachments into
      // two objects on the storage emulator under one transaction id.
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          // The quota check reads Remote Config, which has no emulator.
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
        // The capture dialog hands over the verdict checkDuplicates gave
        // every row, clean rows included — which is what the merge has to
        // prune for the row it removes.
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

      // The item's label echoes its key here, for the reason the split case
      // gives, so the row it names is proven by the count on offer and by
      // the id that survives the click.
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

      // The survivor's amount changed, which is a detection input, so a
      // re-check is in flight behind the merge; Import waits on it.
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
      // The card's own suite proves removeRow takes the row off the card
      // and moves focus to its neighbour, and asks first over a spied
      // dialog; the wizard's spec, over a mocked detector, that a gone row's
      // verdict is pruned. Only here does the real confirm dialog stand
      // between the edited row and its removal, and a real re-check run for
      // the edit first, so there is a genuine verdict to prune rather than
      // one asserted into place; and only here does confirmImport follow the
      // removal all the way to storage: the row's photo, still sitting in
      // sourceFiles under the batch's own imageIndex, must never reach the
      // emulator.
      stubReceiptSeams();
      TestBed.configureTestingModule({
        providers: [
          // The quota check reads Remote Config, which has no emulator.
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
        // Empty, unlike the merge case's: the entry this test asserts on
        // has to come from the edit's own re-check, not ride in already
        // hydrated from the capture dialog's payload.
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

      // The amount just changed, a detection input, so a real re-check is
      // in flight behind it — a Firestore round trip, not a resolved stub.
      await until(fixture, () => component.rechecksInFlight() === 0);
      expect(component.duplicateChecks().some(c => c.transactionId === secondId))
        .withContext('the edit earned the row a genuine verdict to prune')
        .toBeTrue();

      // The edit is the reviewer's own work, so Remove asks first. The real
      // dialog renders in the CDK overlay, outside the fixture, and nothing
      // here loads a catalog, so its buttons read as the keys they were given.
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

      // Focus after a removal is set by the same afterNextRender hook, and
      // in this zone-run suite it runs in the zone's own tick, not inside
      // detectChanges() — case 5's own reason, above.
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
      // Read while the write is running, which is the only time either one
      // says anything. The wizard's unit suite renders a bare div over a
      // service whose two signals are stubs, so nothing there can say the
      // confirm step binds the real ones, and the service's own suite has no
      // template to bind them to. The readings are taken from inside the
      // loop: the row is set before the Firestore write is awaited, so the
      // macrotask scheduled at that moment runs while the write is in flight.
      //
      // The backup door, because it writes a known number of rows and
      // uploads nothing between them: the row loop is the only thing that
      // can move either figure.
      stubReceiptSeams();

      // No hand-off here, and the wizard reads whatever state stands.
      history.replaceState({}, '');

      const translation = TestBed.inject(TranslationService);
      const service = TestBed.inject(AIImportService);
      // The wizard's own confirm ends in router.navigate, and provideRouter([])
      // has nowhere to send it.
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
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 2);

      // Both rows are priced and selected and neither is a receipt, so the
      // review step is complete and the linear stepper takes Confirm.
      component.stepper.selectedIndex = 3;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(3);

      const bar = () => host.querySelector('.importing-section mat-progress-bar');
      const line = () => host.querySelector('.importing-status');
      const readings: (string | boolean | null | undefined)[][] = [];

      const progressSpy = spyOn(service.processingProgress, 'set').and.callThrough();
      // Captured before the spy stands in for it: the fake has to write the
      // signal it replaced, or the template it feeds would render nothing.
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

      // Every row saved, so the wizard leaves for the list and replaces the
      // review in history: Back from the list must not land on a Confirm
      // whose Import would write both rows a second time.
      expect(navigate).toHaveBeenCalledOnceWith(
        ['/transactions'],
        jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
      );

      // Material binds aria-valuenow to value in determinate mode, so the
      // attribute is the bar's own figure rather than a class the test picked.
      //
      // Karma loads no catalog, so the line's second reading is the bare key
      // on both sides of the comparison: what this pins is which key the
      // confirm step renders and that the line is on screen while the write
      // runs, never the interpolated sentence. The placeholders inside it are
      // translation-keys.spec.ts's to guard.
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
      // The refusal comes from the write itself here — the service's suite
      // mocks addTransaction and the wizard's mocks the service — and the
      // two lists are deliberately out of step: the deselected row above the
      // failing one means it is third on the card and second in what was
      // submitted, so a record read back by position would re-offer the
      // wrong row. The record names it by id instead.
      stubReceiptSeams();

      // No hand-off here, and the wizard reads whatever state stands.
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
      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 4);

      component.stepper.selectedIndex = 2;
      fixture.detectChanges();
      expect(component.stepper.selectedIndex).toBe(2);

      const rows = component.extractedTransactions();
      const second = rows[1];
      const zeroRow = rows[2];
      // The write filters on the row's own flag, which is what puts the
      // failing row at a different position in each list.
      component.onTransactionsUpdated(
        rows.map(r => (r.id === second.id ? { ...r, selected: false } : r))
      );
      fixture.detectChanges();

      // Called from the review step, not from Confirm: the unpriced row holds
      // unfilledRows, so the linear stepper refuses index 3 and the Import
      // button is disabled. What is under test is the write's own refusal,
      // which the guard exists to keep a reviewer away from.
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
      // The failed and succeeded rows' checks leave with them; the
      // deselected row was never touched, so its own verdict — a fresh row,
      // no match — stands as it was.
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
      // Refused before any write reaches Firestore; were that guard ever to
      // go, the rules would refuse it and the message would be a denial.
      expect(errors?.[0].message)
        .withContext('the service\'s own refusal, before any write: without that guard the rules would refuse the row and the message would be a denial')
        .toBe(INVALID_AMOUNT_ERROR);
      // The two rows the write took, and neither the deselected one nor the
      // refused one. The file names no currency, so every row is the
      // account's base — and reading the field back at all is the proof the
      // deployed rules accept it.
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
      // The refusal is the emulator's own. importCreateValid takes only the
      // four sources it lists, so a record opened under any other is turned
      // away by the first write confirmImport makes, before a single row is
      // attempted. The unit suite can only reject a mock; this is the code
      // the wizard will read off the cause.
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

      // The rejection is the positive proof the two reads below lean on: an
      // empty result would also hold if the call had never reached Firestore.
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
      // The rows are written for real; what is refused is the completion
      // that closes the record, the one step a unit suite can only mock.
      // failImport stays real under the real rules, so the record the
      // wizard sends the reader to is the one the refusal left.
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
        await component.processFiles();
        await until(fixture, () => component.extractedTransactions().length === 2);

        component.stepper.selectedIndex = 3;
        fixture.detectChanges();
        expect(component.selectedCount()).toBe(2);
        expect(importButton().disabled)
          .withContext('the reviewer can press Import before the refusal')
          .toBeFalse();

        importButton().click();
        // The press seals the wizard in the same task it is made in, and the
        // seal lifts only when the confirm has run to its end, whichever way
        // it ended: the reads below mean nothing before that.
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

        // Karma loads no catalog, so the notice is the bare key on both
        // sides: what this pins is which key the refusal is read through,
        // never the sentence the catalogs carry.
        const notice = (): string => document.querySelector('.snackbar-error')?.textContent ?? '';
        const wanted = translation.t('import.wholeFailedConnection');
        expect(wanted).withContext('an empty key would match any notice').not.toBe('');
        // The last notice read, since the snackbar is gone after its five
        // seconds and a failure should name what was on screen instead.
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
        // The rows the write took are gone from Confirm, so Import has
        // nothing to press on a second time.
        expect(component.selectedCount()).toBe(0);
        expect(importButton().disabled).toBeTrue();
      } finally {
        // The case's own rows, found again rather than remembered, so a
        // failure half-way through still leaves the ledger as it was.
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
      // A reader that reports fractional yen. The rounding happens where the
      // review row is built, so the card shows the figure the ledger will
      // hold — including the split trigger, which is offered on the rounded
      // amount rather than on the reading behind it.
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
      // The model figure above is the discriminator: JPY formats with no
      // decimals, so the card would read ¥559 over an unrounded 559.4 too —
      // the currency's own formatting never exposes a sub-unit reading.
      expect(amountText)
        .withContext('on the card; the row\'s 559 above is what tells it apart, since JPY formats an unrounded 559.4 as 559 too')
        .toContain('559');
      expect(card.querySelector('.split-trigger'))
        .withContext('the rounded figure clears the two-minor-unit floor')
        .not.toBeNull();

      // The receipt was printed on another day, and the row answers for
      // itself before Import is released.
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

      // No hand-off here, and the wizard reads whatever state stands.
      history.replaceState({}, '');

      const translation = TestBed.inject(TranslationService);
      const service = TestBed.inject(AIImportService);

      const fixture = TestBed.createComponent(ImportWizardComponent);
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;

      // Every mat-step body is eager — none uses matStepContent — so the
      // processing card is in the DOM without navigating to it, and the two
      // signals the real service would write are written here directly
      // instead of running a door to reach one step of it.
      service.processingStep.set({ name: 'categorizing' });
      service.isProcessing.set(true);
      fixture.detectChanges();

      // Karma loads no catalog, so the line is the bare key on both sides of
      // the comparison: what this pins is which key the step renders and that
      // it is on screen, never the sentence the catalogs carry.
      expect(host.querySelector('.processing-status')?.textContent?.trim())
        .toBe(translation.t('import.categorizingTransactions'));

      service.isProcessing.set(false);
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  // The web share path as the share-target worker leaves it: rows in the
  // real IndexedDB stash, stamped for this account, and the wizard opened at
  // the URL the worker redirects to. Karma is not a native platform, so the
  // real ShareIntakeService drains the real stash into the real zone. The
  // stash hands its rows back in id order, and the banner's sentences follow
  // it.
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

  // Steps until `rowCount` rows show and the share flags are off the URL.
  // Both halves are needed: the sign-in effect's count() runs before the
  // wizard's consume(), sees the seeded rows and navigates to ?source=share
  // again, and the listening wizard strips that too and drains nothing. A
  // wait on the URL alone would end at the first strip.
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

  // Three shares, one of each kind: a photo the gate lets through, an empty
  // PDF and a backup it refuses. Then the wizard, opened on them.
  const openOnShares = async () => {
    stubReceiptSeams();
    history.replaceState({}, '');

    TestBed.inject(Router).resetConfig([{ path: 'import/file', component: ImportWizardComponent }]);
    const stash = TestBed.inject(ShareStashStore);
    await stash.clearAll(); // opens the stash at v2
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
      // A pin written after the fix: with the zone left out, the drain only
      // calling `this.onFilesSelected(accepted)`, no row reaches the zone and
      // the share never settles.
      const { stash, consumeAll, harness, wizard } = await openOnShares();
      const translation = TestBed.inject(TranslationService);
      const host = harness.fixture.nativeElement as HTMLElement;

      expect(shareRows()).toEqual(['shared-receipt.png']);
      // The selection is written from the zone's list: the same File, not a
      // second copy of it.
      expect(wizard.selectedFiles().length).withContext('the selection').toBe(1);
      expect(wizard.selectedFiles()[0]).toBe(wizard.dropzone()!.selectedFiles()[0]);
      // Karma loads no catalog: the sentences and the separator are the bare keys on both sides.
      expect(host.querySelector('app-file-dropzone .error-message')?.textContent?.trim()).toBe(
        translation.t('import.fileEmpty', { name: 'empty.pdf' }) +
          translation.t('common.sentenceSeparator') +
          translation.t('import.shareBackup', { name: 'backup.json' })
      );
      // So the banner proves the reasons and their order, and the names are
      // proved here, from the gate's own answer, and in the unit specs.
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
      // The effect's own ?source=share is drained too, and finds the stash
      // the first drain emptied.
      expect(consumeAll.calls.count()).toBe(2);
      expect(await consumeAll.calls.mostRecent().returnValue).toEqual({
        accepted: [],
        refused: []
      });

      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    30000
  );

  it(
    'drains a second share into the wizard already open, beside the first',
    async () => {
      // A pin written after the fix: with one read of route.snapshot in place
      // of the queryParamMap stream it fails at the wait it shares with the
      // case above, and with the drain returning while the selection holds a
      // file it fails at its second wait.
      const { harness, wizard } = await openOnShares();

      // A share made while the wizard is open: the router reuses it, as it
      // does on iOS, so the share reaches it only as new params.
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
    "says a lost share and takes the worker's flags off the URL",
    async () => {
      // The URL the share-target worker redirects to when stashing the POST
      // threw. Karma is not a native platform, so the real ShareIntakeService
      // drains the real IndexedDB stash: the web share path end to end, with
      // the real snackbar and the real router. Only the cloud provider and
      // the rate fetch are stubbed, to keep the page off the network.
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

      // Karma loads no catalog: the line is the bare key on both sides.
      expect(notice()).toContain(translation.t('import.shareLost'));
      expect(document.querySelectorAll('.snackbar-error').length)
        .withContext('one notice for one lost share')
        .toBe(1);
      expect(router.url).toBe('/import/file');
      // The strip changes query params only, so the same wizard stays. The
      // params it leaves carry no `source`, so the listening wizard does not
      // drain again.
      expect(harness.routeDebugElement?.componentInstance).toBe(wizard);

      TestBed.inject(MatSnackBar).dismiss();
      harness.fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 300));
      document.querySelector('.cdk-overlay-container')?.remove();
    },
    30000
  );

  // A drop from the desktop onto the real upload area. The zone is no
  // control of its own, and the frame around it holds the drag listeners, so
  // the event is dispatched on the zone and bubbles out to them, as a drop
  // on the zone does.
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
      // A pin written after the fix: with the frame's (drop) binding removed,
      // the drop reaches no handler, since the host answers a click and never
      // a drop, and nothing is selected.
      stubReceiptSeams();
      // No provider: a CSV needs no reader, and its rows fall to their own
      // side's catch-all without a model asked.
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

      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 2);

      // The stepper is linear with no hand-off; steps 0 and 1 are complete.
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
      // Dated today, so neither receipt asks about its date before Import.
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
      // Import attaches the photos picked, and the quota check reads Remote
      // Config, which has no emulator.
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

      // Each photo's bytes are its own, so a stored photo can be told from
      // its neighbour.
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
      const up = rowOf(b.name)?.querySelector<HTMLButtonElement>('.reorder-btn') ?? null;
      expect(up).withContext("photo 2's up arrow").not.toBeNull();
      // Karma loads no catalog: the name is the bare key on both sides.
      expect(up!.getAttribute('aria-label'))
        .toBe(translation.t('import.movePhotoUpLabel', { position: 2, name: b.name }));
      expect(up!.disabled).withContext("photo 2's up arrow is live").toBeFalse();
      up!.click();
      fixture.detectChanges();

      expect(names()).withContext('photo 2 moved up, the CSV kept below the photos').toEqual([b.name, a.name, csv.name]);
      expect(badges()).toEqual(['1', '2']);
      expect(component.selectedFiles().map(f => f.name)).toEqual([b.name, a.name, csv.name]);

      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 3);

      // Jasmine's equality finds two Files equal whatever they hold, so the
      // photos are told apart by name.
      expect(read).toHaveBeenCalledTimes(1);
      expect(read.calls.mostRecent().args[0].map(f => f.name))
        .withContext('the photos read, in badge order')
        .toEqual([b.name, a.name]);

      // The stepper is linear with no hand-off; steps 0 and 1 are complete.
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

      // Receipt 1 was read from photo 1, which is b once moved up, and it
      // keeps b's bytes; receipt 2 keeps a's.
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

        // The slot b will land in is an empty dashed outline in the primary's
        // text step. The colour is read off the token under whichever scheme
        // this browser renders, so it holds on a dark machine and a light CI.
        const slot = list?.querySelector<HTMLElement>(':scope > .cdk-drag-placeholder');
        expect(slot).withContext("the dragged photo's slot").not.toBeNull();
        if (slot) {
          const edge = tokenValue('--color-primary-text');
          expect(getComputedStyle(slot).borderStyle).withContext("the slot's edge").toBe('dashed');
          expect(getComputedStyle(slot).borderColor).withContext("the slot's edge colour").toBe(edge);
        }
        // The lifted row is drawn inside the list, where the list's width
        // query lays it out as it lay.
        expect(document.querySelector('.cdk-drag-preview')?.parentElement)
          .withContext("the lifted row's parent")
          .toBe(list);
      });

      expect(names()).withContext('b dropped on a, the CSV kept below the photos').toEqual([b.name, a.name, csv.name]);
      expect(badges()).toEqual(['1', '2']);
      expect(component.selectedFiles().map(f => f.name)).toEqual([b.name, a.name, csv.name]);

      await component.processFiles();
      await until(fixture, () => component.extractedTransactions().length === 3);

      // Jasmine's equality finds two Files equal whatever they hold, so the
      // photos are told apart by name.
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
