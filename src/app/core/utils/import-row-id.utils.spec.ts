import { nextImportRowId, resetImportRowIdsForTest } from './import-row-id.utils';

describe('import row ids', () => {
  beforeEach(() => resetImportRowIdsForTest());

  it('never repeats an id, however fast ids are minted', () => {
    const ids = Array.from({ length: 5000 }, () => nextImportRowId('import'));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps ids from different sources apart', () => {
    const ids = [
      nextImportRowId('multi_img'),
      nextImportRowId('import'),
      nextImportRowId('json'),
      nextImportRowId('strategy'),
    ];
    expect(new Set(ids).size).toBe(4);
  });

  it('prefixes the id with its source', () => {
    expect(nextImportRowId('import')).toBe('import_1');
    expect(nextImportRowId('multi_img')).toBe('multi_img_2');
  });
});
