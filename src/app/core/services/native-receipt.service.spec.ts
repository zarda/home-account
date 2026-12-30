import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { NativeReceiptService } from './native-receipt.service';
import { VisionOcrService } from './vision-ocr.service';
import { AppleIntelligenceService } from './apple-intelligence.service';
import { CategoryService } from './category.service';
import { TranslationService } from './translation.service';
import { VisionOCRResult } from '../plugins/vision-ocr.plugin';
import { AppleReceiptExtraction } from '../plugins/apple-intelligence.plugin';
import { Category, VERIFY_FIELD_THRESHOLD } from '../../models';
import { REVIEW_AMOUNT_CONFIDENCE } from '../../models/import-history.model';

describe('NativeReceiptService', () => {
  let service: NativeReceiptService;
  let visionMock: jasmine.SpyObj<VisionOcrService>;
  let appleMock: jasmine.SpyObj<AppleIntelligenceService>;

  /**
   * Exactly the shapes CategoryService builds (#270): a default stores its
   * i18n key as its name, its id keeps the key's camelCase tail, and a
   * category the user deleted stays in the list with isActive false; a
   * display-name fixture is a catalog the app never produces, and is how the
   * raw-key payload stayed green. The one income entry is there only to prove
   * the model is never offered it, even for a refund, and that an answer
   * naming it does not resolve.
   */
  const categories = [
    { id: 'food', name: 'categoryNames.food', type: 'expense', isActive: true },
    { id: 'food_groceries', name: 'categoryNames.groceries', type: 'expense', parentId: 'food', isActive: true },
    { id: 'food_coffeeAndDrinks', name: 'categoryNames.coffeeAndDrinks', type: 'expense', parentId: 'food', isActive: true },
    { id: 'food_restaurants', name: 'categoryNames.restaurants', type: 'expense', parentId: 'food', isActive: false },
    { id: 'employment_salary', name: 'categoryNames.salary', type: 'income', isActive: true },
  ] as Category[];

  const displayNames: Record<string, string> = {
    'categoryNames.food': 'Food & Drinks',
    'categoryNames.groceries': 'Groceries',
    'categoryNames.coffeeAndDrinks': 'Coffee & Drinks',
    'categoryNames.restaurants': 'Restaurants',
    'categoryNames.salary': 'Salary',
  };

  const ocrResult: VisionOCRResult = {
    text: 'Starbucks\n01/15/2026\nTotal: $12.50',
    blocks: [],
    confidence: 0.9,
    blockCount: 3,
  };

  const imageFile = () => new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });

  const REFUND_TEXT = 'Harbour Supplies\n2026-01-15\nTotal -$14.03';
  const TWIN_TEXT = 'Shop\n2026-01-15\nTotal $14.03\nVISA -$14.03';
  const SPACED_PARENS_TEXT = 'Laden\n2026-01-15\nMilch -7,02 €\nBrot -9,02 €\nSumme (16,04 €)';
  const PRICE_IN_SPACED_PARENS_TEXT = 'Laden\n2026-01-15\nSumme 12,50 €\nStatt (15,00 €)';

  beforeEach(() => {
    visionMock = jasmine.createSpyObj('VisionOcrService', [
      'detectEnvironment',
      'isAvailable',
      'recognizeText',
      'isMacEnvironment',
    ]);
    visionMock.isAvailable.and.resolveTo({ available: true });
    visionMock.recognizeText.and.resolveTo(ocrResult);

    appleMock = jasmine.createSpyObj('AppleIntelligenceService', [
      'detectAvailability',
      'isModelAvailable',
      'parseReceiptText',
    ]);
    appleMock.isModelAvailable.and.returnValue(false);

    TestBed.configureTestingModule({
      providers: [
        NativeReceiptService,
        { provide: VisionOcrService, useValue: visionMock },
        { provide: AppleIntelligenceService, useValue: appleMock },
        {
          provide: CategoryService,
          useValue: jasmine.createSpyObj('CategoryService', ['loadCategories'], {
            categories: signal(categories),
          }),
        },
        {
          provide: TranslationService,
          useValue: { t: (key: string) => displayNames[key] ?? key },
        },
      ],
    });

    service = TestBed.inject(NativeReceiptService);
  });

  it('should reject when Vision OCR is unavailable', async () => {
    visionMock.isAvailable.and.resolveTo({ available: false });

    await expectAsync(service.processImage(imageFile()))
      .toBeRejectedWithError('Vision OCR is not available on this device.');
  });

  describe('regex fallback parsing', () => {
    it('should structure OCR text with the basic parser when Apple Intelligence is unavailable', async () => {
      const result = await service.processImage(imageFile());

      expect(appleMock.parseReceiptText).not.toHaveBeenCalled();
      expect(result.source).toBe('native');
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.confidence).toBeLessThan(0.9);

      const transaction = result.transactions[0];
      expect(transaction.description).toBe('Starbucks');
      expect(transaction.amount).toBe(12.5);
      expect(transaction.currency).toBe('USD');
      expect(transaction.type).toBe('expense');
      expect(transaction.fieldConfidence?.type).toBeUndefined();
      expect(transaction.source).toBe('native');
      expect(transaction.notes).toBe(ocrResult.text);
    });

    it('reports that nothing attempted to categorize the row', async () => {
      const result = await service.processImage(imageFile());

      const transaction = result.transactions[0];
      expect(transaction.suggestedCategoryId).toBeUndefined();
      expect(transaction.categoryAttempted).toBeFalse();
    });

    it('grades an unreadable amount and an unreadable date, through the parser\'s own grades', async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'ありがとうございました' });

      const result = await service.processImage(imageFile());

      expect(result.transactions[0].fieldConfidence).toEqual({ amount: 0, date: 0 });
    });

    it('should pass the recognized image to Vision OCR as base64', async () => {
      await service.processImage(imageFile());

      const args = visionMock.recognizeText.calls.mostRecent().args[0];
      expect(args.image).toMatch(/^data:/);
      expect(args.languages).toBeUndefined();
    });

    it('should report no confidence when the parser found nothing in the text', async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'ありがとうございました' });

      const result = await service.processImage(imageFile());

      expect(result.transactions[0].amount).toBe(0);
      expect(result.confidence).toBe(0);
    });

    it('the regex lane grades a missing date at zero, next to the amount confidence', async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\n$100\n$8\n$108' });

      const result = await service.processImage(imageFile());

      expect(result.transactions[0].fieldConfidence).toEqual({ amount: 0.8, date: 0 });
    });

    it('the regex lane reports both field confidences', async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\n2026-01-15\n$100\n$8\n$108' });

      const result = await service.processImage(imageFile());

      expect(result.transactions[0].fieldConfidence).toEqual({ amount: 0.8, date: 0.9 });
    });

    it('should flag a demoted tendered read below the verify threshold', async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\n$481\n$500\n$19' });

      const result = await service.processImage(imageFile());

      expect(result.transactions[0].fieldConfidence!.amount).toBe(0.6);
      expect(result.transactions[0].fieldConfidence!.amount).toBeLessThan(VERIFY_FIELD_THRESHOLD);
    });

    it("reads a priced line's price as the amount and grades no date", async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\nRope 1 $10.00' });

      const transaction = (await service.processImage(imageFile())).transactions[0];

      expect(transaction.amount).toBe(10);
      expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0 });
    });

    it('reads the date printed under a priced line, and the price above it', async () => {
      visionMock.recognizeText.and.resolveTo({
        ...ocrResult,
        text: 'Harbour Supplies\nRope 1 $10.00\nTotal: $10.00\n01/15/2026',
      });

      const transaction = (await service.processImage(imageFile())).transactions[0];

      expect(transaction.amount).toBe(10);
      expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9 });
      expect(transaction.date.getTime()).toBe(new Date(2026, 0, 15).getTime());
    });

    it('should flag a figure read under a larger count below the verify threshold', async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\nRoom 412 $89.00' });

      const transaction = (await service.processImage(imageFile())).transactions[0];

      expect(transaction.amount).toBe(89);
      expect(transaction.fieldConfidence).toEqual({ amount: 0.6, date: 0 });
    });

    it('should file a refund total printed as a labelled aside as an expense whose type is asked about', async () => {
      visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'REFUND\n2026-01-15\n(Total $64.79)' });

      const transaction = (await service.processImage(imageFile())).transactions[0];

      expect(transaction.type).toBe('expense');
      expect(transaction.amount).toBe(64.79);
      expect(transaction.fieldConfidence?.type).toBe(0.3);
    });

    it('should flag a total read past a regular price in parentheses below the verify threshold', async () => {
      visionMock.recognizeText.and.resolveTo({
        ...ocrResult,
        text: 'Shop\n2026-01-15\nTotal $120.50\n(Reg $150.00)',
      });

      const transaction = (await service.processImage(imageFile())).transactions[0];

      expect(transaction.amount).toBe(120.5);
      expect(transaction.fieldConfidence).toEqual({ amount: 0.6, date: 0.9, type: 0.3 });
      expect(transaction.fieldConfidence!.amount!).toBeLessThan(VERIFY_FIELD_THRESHOLD);
    });

    const DEMOTED_READINGS = [
      { reason: 'tender', reads: 'a total and its change', text: 'Shop\n$481\n$500\n$19', amount: 481 },
      { reason: 'aside', reads: 'a regular price in parentheses', text: 'Shop\nTotal $120.50\n(Reg $150.00)', amount: 120.5 },
      { reason: 'aside', reads: 'a total printed in parentheses itself', text: 'Shop 7\n(Total $64.79)', amount: 64.79 },
      { reason: 'count', reads: 'a larger bare number beside the price', text: 'Shop\nRoom 412 $89.00', amount: 89 },
      { reason: 'discount', reads: 'an item a coupon was taken from', text: 'Shop\nRope 1 $3.00\nCoupon -$1.00\nTotal: $2.00', amount: 2 },
      { reason: 'discount', reads: 'the price before a coupon, kept where a free item prints the same figure negative', text: 'Shop\nShirt $20.00\nShirt $20.00\nBOGO -$20.00\nCoupon -$5.00\nTotal $15.00', amount: 20 },
      { reason: 'unmarked', reads: 'a total with no currency mark', text: 'Shop\nEggs $10.86\nTax $0.87\nTotal 11.73', amount: 11.73 },
    ] as const;

    for (const { reason, reads, text, amount } of DEMOTED_READINGS) {
      it(`carries the parser's reason for doubting the amount on the row: ${reason}, over ${reads}`, async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.amount).toBe(amount);
        expect(transaction.fieldDoubt).toEqual({ amount: reason });
      });
    }

    it('carries no reason where the parser demoted nothing', async () => {
      const transaction = (await service.processImage(imageFile())).transactions[0];

      expect('fieldDoubt' in transaction).toBeFalse();
    });

    describe('which way the money moved', () => {
      it('files a total printed as a negative as income, graded for review', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('income');
        expect(transaction.amount).toBe(14.03);
        expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });
        expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
      });

      it('keeps a total printed both marked and unmarked an expense, graded for review', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: TWIN_TEXT });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('expense');
        expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.3 });
      });

      it('files a total in accounting parentheses with its sign one space after the figure as income, graded for review', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: SPACED_PARENS_TEXT });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('income');
        expect(transaction.amount).toBe(16.04);
        expect(transaction.currency).toBe('EUR');
        expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });
        expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
      });

      it('files the euro refund slip as the device printed it, its figures after its labels, as income, graded for review', async () => {
        const slip = [
          'HARBOUR SUPPLIES',
          '2026-09-28 14:32',
          'REFUND',
          'Mooring rope 10m',
          'Subtotal',
          'Tax 7%',
          'TOTAL',
          'Returned to card ending 4242',
          '(14,99 €)',
          '(14,99 €)',
          '(1,05 €)',
          '(16,04 €)',
        ].join('\n');
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: slip });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('income');
        expect(transaction.amount).toBe(16.04);
        expect(transaction.currency).toBe('EUR');
        expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });
      });

      for (const [print, total, amount, currency] of [
        ['a minus glued to a Thai label', 'รวม-฿500.00', 500, 'THB'],
        ["the receipt's own currency code in parentheses", 'Total (16.04 EUR)', 16.04, 'EUR'],
        ['a space against accounting parentheses', 'Total ( $16.04 )', 16.04, 'USD'],
      ] as const) {
        it(`keeps a refund slip whose total prints ${print}, as a purchase prints its own, an expense whose type is asked about`, async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: `REFUND\n2026-01-15\n${total}` });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.amount).toBe(amount);
          expect(transaction.currency).toBe(currency);
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.3 });
          expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
        });
      }

      for (const [print, total, amount, currency] of [
        ['digits grouped with a plain space in accounting parentheses', 'Total (1 234,56 €)', 1234.56, 'EUR'],
      ] as const) {
        it(`files a refund slip whose total prints ${print} as income, graded for review`, async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: `REFUND\n2026-01-15\n${total}` });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('income');
          expect(transaction.amount).toBe(amount);
          expect(transaction.currency).toBe(currency);
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });
          expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
        });
      }

      it('keeps a refund whose round total loses to an item an expense whose type is asked about', async () => {
        visionMock.recognizeText.and.resolveTo({
          ...ocrResult,
          text: 'REFUND\n2026-01-15\nLatte ¥3,183\nBento ¥4,887\n(Refund -¥8,070)',
        });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('expense');
        expect(transaction.fieldConfidence).toEqual({ amount: 0.6, date: 0.9, type: 0.3 });
      });

      it('keeps a purchase whose coupon prints a minus an expense with no type grade', async () => {
        visionMock.recognizeText.and.resolveTo({
          ...ocrResult,
          text: 'Shop\nCoffee $3.20\nCake $2.30\nCoupon -$1.00\nTotal $4.50',
        });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('expense');
        expect(transaction.amount).toBe(4.5);
        expect('type' in transaction.fieldConfidence!).toBeFalse();
      });
    });
  });

  describe('Apple Intelligence parsing', () => {
    beforeEach(() => {
      appleMock.isModelAvailable.and.returnValue(true);
      appleMock.parseReceiptText.and.resolveTo({
        merchant: 'Cafe Tokyo',
        date: '2026-01-15',
        amount: 1200,
        currency: 'JPY',
        category: 'Coffee & Drinks',
        details: 'Latte\nCroissant',
      });
    });

    it('should structure OCR text with the on-device model', async () => {
      const result = await service.processImage(imageFile());

      expect(appleMock.parseReceiptText).toHaveBeenCalledWith({
        text: ocrResult.text,
        categories: [
          'food: Food & Drinks',
          'food_groceries: Food & Drinks / Groceries',
          'food_coffeeAndDrinks: Food & Drinks / Coffee & Drinks',
        ],
      });

      const transaction = result.transactions[0];
      expect(transaction.description).toBe('Cafe Tokyo');
      expect(transaction.amount).toBe(1200);
      expect(transaction.currency).toBe('JPY');
      expect(transaction.notes).toBe('Latte\nCroissant');
      expect(transaction.suggestedCategoryId).toBe('food_coffeeAndDrinks');
      expect(transaction.date.getTime()).toBe(new Date(2026, 0, 15).getTime());
    });

    describe('field confidence', () => {
      it('grades an unreadable amount 0', async () => {
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 0, currency: 'USD', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(0);
      });

      it("takes the text parser's grade when it read the same total", async () => {
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 12.5, currency: 'USD', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(0.8);
      });

      it('carries no reason of the text parser\'s on a total the model read, whose flag keeps the general sentence', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\nRoom 412 $89.00' });
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Shop', date: '2026-01-15', amount: 89, currency: 'USD', category: '', details: '',
        });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.fieldConfidence?.amount).toBe(0.6);
        expect('fieldDoubt' in transaction).toBeFalse();
      });

      it('flags a total the text parser read differently', async () => {
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 999, currency: 'USD', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(REVIEW_AMOUNT_CONFIDENCE);
        expect(result.transactions[0].fieldConfidence?.amount).toBeLessThan(VERIFY_FIELD_THRESHOLD);
      });

      it('lifts a total the text parser read past cash tendered to the model grade', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\n$481\n$500\n$19' });
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 481, currency: 'USD', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(0.8);
      });

      it('flags a model total that differs from a cash-tendered pick', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\n$481\n$500\n$19' });
        for (const amount of [500, 19]) {
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Cafe', date: '2026-01-15', amount, currency: 'USD', category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount)
            .withContext(String(amount))
            .toBe(REVIEW_AMOUNT_CONFIDENCE);
        }
      });

      it("keeps the text parser's grade when it read the same figure under a larger count", async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\nTotal 1280 Tax ¥116' });
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 116, currency: 'JPY', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(0.6);
      });

      it('flags a model that reads the item a discount was taken from, and keeps the parser\'s grade on one that reads the total', async () => {
        const cases: [amount: number, grade: number][] = [
          [3, REVIEW_AMOUNT_CONFIDENCE],
          [2, 0.6],
        ];
        for (const [amount, grade] of cases) {
          visionMock.recognizeText.and.resolveTo({
            ...ocrResult,
            text: 'Shop\nItem 1 $3.00\nCoupon -$1.00\nTotal $2.00',
          });
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Cafe', date: '2026-01-15', amount, currency: 'USD', category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          const graded = result.transactions[0].fieldConfidence?.amount;
          expect(graded).withContext(String(amount)).toBe(grade);
          expect(graded).withContext(String(amount)).toBeLessThan(VERIFY_FIELD_THRESHOLD);
        }
      });

      it("keeps the text parser's grade when it read a cash-tendered pick a count or an aside also moved", async () => {
        for (const text of [
          'Shop\nItem 72 $43.10\nCash $50.00\nChange $6.90',
          'Shop\nCash $50.00\n(Total $43.10)\nChange $6.90\nStore 72',
        ]) {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text });
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Cafe', date: '2026-01-15', amount: 43.1, currency: 'USD', category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount).withContext(text).toBe(0.6);
        }
      });

      it('flags a model total that differs from one the text parser picked by a rule', async () => {
        visionMock.recognizeText.and.resolveTo({
          ...ocrResult,
          text: 'Shop\nItem ¥200\nTotal 1280 Tax ¥116',
        });
        for (const amount of [116, 1280]) {
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Cafe', date: '2026-01-15', amount, currency: 'JPY', category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount)
            .withContext(String(amount))
            .toBe(REVIEW_AMOUNT_CONFIDENCE);
        }
      });

      it('disputes a model that reads the subtotal over a total that prints no currency mark', async () => {
        const text = 'Shop\nEggs 500ml $10.86\nSubtotal $10.86\nTotal 11.73\nTax $0.87';
        const cases: [amount: number, grade: number][] = [
          [10.86, 0.5],
          [11.73, 0.6],
        ];
        for (const [amount, grade] of cases) {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text });
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Cafe', date: '2026-01-15', amount, currency: 'USD', category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount).withContext(String(amount)).toBe(grade);
        }
      });

      it('disputes a model that reads the cash over a change printed with no currency mark, and lifts one that reads the total', async () => {
        const text =
          'Shop\nMilk $17.76\nDate: 08/16/25 06:54 Amount Due: $19.18\nTax 8% $1.42\nCASH $20.00\nCHANGE DUE 0.82';
        const cases: [amount: number, grade: number][] = [
          [20, REVIEW_AMOUNT_CONFIDENCE],
          [19.18, 0.8],
        ];
        for (const [amount, grade] of cases) {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text });
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Cafe', date: '2026-01-15', amount, currency: 'USD', category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount).withContext(String(amount)).toBe(grade);
        }
      });

      it('lifts a model total that agrees with a cash-tendered pick, the known gap', async () => {
        visionMock.recognizeText.and.resolveTo({
          ...ocrResult,
          text: 'Shop\nCoffee 350g $168\nSubtotal $168\nTotal 185 USD\nTax $17',
        });
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 168, currency: 'USD', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(0.8);
      });

      it('disputes a model total the text parser does not back on a receipt that prints a currency code and no sign', async () => {
        const german = 'Shop\n15.01.2026 14:32 EUR\nBrot 2,50\nKaffee 3,20\nSumme 5,70\nBar 10,00\nRückgeld 4,30';
        const japanese = 'STORE #72\n13 .01/ 25 JPY\n弁当 480\n合計 2,499\nお預り 3,000\nお釣り 501';
        const cases: [text: string, amount: number, currency: string, grade: number][] = [
          [german, 10, 'EUR', 0.5],
          [japanese, 480, 'JPY', 0.5],
          [german, 5.7, 'EUR', 0.8],
          [japanese, 2499, 'JPY', 0.5],
          [japanese, 3000, 'JPY', 0.8],
        ];
        for (const [text, amount, currency, grade] of cases) {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text });
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Cafe', date: '2026-01-15', amount, currency, category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount).withContext(`${text} → ${amount}`).toBe(grade);
        }
      });

      it('grades a model total on its own where the receipt prints no currency at all', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\nBrot 2,50\nKaffee 3,20\nSumme 5,70' });
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 3.2, currency: 'EUR', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(0.8);
      });

      it('disputes a model total where the text parser reads a regular price printed with no parenthesis', async () => {
        visionMock.recognizeText.and.resolveTo({
          ...ocrResult,
          text: 'Shop\nTotal $12.50\nReg. Price $15.00',
        });
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 12.5, currency: 'USD', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.amount).toBe(0.5);
      });

      it("keeps the text parser's grade when it read the same total past an aside", async () => {
        visionMock.recognizeText.and.resolveTo({
          ...ocrResult,
          text: 'Shop\n2026-01-15\nTotal $120.50\n(Reg $150.00)',
        });
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date: '2026-01-15', amount: 120.5, currency: 'USD', category: '', details: '',
        });

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence).toEqual({ amount: 0.6, date: 0.8, type: 0.3 });
      });

      it('reads a model total a fraction of a yen off the printed total as the same total', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\n2026-01-15\nTotal ¥538' });
        const cases: [amount: number, grade: number][] = [
          [538.4, 0.8],
          [539, REVIEW_AMOUNT_CONFIDENCE],
        ];
        for (const [amount, grade] of cases) {
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Shop', date: '2026-01-15', amount, currency: 'JPY', category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount).withContext(String(amount)).toBe(grade);
        }
      });

      it("compares at the text parser's currency where the model named none, and at the model's where it named one", async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: 'Shop\n2026-01-15\nTotal ¥538' });
        const cases: [currency: string, grade: number][] = [
          ['', 0.8],
          ['USD', REVIEW_AMOUNT_CONFIDENCE],
        ];
        for (const [currency, grade] of cases) {
          appleMock.parseReceiptText.and.resolveTo({
            merchant: 'Shop', date: '2026-01-15', amount: 538.4, currency, category: '', details: '',
          });

          const result = await service.processImage(imageFile());

          expect(result.transactions[0].fieldConfidence?.amount)
            .withContext(currency || 'no currency named')
            .toBe(grade);
        }
      });

      it('grades a read date 0.8', async () => {
        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence?.date).toBe(0.8);
        expect(result.transactions[0].fieldConfidence?.date).toBeGreaterThanOrEqual(VERIFY_FIELD_THRESHOLD);
      });
    });

    describe('which way the money moved', () => {
      const answering = (amount: number) =>
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Harbour Supplies', date: '2026-01-15', amount, currency: 'USD',
          category: '', details: '',
        });

      const withKind = (kind: AppleReceiptExtraction['kind'], over: Partial<AppleReceiptExtraction> = {}) =>
        appleMock.parseReceiptText.and.resolveTo({
          kind, merchant: 'Harbour Supplies', date: '2026-01-15', amount: 14.03, currency: 'USD',
          category: '', details: '', ...over,
        });

      describe('when the model says which way', () => {
        it('keeps a purchase the model read an expense when its total prints as a negative, graded for review', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
          withKind('purchase');

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.3 });
        });

        it('files a refund the model read as income over a total printed plain, graded for review', async () => {
          withKind('refund', { amount: 12.5 });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('income');
          expect(transaction.amount).toBe(12.5);
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.5 });
          expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
        });

        it('grades a refund higher when the print agrees, still under review, and keeps the category it named', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
          withKind('refund', { category: 'food_groceries' });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('income');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.6 });
          expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
          expect(transaction.suggestedCategoryId).toBe('food_groceries');
        });

        it('files a refund the model read as income when its total prints both marked and unmarked', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: TWIN_TEXT });
          withKind('refund');

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('income');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.5 });
          expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
        });

        it('keeps a purchase the model read an expense when its total prints both marked and unmarked, graded for review', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: TWIN_TEXT });
          withKind('purchase');

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.3 });
        });

        it('leaves a purchase nothing contradicts ungraded', async () => {
          withKind('purchase', { amount: 12.5 });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8 });
        });

        it('reads a verdict outside the two it was offered as no verdict at all', async () => {
          const answer = {
            kind: 'return', merchant: 'Harbour Supplies', date: '2026-01-15', amount: 12.5,
            currency: 'USD', category: '', details: '',
          } as unknown as AppleReceiptExtraction;
          appleMock.parseReceiptText.and.resolveTo(answer);

          const plain = (await service.processImage(imageFile())).transactions[0];

          expect(plain.type).toBe('expense');
          expect(plain.fieldConfidence).toEqual({ amount: 0.8, date: 0.8 });

          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
          appleMock.parseReceiptText.and.resolveTo({ ...answer, amount: 14.03 });

          const marked = (await service.processImage(imageFile())).transactions[0];

          expect(marked.type).toBe('income');
          expect(marked.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.5 });
        });

        it('flags a purchase the model read when the negative prints on another total', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
          withKind('purchase', { amount: 99 });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8, type: 0.3 });
        });

        it('flags a purchase over a negative on another total even where its amount carries no flag', async () => {
          visionMock.recognizeText.and.resolveTo({
            ...ocrResult, text: 'Harbour Supplies\n2026-01-15\nTotal -14.03',
          });
          withKind('purchase', { amount: 99 });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.3 });
        });

        it('leaves a purchase ungraded when a total printed both ways is another figure', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: TWIN_TEXT });
          withKind('purchase', { amount: 99 });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8 });
        });

        it('leaves a purchase the model read no total for to its amount flag', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
          withKind('purchase', { amount: 0 });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: 0, date: 0.8 });
        });

        it('grades a refund the model read as one the print is silent on when the negative prints on another total', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
          withKind('refund', { amount: 99 });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('income');
          expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8, type: 0.5 });
          expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
        });

        it('keeps a purchase the model read an expense when its total prints in spaced accounting parentheses, graded for review', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: SPACED_PARENS_TEXT });
          withKind('purchase', { amount: 16.04, currency: 'EUR' });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('expense');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.3 });
        });

        it('grades a refund the model read higher when spaced accounting parentheses agree, still under review', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: SPACED_PARENS_TEXT });
          withKind('refund', { amount: 16.04, currency: 'EUR' });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('income');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.6 });
          expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
        });

        it('files a total in spaced accounting parentheses as income where the model names no kind, graded for review', async () => {
          visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: SPACED_PARENS_TEXT });
          withKind(undefined, { amount: 16.04, currency: 'EUR' });

          const transaction = (await service.processImage(imageFile())).transactions[0];

          expect(transaction.type).toBe('income');
          expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.5 });
        });

        it('asks about the type of a purchase the model totals right under a figure in spaced accounting parentheses, the cost', async () => {
          for (const kind of ['purchase', undefined] as const) {
            visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: PRICE_IN_SPACED_PARENS_TEXT });
            withKind(kind, { amount: 12.5, currency: 'EUR' });

            const transaction = (await service.processImage(imageFile())).transactions[0];

            expect(transaction.type).withContext(`${kind}`).toBe('expense');
            expect(transaction.amount).withContext(`${kind}`).toBe(12.5);
            expect(transaction.fieldConfidence)
              .withContext(`${kind}`)
              .toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8, type: 0.3 });
          }
        });
      });

      it('files the same total printed as a negative as income, graded for review', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
        answering(14.03);

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('income');
        expect(transaction.amount).toBe(14.03);
        expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.5 });
        expect(transaction.fieldConfidence!.type).toBeLessThan(VERIFY_FIELD_THRESHOLD);
      });

      it('keeps the same total printed both marked and unmarked an expense, graded for review', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: TWIN_TEXT });
        answering(14.03);

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('expense');
        expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8, type: 0.3 });
      });

      it('flags the purchase, and files no income, when the mark prints on a total other than the one the model read', async () => {
        visionMock.recognizeText.and.resolveTo({ ...ocrResult, text: REFUND_TEXT });
        answering(99);

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.type).toBe('expense');
        expect(transaction.fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0.8, type: 0.3 });
      });

      it('reads no verdict from a minus the model left on its amount', async () => {
        answering(-12.5);

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.amount).toBe(12.5);
        expect(transaction.type).toBe('expense');
        expect(transaction.fieldConfidence).toEqual({ amount: 0.8, date: 0.8 });
      });
    });

    it('carries a printed location as the row slot, and nothing without one', async () => {
      const extraction = {
        merchant: 'Cafe Tokyo', date: '2026-01-15', amount: 1200, currency: 'JPY',
        category: 'Coffee & Drinks', details: '',
      };
      appleMock.parseReceiptText.and.resolveTo({ ...extraction, location: '渋谷店' });
      expect((await service.processImage(imageFile())).transactions[0].location)
        .toEqual({ name: '渋谷店' });

      appleMock.parseReceiptText.and.resolveTo({ ...extraction, location: '' });
      expect('location' in (await service.processImage(imageFile())).transactions[0]).toBeFalse();

      appleMock.parseReceiptText.and.resolveTo(extraction);
      expect('location' in (await service.processImage(imageFile())).transactions[0]).toBeFalse();
    });

    it('carries the on-device country as a mark and into a printed address', async () => {
      const extraction = {
        merchant: 'Cafe Tokyo', date: '2026-01-15', amount: 1200, currency: 'JPY',
        category: 'Coffee & Drinks', details: '',
      };
      appleMock.parseReceiptText.and.resolveTo({ ...extraction, location: '渋谷店', country: 'JP' });
      const row = (await service.processImage(imageFile())).transactions[0];
      expect(row.receiptCountry).toBe('JP');
      expect(row.location).toEqual({ name: '渋谷店', country: 'JP' });

      appleMock.parseReceiptText.and.resolveTo({ ...extraction, country: '' });
      expect('receiptCountry' in (await service.processImage(imageFile())).transactions[0]).toBeFalse();
      appleMock.parseReceiptText.and.resolveTo(extraction);
      expect('receiptCountry' in (await service.processImage(imageFile())).transactions[0]).toBeFalse();
    });

    it('sends no raw i18n key and no deactivated category to the model', async () => {
      await service.processImage(imageFile());

      const sent = appleMock.parseReceiptText.calls.mostRecent().args[0].categories!;
      expect(sent.length).toBeGreaterThan(0);
      expect(sent.filter(line => line.includes('categoryNames.'))).toEqual([]);
      expect(sent.filter(line => line.includes('Restaurants'))).toEqual([]);
    });

    it('sends the on-device model no income category', async () => {
      await service.processImage(imageFile());

      const sent = appleMock.parseReceiptText.calls.mostRecent().args[0].categories!;
      expect(sent.filter(line => line.startsWith('employment_salary:'))).toEqual([]);
    });

    it("does not resolve the model's answer to an income category", async () => {
      appleMock.parseReceiptText.and.resolveTo({
        merchant: 'Shop', date: '2026-01-15', amount: 10, currency: 'USD',
        category: 'Salary', details: '',
      });

      const transaction = (await service.processImage(imageFile())).transactions[0];

      expect(transaction.suggestedCategoryId).toBeUndefined();
    });

    describe('category resolution', () => {
      const suggestedFor = async (category: string) => {
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Shop', date: '2026-01-15', amount: 10, currency: 'USD', category, details: '',
        });
        return (await service.processImage(imageFile())).transactions[0].suggestedCategoryId;
      };

      it('resolves the catalog id the prompt offered', async () => {
        expect(await suggestedFor('food_groceries')).toBe('food_groceries');
      });

      it('resolves the English display name', async () => {
        expect(await suggestedFor('Groceries')).toBe('food_groceries');
      });

      it('resolves the Traditional Chinese display name', async () => {
        expect(await suggestedFor('雜貨')).toBe('food_groceries');
      });

      it('resolves the Japanese display name', async () => {
        expect(await suggestedFor('食料品')).toBe('food_groceries');
      });

      it('leaves an answer that matches nothing unset rather than picking a category', async () => {
        expect(await suggestedFor('Nonexistent')).toBeUndefined();
      });

      it('leaves the row confidence at what Vision reported when the category matched nothing', async () => {
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Shop', date: '2026-01-15', amount: 10, currency: 'USD',
          category: 'Nonexistent', details: '',
        });

        const transaction = (await service.processImage(imageFile())).transactions[0];

        expect(transaction.suggestedCategoryId).toBeUndefined();
        expect(transaction.confidence).toBe(ocrResult.confidence);
        expect(transaction.categoryAttempted).toBeUndefined();
      });
    });

    it('should default missing fields safely', async () => {
      appleMock.parseReceiptText.and.resolveTo({
        merchant: '', date: 'not-a-date', amount: -42, currency: '', category: '', details: '',
      });

      const result = await service.processImage(imageFile());
      const transaction = result.transactions[0];

      expect(transaction.description).toBe('Unknown Merchant');
      expect(transaction.amount).toBe(42);
      expect(transaction.type)
        .withContext('a stray minus is no verdict (ADR 0147): the model\'s -42 is read as a magnitude')
        .toBe('expense');
      expect(transaction.fieldConfidence?.type)
        .withContext('nothing prints the total as a negative, so there is no type grade')
        .toBeUndefined();
      expect(transaction.currency).toBe('');
      expect(isNaN(transaction.date.getTime())).toBeFalse();
    });

    it('reports no currency when the model returns one it cannot read', async () => {
      appleMock.parseReceiptText.and.resolveTo({
        merchant: 'Cafe', date: '2026-06-01', amount: 10, currency: 'dollars',
        category: '', details: '',
      });

      const result = await service.processImage(imageFile());

      expect(result.transactions[0].currency).toBe('');
    });

    describe('dates', () => {
      const today = new Date(2026, 7, 20, 9, 30);

      const extractionDated = (date: string) =>
        appleMock.parseReceiptText.and.resolveTo({
          merchant: 'Cafe', date, amount: 5, currency: 'USD', category: '', details: '',
        });

      beforeEach(() => {
        jasmine.clock().install();
        jasmine.clock().mockDate(today);
      });

      afterEach(() => jasmine.clock().uninstall());

      const dateFrom = async (raw: string): Promise<Date> => {
        extractionDated(raw);
        return (await service.processImage(imageFile())).transactions[0].date;
      };

      it('reads a date-only extraction as local midnight, not UTC midnight', async () => {
        const date = await dateFrom('2026-08-01');

        expect(date.getFullYear()).toBe(2026);
        expect(date.getMonth()).toBe(7);
        expect(date.getDate()).toBe(1);
        expect(date.getHours()).toBe(0);
      });

      it('falls back to today for a well-shaped date that does not exist', async () => {
        const date = await dateFrom('2026-02-31');

        expect(date.getMonth()).toBe(today.getMonth());
        expect(date.getDate()).toBe(today.getDate());
      });

      it('falls back to today when the model found no date', async () => {
        const date = await dateFrom('');

        expect(isNaN(date.getTime())).toBeFalse();
        expect(date.getDate()).toBe(today.getDate());
      });

      it('an unreadable Apple Intelligence date is graded 0', async () => {
        extractionDated('2026-02-31');

        const result = await service.processImage(imageFile());

        expect(result.transactions[0].fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0 });
      });
    });

    it('should fall back to the regex parser when the model fails', async () => {
      const failure = new Error('model busy');
      appleMock.parseReceiptText.and.rejectWith(failure);
      const consoleWarn = spyOn(console, 'warn');

      const result = await service.processImage(imageFile());

      expect(result.transactions[0].description).toBe('Starbucks');
      expect(result.transactions[0].amount).toBe(12.5);
      expect(consoleWarn).toHaveBeenCalledOnceWith('[NativeReceipt] Apple Intelligence parsing failed, using basic parser:', failure);
    });
  });

  describe('processImages', () => {
    it('should produce one transaction per image and average confidence', async () => {
      visionMock.recognizeText.and.returnValues(
        Promise.resolve({ ...ocrResult, confidence: 0.8 }),
        Promise.resolve({ ...ocrResult, confidence: 0.6 }),
      );

      const result = await service.processImages([imageFile(), imageFile()]);

      expect(result.transactions.length).toBe(2);
      expect(result.source).toBe('native');

      const [first, second] = result.transactions;
      expect(first.confidence).toBeGreaterThan(second.confidence);
      expect(result.confidence).toBeCloseTo((first.confidence + second.confidence) / 2);
    });

    it('stamps which photo each transaction came from', async () => {
      const result = await service.processImages([imageFile(), imageFile()]);

      expect(result.transactions.map(t => t.imageIndex)).toEqual([0, 1]);
    });

    it('should reject when Vision OCR is unavailable', async () => {
      visionMock.isAvailable.and.resolveTo({ available: false });

      await expectAsync(service.processImages([imageFile()]))
        .toBeRejectedWithError('Vision OCR is not available on this device.');
    });
  });
});
