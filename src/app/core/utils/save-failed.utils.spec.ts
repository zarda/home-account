import { catalogTranslator } from '../services/testing/catalog-translator';
import { saveFailed, saveFailedKeyed } from '../services/testing/save-failed';
import { saveFailedNotice } from './save-failed.utils';

describe('saveFailedNotice', () => {
  const SENTENCES = [
    ['en', 'Couldn\'t save “Date Format” to your account.'],
    ['ja', '「日付形式」をアカウントに保存できませんでした。'],
    ['tc', '無法將「日期格式」儲存到帳戶。'],
  ] as const;

  for (const [locale, sentence] of SENTENCES) {
    it(`names the setting by its label's own words in ${locale}`, () => {
      expect(saveFailedNotice('settings.dateFormat', catalogTranslator(locale, { strict: true }))).toBe(sentence);
    });
  }

  it("is the sentence the spec helper expects, in the catalog's English words and as a translator that echoes keys writes it", () => {
    const echo = (key: string, params?: Record<string, string | number>): string =>
      params ? `${key}:${JSON.stringify(params)}` : key;

    expect(saveFailedNotice('settings.dateFormat', catalogTranslator('en', { strict: true })))
      .toBe(saveFailed('Date Format'));
    expect(saveFailedNotice('settings.dateFormat', echo)).toBe(saveFailedKeyed('settings.dateFormat'));
  });
});
