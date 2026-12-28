import { keepTheTitleWhereFound } from './page-title';

describe('keepTheTitleWhereFound', () => {
  /** The title this spec found, put back by hand: the helper is what is under test. */
  let outside = '';

  beforeEach(() => {
    outside = document.title;
    document.title = 'the title a case finds';
  });

  afterEach(() => {
    expect(document.title)
      .withContext("the title the case found, read after the helper's own afterEach, which an inner describe's comes before")
      .toBe('the title a case finds');
    document.title = outside;
  });

  describe('called in a describe', () => {
    keepTheTitleWhereFound();

    it('puts back the title a case set', () => {
      document.title = 'Budgets · Home Account';
      expect(document.title).withContext('the case set the title').toBe('Budgets · Home Account');
    });

    it('puts back the title a case emptied', () => {
      document.title = '';
      expect(document.title).withContext('the case emptied the title').toBe('');
    });
  });
});
