import { Injectable, inject } from '@angular/core';
import { VisionOcrService } from './vision-ocr.service';
import { AppleIntelligenceService } from './apple-intelligence.service';
import { CategoryService } from './category.service';
import { TranslationService } from './translation.service';
import { ProcessedTransaction, ProcessingResult } from './ai-types';
import { DEMOTION_FACTOR, ParsedReceiptText, parseReceiptOcrText } from './receipt-text-parser';
import { buildCategoryPromptCatalog, categoryFitsType, matchCategoryName } from '../utils/categorization.utils';
import {
  MODEL_INCOME_GRADE,
  printedLocationSlot,
  readCountryCode,
  readCurrencyCode,
  readPrintedLocation,
} from '../utils/receipt-extraction.utils';
import { parseDateInput } from '../utils/transaction-date.utils';
import { fileToBase64 } from '../utils/file.utils';
import { VisionOCRResult } from '../plugins/vision-ocr.plugin';
import { REVIEW_AMOUNT_CONFIDENCE } from '../utils/receipt-consolidation';
import { VERIFY_FIELD_THRESHOLD, roundToMinorUnit } from '../../models';

/**
 * ADR 0045's evidence grade: a reading with nothing else to corroborate or
 * dispute it — an extraction that named something, or a date the constructor
 * accepted, and no second source to weigh against it.
 */
const MODEL_READ_GRADE = 0.8;

/** The model read a refund, and the same total prints as a negative. */
const AGREED_INCOME_GRADE = 0.6;

/**
 * A purchase the print argues with: the same total prints as a negative, or a
 * negative prints on a total the model did not read.
 */
const DISPUTED_TYPE_GRADE = 0.3;
/** Any currency sign, of any currency. */
const CURRENCY_SIGN = /\p{Sc}/u;

/**
 * Which way the money moved, and the grade the row carries for it (ADR 0162).
 * Two witnesses speak to it: the on-device model's `kind`, read from the
 * receipt's words, and the marks the receipt prints on its total as the text
 * parser reports them — `printed` only when they are the marks on the row's
 * own total. Neither is a measurement, so every grade sits under
 * VERIFY_FIELD_THRESHOLD: every income row a device reads is flagged for a
 * look wherever it is reviewed, and so is an expense the receipt argued with.
 * A refund the print backs grades higher than one it is silent on, and a
 * purchase the model read stays an expense when its total prints as a
 * negative, flagged. A total the parser reads as a purchase it still doubts
 * (printed both marked and unmarked, marked where a count might have been the
 * total, or a labelled aside or read past one) stays an expense at the
 * parser's own grade for it, `TWINNED_MARK_GRADE`. A purchase nothing
 * contradicts carries no grade at all.
 *
 * `markedElsewhere` says the receipt prints a negative on some other total
 * than the one the model read. That backs no refund and files no income, but
 * it argues with the purchase the row is, so the row is an expense, flagged.
 *
 * `kind` is compared strictly: anything but the two values the model is
 * offered counts as no verdict, as on the regex lane, where no model answers,
 * and leaves the print to decide alone. The sign of a figure is never a
 * witness (ADR 0147).
 */
function typeVerdict(
  kind: unknown,
  printed?: Pick<ParsedReceiptText, 'direction' | 'directionConfidence'>,
  markedElsewhere = false
): { type: 'income' | 'expense'; grade?: number } {
  const marked = printed?.direction === 'credit';
  if (kind === 'refund') {
    return { type: 'income', grade: marked ? AGREED_INCOME_GRADE : MODEL_INCOME_GRADE };
  }
  if (printed && marked) {
    return kind === 'purchase'
      ? { type: 'expense', grade: DISPUTED_TYPE_GRADE }
      : { type: 'income', grade: printed.directionConfidence };
  }
  if (printed && printed.directionConfidence > 0) {
    return { type: 'expense', grade: printed.directionConfidence };
  }
  if (markedElsewhere) {
    return { type: 'expense', grade: DISPUTED_TYPE_GRADE };
  }
  return { type: 'expense' };
}

/**
 * Whether the text parser read its total among the figures it read beside a
 * currency mark, and a rule or the cash-tendered sum then moved or kept it
 * there: the tier's grade under DEMOTION_FACTOR, a reading that would have
 * passed the review bar but for the demotion. A demoted pick from the weaker
 * tiers says no more about the print than an undemoted one there (ADR 0186).
 */
function demotedBesideCurrency(text: ParsedReceiptText): boolean {
  return (
    text.amountDemotion !== undefined &&
    text.amountConfidence >= VERIFY_FIELD_THRESHOLD * DEMOTION_FACTOR
  );
}

/**
 * Whether a rule, rather than the print, picked that total: any demotion but
 * the cash-tendered sum, which is arithmetic on the print. The total a
 * discount leaves is a sum too, but it is kept with the rules: it reads past
 * the largest figure on a receipt that hands over no cash to check it by, so
 * a model that agrees with it leaves the row flagged (ADR 0188).
 */
function pickedByRule(text: ParsedReceiptText): boolean {
  return demotedBesideCurrency(text) && text.amountDemotion !== 'tender';
}

/**
 * The amount grade when the model and the text parser read the same total.
 * Agreement backs what the parser read off the print, the cash-tendered sum
 * included, up to MODEL_READ_GRADE. A total a rule picked is a guess a model
 * reading the same text can share, so the parser's own grade stands, under
 * the bar.
 */
function agreedAmountGrade(text: ParsedReceiptText): number {
  return pickedByRule(text)
    ? text.amountConfidence
    : Math.max(text.amountConfidence, MODEL_READ_GRADE);
}

/**
 * Whether the receipt prints its currency as a code and no currency sign
 * anywhere: 15.01.2026 14:32 EUR over figures with nothing beside them. The
 * parser has no sign to read a figure beside there, so every figure falls
 * under the bar however plainly the receipt prints its total.
 */
function printsACodeAndNoSign(text: ParsedReceiptText, ocrText: string): boolean {
  return text.currency !== '' && !CURRENCY_SIGN.test(ocrText);
}

/**
 * The amount grade when the two read different totals. A parser that read its
 * figure beside a currency mark disputes the model's, and the row is flagged,
 * a figure a rule or the cash-tendered sum moved there included: a model that
 * reads the cash handed over or the change is wrong as surely as one that
 * reads a count. A disagreement with a parser that did not trust its own
 * reading is no evidence against the model, with one exception: on a receipt
 * that prints a code and no sign the parser's grade is low for want of a
 * sign, not for want of a reading, so any total it read disputes the model's
 * (ADR 0189). An agreement there is graded as any other is.
 */
function disputedAmountGrade(text: ParsedReceiptText, ocrText: string): number {
  return text.amountConfidence >= VERIFY_FIELD_THRESHOLD ||
    demotedBesideCurrency(text) ||
    (printsACodeAndNoSign(text, ocrText) && text.amount > 0)
    ? REVIEW_AMOUNT_CONFIDENCE
    : MODEL_READ_GRADE;
}

/**
 * On-device receipt pipeline: Vision OCR recognizes the text, then Apple's
 * foundation model (Apple Intelligence) structures it into transaction data.
 * Falls back to the regex parser when the model is unavailable or fails.
 * Knows nothing about cloud providers — fallback routing lives in
 * AIStrategyService.
 */
@Injectable({ providedIn: 'root' })
export class NativeReceiptService {
  private visionOcr = inject(VisionOcrService);
  private appleIntelligence = inject(AppleIntelligenceService);
  private categoryService = inject(CategoryService);
  private translationService = inject(TranslationService);

  /**
   * Process a single receipt image on device.
   * Throws when Vision OCR is unavailable so callers can fall back.
   */
  async processImage(imageFile: File): Promise<ProcessingResult> {
    await this.ensureAvailable();

    const ocrResult = await this.recognize(imageFile);
    const transaction = await this.structureOcrResult(ocrResult);

    return {
      transactions: [transaction],
      source: 'native',
      confidence: transaction.confidence,
      processingTimeMs: 0,
    };
  }

  /**
   * Process multiple receipt images on device, one transaction per image.
   */
  async processImages(imageFiles: File[]): Promise<ProcessingResult> {
    await this.ensureAvailable();

    const transactions: ProcessedTransaction[] = [];
    let totalConfidence = 0;

    for (let i = 0; i < imageFiles.length; i++) {
      const ocrResult = await this.recognize(imageFiles[i]);
      const transaction = await this.structureOcrResult(ocrResult);
      transactions.push({ ...transaction, imageIndex: i });
      totalConfidence += transaction.confidence;
    }

    return {
      transactions,
      source: 'native',
      confidence: transactions.length > 0 ? totalConfidence / transactions.length : 0,
      processingTimeMs: 0,
    };
  }

  private async ensureAvailable(): Promise<void> {
    const { available } = await this.visionOcr.isAvailable();
    if (!available) {
      throw new Error('Vision OCR is not available on this device.');
    }
  }

  private async recognize(imageFile: File): Promise<VisionOCRResult> {
    const imageBase64 = await fileToBase64(imageFile);
    return this.visionOcr.recognizeText({ image: imageBase64 });
  }

  /**
   * Structure an OCR result into a transaction. Uses Apple's on-device
   * foundation model when available; falls back to the regex-based parser.
   */
  private async structureOcrResult(ocrResult: VisionOCRResult): Promise<ProcessedTransaction> {
    if (this.appleIntelligence.isModelAvailable()) {
      try {
        return await this.parseWithAppleIntelligence(ocrResult);
      } catch (error) {
        console.warn('[NativeReceipt] Apple Intelligence parsing failed, using basic parser:', error);
      }
    }
    return this.parseWithRegex(ocrResult);
  }

  /**
   * Structure OCR text with Apple's on-device foundation model.
   *
   * The model's total is taken as a magnitude: the schema bounds it at zero,
   * but the Swift that declares the bound is compiled and never tested
   * (ADR 0040), and a minus is no verdict on the type (ADR 0147), which the
   * model's `kind` gives.
   */
  private async parseWithAppleIntelligence(ocrResult: VisionOCRResult): Promise<ProcessedTransaction> {
    const categories = this.categoryService.categories();
    const translate = (name: string) => this.translationService.t(name);
    const catalog = buildCategoryPromptCatalog(categories, translate, 'expense');
    const expenseCategories = categories.filter(c => categoryFitsType(c, 'expense'));
    const extraction = await this.appleIntelligence.parseReceiptText({
      text: ocrResult.text,
      categories: catalog ? catalog.split('\n') : [],
    });

    const match = extraction.category
      ? matchCategoryName(extraction.category, expenseCategories, translate)
      : undefined;
    const country = readCountryCode(extraction.country);
    const parsedDate = parseDateInput(extraction.date);
    const amount = Math.abs(extraction.amount) || 0;
    const currency = readCurrencyCode(extraction.currency);

    const text = parseReceiptOcrText(ocrResult.text);
    const amountCurrency = currency || text.currency;
    const sameTotal = amount > 0 &&
      roundToMinorUnit(amount, amountCurrency) === roundToMinorUnit(text.amount, amountCurrency);
    const verdict = typeVerdict(
      extraction.kind,
      sameTotal ? text : undefined,
      amount > 0 && !sameTotal && text.direction === 'credit'
    );

    return {
      date: parsedDate ?? new Date(),
      description: extraction.merchant || 'Unknown Merchant',
      amount,
      type: verdict.type,
      currency,
      confidence: ocrResult.confidence,
      source: 'native',
      notes: extraction.details || undefined,
      suggestedCategoryId: match?.matched ? match.id : undefined,
      ...printedLocationSlot(readPrintedLocation(extraction.location, extraction.merchant), country),
      ...(country ? { receiptCountry: country } : {}),
      fieldConfidence: {
        amount: !(amount > 0)
          ? 0
          : sameTotal
            ? agreedAmountGrade(text)
            : disputedAmountGrade(text, ocrResult.text),
        date: parsedDate === null ? 0 : MODEL_READ_GRADE,
        ...(verdict.grade !== undefined ? { type: verdict.grade } : {}),
      },
    };
  }

  private parseWithRegex(ocrResult: VisionOCRResult): ProcessedTransaction {
    const parsed = parseReceiptOcrText(ocrResult.text);
    const verdict = typeVerdict(undefined, parsed);
    return {
      date: parsed.date,
      description: parsed.merchant,
      amount: parsed.amount,
      type: verdict.type,
      currency: readCurrencyCode(parsed.currency),
      confidence: ocrResult.confidence * parsed.confidence,
      source: 'native',
      notes: ocrResult.text?.trim() || undefined,
      fieldConfidence: {
        amount: parsed.amountConfidence,
        date: parsed.dateConfidence,
        ...(verdict.grade !== undefined ? { type: verdict.grade } : {}),
      },
      categoryAttempted: false,
    };
  }
}
