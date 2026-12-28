import source from '../../../landing/analytics.js' with { loader: 'text' };

interface Sent {
  url: string;
  init: RequestInit;
}

interface World {
  appended: HTMLScriptElement[];
  sent: Sent[];
  layer: unknown[][];
  stored: Map<string, string>;
  fireLoad: () => void;
  click: (element: Element) => void;
}

interface Options {
  measurementId?: string | null;
  tally?: string | null;
  lang?: string;
  gpc?: boolean;
  dnt?: string | null;
  windowDnt?: string | null;
  readyState?: DocumentReadyState;
  search?: string;
  storageThrows?: boolean;
  fetchRejects?: boolean;
  stored?: Map<string, string>;
  now?: Date;
}

const TALLY = 'https://firestore.googleapis.com/v1/projects/home-x/databases/(default)/documents';

/**
 * Runs the page's script as the browser does, a classic script with the page's globals in reach,
 * over stand-ins for each global it reads, so nothing is appended to the real page and nothing
 * leaves the machine.
 */
function run(options: Options = {}): World {
  const tag = document.createElement('script');
  const measurementId = options.measurementId === undefined ? 'G-TEST123' : options.measurementId;
  const tally = options.tally === undefined ? TALLY : options.tally;
  if (measurementId !== null) tag.dataset['measurementId'] = measurementId;
  if (tally !== null) tag.dataset['tally'] = tally;
  tag.dataset['lang'] = options.lang ?? 'en';

  const appended: HTMLScriptElement[] = [];
  const sent: Sent[] = [];
  const stored = options.stored ?? new Map<string, string>();
  const loadListeners: (() => void)[] = [];
  const clickListeners: ((event: { target: Element }) => void)[] = [];
  const fakeWindow: Record<string, unknown> = {
    doNotTrack: options.windowDnt ?? null,
    addEventListener: (type: string, listener: () => void) => {
      if (type === 'load') loadListeners.push(listener);
    },
  };
  const fakeDocument = {
    currentScript: tag,
    readyState: options.readyState ?? 'complete',
    head: { appendChild: (element: HTMLScriptElement) => appended.push(element) },
    createElement: (name: string) => document.createElement(name),
    addEventListener: (type: string, listener: (event: { target: Element }) => void) => {
      if (type === 'click') clickListeners.push(listener);
    },
  };
  const fakeNavigator = { globalPrivacyControl: options.gpc ?? false, doNotTrack: options.dnt ?? null };
  const fakeStorage = {
    getItem: (key: string) => {
      if (options.storageThrows) throw new DOMException('denied', 'SecurityError');
      return stored.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (options.storageThrows) throw new DOMException('denied', 'SecurityError');
      stored.set(key, value);
    },
  };
  const fakeLocation = {
    origin: 'https://home-accounter.web.app',
    pathname: '/welcome/',
    search: options.search ?? '',
  };
  const fakeFetch = (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return options.fetchRejects ? Promise.reject(new TypeError('offline')) : Promise.resolve(new Response('{}'));
  };
  const now = options.now ?? new Date(Date.UTC(2027, 0, 5, 23, 30));
  class FakeDate extends Date {
    constructor() {
      super(now.getTime());
    }
  }

  new Function('window', 'document', 'navigator', 'sessionStorage', 'location', 'fetch', 'Date', source)(
    fakeWindow,
    fakeDocument,
    fakeNavigator,
    fakeStorage,
    fakeLocation,
    fakeFetch,
    FakeDate,
  );

  return {
    appended,
    sent,
    stored,
    get layer() {
      return ((fakeWindow['dataLayer'] as IArguments[] | undefined) ?? []).map(entry => Array.from(entry));
    },
    fireLoad: () => loadListeners.splice(0).forEach(listener => listener()),
    click: element => clickListeners.forEach(listener => listener({ target: element })),
  };
}

function cta(placement: string | null): { link: HTMLAnchorElement; inner: HTMLSpanElement } {
  const link = document.createElement('a');
  if (placement !== null) link.dataset['cta'] = placement;
  const inner = document.createElement('span');
  link.appendChild(inner);
  return { link, inner };
}

function command(world: World, name: string): unknown[][] {
  return world.layer.filter(entry => entry[0] === name);
}

describe('the introduction\'s measurement script', () => {
  describe('for a browser that sends no opt-out', () => {
    it('appends the tag once, asynchronously, for its measurement id', () => {
      const world = run();

      expect(world.appended.length).toBe(1);
      expect(world.appended[0].src).toBe('https://www.googletagmanager.com/gtag/js?id=G-TEST123');
      expect(world.appended[0].async).toBeTrue();
      expect(world.sent).toEqual([]);
    });

    it('waits for the page to finish loading before it appends the tag', () => {
      const world = run({ readyState: 'interactive' });
      expect(world.appended.length).toBe(0);

      world.fireLoad();
      expect(world.appended.length).toBe(1);
    });

    it('denies every advertising use before its first command, and turns the ad signals off', () => {
      const world = run();

      expect(world.layer[0]).toEqual([
        'consent',
        'default',
        {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'granted',
        },
      ]);
      const config = command(world, 'config')[0];
      expect(config[1]).toBe('G-TEST123');
      expect(config[2]).toEqual(
        jasmine.objectContaining({ allow_google_signals: false, allow_ad_personalization_signals: false }),
      );
    });

    it('reports the page by its origin and path', () => {
      const config = command(run(), 'config')[0][2] as Record<string, unknown>;
      expect(config['page_location']).toBe('https://home-accounter.web.app/welcome/');
    });

    it('keeps the campaign parameters on the page it reports, and nothing else of the query', () => {
      const world = run({ search: '?utm_source=news&email=a%40b.c&utm_campaign=spring&token=secret' });
      const config = command(world, 'config')[0][2] as Record<string, unknown>;
      expect(config['page_location']).toBe(
        'https://home-accounter.web.app/welcome/?utm_source=news&utm_campaign=spring',
      );
    });

    ['header', 'hero', 'closing'].forEach(placement => {
      it(`reports a press of the ${placement} link, from anywhere inside it`, () => {
        const world = run({ lang: 'ja' });
        world.click(cta(placement).inner);

        expect(command(world, 'event')).toEqual([
          ['event', 'landing_cta', { placement, lang: 'ja', transport_type: 'beacon' }],
        ]);
      });
    });

    it('reports nothing for a link with no placement, or with one it does not know', () => {
      const world = run();
      world.click(cta(null).link);
      world.click(cta('footer').link);
      world.click(document.createElement('p'));

      expect(command(world, 'event')).toEqual([]);
    });

    it('does nothing without a measurement id, or with one that is not an id', () => {
      for (const measurementId of [null, 'YOUR_MEASUREMENT_ID', 'UA-1234-5', 'G-abc"><script>']) {
        const world = run({ measurementId });
        expect(world.appended).toEqual([]);
        expect(world.layer).toEqual([]);
        expect(world.sent).toEqual([]);
      }
    });

    it('does nothing for a language the page is not written in', () => {
      const world = run({ lang: 'fr' });
      expect(world.appended).toEqual([]);
      expect(world.sent).toEqual([]);
    });
  });

  describe('for a browser that sends an opt-out', () => {
    const optOuts: { name: string; options: Options }[] = [
      { name: 'Global Privacy Control', options: { gpc: true } },
      { name: 'Do Not Track on the navigator', options: { dnt: '1' } },
      { name: 'Do Not Track on the window', options: { windowDnt: '1' } },
    ];

    optOuts.forEach(({ name, options }) => {
      it(`appends no tag and queues no command under ${name}`, () => {
        const world = run(options);
        world.fireLoad();
        world.click(cta('hero').link);

        expect(world.appended).toEqual([]);
        expect(world.layer).toEqual([]);
      });

      it(`sends one count, and to the tally alone, under ${name}`, () => {
        const world = run(options);
        expect(world.sent.map(request => request.url)).toEqual([`${TALLY}:commit`]);
      });
    });

    it('raises the page language\'s count on the UTC day\'s document, and writes nothing else', () => {
      const world = run({ gpc: true, lang: 'tc', now: new Date(Date.UTC(2027, 0, 5, 23, 30)) });
      const body = JSON.parse(world.sent[0].init.body as string);

      expect(body).toEqual({
        writes: [
          {
            update: {
              name: 'projects/home-x/databases/(default)/documents/landingTally/2027-1-5',
              fields: {},
            },
            updateMask: { fieldPaths: [] },
            updateTransforms: [{ fieldPath: 'tc', increment: { integerValue: '1' } }],
          },
        ],
      });
    });

    it('sends the count with no credentials and no referrer, and lets it outlive the page', () => {
      const init = run({ gpc: true }).sent[0].init;

      expect(init.method).toBe('POST');
      expect(init.credentials).toBe('omit');
      expect(init.referrerPolicy).toBe('no-referrer');
      expect(init.keepalive).toBeTrue();
    });

    it('counts a tab once, however often the page is loaded in it', () => {
      const stored = new Map<string, string>();
      const first = run({ gpc: true, stored });
      const second = run({ gpc: true, stored });

      expect(first.sent.length).toBe(1);
      expect(second.sent.length).toBe(0);
    });

    it('sends no count where the tab cannot remember it was counted', () => {
      expect(run({ gpc: true, storageThrows: true }).sent).toEqual([]);
    });

    it('sends no count where the page was given no tally', () => {
      expect(run({ gpc: true, tally: null }).sent).toEqual([]);
    });

    it('counts without a measurement id', () => {
      expect(run({ gpc: true, measurementId: null }).sent.length).toBe(1);
    });

    it('lets a count that fails pass unnoticed', async () => {
      const rejections: unknown[] = [];
      const onRejection = (event: PromiseRejectionEvent) => rejections.push(event.reason);
      window.addEventListener('unhandledrejection', onRejection);
      try {
        run({ gpc: true, fetchRejects: true });
        await new Promise(resolve => setTimeout(resolve, 20));
      } finally {
        window.removeEventListener('unhandledrejection', onRejection);
      }
      expect(rejections).toEqual([]);
    });
  });
});
