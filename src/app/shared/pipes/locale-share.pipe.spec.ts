import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { LocaleSharePipe } from './locale-share.pipe';
import { LocaleFormatService } from '../../core/services/locale-format.service';
import { TranslationService } from '../../core/services/translation.service';

describe('LocaleSharePipe', () => {
  let pipe: LocaleSharePipe;
  let locale: ReturnType<typeof signal<string>>;
  let version: ReturnType<typeof signal<number>>;
  let words: Record<string, string>;

  beforeEach(() => {
    locale = signal('en');
    version = signal(0);
    words = { en: '<1%', ja: '1%未満' };
    const translation = {
      currentLocale: locale,
      translationsVersion: version,
      getIntlLocale: () => 'en-US',
      t: (key: string) => (key === 'common.shareUnderOne' ? words[locale()] : key),
    };

    TestBed.configureTestingModule({
      providers: [
        LocaleSharePipe,
        LocaleFormatService,
        { provide: TranslationService, useValue: translation },
      ],
    });
    pipe = TestBed.inject(LocaleSharePipe);
  });

  it('writes a whole share and the under-one words', () => {
    expect(pipe.transform(12.4)).toBe('12%');
    expect(pipe.transform(0)).toBe('0%');
    expect(pipe.transform(0.2)).toBe('<1%');
  });

  it('re-renders after a language switch', () => {
    expect(pipe.transform(0.2)).toBe('<1%');

    locale.set('ja');

    expect(pipe.transform(0.2)).toBe('1%未満');
  });

  it('re-renders after a catalog lands under an unchanged language', () => {
    words['en'] = 'common.shareUnderOne';
    expect(pipe.transform(0.2)).toBe('common.shareUnderOne');

    words['en'] = '<1%';
    version.set(1);

    expect(pipe.transform(0.2)).toBe('<1%');
  });

  it('serves the memo while the value, the locale and the catalog are unchanged', () => {
    const format = spyOn(TestBed.inject(LocaleFormatService), 'formatShare').and.returnValue('x');

    pipe.transform(42);
    pipe.transform(42);

    expect(format).toHaveBeenCalledTimes(1);

    pipe.transform(43);

    expect(format).toHaveBeenCalledTimes(2);
  });

  it('renders nothing for a missing value', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
  });
});
