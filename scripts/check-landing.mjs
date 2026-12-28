/**
 * Holds the introduction at /welcome/ to what it promises.
 *
 * It renders the three pages in memory, as build-landing.mjs does, once with
 * a measurement id and once without, and reads the result:
 *
 * - the three copy files carry the same keys;
 * - each page has its own language tag, one h1 and no heading level skipped;
 * - the title is at most 60 characters and the description at most 160;
 * - every picture has alt text, and a width and height that are its file's
 *   own, and every file a page names exists;
 * - nothing in the markup is fetched from another origin;
 * - the three sign-in links are there, each named and each to /login;
 * - a page with its stylesheet, script and largest pictures is under 600 KB;
 * - the stylesheet's text colours keep 4.5:1 on their grounds, light and dark;
 * - the copy has no word from the list below, no emoji, no exclamation mark
 *   and no dash aside, and the markup names no generator;
 * - the page says nothing of cookies, consent, measurement or privacy, has no
 *   footer and no link to the repository: it is measured in the background
 *   and told so nowhere, which docs/ADR/0305 records.
 *
 * `--self-test` runs the reading over a canned page and one broken copy of
 * it per rule, and exits non-zero if the script itself is broken.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, LANGUAGES, render } from './build-landing.mjs';

export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 160;
export const WEIGHT_LIMIT = 600 * 1024;
export const PLACEMENTS = ['header', 'hero', 'closing'];

const SALES_WORDS = [
  'seamless',
  'effortless',
  'powerful',
  'smart',
  'unlock',
  'supercharge',
  'all-in-one',
  'revolutionary',
  'cutting-edge',
  'game-changing',
  'take control',
  'elevate',
  'delight',
  'シームレス',
  '革新的',
  'パワフル',
  '無縫',
  '強大',
  '革命性',
];

const UNSAID = [
  'cookie',
  'consent',
  'analytics',
  'tracking',
  'privacy',
  'github',
  'クッキー',
  'プライバシー',
  'アナリティクス',
  '隱私',
  '追蹤',
];

const CONTRAST_PAIRS = [
  ['--ink', '--page'],
  ['--ink-soft', '--page'],
  ['--link', '--page'],
  ['--ink', '--frame'],
  ['--on-indigo', '--indigo'],
];

const EMOJI = /\p{Extended_Pictographic}/u;

function attribute(tag, name) {
  const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return found ? found[1] : null;
}

function tags(page, name) {
  return page.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? [];
}

function candidates(srcset) {
  return srcset
    .split(',')
    .map(entry => entry.trim().split(/\s+/)[0])
    .filter(Boolean);
}

/** The width and height a WebP file declares, or null when it is not one this reads. */
export function webpSize(bytes) {
  if (bytes.length < 30 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8 ') {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (kind === 'VP8X') {
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  }
  return null;
}

function luminance(hex) {
  const channel = at => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(one, other) {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** The colour variables of the stylesheet's first `:root`, then with the dark block's over them. */
export function palettes(css) {
  const read = block =>
    Object.fromEntries([...block.matchAll(/(--[a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map(found => [found[1], found[2]]));
  const light = read(/:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '');
  const darkBlock = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  return { light, dark: { ...light, ...read(darkBlock) } };
}

export function copyFindings(copies) {
  const found = [];
  const [first, ...rest] = Object.keys(copies);
  const keys = Object.keys(copies[first]).sort();
  for (const code of rest) {
    const own = Object.keys(copies[code]).sort();
    const missing = keys.filter(key => !own.includes(key));
    const extra = own.filter(key => !keys.includes(key));
    if (missing.length > 0) found.push(`${code} copy lacks ${missing.join(', ')}`);
    if (extra.length > 0) found.push(`${code} copy has ${extra.join(', ')}, which ${first} lacks`);
  }
  for (const [code, copy] of Object.entries(copies)) {
    for (const [key, text] of Object.entries(copy)) {
      const lower = text.toLowerCase();
      if (text.trim() === '') found.push(`${code} ${key} is empty`);
      for (const word of SALES_WORDS) {
        if (new RegExp(/^[a-z-]+$/.test(word) ? `\\b${word}\\b` : word).test(lower)) {
          found.push(`${code} ${key} uses "${word}"`);
        }
      }
      for (const word of UNSAID) {
        if (lower.includes(word)) found.push(`${code} ${key} speaks of "${word}"`);
      }
      if (EMOJI.test(text)) found.push(`${code} ${key} has an emoji`);
      if (/[!！]/.test(text)) found.push(`${code} ${key} has an exclamation mark`);
      if (/[—–]|\s-\s|──/.test(text)) found.push(`${code} ${key} has a dash aside`);
    }
    if ([...(copy['meta.title'] ?? '')].length > TITLE_LIMIT) {
      found.push(`${code} title is over ${TITLE_LIMIT} characters`);
    }
    if ([...(copy['meta.description'] ?? '')].length > DESCRIPTION_LIMIT) {
      found.push(`${code} description is over ${DESCRIPTION_LIMIT} characters`);
    }
  }
  return found;
}

/**
 * What is wrong with one rendered page. `files` answers, for a path the page
 * names, its byte length and, for a picture, its size, or null when no such
 * file exists.
 */
export function pageFindings(page, language, files) {
  const found = [];
  const say = text => found.push(`${language.code} page: ${text}`);

  if (attribute(tags(page, 'html')[0] ?? '', 'lang') !== language.tag) say(`its language is not ${language.tag}`);
  if (page.includes('<!--')) say('it has an HTML comment');
  if (/<meta[^>]+name="generator"/i.test(page)) say('it names a generator');
  if (/<footer\b/i.test(page)) say('it has a footer');
  if (/github\.com/i.test(page)) say('it links to the repository');
  if (/(class|id)="[^"]*(banner|consent|cookie)[^"]*"/i.test(page)) say('it has a banner');

  const levels = [...page.matchAll(/<h([1-6])\b/g)].map(found => Number(found[1]));
  if (levels.filter(level => level === 1).length !== 1) say('it does not have exactly one h1');
  if (levels[0] !== 1) say('its first heading is not the h1');
  levels.forEach((level, at) => {
    if (at > 0 && level > levels[at - 1] + 1) say(`a heading jumps from h${levels[at - 1]} to h${level}`);
  });

  const fetched = [];
  for (const tag of tags(page, 'img')) {
    const src = attribute(tag, 'src');
    const alt = attribute(tag, 'alt');
    const width = Number(attribute(tag, 'width'));
    const height = Number(attribute(tag, 'height'));
    if (!alt || alt.trim() === '') say(`${src} has no alt text`);
    if (!width || !height) say(`${src} has no width and height`);
    const file = src ? files(src) : null;
    if (file?.size && (file.size.width !== width || file.size.height !== height)) {
      say(`${src} is ${file.size.width} by ${file.size.height}, and the page says ${width} by ${height}`);
    }
    fetched.push(src, ...candidates(attribute(tag, 'srcset') ?? ''));
  }
  for (const tag of tags(page, 'script')) {
    const src = attribute(tag, 'src');
    if (src) fetched.push(src);
  }
  for (const tag of tags(page, 'link')) {
    const rel = attribute(tag, 'rel');
    if (rel === 'canonical' || rel === 'alternate') continue;
    fetched.push(attribute(tag, 'href'), ...candidates(attribute(tag, 'imagesrcset') ?? ''));
  }
  let weight = Buffer.byteLength(page);
  for (const address of new Set(fetched.filter(Boolean))) {
    if (!address.startsWith('/') || address.startsWith('//')) {
      say(`${address} is fetched from another origin`);
      continue;
    }
    const path = address.split('?')[0];
    if (!path.startsWith(BASE)) continue;
    const file = files(path);
    if (!file) {
      say(`${path} does not exist`);
    } else if (!/-390\.webp$/.test(path)) {
      weight += file.bytes;
    }
  }
  if (weight > WEIGHT_LIMIT) say(`it weighs ${weight} bytes, over ${WEIGHT_LIMIT}`);

  const links = tags(page, 'a').filter(tag => attribute(tag, 'data-cta') !== null);
  const placed = links.map(tag => attribute(tag, 'data-cta')).sort();
  if (JSON.stringify(placed) !== JSON.stringify([...PLACEMENTS].sort())) {
    say(`its sign-in links are ${placed.join(', ') || 'none'}, not ${PLACEMENTS.join(', ')}`);
  }
  for (const tag of links) {
    if (attribute(tag, 'href') !== '/login') say(`the ${attribute(tag, 'data-cta')} link does not go to /login`);
  }
  return found;
}

export function colourFindings(css) {
  const found = [];
  for (const [scheme, palette] of Object.entries(palettes(css))) {
    for (const [ink, ground] of CONTRAST_PAIRS) {
      if (!palette[ink] || !palette[ground]) {
        found.push(`the ${scheme} palette has no ${palette[ink] ? ground : ink}`);
        continue;
      }
      const ratio = contrast(palette[ink], palette[ground]);
      if (ratio < 4.5) found.push(`${scheme}: ${ink} on ${ground} is ${ratio.toFixed(2)}:1, under 4.5:1`);
    }
  }
  return found;
}

function check() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const source = join(root, 'landing');
  const template = readFileSync(join(source, 'template.html'), 'utf8');
  const css = readFileSync(join(source, 'landing.css'), 'utf8');
  const copies = Object.fromEntries(
    LANGUAGES.map(language => [language.code, JSON.parse(readFileSync(join(source, 'copy', `${language.code}.json`), 'utf8'))]),
  );
  const files = path => {
    const file = join(source, path.slice(BASE.length));
    if (!existsSync(file)) return null;
    return { bytes: statSync(file).size, size: file.endsWith('.webp') ? webpSize(readFileSync(file)) : null };
  };
  const assets = { 'landing.css': 'x', 'analytics.js': 'x' };
  const found = [...copyFindings(copies), ...colourFindings(css)];
  for (const config of [
    { measurementId: 'G-CHECK', tally: 'https://firestore.googleapis.com/v1/projects/x/databases/(default)/documents' },
    { measurementId: null, tally: null },
  ]) {
    for (const language of LANGUAGES) {
      found.push(...pageFindings(render(template, copies[language.code], language, assets, config), language, files));
    }
  }
  for (const language of LANGUAGES) {
    if (!files(`${BASE}img/${language.code}/social.png`)) found.push(`${language.code} has no social image`);
  }
  const unique = [...new Set(found)];
  if (unique.length > 0) {
    for (const finding of unique) console.error(`  ${finding}`);
    console.error(`\nlanding:check: ${unique.length} finding(s).`);
    process.exit(1);
  }
  console.log(`landing:check: ${LANGUAGES.length} pages, each rendered with and without measurement, keep every rule.`);
}

function selfTest() {
  const cases = [];
  const check = (name, actual, expected) =>
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  const en = LANGUAGES[0];
  const good = [
    '<!doctype html><html lang="en"><head><link rel="canonical" href="https://a.test/welcome/">',
    '<link rel="stylesheet" href="/welcome/landing.css?v=1"></head><body>',
    '<a href="/login" data-cta="header">in</a><h1>a</h1>',
    '<img src="/welcome/img/en/a-780.webp" srcset="/welcome/img/en/a-390.webp 390w, /welcome/img/en/a-780.webp 780w" width="780" height="400" alt="a">',
    '<a href="/login" data-cta="hero">go</a><h2>b</h2><a href="/login" data-cta="closing">go</a></body></html>',
  ].join('');
  const files = path =>
    path.endsWith('missing.webp') ? null : { bytes: 1000, size: path.endsWith('.webp') ? { width: 780, height: 400 } : null };
  const page = (from, to) => pageFindings(good.replace(from, to), en, files);

  check('a sound page has no finding', pageFindings(good, en, files), []);
  check('a wrong language tag', page('lang="en"', 'lang="ja"'), ['en page: its language is not en']);
  check('a second h1', page('<h2>b</h2>', '<h1>b</h1>'), ['en page: it does not have exactly one h1']);
  check('a skipped heading level', page('<h2>b</h2>', '<h3>b</h3>'), ['en page: a heading jumps from h1 to h3']);
  check('a picture with no alt text', page(' alt="a"', ' alt=""'), ['en page: /welcome/img/en/a-780.webp has no alt text']);
  check('a picture with no size', page(' width="780" height="400"', ''), [
    'en page: /welcome/img/en/a-780.webp has no width and height',
    'en page: /welcome/img/en/a-780.webp is 780 by 400, and the page says 0 by 0',
  ]);
  check('a picture whose size is not its file\'s', page('height="400"', 'height="500"'), [
    'en page: /welcome/img/en/a-780.webp is 780 by 400, and the page says 780 by 500',
  ]);
  check('a file that does not exist', page('a-390.webp 390w', 'missing.webp 390w'), [
    'en page: /welcome/img/en/missing.webp does not exist',
  ]);
  check('a stylesheet from another origin', page('href="/welcome/landing.css?v=1"', 'href="https://fonts.test/a.css"'), [
    'en page: https://fonts.test/a.css is fetched from another origin',
  ]);
  check('a script from another origin', page('<h1>a</h1>', '<h1>a</h1><script src="//cdn.test/a.js"></script>'), [
    'en page: //cdn.test/a.js is fetched from another origin',
  ]);
  check('the canonical address is not a fetch', pageFindings(good, en, files).length, 0);
  check('a missing sign-in link', page('<a href="/login" data-cta="closing">go</a>', ''), [
    'en page: its sign-in links are header, hero, not header, hero, closing',
  ]);
  check('a sign-in link that goes elsewhere', page('href="/login" data-cta="hero"', 'href="/dashboard" data-cta="hero"'), [
    'en page: the hero link does not go to /login',
  ]);
  check('a footer', page('</body>', '<footer></footer></body>'), ['en page: it has a footer']);
  check('a link to the repository', page('</body>', '<a href="https://github.com/a/b">x</a></body>'), [
    'en page: it links to the repository',
  ]);
  check('a banner', page('<h1>a</h1>', '<div class="cookie-banner"></div><h1>a</h1>'), ['en page: it has a banner']);
  check('a generator tag', page('<head>', '<head><meta name="generator" content="x">'), ['en page: it names a generator']);
  check('an HTML comment', page('<h1>a</h1>', '<!-- a --><h1>a</h1>'), ['en page: it has an HTML comment']);
  check(
    'a page over the weight limit',
    pageFindings(good, en, () => ({ bytes: 400 * 1024, size: { width: 780, height: 400 } })),
    [`en page: it weighs ${good.length + 800 * 1024} bytes, over ${WEIGHT_LIMIT}`],
  );

  const copy = { 'meta.title': 'A book', 'meta.description': 'It reads receipts.', 'hero.title': 'A book that reads receipts.' };
  const copies = change => copyFindings({ en: { ...copy, ...change }, ja: copy });
  check('sound copy has no finding', copies({}), []);
  check('a key one language lacks', copyFindings({ en: copy, ja: { 'meta.title': 'a', 'meta.description': 'b' } }), [
    'ja copy lacks hero.title',
  ]);
  check('a key only one language has', copyFindings({ en: copy, ja: { ...copy, extra: 'a' } }), [
    'ja copy has extra, which en lacks',
  ]);
  check('a sales word', copies({ 'hero.title': 'A Seamless book' }), ['en hero.title uses "seamless"']);
  check('a sales word inside another word is let be', copies({ 'hero.title': 'A smartphone holds it' }), []);
  check('an exclamation mark', copies({ 'hero.title': 'A book!' }), ['en hero.title has an exclamation mark']);
  check('a full-width exclamation mark', copies({ 'hero.title': '家計簿！' }), ['en hero.title has an exclamation mark']);
  check('an emoji', copies({ 'hero.title': 'A book \u{1F4D2}' }), ['en hero.title has an emoji']);
  check('a dash aside', copies({ 'hero.title': 'A book \u2014 yours' }), ['en hero.title has a dash aside']);
  check('a word about measurement', copies({ 'hero.title': 'We use cookies' }), ['en hero.title speaks of "cookie"']);
  check('an empty text', copies({ 'hero.title': ' ' }), ['en hero.title is empty']);
  check('a long title', copies({ 'meta.title': 'a'.repeat(61) }), ['en title is over 60 characters']);
  check('a title of 60 wide characters fits', copies({ 'meta.title': '家'.repeat(60) }), []);
  check('a long description', copies({ 'meta.description': 'a'.repeat(161) }), ['en description is over 160 characters']);

  check('black on white', Math.round(contrast('#000000', '#ffffff')), 21);
  const css = ':root { --page: #ffffff; --ink: #1c1b1f; --ink-soft: #49454f; --link: #3546a0; --frame: #f4f4f8; --indigo: #3f51b5; --on-indigo: #ffffff; }';
  check('a sound palette has no finding', colourFindings(css), []);
  check('the dark block overrides the light one', palettes(`${css} @media (prefers-color-scheme: dark) { :root { --page: #121212; } }`).dark['--page'], '#121212');
  check(
    'a dark ground the light ink was left on',
    colourFindings(`${css} @media (prefers-color-scheme: dark) { :root { --page: #121212; --frame: #1d1d22; --ink-soft: #cac4d0; --link: #b9c2f5; } }`),
    ['dark: --ink on --page is 1.09:1, under 4.5:1', 'dark: --ink on --frame is 1.02:1, under 4.5:1'],
  );
  check('a palette with a colour missing', colourFindings(':root { --page: #ffffff; }').length, 10);

  const lossy = Buffer.alloc(30);
  lossy.write('RIFF', 0, 'ascii');
  lossy.write('WEBPVP8 ', 8, 'ascii');
  lossy.writeUInt16LE(780, 26);
  lossy.writeUInt16LE(616, 28);
  check('a lossy WebP\'s size', webpSize(lossy), { width: 780, height: 616 });
  const extended = Buffer.alloc(30);
  extended.write('RIFF', 0, 'ascii');
  extended.write('WEBPVP8X', 8, 'ascii');
  extended.writeUIntLE(779, 24, 3);
  extended.writeUIntLE(2227, 27, 3);
  check('an extended WebP\'s size', webpSize(extended), { width: 780, height: 2228 });
  check('a file that is no WebP', webpSize(Buffer.from('not a picture, only thirty bytes of it')), null);

  const failed = cases.filter(c => !c.ok);
  for (const c of cases) {
    console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}`);
    if (!c.ok) {
      console.error(`       expected ${JSON.stringify(c.expected)}`);
      console.error(`       actual   ${JSON.stringify(c.actual)}`);
    }
  }
  if (failed.length > 0) {
    console.error(`\n${failed.length} self-test failure(s): the script itself is broken.`);
    process.exit(1);
  }
  console.log(`check-landing self-test: ${cases.length} passed`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) {
    selfTest();
  } else {
    check();
  }
}
