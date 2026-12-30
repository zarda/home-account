import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore, connectFirestoreEmulator, Firestore, doc, setDoc,
} from '@angular/fire/firestore';

import { NativeReceiptService } from './native-receipt.service';
import { VisionOcrService } from './vision-ocr.service';
import { AppleIntelligenceService } from './apple-intelligence.service';
import { CategoryService } from './category.service';
import { AuthService } from './auth.service';
import { VisionOCRResult } from '../plugins/vision-ocr.plugin';
import { AppleReceiptExtraction } from '../plugins/apple-intelligence.plugin';
import { VERIFY_FIELD_THRESHOLD } from '../../models';
import {
  gradeCategorySuggestion,
  fallbackCategoryFor,
  FALLBACK_CATEGORY_ID,
  UNCATEGORIZED_CATEGORY_CONFIDENCE,
  UNRESOLVED_CATEGORY_CONFIDENCE,
} from '../utils/categorization.utils';
import { REVIEW_AMOUNT_CONFIDENCE } from '../../models/import-history.model';
import { MODEL_READ_GRADE } from '../utils/receipt-amount-grade.utils';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('on-device receipt categories over the live catalog (smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  const CUSTOM_ID = 'custom_boat_maintenance';
  const CUSTOM_NAME = 'Boat Maintenance';
  const DELETED_ID = 'food_restaurants';
  const DELETED_NAME = 'Restaurants';
  const INCOME_ID = 'employment_salary';
  const INCOME_NAME = 'Salary';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;

  let service: NativeReceiptService;
  let visionMock: jasmine.SpyObj<VisionOcrService>;
  let appleMock: jasmine.SpyObj<AppleIntelligenceService>;

  const ocrResult: VisionOCRResult = {
    text: 'Harbour Supplies\n01/15/2026\nTotal: $120.50',
    blocks: [],
    confidence: 0.9,
    blockCount: 3,
  };

  const imageFile = () => new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });

  /** Run a scan whose foundation-model answer names `category`, and `kind` when it gives a verdict. */
  const scanAnswering = async (category: string, kind?: AppleReceiptExtraction['kind']) => {
    appleMock.isModelAvailable.and.returnValue(true);
    appleMock.parseReceiptText.and.resolveTo({
      kind, merchant: 'Harbour Supplies', date: '2026-01-15',
      amount: 120.5, currency: 'USD', category, details: '',
    });
    return (await service.processImage(imageFile())).transactions[0];
  };

  beforeAll(async () => {
    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `native-receipt-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    uid = (await signInAnonymously(auth)).user.uid;

    const categoryDoc = (id: string) => doc(firestore, `users/${uid}/categories/${id}`);
    await setDoc(categoryDoc(CUSTOM_ID), {
      id: CUSTOM_ID, userId: uid, name: CUSTOM_NAME, icon: 'sailing',
      color: '#0277bd', type: 'expense', order: 900, isActive: true, isDefault: false,
    });
    await setDoc(categoryDoc(DELETED_ID), {
      id: DELETED_ID, userId: uid, name: 'categoryNames.restaurants', icon: 'restaurant',
      color: '#e64a19', type: 'expense', order: 12, isActive: false, isDefault: true,
    });
    await setDoc(categoryDoc(INCOME_ID), {
      id: INCOME_ID, userId: uid, name: 'categoryNames.salary', icon: 'payments',
      color: '#4caf50', type: 'income', order: 13, isActive: true, isDefault: true,
    });
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    visionMock = jasmine.createSpyObj('VisionOcrService', [
      'detectEnvironment', 'isAvailable', 'recognizeText', 'isMacEnvironment',
    ]);
    visionMock.isAvailable.and.resolveTo({ available: true });
    visionMock.recognizeText.and.resolveTo(ocrResult);

    appleMock = jasmine.createSpyObj('AppleIntelligenceService', [
      'detectAvailability', 'isModelAvailable', 'parseReceiptText',
    ]);
    appleMock.isModelAvailable.and.returnValue(false);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        {
          provide: AuthService,
          useValue: { userId: () => uid, currentUser: () => null },
        },
        { provide: VisionOcrService, useValue: visionMock },
        { provide: AppleIntelligenceService, useValue: appleMock },
      ],
    });

    await firstValueFrom(TestBed.inject(CategoryService).loadCategories());
    service = TestBed.inject(NativeReceiptService);
  });

  it('merges the account categories from Firestore into the catalog the matcher sees', () => {
    const categories = TestBed.inject(CategoryService).categories();

    expect(categories.length).toBeGreaterThan(1);
    expect(categories.find(c => c.id === CUSTOM_ID)?.name).toBe(CUSTOM_NAME);
    expect(categories.find(c => c.id === DELETED_ID)?.isActive).toBeFalse();
  });

  it('resolves a category that exists only in this account, and keeps its extraction grade', async () => {
    const transaction = await scanAnswering(CUSTOM_NAME);

    expect(transaction.suggestedCategoryId).toBe(CUSTOM_ID);
    expect(gradeCategorySuggestion(transaction)).toEqual({
      suggestedCategoryId: CUSTOM_ID,
      categoryConfidence: ocrResult.confidence,
      categorySource: 'device',
    });
  });

  it('does not file a receipt under a category this account deleted', async () => {
    const transaction = await scanAnswering(DELETED_NAME);

    expect(transaction.suggestedCategoryId).toBeUndefined();
    expect(gradeCategorySuggestion(transaction)).toEqual({
      suggestedCategoryId: FALLBACK_CATEGORY_ID,
      categoryConfidence: UNRESOLVED_CATEGORY_CONFIDENCE,
    });
  });

  it('does not reach a deleted category through the keyword map either', async () => {
    const transaction = await scanAnswering('a restaurant downtown');

    expect(transaction.suggestedCategoryId).toBeUndefined();
    expect(gradeCategorySuggestion(transaction).categoryConfidence)
      .toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
  });

  it('offers this account own category to the model and never the deleted one', async () => {
    await scanAnswering(CUSTOM_NAME);

    const sent = appleMock.parseReceiptText.calls.mostRecent().args[0].categories ?? [];
    expect(sent.some(line => line.startsWith(`${CUSTOM_ID}:`))).toBeTrue();
    expect(sent.filter(line => line.startsWith(`${DELETED_ID}:`))).toEqual([]);
  });

  it('sends no income category over the live Firestore merge', async () => {
    await scanAnswering(CUSTOM_NAME);

    const sent = appleMock.parseReceiptText.calls.mostRecent().args[0].categories ?? [];
    expect(sent.filter(line => line.startsWith(`${INCOME_ID}:`))).toEqual([]);
  });

  it('does not resolve a scan onto an income category read off the live merge', async () => {
    const transaction = await scanAnswering(INCOME_NAME);

    expect(transaction.suggestedCategoryId).toBeUndefined();
  });

  it('files a refund the model read under other_income for review, refusing the category it named', async () => {
    const transaction = await scanAnswering(CUSTOM_NAME, 'refund');
    const categories = TestBed.inject(CategoryService).categories();

    expect(transaction.type).toBe('income');
    expect(transaction.fieldConfidence?.type).toBe(0.5);
    expect(transaction.fieldConfidence!.type!).toBeLessThan(VERIFY_FIELD_THRESHOLD);
    expect(transaction.suggestedCategoryId).toBe(CUSTOM_ID);
    expect(gradeCategorySuggestion(transaction, transaction.type, categories)).toEqual({
      suggestedCategoryId: fallbackCategoryFor('income'),
      categoryConfidence: UNRESOLVED_CATEGORY_CONFIDENCE,
    });
  });

  it('files a slip whose minus is glued to its label on the income side of the live catalog, refusing the expense entry the model named', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\n合計-$120.50',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);
    const categories = TestBed.inject(CategoryService).categories();

    expect(transaction.type).toBe('income');
    expect(transaction.fieldConfidence?.type).toBe(0.5);
    expect(transaction.fieldConfidence!.type!).toBeLessThan(VERIFY_FIELD_THRESHOLD);
    expect(transaction.suggestedCategoryId).toBe(CUSTOM_ID);
    expect(gradeCategorySuggestion(transaction, transaction.type, categories)).toEqual({
      suggestedCategoryId: fallbackCategoryFor('income'),
      categoryConfidence: UNRESOLVED_CATEGORY_CONFIDENCE,
    });
  });

  it('files a slip whose total stands in accounting parentheses, a space after its sign, on the income side of the live catalog, refusing the expense entry the model named', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nTotal ($ 120.50)',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);
    const categories = TestBed.inject(CategoryService).categories();

    expect(transaction.type).toBe('income');
    expect(transaction.fieldConfidence?.type).toBe(0.5);
    expect(transaction.fieldConfidence!.type!).toBeLessThan(VERIFY_FIELD_THRESHOLD);
    expect(transaction.suggestedCategoryId).toBe(CUSTOM_ID);
    expect(gradeCategorySuggestion(transaction, transaction.type, categories)).toEqual({
      suggestedCategoryId: fallbackCategoryFor('income'),
      categoryConfidence: UNRESOLVED_CATEGORY_CONFIDENCE,
    });
  });

  it('flags a purchase the model read over a negative printed on another total, and keeps the category it named', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nTotal: -$14.03',
    });

    const transaction = await scanAnswering(CUSTOM_NAME, 'purchase');
    const categories = TestBed.inject(CategoryService).categories();

    expect(transaction.type).toBe('expense');
    expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8, type: 0.3 });
    expect(transaction.suggestedCategoryId).toBe(CUSTOM_ID);
    expect(gradeCategorySuggestion(transaction, transaction.type, categories)).toEqual({
      suggestedCategoryId: CUSTOM_ID,
      categoryConfidence: ocrResult.confidence,
      categorySource: 'device',
    });
  });

  it('grades an answer the live catalog cannot place for review, not by how well Vision read', async () => {
    const transaction = await scanAnswering('Antimatter Containment');

    expect(transaction.suggestedCategoryId).toBeUndefined();
    expect(transaction.confidence).toBe(ocrResult.confidence);
    expect(gradeCategorySuggestion(transaction).categoryConfidence)
      .toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
  });

  it('grades a scan nothing categorized at the floor, below an answer that resolved to nothing', async () => {
    appleMock.isModelAvailable.and.returnValue(false);

    const transaction = (await service.processImage(imageFile())).transactions[0];

    expect(appleMock.parseReceiptText).not.toHaveBeenCalled();
    expect(transaction.categoryAttempted).toBeFalse();
    expect(gradeCategorySuggestion(transaction)).toEqual({
      suggestedCategoryId: FALLBACK_CATEGORY_ID,
      categoryConfidence: UNCATEGORIZED_CATEGORY_CONFIDENCE,
    });
    expect(UNCATEGORIZED_CATEGORY_CONFIDENCE).toBeLessThan(UNRESOLVED_CATEGORY_CONFIDENCE);
  });

  it('a receipt whose text carries no readable date comes back with fieldConfidence.date 0', async () => {
    appleMock.isModelAvailable.and.returnValue(false);
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\nTotal: $120.50',
    });

    const transaction = (await service.processImage(imageFile())).transactions[0];

    expect(transaction.fieldConfidence?.date).toBe(0);
  });

  it('a model total that differs from the total the text parser read past the cash handed over comes back flagged', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nTotal: $379.50\nCash $500.00\nChange $120.50',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);

    expect(transaction.amount).toBe(120.5);
    expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8 });
  });

  it('a model total a fraction of a yen off the total the text parser read comes back as the same total, at the grade of a model reading', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nTotal: ¥12,050',
    });
    appleMock.isModelAvailable.and.returnValue(true);
    appleMock.parseReceiptText.and.resolveTo({
      merchant: 'Harbour Supplies', date: '2026-01-15',
      amount: 12050.4, currency: 'JPY', category: CUSTOM_NAME, details: '',
    });

    const transaction = (await service.processImage(imageFile())).transactions[0];

    expect(transaction.amount).toBe(12050.4);
    expect(transaction.currency).toBe('JPY');
    expect(transaction.fieldConfidence)
      .withContext('a total read as another one is graded REVIEW_AMOUNT_CONFIDENCE, under the bar')
      .toEqual({ amount: MODEL_READ_GRADE, date: MODEL_READ_GRADE });
    expect(MODEL_READ_GRADE).toBeGreaterThanOrEqual(VERIFY_FIELD_THRESHOLD);
    expect(REVIEW_AMOUNT_CONFIDENCE).toBeLessThan(VERIFY_FIELD_THRESHOLD);
  });

  it('a receipt whose priced line prints a count larger than its price comes back with that price flagged', async () => {
    appleMock.isModelAvailable.and.returnValue(false);
    visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\nRoom 412 $89.00' });

    const transaction = (await service.processImage(imageFile())).transactions[0];

    expect(transaction.amount).toBe(89);
    expect(transaction.fieldConfidence).toEqual({ amount: 0.6, date: 0 });
    expect(transaction.fieldConfidence!.amount!).toBeLessThan(VERIFY_FIELD_THRESHOLD);
  });

  it('a model total that agrees with a price the text parser read under a larger count keeps the parser grade', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nRoom 412 $120.50',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);

    expect(transaction.amount).toBe(120.5);
    expect(transaction.fieldConfidence).toEqual({ amount: 0.6, date: 0.8 });
  });

  it('a model total that is the item a coupon was taken from, where the text parser read the total it leaves, comes back flagged', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nRope $120.50\nCoupon -$30.00\nTotal: $90.50',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);

    expect(transaction.amount).toBe(120.5);
    expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8 });
  });

  it('a model total that agrees with the total the text parser read under a discount keeps the parser grade', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nRope $150.50\nCoupon -$30.00\nTotal: $120.50',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);

    expect(transaction.amount).toBe(120.5);
    expect(transaction.fieldConfidence).toEqual({ amount: 0.6, date: 0.8 });
    expect(transaction.fieldConfidence!.amount!).toBeLessThan(VERIFY_FIELD_THRESHOLD);
  });

  it('a model total that is the item above a total printed with no currency mark, where the text parser read that total, comes back flagged', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n01/15/2026\nRope $120.50\nTax $9.64\nTotal 130.14',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);

    expect(transaction.amount).toBe(120.5);
    expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8 });
  });

  it('a model total the text parser does not back on a receipt that prints a currency code and no sign comes back flagged', async () => {
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\n15.01.2026 14:32 USD\nRope 120.50\nTax 9.64\nTotal 130.14',
    });

    const transaction = await scanAnswering(CUSTOM_NAME);

    expect(transaction.amount).toBe(120.5);
    expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8 });
  });

  it('a receipt whose only figures are a priced line with its sign before the price comes back with that price as its amount and fieldConfidence.date 0', async () => {
    appleMock.isModelAvailable.and.returnValue(false);
    visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Harbour Supplies\nRope 1 $10.00' });

    const transaction = (await service.processImage(imageFile())).transactions[0];

    expect(transaction.amount).toBe(10);
    expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0 });
  });

  it('a receipt that prints its date under its priced lines comes back with that date at fieldConfidence.date 0.9', async () => {
    appleMock.isModelAvailable.and.returnValue(false);
    visionMock.recognizeText.and.resolveTo({
      ...ocrResult,
      text: 'Harbour Supplies\nRope 1 $10.00\nTotal: $10.00\n01/15/2026',
    });

    const transaction = (await service.processImage(imageFile())).transactions[0];

    expect(transaction.amount).toBe(10);
    expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9 });
    expect(transaction.date.getTime()).toBe(new Date(2026, 0, 15).getTime());
  });
});
