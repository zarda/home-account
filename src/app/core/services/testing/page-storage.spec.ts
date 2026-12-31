import { keepTheStorageWhereFound } from './page-storage';

describe('keepTheStorageWhereFound', () => {
  const KEYS = ['page-storage-probe-found', 'page-storage-probe-written', 'page-storage-probe-late'];
  const read = () => KEYS.map(key => [localStorage.getItem(key), sessionStorage.getItem(key)]);

  beforeEach(() => {
    localStorage.setItem(KEYS[0], 'as found');
    sessionStorage.setItem(KEYS[0], 'as found');
  });

  afterEach(() => {
    const left = read();
    for (const key of KEYS) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
    expect(left)
      .withContext("both storages as the case found them, read after the helper's own afterEach, which an inner describe's comes before")
      .toEqual([['as found', 'as found'], [null, null], [null, null]]);
  });

  describe('called in a describe', () => {
    keepTheStorageWhereFound();

    it('takes out a key a case wrote, in either storage', () => {
      localStorage.setItem(KEYS[1], 'written');
      sessionStorage.setItem(KEYS[1], 'written');
      expect(read()[1]).withContext('the case wrote both').toEqual(['written', 'written']);
    });

    it('puts back a key a case changed and one it took out', () => {
      localStorage.setItem(KEYS[0], 'changed');
      sessionStorage.removeItem(KEYS[0]);
      expect(read()[0]).withContext('the case changed one and took the other out').toEqual(['changed', null]);
    });

    it('takes out a key written by work that ends after the case does', () => {
      setTimeout(() => localStorage.setItem(KEYS[2], 'late'));
      expect(read()[2]).withContext('nothing written yet').toEqual([null, null]);
    });
  });
});
