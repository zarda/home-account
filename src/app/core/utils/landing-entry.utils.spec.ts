import { Arrival, landingEntry } from './landing-entry.utils';

describe('landingEntry', () => {
  function arrival(over: Partial<Arrival> = {}): Arrival {
    return {
      hosted: true,
      pathname: '/',
      search: '',
      languages: ['en-US'],
      standalone: false,
      native: false,
      storedKeys: () => [],
      ...over,
    };
  }

  it('sends a signed-out arrival at the bare address to the English page', () => {
    expect(landingEntry(arrival())).toBe('/welcome/');
  });

  it('sends a Japanese browser to the Japanese page', () => {
    expect(landingEntry(arrival({ languages: ['ja-JP', 'en'] }))).toBe('/welcome/ja/');
  });

  ['zh-TW', 'zh-HK', 'zh-Hant', 'zh-Hant-TW', 'zh'].forEach(tag => {
    it(`sends a ${tag} browser to the Traditional Chinese page`, () => {
      expect(landingEntry(arrival({ languages: [tag] }))).toBe('/welcome/zh-hant/');
    });
  });

  it('takes the first language the app speaks, in the browser\'s own order', () => {
    expect(landingEntry(arrival({ languages: ['fr-FR', 'ja', 'en'] }))).toBe('/welcome/ja/');
  });

  it('falls back to English for a browser that names no language the app speaks', () => {
    expect(landingEntry(arrival({ languages: ['fr-FR', 'de'] }))).toBe('/welcome/');
    expect(landingEntry(arrival({ languages: [] }))).toBe('/welcome/');
  });

  it('leaves a browser that holds a sign-in alone', () => {
    const storedKeys = () => ['theme', 'firebase:authUser:AIzaSyExample:[DEFAULT]'];
    expect(landingEntry(arrival({ storedKeys }))).toBeNull();
  });

  it('does not take another firebase record for a sign-in', () => {
    const storedKeys = () => ['firebase:host:example.firebaseio.com', 'firebase:authEvent:x'];
    expect(landingEntry(arrival({ storedKeys }))).toBe('/welcome/');
  });

  it('leaves the installed app alone', () => {
    expect(landingEntry(arrival({ standalone: true }))).toBeNull();
  });

  it('leaves the native app alone', () => {
    expect(landingEntry(arrival({ native: true }))).toBeNull();
  });

  it('leaves a build that serves no page alone', () => {
    expect(landingEntry(arrival({ hosted: false }))).toBeNull();
  });

  ['/login', '/dashboard', '/transactions', '/household/abc', '/welcome/', '/index.html', '//'].forEach(pathname => {
    it(`leaves an arrival at ${pathname} alone`, () => {
      expect(landingEntry(arrival({ pathname }))).toBeNull();
    });
  });

  it('leaves a browser whose storage cannot be read alone', () => {
    const storedKeys = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    expect(landingEntry(arrival({ storedKeys }))).toBeNull();
  });

  it('carries the campaign parameters and nothing else', () => {
    const search = '?utm_source=newsletter&name=Alex&utm_medium=email&q=rent&utm_campaign=spring%20sale';
    expect(landingEntry(arrival({ search }))).toBe(
      '/welcome/?utm_source=newsletter&utm_medium=email&utm_campaign=spring+sale',
    );
  });

  it('carries no query when none of it is a campaign parameter', () => {
    expect(landingEntry(arrival({ search: '?next=%2Ftransactions&email=a%40b.c' }))).toBe('/welcome/');
  });

  it('drops a campaign parameter longer than a campaign name', () => {
    const search = `?utm_source=${'x'.repeat(101)}&utm_medium=email`;
    expect(landingEntry(arrival({ search }))).toBe('/welcome/?utm_medium=email');
  });
});
