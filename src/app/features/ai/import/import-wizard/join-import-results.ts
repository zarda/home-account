import {
  CategorizedImportTransaction,
  DuplicateCheck,
  ImagePositionMetadata,
  ImportResult,
  MultiImageMetadata,
} from '../../../../models';
import { nextImportRowId } from '../../../../core/utils/import-row-id.utils';

/**
 * How many photos a result stands for: what it says of itself, else the
 * files it carries.
 */
function imagesOf(result: ImportResult): number {
  return result.multiImageMetadata?.totalImages ?? result.sourceFiles?.length ?? 0;
}

/**
 * The highest receipt group a result's rows name, the groups a reviewer
 * merge folded in among them, or -1 when no row names one.
 */
function highestReceiptId(rows: readonly CategorizedImportTransaction[]): number {
  return rows.reduce((highest, row) => {
    const meta = row.imageMetadata;
    return Math.max(highest, meta?.receiptId ?? -1, ...(meta?.mergedReceiptIds ?? []));
  }, -1);
}

/**
 * A row id no row of either result holds, minted on the colliding id's own
 * prefix. The counter restarts on a page load while a held review is
 * restored with the ids it was given before it, so a minted id is checked
 * against the taken ones as well.
 */
function freshRowId(collided: string, taken: ReadonlySet<string>): string {
  const prefix = collided.replace(/_\d+$/, '') || 'import';
  let id = nextImportRowId(prefix);
  while (taken.has(id)) id = nextImportRowId(prefix);
  return id;
}

function movedImageMetadata(
  meta: ImagePositionMetadata,
  imageOffset: number,
  receiptOffset: number
): ImagePositionMetadata {
  const imageIndex = meta.imageIndex + imageOffset;
  return {
    ...meta,
    imageIndex,
    imageId: `image_${imageIndex}`,
    ...(meta.mergedFromImages ? { mergedFromImages: meta.mergedFromImages.map(i => i + imageOffset) } : {}),
    ...(meta.receiptId !== undefined ? { receiptId: meta.receiptId + receiptOffset } : {}),
    ...(meta.mergedReceiptIds ? { mergedReceiptIds: meta.mergedReceiptIds.map(id => id + receiptOffset) } : {}),
  };
}

/**
 * One review out of two results: the one a wizard holds and the one handed
 * to it while it is open.
 *
 * Rows, duplicate checks, warnings and source files stand in order, the held
 * ones first. An arrived row still points at its own photo and its own
 * receipt: its image indexes move past the held files, and its receipt
 * groups past the highest the held rows name, so `planReceiptAttachments`
 * gives each scan's first row its photo and neither scan's rows join the
 * other's group. An arrived row whose id a held row already carries is given
 * a new one, and its duplicate check, a within-batch check that names it and
 * a `splitFrom` that names it follow.
 *
 * `diagnostics`, `confidence`, `rawData`, `source` and `fileType` are the
 * held result's: each is one value the confirm reads, and two cannot be
 * folded into one. Where the held result carries photos, the name is the
 * count name a batch of several photos carries
 * (`AIImportService.buildMultiImageImportResult`); a held result with none,
 * a CSV the wizard read, keeps its own name however many photos arrive. The
 * size is the sum, and the photo count the two counts added.
 *
 * Neither input is changed.
 */
export function joinImportResults(held: ImportResult, arrived: ImportResult): ImportResult {
  const heldFiles = held.sourceFiles ?? [];
  const imageOffset = heldFiles.length;
  const receiptOffset = highestReceiptId(held.transactions) + 1;

  const taken = new Set([...held.transactions, ...arrived.transactions].map(row => row.id));
  const heldIds = new Set(held.transactions.map(row => row.id));
  const rekeyed = new Map<string, string>();
  for (const row of arrived.transactions) {
    if (!heldIds.has(row.id) || rekeyed.has(row.id)) continue;
    const id = freshRowId(row.id, taken);
    taken.add(id);
    rekeyed.set(row.id, id);
  }
  const keyOf = (id: string): string => rekeyed.get(id) ?? id;

  const arrivedRows = arrived.transactions.map((row): CategorizedImportTransaction => ({
    ...row,
    id: keyOf(row.id),
    ...(row.splitFrom !== undefined ? { splitFrom: keyOf(row.splitFrom) } : {}),
    ...(row.imageMetadata
      ? { imageMetadata: movedImageMetadata(row.imageMetadata, imageOffset, receiptOffset) }
      : {}),
  }));
  const arrivedChecks = arrived.duplicates.map((check): DuplicateCheck => ({
    ...check,
    transactionId: keyOf(check.transactionId),
    ...(check.matchType === 'within_batch' && check.existingTransactionId !== undefined
      ? { existingTransactionId: keyOf(check.existingTransactionId) }
      : {}),
  }));

  const sourceFiles = [...heldFiles, ...(arrived.sourceFiles ?? [])];
  const totalImages = imagesOf(held) + imagesOf(arrived);
  const multiImageMetadata: MultiImageMetadata | undefined = totalImages > 0 ? { totalImages } : undefined;

  return {
    ...held,
    fileName: heldFiles.length > 0 && sourceFiles.length > 1
      ? `${sourceFiles.length} images (${sourceFiles[0].name}, ...)`
      : held.fileName,
    fileSize: held.fileSize + arrived.fileSize,
    transactions: [...held.transactions, ...arrivedRows],
    warnings: [...held.warnings, ...arrived.warnings],
    duplicates: [...held.duplicates, ...arrivedChecks],
    sourceFiles,
    ...(multiImageMetadata ? { multiImageMetadata } : {}),
  };
}
