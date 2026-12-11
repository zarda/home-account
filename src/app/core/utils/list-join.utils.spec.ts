import { catalogTranslator } from '../services/testing/catalog-translator';
import { joinList } from './list-join.utils';

describe('joinList', () => {
  const names = ['Groceries', 'Restaurants', 'Subscriptions'];

  const written = {
    en: 'Groceries, Restaurants, Subscriptions',
    ja: 'Groceries、Restaurants、Subscriptions',
    tc: 'Groceries、Restaurants、Subscriptions',
  } as const;

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`joins names with the catalog's separator in ${locale}, with no word before the last`, () => {
      expect(joinList(catalogTranslator(locale), names)).toBe(written[locale]);
    });
  }

  it('leaves one name bare', () => {
    expect(joinList(catalogTranslator('ja'), ['Groceries'])).toBe('Groceries');
  });

  it('answers an empty list with an empty string', () => {
    expect(joinList(catalogTranslator('tc'), [])).toBe('');
  });

  it('asks the translator for the list separator and nothing else', () => {
    const asked: string[] = [];
    joinList(key => {
      asked.push(key);
      return '|';
    }, names);
    expect(asked.every(key => key === 'common.listSeparator')).toBeTrue();
  });
});
