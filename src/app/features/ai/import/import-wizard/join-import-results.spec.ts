import { joinImportResults } from './join-import-results';
import { CategorizedImportTransaction, ImagePositionMetadata, ImportResult } from '../../../../models';
import { planReceiptAttachments } from '../../../../core/utils/receipt-attachment.utils';
import { resetImportRowIdsForTest } from '../../../../core/utils/import-row-id.utils';

const photo = (name: string, bytes = 1) => new File([new Uint8Array(bytes)], name, { type: 'image/png' });

function row(
  id: string,
  imageMetadata?: Partial<ImagePositionMetadata>,
  rest: Partial<CategorizedImportTransaction> = {}
): CategorizedImportTransaction {
  return {
    id,
    description: `row ${id}`,
    amount: 10,
    currency: 'USD',
    date: new Date('2026-07-01T12:00:00'),
    type: 'expense',
    suggestedCategoryId: 'other_expense',
    categoryConfidence: 0.9,
    isDuplicate: false,
    selected: true,
    ...(imageMetadata
      ? { imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, ...imageMetadata } }
      : {}),
    ...rest,
  };
}

function result(rest: Partial<ImportResult>): ImportResult {
  return {
    source: 'image',
    fileType: 'receipt_image',
    fileName: 'scan.png',
    fileSize: 100,
    transactions: [],
    confidence: 0.9,
    warnings: [],
    duplicates: [],
    ...rest,
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !(value instanceof File) && !(value instanceof Date)) {
    Object.values(value as object).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('joinImportResults', () => {
  beforeEach(() => resetImportRowIdsForTest());

  it('stands the rows, the duplicate checks, the warnings and the source files in order, the held ones first', () => {
    const heldPhoto = photo('held.png');
    const arrivedPhoto = photo('arrived.png');
    const held = result({
      transactions: [row('a'), row('b')],
      duplicates: [{ transactionId: 'b', isDuplicate: true, matchType: 'exact', existingTransactionId: 'doc-1', confidence: 1 }],
      warnings: [{ type: 'parse_error', message: 'cut' }],
      sourceFiles: [heldPhoto],
    });
    const arrived = result({
      transactions: [row('c')],
      duplicates: [{ transactionId: 'c', isDuplicate: false, matchType: 'none', confidence: 0 }],
      warnings: [{ type: 'pages_truncated', read: 3, total: 9 }],
      sourceFiles: [arrivedPhoto],
    });

    const joined = joinImportResults(held, arrived);

    expect(joined.transactions.map(t => t.id)).toEqual(['a', 'b', 'c']);
    expect(joined.duplicates.map(c => c.transactionId)).toEqual(['b', 'c']);
    expect(joined.warnings).toEqual([
      { type: 'parse_error', message: 'cut' },
      { type: 'pages_truncated', read: 3, total: 9 },
    ]);
    expect(joined.sourceFiles).toEqual([heldPhoto, arrivedPhoto]);
    expect(joined.sourceFiles?.[0]).toBe(heldPhoto);
    expect(joined.sourceFiles?.[1]).toBe(arrivedPhoto);
  });

  it('keeps each held row as the object it was, so an edit made on it is still there', () => {
    const edited = row('a', undefined, { description: 'typed on the card', selected: false });
    const held = result({ transactions: [edited] });

    const joined = joinImportResults(held, result({ transactions: [row('b')] }));

    expect(joined.transactions[0]).toBe(edited);
  });

  it("moves the arrived rows' image indexes, image ids and merged-from lists past the held files", () => {
    const held = result({
      transactions: [row('a', { imageIndex: 1, imageId: 'image_1' })],
      sourceFiles: [photo('h0.png'), photo('h1.png')],
    });
    const arrived = result({
      transactions: [
        row('b', { imageIndex: 0, imageId: 'image_0' }),
        row('c', { imageIndex: 0, imageId: 'image_0', wasMerged: true, mergedFromImages: [0, 1] }),
        row('d'),
      ],
      sourceFiles: [photo('a0.png'), photo('a1.png')],
    });

    const joined = joinImportResults(held, arrived);

    expect(joined.transactions[0].imageMetadata).toEqual(held.transactions[0].imageMetadata);
    expect(joined.transactions[1].imageMetadata).toEqual(
      jasmine.objectContaining({ imageIndex: 2, imageId: 'image_2' })
    );
    expect(joined.transactions[1].imageMetadata?.mergedFromImages).toBeUndefined();
    expect(joined.transactions[2].imageMetadata).toEqual(
      jasmine.objectContaining({ imageIndex: 2, imageId: 'image_2', wasMerged: true, mergedFromImages: [2, 3] })
    );
    expect(joined.transactions[3].imageMetadata).withContext('a row off no photo stays off any').toBeUndefined();
  });

  it("re-bases the arrived rows' receipt groups past the highest the held rows name, a merged-in group among them", () => {
    const held = result({
      transactions: [
        row('a', { receiptId: 0 }),
        row('b', { receiptId: 1, wasMerged: true, mergedReceiptIds: [4] }),
      ],
      sourceFiles: [photo('h0.png')],
    });
    const arrived = result({
      transactions: [
        row('c', { receiptId: 0 }),
        row('d', { receiptId: 1, mergedReceiptIds: [2] }),
        row('e', {}),
      ],
      sourceFiles: [photo('a0.png')],
    });

    const joined = joinImportResults(held, arrived);

    expect(joined.transactions.map(t => t.imageMetadata?.receiptId)).toEqual([0, 1, 5, 6, undefined]);
    expect(joined.transactions[3].imageMetadata?.mergedReceiptIds).toEqual([7]);
    expect(joined.transactions[1].imageMetadata?.mergedReceiptIds).toEqual([4]);
  });

  it('leaves the arrived receipt groups where they were when no held row names one', () => {
    const held = result({ transactions: [row('a', {})], sourceFiles: [photo('h0.png')] });
    const arrived = result({ transactions: [row('b', { receiptId: 0 })], sourceFiles: [photo('a0.png')] });

    expect(joinImportResults(held, arrived).transactions[1].imageMetadata?.receiptId).toBe(0);
  });

  it("gives each scan's first row its own photo, and a receipt's later rows none", () => {
    const held = result({
      transactions: [row('a', { receiptId: 0 }), row('b', { receiptId: 0 })],
      sourceFiles: [photo('first-scan.png')],
    });
    const arrived = result({
      transactions: [row('c', { receiptId: 0 }), row('d', { receiptId: 0 })],
      sourceFiles: [photo('second-scan.png')],
    });

    const joined = joinImportResults(held, arrived);
    const plans = planReceiptAttachments(joined.transactions, joined.sourceFiles!.length);

    expect(plans).toEqual([[0], [], [1], []]);
    expect(plans.map(plan => plan.map(i => joined.sourceFiles![i].name))).toEqual([
      ['first-scan.png'], [], ['second-scan.png'], [],
    ]);
  });

  it("gives each scan's row its own photo when neither reader named a receipt", () => {
    const held = result({ transactions: [row('a', {})], sourceFiles: [photo('first-scan.png')] });
    const arrived = result({ transactions: [row('b', {})], sourceFiles: [photo('second-scan.png')] });

    const joined = joinImportResults(held, arrived);

    expect(planReceiptAttachments(joined.transactions, 2)).toEqual([[0], [1]]);
  });

  it('re-keys an arrived row whose id a held row carries, with its duplicate check, a twin that names it and a split off it', () => {
    const held = result({
      transactions: [row('import_1'), row('import_2')],
      duplicates: [{ transactionId: 'import_1', isDuplicate: false, matchType: 'none', confidence: 0 }],
    });
    const arrived = result({
      transactions: [
        row('import_1'),
        row('import_9'),
        row('import_10', undefined, { splitFrom: 'import_1' }),
      ],
      duplicates: [
        { transactionId: 'import_1', isDuplicate: true, matchType: 'likely', existingTransactionId: 'import_1', confidence: 0.8 },
        { transactionId: 'import_9', isDuplicate: true, matchType: 'within_batch', existingTransactionId: 'import_1', confidence: 0.9 },
      ],
    });

    const joined = joinImportResults(held, arrived);
    const [, , rekeyed, untouched, split] = joined.transactions;

    expect(new Set(joined.transactions.map(t => t.id)).size).withContext('every id its own').toBe(5);
    expect(rekeyed.id).not.toBe('import_1');
    expect(rekeyed.id).toMatch(/^import_\d+$/);
    expect(untouched.id).withContext('an id no held row carries is kept').toBe('import_9');
    expect(split.id).toBe('import_10');
    expect(split.splitFrom).toBe(rekeyed.id);
    expect(joined.duplicates[0].transactionId).withContext("the held row's own check").toBe('import_1');
    expect(joined.duplicates[1]).toEqual(jasmine.objectContaining({
      transactionId: rekeyed.id,
      existingTransactionId: 'import_1',
    }));
    expect(joined.duplicates[2])
      .withContext('a within-batch check names a batch row, so it follows the new id')
      .toEqual(jasmine.objectContaining({ transactionId: 'import_9', existingTransactionId: rekeyed.id }));
  });

  it('mints no id that either result already holds, though the counter has restarted', () => {
    const held = result({ transactions: [row('import_1'), row('import_2'), row('import_3')] });
    const arrived = result({ transactions: [row('import_1'), row('import_4')] });

    const joined = joinImportResults(held, arrived);

    expect(joined.transactions.map(t => t.id)).toEqual(['import_1', 'import_2', 'import_3', 'import_5', 'import_4']);
  });

  it("keeps the first result's diagnostics, confidence, raw data, source and file type", () => {
    const held = result({
      source: 'csv',
      fileType: 'generic_csv',
      confidence: 0.4,
      rawData: 'held raw',
      diagnostics: { engine: 'native', provider: null, durationMs: 120 },
      transactions: [row('a')],
    });
    const arrived = result({
      confidence: 0.95,
      rawData: 'arrived raw',
      diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 900 },
      transactions: [row('b')],
    });

    const joined = joinImportResults(held, arrived);

    expect(joined.diagnostics).toBe(held.diagnostics);
    expect(joined.confidence).toBe(0.4);
    expect(joined.rawData).toBe('held raw');
    expect(joined.source).toBe('csv');
    expect(joined.fileType).toBe('generic_csv');
  });

  it("takes no diagnostics from the arrived result when the first has none", () => {
    const held = result({ transactions: [row('a')] });
    const arrived = result({
      diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 900 },
      transactions: [row('b')],
    });

    expect(joinImportResults(held, arrived).diagnostics).toBeUndefined();
  });

  it('names the batch by its photo count and its first photo, sums the sizes and adds the photo counts', () => {
    const held = result({
      fileName: 'first-scan.png',
      fileSize: 300,
      transactions: [row('a', {})],
      sourceFiles: [photo('first-scan.png')],
      multiImageMetadata: { totalImages: 1 },
    });
    const arrived = result({
      fileName: '2 images',
      fileSize: 45,
      transactions: [row('b', {})],
      sourceFiles: [photo('second-a.png'), photo('second-b.png')],
    });

    const joined = joinImportResults(held, arrived);

    expect(joined.fileName).withContext('the first photo, and no English count beside it').toBe('first-scan.png');
    expect(joined.imageCount).withContext('the count, kept as a number for the catalog to word').toBe(3);
    expect(joined.fileSize).toBe(345);
    expect(joined.multiImageMetadata).toEqual({ totalImages: 3 });
  });

  it('keeps the name of a held file that is no photo, however many photos arrive', () => {
    const held = result({ source: 'csv', fileType: 'generic_csv', fileName: 'rows.csv', transactions: [row('a')] });
    const arrived = result({
      fileName: '2 images',
      transactions: [row('b', {})],
      sourceFiles: [photo('second-a.png'), photo('second-b.png')],
    });

    const joined = joinImportResults(held, arrived);

    expect(joined.fileName).toBe('rows.csv');
    expect(joined.imageCount).withContext('a file that is no photo is named by its own name alone').toBeUndefined();
    expect(joined.sourceFiles?.map(f => f.name)).toEqual(['second-a.png', 'second-b.png']);
    expect(joined.multiImageMetadata).toEqual({ totalImages: 2 });
  });

  it('names two results of one photo each by the held photo, and counts both', () => {
    const held = result({ fileName: 'first-scan.png', transactions: [row('a', {})], sourceFiles: [photo('first-scan.png')] });
    const arrived = result({ fileName: 'second.png', transactions: [row('b', {})], sourceFiles: [photo('second.png')] });

    const joined = joinImportResults(held, arrived);

    expect(joined.fileName).toBe('first-scan.png');
    expect(joined.imageCount).toBe(2);
  });

  it('keeps the held name, and says nothing of photos, when neither result carries one', () => {
    const held = result({ source: 'csv', fileType: 'generic_csv', fileName: 'rows.csv', transactions: [row('a')] });
    const arrived = result({ source: 'csv', fileType: 'generic_csv', fileName: 'more.csv', transactions: [row('b')] });

    const joined = joinImportResults(held, arrived);

    expect(joined.fileName).toBe('rows.csv');
    expect(joined.multiImageMetadata).toBeUndefined();
    expect(joined.sourceFiles).toEqual([]);
  });

  it('changes neither input', () => {
    const held = deepFreeze(result({
      transactions: [row('import_1', { receiptId: 0, mergedFromImages: [0] })],
      duplicates: [{ transactionId: 'import_1', isDuplicate: false, matchType: 'none', confidence: 0 }],
      warnings: [{ type: 'parse_error', message: 'cut' }],
      sourceFiles: [photo('h0.png')],
      multiImageMetadata: { totalImages: 1 },
    }));
    const arrived = deepFreeze(result({
      transactions: [row('import_1', { receiptId: 0, mergedFromImages: [0], mergedReceiptIds: [1] }, { splitFrom: 'import_1' })],
      duplicates: [{ transactionId: 'import_1', isDuplicate: true, matchType: 'within_batch', existingTransactionId: 'import_1', confidence: 1 }],
      warnings: [{ type: 'parse_error', message: 'cut again' }],
      sourceFiles: [photo('a0.png')],
      multiImageMetadata: { totalImages: 1 },
    }));

    const joined = joinImportResults(held, arrived);

    expect(joined.transactions.length).toBe(2);
    expect(arrived.transactions[0].id).toBe('import_1');
    expect(arrived.transactions[0].imageMetadata).toEqual(jasmine.objectContaining({
      imageIndex: 0, imageId: 'image_0', receiptId: 0, mergedFromImages: [0], mergedReceiptIds: [1],
    }));
    expect(arrived.duplicates[0].transactionId).toBe('import_1');
    expect(held.transactions.length).toBe(1);
    expect(held.sourceFiles?.length).toBe(1);
    expect(arrived.sourceFiles?.length).toBe(1);
    expect(held.warnings.length).toBe(1);
  });
});
