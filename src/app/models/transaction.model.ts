import { Timestamp } from '@angular/fire/firestore';
import { BudgetPeriod } from './budget.model';

export type TransactionType = 'income' | 'expense';

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  currency: string;
  amountInBaseCurrency: number;
  exchangeRate: number;
  /** The base currency the snapshot was computed against; absent on rows written before it was stamped. */
  baseCurrency?: string;
  categoryId: string;
  description: string;
  note?: string;
  date: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  /**
   * First stored receipt image. Kept as a plain string even now that a
   * transaction can hold several images, because the quota query filters on
   * `receiptUrl > ''` — and that only works while the field is a string.
   * Firestore range filters only match values of the operand's type, so an
   * array smuggled into this field would silently drop the row out of the
   * string comparison: every multi-image transaction would vanish from the
   * quota count and the limit would never trigger. (Verified against the
   * emulator in transaction-receipts.smoke.spec.ts.)
   */
  receiptUrl?: string;
  /**
   * Every stored receipt image, positional: the entry at index n lives at
   * storage slot n ({transactionId} for slot 0, {transactionId}_{n} beyond).
   * Removing a middle image leaves an empty-string tombstone so the indices
   * of the others keep matching their storage keys — nothing is ever renamed
   * or re-uploaded. Consequences:
   *
   * - `receiptUrls.length` is NOT the image count and `receiptUrls[0]` is
   *   NOT necessarily the first image. Read through receiptImageUrls() /
   *   receiptImageCount() / firstReceiptSlot(), never the raw field.
   * - Trailing tombstones are truncated on removal, so the array never
   *   grows past the highest live slot.
   *
   * Absent on rows written before this field existed; receiptUrl alone then
   * describes the single image.
   */
  receiptUrls?: string[];
  /**
   * How many receipt images this transaction holds.
   *
   * Denormalized for the same type-matching reason receiptUrl stays a
   * string (see above): the count must be readable without querying an
   * array-bearing field.
   *
   * Absent on rows written before this field existed; treat as derived from
   * receiptUrl.
   */
  receiptCount?: number;
  tags?: string[];
  isRecurring: boolean;
  recurringId?: string;
  location?: TransactionLocation;
  period?: BudgetPeriod;
  /**
   * Goal this transaction counts toward, when linked. Written and cleared
   * only together with `goalAmount`; absent means not linked.
   */
  goalId?: string;
  /**
   * This transaction's contribution to the linked goal, in the GOAL's
   * currency — converted when the link is written and re-snapshotted when
   * the amount or currency changes, never at read time (the
   * amountInBaseCurrency precedent). Unlinking or deleting backs exactly
   * this figure out of the goal's counter, so a rate change between link
   * and unlink cannot strand a remainder in the goal.
   */
  goalAmount?: number;
  /**
   * Id of the group's first row, when this row is one part of a split
   * purchase. The first row carries it too, so the field alone says "part
   * of a split"; nothing ever queries it.
   */
  splitGroupId?: string;
  /**
   * The households this row is shared into, as share keys
   * (`households/{householdId}`, see shareKey in household-ledger.model.ts),
   * at most MAX_HOUSEHOLDS_PER_ACCOUNT of them. Absent or empty: private.
   *
   * Written whole only when the row is created (a split part carries its
   * purchase's). After that it changes only through arrayUnion/arrayRemove
   * and is never sent whole on an ordinary edit, so an edit made from a stale
   * read cannot undo a share or an unshare made elsewhere.
   *
   * A household sees a shared row only as its copy, which holds
   * LEDGER_COPY_FIELDS and nothing else of the row.
   */
  sharedWith?: string[];
}

/**
 * U+2060 WORD JOINER, which no line may break beside. Written here and not
 * read from `money-display.utils.ts`, which reads this folder: its own spec
 * holds the two to one character.
 */
const SIGN_JOINER = '\u2060';

/**
 * A row's amount with its sign: + for income, - otherwise. The row's amount
 * on screen, its button's name and the transactions list's select checkbox
 * all read it from here, so none of them can disagree with another.
 *
 * A WORD JOINER stands between the sign and the figure, as `signedFigure`
 * puts one after a total's sign: UAX-14 allows a break between a sign and a
 * currency symbol, so a narrow row could strand the sign on one line and
 * read the amount under it as its opposite. The joiner has no width and no
 * speech, so the figure looks and is read as it was.
 */
export function signedAmountText(
  transaction: Pick<Transaction, 'type' | 'amount' | 'currency'>,
  format: (amount: number, currency: string) => string
): string {
  return `${transaction.type === 'income' ? '+' : '-'}${SIGN_JOINER}${format(transaction.amount, transaction.currency)}`;
}

type ReceiptFields = Pick<Transaction, 'receiptUrl' | 'receiptUrls' | 'receiptCount'>;

/**
 * How many receipt images a transaction holds.
 *
 * The array outranks the denormalized count: every reader that has the count
 * also has the whole document in hand, so preferring the array costs nothing
 * and closes the window where a write lands one but not the other. Rows
 * written before either field existed have no count but may well have an
 * image, so the field cannot be read raw — a row with a receipt and no count
 * must not read as empty, or replacing its image would consume a second
 * quota slot for the same picture.
 */
export function receiptImageCount(
  transaction: ReceiptFields | null | undefined
): number {
  if (!transaction) return 0;
  if (transaction.receiptUrls) {
    return transaction.receiptUrls.filter(url => !!url).length;
  }
  if (typeof transaction.receiptCount === 'number') return transaction.receiptCount;
  return transaction.receiptUrl ? 1 : 0;
}

/**
 * Every stored receipt image URL, in slot order, tombstones excluded. The
 * only sanctioned way to enumerate a transaction's images — the raw
 * receiptUrls array carries positional tombstones (see its doc comment).
 */
export function receiptImageUrls(
  transaction: ReceiptFields | null | undefined
): string[] {
  if (!transaction) return [];
  if (transaction.receiptUrls) {
    return transaction.receiptUrls.filter(url => !!url);
  }
  return transaction.receiptUrl ? [transaction.receiptUrl] : [];
}

/**
 * Every stored receipt image paired with the slot it lives at, tombstones
 * excluded. The raw receiptUrls array carries positional tombstones (see its
 * doc comment), so this is the sanctioned way to enumerate a transaction's
 * images together with their slots — the sibling receiptImageUrls() drops
 * the slots when only the URLs are needed.
 */
export function receiptImageSlots(
  transaction: ReceiptFields | null | undefined
): { url: string; slot: number }[] {
  if (!transaction) return [];
  const slots = transaction.receiptUrls
    ?? (transaction.receiptUrl ? [transaction.receiptUrl] : []);
  return slots
    .map((url, slot) => ({ url, slot }))
    .filter(image => !!image.url);
}

/**
 * Storage slot of the first live image, or 0 when none exist. Callers that
 * act on "the" image of a transaction (the pointer in receiptUrl) need the
 * slot its object actually lives at, which after a first-image removal is
 * not slot 0.
 */
export function firstReceiptSlot(
  transaction: ReceiptFields | null | undefined
): number {
  const slots = transaction?.receiptUrls;
  if (!slots) return 0;
  const first = slots.findIndex(url => !!url);
  return first === -1 ? 0 : first;
}

/**
 * Where a transaction happened.
 *
 * The invariant, and the reason `name` is optional: a location map carries at
 * least one of `name` or `country`. `{}` is not a location, and neither is a
 * bare pair of coordinates — `locationSlot()` in `import-dto.utils.ts` is the
 * one builder that decides the shape, and `txOptionalsValid` in the rules
 * refuses the rest.
 *
 * A map with a `country` and no `name` means the receipt said which country it
 * was issued in and printed no address. It is not a place anyone typed and it
 * has no coordinate; `locationLabel()` renders it as the country's own name.
 */
export interface TransactionLocation {
  /**
   * The place the receipt printed, or the one the user typed. Absent when the
   * only thing known about the location is its country — never blank: a
   * present-but-empty name is the shape both the builder and the rules refuse.
   */
  name?: string;
  lat?: number;
  lng?: number;
  /**
   * ISO 3166-1 alpha-2 country of the location, from one of two sources.
   * For an attached coordinate it is derived on device from a bundled
   * bounding-box table rather than looked up, so it is coarse near a land
   * border and absent for a coordinate in open water or a country the table
   * does not cover. For a scanned receipt it is the country the reader
   * concluded the receipt was issued in (`readCountryCode`), filed here
   * whether or not an address was printed (0068, amending 0064).
   *
   * Recorded because "what did the trip cost" is a question the ledger cannot
   * answer from a place name someone typed.
   */
  country?: string;
}

export interface TransactionFilters {
  type?: TransactionType;
  categoryId?: string;
  startDate?: Date;
  endDate?: Date;
  minAmount?: number;
  maxAmount?: number;
  currency?: string;
  searchQuery?: string;
  /** Rows must carry every listed tag. Applied client-side, like the amount
   * range and search — see applyClientTransactionFilters. */
  tags?: string[];
  /**
   * Only rows linked to this goal. Server-side, like categoryId and currency:
   * the windowed pager applies client-only filters per fetched page, so a
   * sparse client-side match would render near-empty pages and cost the
   * header its exact count.
   */
  goalId?: string;
  /**
   * Only rows recorded in this ISO 3166-1 alpha-2 country. Server-side, for
   * the reason goalId is: country is the sparsest filter the app has — it
   * reaches a row only from a receipt that named one or a coordinate the user
   * attached — so a client-side pass over each fetched page would render
   * near-empty pages and cost the header its exact count.
   *
   * It is the one filter that reads inside a map. Firestore addresses that
   * with dot notation and its own composite indexes; note that adding a fifth
   * equality field doubles the index set check-firestore-indexes.mjs demands.
   */
  country?: string;
}

export interface CreateTransactionDTO {
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string;
  description: string;
  date: Date;
  note?: string;
  /**
   * New receipt images to store. On add they fill slots 0..n-1; on update
   * they append after the existing images — replacing one means removing it
   * first. All-or-nothing: if any upload fails, none are kept.
   */
  receiptFiles?: File[];
  tags?: string[];
  isRecurring?: boolean;
  recurringId?: string;
  location?: TransactionLocation;
  period?: BudgetPeriod;
  /**
   * Goal to link this transaction to. The service converts the amount into
   * the goal's currency and keeps the goal's counter in step; on update,
   * a key present with value undefined unlinks (the location/period
   * convention), while an absent key leaves the link alone.
   */
  goalId?: string;
  /**
   * Id of the group's first row, when this row is one part of a split
   * purchase. Set by the split service seams and by a backup restore
   * rebuilding a stored row — the form never sets it.
   */
  splitGroupId?: string;
  /**
   * Share keys the new row is created with (see Transaction.sharedWith).
   * Once the row exists it changes only through arrayUnion/arrayRemove, so
   * an update never sends it whole; copies reveal only LEDGER_COPY_FIELDS.
   */
  sharedWith?: string[];
}

/** One category and amount taken off a purchase to form a split part. */
export interface SplitPart {
  categoryId: string;
  amount: number;
}

export interface MonthlyTotal {
  income: number;
  expense: number;
  balance: number;
  transactionCount: number;
  byCategory: CategoryTotal[];
}

export interface CategoryTotal {
  categoryId: string;
  total: number;
}
