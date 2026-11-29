import { MultiImageExtractedTransaction } from '../services/gemini.service';
import { modelTypeGrade, readTransactionType } from './receipt-extraction.utils';

/**
 * Format receipt line items as "name — CURRENCY amount", one per line.
 * JPY amounts are whole numbers; other currencies keep two decimals.
 * Items without a numeric amount (e.g. free or discount-label lines from
 * the AI) keep their name only; nameless items are dropped.
 *
 * An empty currency means the model could not read one and no caller has
 * substituted a base currency yet; the amount is then rendered bare rather
 * than prefixed with a code this code has no business inventing.
 *
 * The amount is formatted in `'en'` on purpose: the text is persisted onto a
 * transaction note rather than rendered, so it must not follow the UI language
 * (docs/locale-formatting.md).
 */
export function formatReceiptItemLines(
  items: { name?: string; amount?: number }[],
  currency: string
): string {
  const fractionDigits = currency === 'JPY' ? 0 : 2;
  return items
    .filter(item => item?.name)
    .map(item => {
      if (!Number.isFinite(item.amount)) return String(item.name);
      const amount = (item.amount as number)
        .toLocaleString('en', { minimumFractionDigits: fractionDigits });
      return `${item.name} — ${currency ? `${currency} ${amount}` : amount}`;
    })
    .join('\n');
}

/**
 * Amount confidence for a consolidated row whose amount is a guess (item sum,
 * because the model reported no printed total) or a suspect read (the reported
 * total disagrees wildly with the item sum). Sits under VERIFY_FIELD_THRESHOLD
 * (0.7) so the preview table's needs-verify chip fires; deliberately not
 * written to the row's `confidence`, which gates engine fallback at 0.4.
 */
export const REVIEW_AMOUNT_CONFIDENCE = 0.5;

/** A reported total more than 50% of the larger figure away from the item sum. */
function totalDeviatesWildly(total: number, itemSum: number): boolean {
  const larger = Math.max(total, itemSum);
  return larger > 0 && Math.abs(total - itemSum) > 0.5 * larger;
}

function reportedTotalOf(groupItems: MultiImageExtractedTransaction[]): number | undefined {
  return groupItems
    .map(i => i.receiptTotal)
    .find((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
}

/**
 * The row slot for a type verdict: the review grade for income, no key at all
 * for a purchase, so absence still means "nothing said otherwise" (ADR 0162).
 */
function typeGradeSlot(type: 'income' | 'expense'): { typeConfidence?: number } {
  const grade = modelTypeGrade(type);
  return grade !== undefined ? { typeConfidence: grade } : {};
}

/**
 * Amount plus optional review flag for one receipt group. The review grade
 * is this file's and no reader's, so each place that stamps it says why
 * beside it (`amountBasis`): the flag then names the reason and never quotes
 * the grade as a confidence.
 */
function deriveAmount(
  groupItems: MultiImageExtractedTransaction[],
  itemSum: number
): Pick<MultiImageExtractedTransaction, 'amount' | 'amountConfidence' | 'amountBasis' | 'receiptTotal'> {
  const total = reportedTotalOf(groupItems);
  if (total === undefined) {
    return { amount: itemSum, amountConfidence: REVIEW_AMOUNT_CONFIDENCE, amountBasis: 'itemSum' };
  }
  return totalDeviatesWildly(total, itemSum)
    ? { amount: total, amountConfidence: REVIEW_AMOUNT_CONFIDENCE, amountBasis: 'totalDisagrees', receiptTotal: total }
    : { amount: total, receiptTotal: total };
}

/**
 * Consolidate line items by receipt group.
 * Items sharing the same receiptId are merged into one transaction whose
 * details carry the itemized list (preferring the AI's full receiptDetails).
 * Items with unique receiptIds stay as standalone transactions.
 *
 * `noteCurrency` is used only to label the itemized note when the receipt
 * itself carried no readable currency. It is deliberately not written to the
 * merged row's `currency`: that stays empty so the caller's base-currency
 * fallback runs and the row is flagged for review.
 *
 * The merge mark, the amount basis and the type grade are this function's
 * verdicts alone: a value an item arrived with for any of them is dropped, and
 * a group of one is never marked merged.
 */
export function consolidateReceiptItems(
  items: MultiImageExtractedTransaction[],
  noteCurrency = ''
): MultiImageExtractedTransaction[] {
  if (items.length === 0) return [];

  const groups = new Map<number, MultiImageExtractedTransaction[]>();
  for (const item of items) {
    const rid = item.receiptId ?? 1;
    if (!groups.has(rid)) groups.set(rid, []);
    groups.get(rid)!.push(item);
  }

  const result: MultiImageExtractedTransaction[] = [];

  for (const [, groupItems] of groups) {
    if (groupItems.length === 1) {
      const only = groupItems[0];
      const base = only.receiptDetails ? { ...only, details: only.receiptDetails } : only;
      const derived = deriveAmount(groupItems, Math.abs(only.amount));
      const line = { ...base, ...derived, wasMerged: false };
      if (!derived.amountBasis) delete line.amountBasis;
      delete line.typeConfidence;
      result.push({ ...line, ...typeGradeSlot(readTransactionType(only.type)) });
    } else {
      const first = groupItems[0];
      const currency = first.currency || groupItems.find(i => i.currency)?.currency || '';
      const merchant = first.merchant || groupItems.find(i => i.merchant)?.merchant || 'Receipt';
      const category = first.category || groupItems.find(i => i.category)?.category;
      const location = first.location ?? groupItems.find(i => i.location)?.location;
      const receiptCountry = first.receiptCountry ?? groupItems.find(i => i.receiptCountry)?.receiptCountry;
      const netAmount = groupItems.reduce(
        (sum, item) => sum + (item.type === 'income' ? -item.amount : item.amount),
        0
      );
      const type = netAmount < 0 ? 'income' : 'expense';

      const receiptDetailsFromAI = groupItems.find(i => i.receiptDetails)?.receiptDetails;
      const details = receiptDetailsFromAI
        || formatReceiptItemLines(
          groupItems.map(item => ({ name: item.description, amount: item.amount })),
          currency || noteCurrency
        );

      result.push({
        date: first.date,
        dateConfidence: first.dateConfidence,
        ...(first.dateUnread ? { dateUnread: true as const } : {}),
        description: merchant,
        ...deriveAmount(groupItems, Math.abs(netAmount)),
        type,
        ...typeGradeSlot(type),
        currency,
        category,
        merchant,
        details,
        imageIndex: 0,
        confidence: groupItems.reduce((sum, i) => sum + i.confidence, 0) / groupItems.length,
        receiptId: first.receiptId,
        wasMerged: true,
        mergedFromImages: [...new Set(groupItems.map(i => i.imageIndex))],
        ...(location ? { location } : {}),
        ...(receiptCountry ? { receiptCountry } : {}),
      });
    }
  }

  return result;
}
