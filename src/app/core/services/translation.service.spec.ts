import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TranslationService, mapLocaleTag } from './translation.service';
import { AppDirectionality } from './app-directionality';

describe('mapLocaleTag', () => {
  it('maps any Chinese tag to the Traditional Chinese catalog', () => {
    expect(mapLocaleTag('zh-TW')).toBe('tc');
    expect(mapLocaleTag('zh-cn'))
      .withContext('lower-cased and Simplified: tc is the only Chinese catalog, whatever the casing of the tag')
      .toBe('tc');
  });

  it('maps Japanese tags with and without a region', () => {
    expect(mapLocaleTag('ja')).toBe('ja');
    expect(mapLocaleTag('ja-JP')).toBe('ja');
  });

  it('maps a regional English tag to en', () => {
    expect(mapLocaleTag('en-GB')).toBe('en');
  });

  it('returns null for a language we do not ship', () => {
    expect(mapLocaleTag('fr')).toBeNull();
  });

  it('returns null for an empty tag', () => {
    expect(mapLocaleTag('')).toBeNull();
  });
});

describe('TranslationService', () => {
  let service: TranslationService;
  let httpMock: HttpTestingController;
  let setDirection: jasmine.Spy;

  const mockTranslations = {
    common: {
      save: 'Save',
      cancel: 'Cancel',
      greeting: 'Hello, {{name}}!'
    },
    nested: {
      deep: {
        value: 'Deep Value'
      }
    }
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [TranslationService]
    });

    service = TestBed.inject(TranslationService);
    httpMock = TestBed.inject(HttpTestingController);
    setDirection = spyOn(TestBed.inject(AppDirectionality), 'setDirection');
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('initial state', () => {
    it('should default to en locale', () => {
      expect(service.currentLocale()).toBe('en');
    });

    it('should not be loaded initially', () => {
      expect(service.isLoaded()).toBeFalse();
    });

    it('should have available languages', () => {
      expect(service.languages.length).toBe(3);
      expect(service.languages.map(l => l.code)).toEqual(['en', 'tc', 'ja']);
    });
  });

  describe('detectedBrowserLocale', () => {
    /**
     * navigator.language is a prototype accessor, so the spy has to go on
     * Navigator.prototype rather than on the instance.
     */
    const browserSays = (tag: string) =>
      spyOnProperty(Object.getPrototypeOf(navigator) as Navigator, 'language', 'get')
        .and.returnValue(tag);

    it('is null before init runs', () => {
      expect(service.detectedBrowserLocale).toBeNull();
    });

    it('records the language the browser asked for', async () => {
      browserSays('ja-JP');

      const promise = service.init();
      httpMock.expectOne('/assets/i18n/ja.json').flush(mockTranslations);
      await promise;

      expect(service.detectedBrowserLocale).toBe('ja');
      expect(service.currentLocale()).toBe('ja');
    });

    it('stays null when the browser names a language we do not ship', async () => {
      browserSays('fr-FR');

      const promise = service.init();
      httpMock.expectOne('/assets/i18n/en.json').flush(mockTranslations);
      await promise;

      expect(service.currentLocale()).toBe('en');
      expect(service.detectedBrowserLocale).toBeNull();
    });
  });

  describe('setLocale', () => {
    it('should load translations for locale', async () => {
      const promise = service.setLocale('en');

      const req = httpMock.expectOne('/assets/i18n/en.json');
      expect(req.request.method).toBe('GET');
      req.flush(mockTranslations);

      await promise;

      expect(service.currentLocale()).toBe('en');
      expect(service.isLoaded()).toBeTrue();
    });

    it('should fallback to default on error', async () => {
      spyOn(console, 'error');

      const promise = service.setLocale('tc');

      const req = httpMock.expectOne('/assets/i18n/tc.json');
      req.error(new ProgressEvent('error'));

      await new Promise(resolve => setTimeout(resolve, 0));

      const fallbackReq = httpMock.expectOne('/assets/i18n/en.json');
      fallbackReq.flush(mockTranslations);

      await promise;

      expect(console.error).toHaveBeenCalled();
    });

    it('should set document lang attribute', async () => {
      const promise = service.setLocale('tc');

      const req = httpMock.expectOne('/assets/i18n/tc.json');
      req.flush(mockTranslations);

      await promise;

      expect(document.documentElement.lang).toBe('zh-Hant');
      expect(setDirection).toHaveBeenCalledWith('ltr');
    });

    it('should bump translationsVersion when a catalog loads', async () => {
      expect(service.translationsVersion()).toBe(0);

      const promise = service.setLocale('en');
      httpMock.expectOne('/assets/i18n/en.json').flush(mockTranslations);
      await promise;

      expect(service.translationsVersion()).toBe(1);
    });

    it('should not bump translationsVersion when the default-locale load fails', async () => {
      spyOn(console, 'error');

      const promise = service.setLocale('en');
      httpMock.expectOne('/assets/i18n/en.json').error(new ProgressEvent('error'));
      await promise;

      expect(service.translationsVersion()).toBe(0);
    });
  });

  describe('t (translate)', () => {
    beforeEach(async () => {
      const promise = service.setLocale('en');
      httpMock.expectOne('/assets/i18n/en.json').flush(mockTranslations);
      await promise;
    });

    it('should translate simple key', () => {
      expect(service.t('common.save')).toBe('Save');
    });

    it('should translate nested key', () => {
      expect(service.t('nested.deep.value')).toBe('Deep Value');
    });

    it('should return key if not found', () => {
      expect(service.t('nonexistent.key')).toBe('nonexistent.key');
    });

    it('should interpolate parameters', () => {
      expect(service.t('common.greeting', { name: 'World' })).toBe('Hello, World!');
    });

    it('should keep placeholder if param missing', () => {
      expect(service.t('common.greeting', {})).toBe('Hello, {{name}}!');
    });
  });

  describe('plural entries', () => {
    const enCatalog = {
      aiSearch: {
        matchCount: { one: '{{count}} matching transaction', other: '{{count}} matching transactions' },
      },
    };

    async function load(locale: 'en' | 'ja' | 'tc', body: object): Promise<void> {
      const promise = service.setLocale(locale);
      httpMock.expectOne(`/assets/i18n/${locale}.json`).flush(body);
      await promise;
    }

    it('selects one at 1 and other at 0 and 2 in English', async () => {
      await load('en', enCatalog);
      expect(service.t('aiSearch.matchCount', { count: 0 })).toBe('0 matching transactions');
      expect(service.t('aiSearch.matchCount', { count: 1 })).toBe('1 matching transaction');
      expect(service.t('aiSearch.matchCount', { count: 2 })).toBe('2 matching transactions');
    });

    it('falls back to other when the selected category has no member', async () => {
      await load('en', { insights: { historyCount: { other: '{{count}} months saved' } } });
      expect(service.t('insights.historyCount', { count: 1 })).toBe('1 months saved');
    });

    it('interpolates the other placeholders of the selected member', async () => {
      await load('en', {
        settings: {
          backupRestoredPartial: {
            one: '{{count}} record restored, {{skipped}} skipped',
            other: '{{count}} records restored, {{skipped}} skipped',
          },
        },
      });
      expect(service.t('settings.backupRestoredPartial', { count: 1, skipped: 3 }))
        .toBe('1 record restored, 3 skipped');
    });

    it('returns the key when a plural entry is reached without a numeric count', async () => {
      await load('en', enCatalog);
      expect(service.t('aiSearch.matchCount')).toBe('aiSearch.matchCount');
      expect(service.t('aiSearch.matchCount', { count: '2' })).toBe('aiSearch.matchCount');
    });

    it('still returns the key for a namespace object even with a count', async () => {
      await load('en', enCatalog);
      expect(service.t('aiSearch', { count: 2 })).toBe('aiSearch');
    });

    it('leaves a Japanese plain string untouched at every count', async () => {
      await load('ja', { aiSearch: { matchCount: '該当する取引: {{count}}件' } });
      expect(service.t('aiSearch.matchCount', { count: 1 })).toBe('該当する取引: 1件');
      expect(service.t('aiSearch.matchCount', { count: 2 })).toBe('該当する取引: 2件');
    });

    it('leaves a Traditional Chinese plain string untouched at every count', async () => {
      await load('tc', { aiSearch: { matchCount: '{{count}} 筆符合的交易' } });
      expect(service.t('aiSearch.matchCount', { count: 1 })).toBe('1 筆符合的交易');
    });
  });

  describe('currentLanguage', () => {
    it('should return current language object', async () => {
      const promise = service.setLocale('ja');
      httpMock.expectOne('/assets/i18n/ja.json').flush(mockTranslations);
      await promise;

      const lang = service.currentLanguage();
      expect(lang.code).toBe('ja');
      expect(lang.nativeName).toBe('日本語');
    });
  });

  describe('getIntlLocale', () => {
    it('should return en-US for en', () => {
      expect(service.getIntlLocale()).toBe('en-US');
    });

    it('should return zh-Hant-TW for tc', async () => {
      const promise = service.setLocale('tc');
      httpMock.expectOne('/assets/i18n/tc.json').flush(mockTranslations);
      await promise;

      expect(service.getIntlLocale()).toBe('zh-Hant-TW');
    });

    it('should return ja-JP for ja', async () => {
      const promise = service.setLocale('ja');
      httpMock.expectOne('/assets/i18n/ja.json').flush(mockTranslations);
      await promise;

      expect(service.getIntlLocale()).toBe('ja-JP');
    });
  });

  describe('syncFromDatabase', () => {
    it('should sync valid locale', async () => {
      let promise: Promise<unknown> = service.setLocale('en');
      httpMock.expectOne('/assets/i18n/en.json').flush(mockTranslations);
      await promise;

      promise = service.syncFromDatabase('ja');
      httpMock.expectOne('/assets/i18n/ja.json').flush(mockTranslations);
      await promise;

      expect(service.currentLocale()).toBe('ja');
    });

    it('should not sync if same locale', async () => {
      const promise = service.setLocale('en');
      httpMock.expectOne('/assets/i18n/en.json').flush(mockTranslations);
      await promise;

      await service.syncFromDatabase('en');
      expect(service.currentLocale()).toBe('en');
    });
  });

  describe('catalogs that land out of order', () => {
    const EN = { word: 'English' };
    const JA = { word: '日本語' };
    const TC = { word: '繁體中文' };
    const url = (locale: string) => `/assets/i18n/${locale}.json`;
    let langBefore: string;

    const browserSays = (tag: string) =>
      spyOnProperty(Object.getPrototypeOf(navigator) as Navigator, 'language', 'get')
        .and.returnValue(tag);

    /** Lets a flushed response run through the awaits that follow it. */
    const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));

    beforeEach(() => {
      langBefore = document.documentElement.lang;
    });

    afterEach(() => {
      document.documentElement.lang = langBefore;
    });

    function expectOnScreen(locale: 'en' | 'ja' | 'tc', word: string, lang: string): void {
      expect(service.currentLocale()).withContext('the locale').toBe(locale);
      expect(service.t('word')).withContext('the catalog').toBe(word);
      expect(document.documentElement.lang).withContext('<html lang>').toBe(lang);
    }

    describe('what a request answers about its own catalog', () => {
      it('answers that its catalog arrived when nothing overtook it', async () => {
        const asked = service.setLocale('ja');
        httpMock.expectOne(url('ja')).flush(JA);

        expect(await asked).toBeTrue();
      });

      it('answers that its catalog arrived when a sync overtook it, with the page in the language of the sync', async () => {
        const asked = service.setLocale('ja');
        const ja = httpMock.expectOne(url('ja'));
        const sync = service.syncFromDatabase('en');
        const en = httpMock.expectOne(url('en'));

        ja.flush(JA);
        await settle();
        en.flush(EN);
        await sync;

        expect(await asked).withContext('the overtaken request, of its own catalog').toBeTrue();
        expectOnScreen('en', 'English', 'en');
      });

      it('answers that its catalog failed when it fell back to the default language', async () => {
        spyOn(console, 'error');
        const asked = service.setLocale('ja');
        httpMock.expectOne(url('ja')).error(new ProgressEvent('error'));
        await settle();
        httpMock.expectOne(url('en')).flush(EN);

        expect(await asked).toBeFalse();
        expectOnScreen('en', 'English', 'en');
      });

      it('answers that its catalog failed when it failed after being overtaken', async () => {
        spyOn(console, 'error');
        const asked = service.setLocale('ja');
        const ja = httpMock.expectOne(url('ja'));
        const sync = service.syncFromDatabase('en');
        httpMock.expectOne(url('en')).flush(EN);
        await sync;
        ja.error(new ProgressEvent('error'));

        expect(await asked).toBeFalse();
      });

      it('answers that the default language failed', async () => {
        spyOn(console, 'error');
        const asked = service.setLocale('en');
        httpMock.expectOne(url('en')).error(new ProgressEvent('error'));

        expect(await asked).toBeFalse();
      });
    });

    it('asks for English when a Japanese browser syncs to it, and ends in English when en.json lands first', async () => {
      browserSays('ja-JP');
      const init = service.init();
      const ja = httpMock.expectOne(url('ja'));
      const sync = service.syncFromDatabase('en');
      const en = httpMock.expectOne(url('en'));

      en.flush(EN);
      await settle();
      ja.flush(JA);
      await Promise.all([init, sync]);

      expectOnScreen('en', 'English', 'en');
    });

    it('asks for English when a Japanese browser syncs to it, and ends in English when ja.json lands first', async () => {
      browserSays('ja-JP');
      const init = service.init();
      const ja = httpMock.expectOne(url('ja'));
      const sync = service.syncFromDatabase('en');
      const en = httpMock.expectOne(url('en'));

      ja.flush(JA);
      await settle();
      en.flush(EN);
      await Promise.all([init, sync]);

      expectOnScreen('en', 'English', 'en');
    });

    it('ends in Japanese when an English browser syncs to it and ja.json lands before en.json', async () => {
      browserSays('en-US');
      const init = service.init();
      const en = httpMock.expectOne(url('en'));
      const sync = service.syncFromDatabase('ja');
      const ja = httpMock.expectOne(url('ja'));

      ja.flush(JA);
      await settle();
      en.flush(EN);
      await Promise.all([init, sync]);

      expectOnScreen('ja', '日本語', 'ja');
    });

    it('makes no second request when the sync asks for the language already asked for', async () => {
      browserSays('ja-JP');
      const init = service.init();
      const sync = service.syncFromDatabase('ja');

      const requests = httpMock.match(url('ja'));
      expect(requests.length).withContext('requests for ja.json').toBe(1);
      requests.forEach(request => request.flush(JA));
      await Promise.all([init, sync]);

      expectOnScreen('ja', '日本語', 'ja');
    });

    it('does not fall back to English over a newer request when a stale one fails', async () => {
      spyOn(console, 'error');
      browserSays('ja-JP');
      const init = service.init();
      const ja = httpMock.expectOne(url('ja'));
      const sync = service.syncFromDatabase('tc');
      const tc = httpMock.expectOne(url('tc'));

      ja.error(new ProgressEvent('error'));
      await settle();
      httpMock.expectNone(url('en'));
      tc.flush(TC);
      await Promise.all([init, sync]);

      expectOnScreen('tc', '繁體中文', 'zh-Hant');
    });

    it('still falls back to English when the newest request fails', async () => {
      spyOn(console, 'error');
      browserSays('ja-JP');
      const init = service.init();
      const ja = httpMock.expectOne(url('ja'));
      const sync = service.syncFromDatabase('tc');
      const tc = httpMock.expectOne(url('tc'));

      ja.flush(JA);
      await settle();
      tc.error(new ProgressEvent('error'));
      await settle();
      httpMock.expectOne(url('en')).flush(EN);
      await Promise.all([init, sync]);

      expectOnScreen('en', 'English', 'en');
      expect(service.requestedLocale()).withContext('the language last asked for').toBe('en');
    });

    it('holds init until a catalog is applied when its own request was overtaken', async () => {
      browserSays('ja-JP');
      let started = false;
      const init = service.init().then(() => { started = true; });
      const ja = httpMock.expectOne(url('ja'));
      const sync = service.syncFromDatabase('en');
      const en = httpMock.expectOne(url('en'));

      ja.flush(JA);
      await settle();
      expect(started).withContext('init, with only the overtaken catalog landed').toBeFalse();
      expect(service.isLoaded()).withContext('a catalog applied').toBeFalse();

      en.flush(EN);
      await Promise.all([init, sync]);

      expect(started).withContext('init, once the newest catalog landed').toBeTrue();
      expectOnScreen('en', 'English', 'en');
    });

    it('asks again for a language whose newest request failed with nothing to fall back to', async () => {
      spyOn(console, 'error');
      const first = service.setLocale('ja');
      httpMock.expectOne(url('ja')).flush(JA);
      await first;

      const failed = service.syncFromDatabase('en');
      httpMock.expectOne(url('en')).error(new ProgressEvent('error'));
      await failed;
      expectOnScreen('ja', '日本語', 'ja');
      expect(service.requestedLocale()).withContext('the language last asked for, put back').toBe('ja');

      const again = service.syncFromDatabase('en');
      httpMock.expectOne(url('en')).flush(EN);
      await again;

      expectOnScreen('en', 'English', 'en');
    });

    async function endsInTheKeptCatalog(order: 'ja first' | 'en first'): Promise<void> {
      spyOn(console, 'error');
      browserSays('ja-JP');
      let started = false;
      const init = service.init().then(() => { started = true; });
      const ja = httpMock.expectOne(url('ja'));
      const sync = service.syncFromDatabase('en');
      const en = httpMock.expectOne(url('en'));

      if (order === 'ja first') {
        ja.flush(JA);
        await settle();
        en.error(new ProgressEvent('error'));
      } else {
        en.error(new ProgressEvent('error'));
        await settle();
        ja.flush(JA);
      }
      await Promise.all([init, sync]);

      expect(started).withContext('init resolved').toBeTrue();
      expect(service.isLoaded()).withContext('a catalog applied').toBeTrue();
      expectOnScreen('ja', '日本語', 'ja');
      expect(service.requestedLocale()).withContext('the language last asked for').toBe('ja');
      httpMock.expectNone(url('en'));

      const again = service.syncFromDatabase('en');
      httpMock.expectOne(url('en')).flush(EN);
      await again;
      expectOnScreen('en', 'English', 'en');
    }

    it('shows the overtaken Japanese catalog when the newest request, for English, fails after ja.json landed, and asks for English again on the next sync', async () => {
      await endsInTheKeptCatalog('ja first');
    });

    it('shows the overtaken Japanese catalog when the newest request, for English, fails before ja.json lands, and asks for English again on the next sync', async () => {
      await endsInTheKeptCatalog('en first');
    });

    it('does not show an overtaken catalog over a newest request that succeeded', async () => {
      browserSays('ja-JP');
      const init = service.init();
      const ja = httpMock.expectOne(url('ja'));
      const sync = service.syncFromDatabase('en');
      const en = httpMock.expectOne(url('en'));

      ja.flush(JA);
      await settle();
      en.flush(EN);
      await Promise.all([init, sync]);
      expectOnScreen('en', 'English', 'en');

      spyOn(console, 'error');
      const failed = service.syncFromDatabase('tc');
      httpMock.expectOne(url('tc')).error(new ProgressEvent('error'));
      await settle();
      httpMock.expectOne(url('en')).error(new ProgressEvent('error'));
      await failed;

      expectOnScreen('en', 'English', 'en');
      expect(service.requestedLocale()).withContext('the language last asked for').toBe('en');
    });

    async function threeRequests(order: ('ja' | 'tc' | 'en')[]): Promise<void> {
      let resolved = false;
      const first = service.setLocale('ja').then(() => { resolved = true; });
      const second = service.setLocale('tc');
      const third = service.setLocale('en');
      const requests = {
        ja: httpMock.expectOne(url('ja')),
        tc: httpMock.expectOne(url('tc')),
        en: httpMock.expectOne(url('en'))
      };
      const bodies = { ja: JA, tc: TC, en: EN };

      const enAt = order.indexOf('en');
      for (const locale of order.slice(0, enAt)) {
        requests[locale].flush(bodies[locale]);
        await settle();
      }
      expect(resolved).withContext('the first call, before the newest request settled').toBeFalse();
      expect(service.isLoaded()).withContext('a catalog applied before the newest landed').toBeFalse();

      requests.en.flush(EN);
      await third;
      if (enAt > 0) await first;
      expect(resolved).withContext('the first call, once the newest request settled').toBeTrue();
      expectOnScreen('en', 'English', 'en');

      for (const locale of order.slice(enAt + 1)) {
        requests[locale].flush(bodies[locale]);
        await settle();
      }
      await Promise.all([first, second, third]);
      expectOnScreen('en', 'English', 'en');
      expect(service.requestedLocale()).withContext('the language last asked for').toBe('en');
    }

    it('ends in English when three overlapping requests land ja, en, tc', async () => {
      await threeRequests(['ja', 'en', 'tc']);
    });

    it('ends in English when three overlapping requests land tc, ja, en', async () => {
      await threeRequests(['tc', 'ja', 'en']);
    });

    describe('three overlapping requests of which the newest fails, as it stands today (ADR 0227, the kept catalog undecided)', () => {
      interface Three {
        calls: Promise<void>[];
        settled: boolean[];
        requests: Record<'ja' | 'tc' | 'en', ReturnType<HttpTestingController['expectOne']>>;
      }

      /** Japanese, then Traditional Chinese, then English, asked with nothing on screen and none answered. */
      function askThree(): Three {
        spyOn(console, 'error');
        const settled = [false, false, false];
        const calls = (['ja', 'tc', 'en'] as const).map((locale, at) =>
          service.setLocale(locale).then(() => { settled[at] = true; })
        );
        return {
          calls,
          settled,
          requests: {
            ja: httpMock.expectOne(url('ja')),
            tc: httpMock.expectOne(url('tc')),
            en: httpMock.expectOne(url('en'))
          }
        };
      }

      const LANDED_BEFORE = [
        [['ja', 'tc'], 'tc', '繁體中文', 'zh-Hant'],
        [['tc', 'ja'], 'ja', '日本語', 'ja'],
      ] as const;

      for (const [order, kept, word, lang] of LANDED_BEFORE) {
        it(`keeps ${kept}, the catalog that landed last, when ${order.join(' then ')} land before English fails, whichever was asked for last`, async () => {
          const { calls, settled, requests } = askThree();
          const bodies = { ja: JA, tc: TC };

          for (const locale of order) {
            requests[locale].flush(bodies[locale]);
            await settle();
          }
          expect(service.isLoaded()).withContext('a catalog applied before the newest request settled').toBeFalse();
          expect(settled).withContext('calls resolved before the newest request settled').toEqual([false, false, false]);

          requests.en.error(new ProgressEvent('error'));
          await Promise.all(calls);

          expectOnScreen(kept, word, lang);
          expect(service.requestedLocale()).withContext('the language last asked for, put back to the one shown').toBe(kept);
        });
      }

      it('resolves the newest call with no catalog applied when English fails first, then shows the first of the older two to land and not the second', async () => {
        const { calls, settled, requests } = askThree();

        requests.en.error(new ProgressEvent('error'));
        await calls[2];

        expect(settled[2]).withContext('the newest call, which is what init() waits on').toBeTrue();
        expect(service.isLoaded()).withContext('a catalog applied as the newest call resolved').toBeFalse();
        expect(service.t('word')).withContext('what the page reads with no catalog: the key').toBe('word');
        expect(service.requestedLocale()).withContext('the language last asked for, put back to the default').toBe('en');
        expect(settled.slice(0, 2)).withContext('the two older calls, their catalogs still out').toEqual([false, false]);

        requests.tc.flush(TC);
        await settle();
        expectOnScreen('tc', '繁體中文', 'zh-Hant');
        expect(service.requestedLocale()).withContext('the language last asked for, once a catalog is shown').toBe('tc');

        requests.ja.flush(JA);
        await Promise.all(calls);
        expectOnScreen('tc', '繁體中文', 'zh-Hant');
        expect(service.requestedLocale()).toBe('tc');
      });

      it('asks for English again when the newest of three is Traditional Chinese and fails, and ends in English whatever the two older requests bring', async () => {
        spyOn(console, 'error');
        const calls = [service.setLocale('ja'), service.setLocale('en'), service.setLocale('tc')];
        const ja = httpMock.expectOne(url('ja'));
        const staleEn = httpMock.expectOne(url('en'));
        const tc = httpMock.expectOne(url('tc'));

        ja.flush(JA);
        await settle();
        tc.error(new ProgressEvent('error'));
        await settle();
        const fallback = httpMock.expectOne(url('en'));
        expect(service.isLoaded()).withContext('a catalog applied while the fallback is out').toBeFalse();
        expect(service.requestedLocale()).withContext('the language asked for while the fallback is out').toBe('en');

        staleEn.flush({ word: 'stale English' });
        await settle();
        expect(service.isLoaded()).withContext('the overtaken English request, applied').toBeFalse();

        fallback.flush(EN);
        await Promise.all(calls);

        expectOnScreen('en', 'English', 'en');
        expect(service.requestedLocale()).withContext('the language last asked for').toBe('en');
      });
    });

    it('makes one request and changes <html lang> once for a lone choice', async () => {
      const first = service.setLocale('en');
      httpMock.expectOne(url('en')).flush(EN);
      await first;

      const changes: string[] = [];
      const observer = new MutationObserver(records => {
        records.forEach(() => changes.push(document.documentElement.lang));
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

      const chosen = service.setLocale('tc');
      httpMock.expectOne(url('tc')).flush(TC);
      await chosen;
      await settle();
      observer.disconnect();

      httpMock.expectNone(url('tc'));
      expect(changes).withContext('<html lang> changes').toEqual(['zh-Hant']);
      expectOnScreen('tc', '繁體中文', 'zh-Hant');
    });
  });
});
