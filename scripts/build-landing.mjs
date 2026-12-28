#!/usr/bin/env node
/**
 * Renders the public introduction into the Hosting output, beside the app.
 *
 * One template, landing/template.html, and one copy file a language,
 * landing/copy/{en,ja,tc}.json, become three pages:
 *
 *   /welcome/           English, and the x-default
 *   /welcome/ja/        Japanese
 *   /welcome/zh-hant/   Traditional Chinese
 *
 * with landing/landing.css, landing/analytics.js and landing/img/** copied
 * under /welcome/, and landing/robots.txt and landing/sitemap.xml copied to
 * the site root. Hosting serves a file before it reaches the rewrite that
 * hands every other path to the app, so the pages need no rewrite of their
 * own.
 *
 * A slot is `[[name]]`. A plain name is a key of the copy file and its text
 * is written escaped. A name that starts with `@` is one this script works
 * out: the page's language, its own address, the links to the other
 * languages, the address of an asset with its digest, and the measurement
 * script's tag. The double square bracket is not Angular's interpolation, so
 * the comment rule's template reader reads the file as plain markup.
 *
 * It refuses, by name, a slot with no key and a key with no slot: a page
 * never ships a hole, and a copy file never keeps a line no page shows.
 *
 * The measurement id and the project id come from the environment file the
 * production build was given, src/environments/environment.prod-local.ts,
 * which is not in the repository. Without it, or with an id that does not
 * start with `G-`, the pages carry no script at all and analytics.js is not
 * copied, as the app ships without analytics on the same condition.
 *
 * It runs after `ng build` in `build` and `build:prod`. `build:ios` calls
 * `ng build` itself and never reaches it, so the iOS bundle holds no page.
 *
 * `--self-test` renders canned templates and exits non-zero if the script
 * itself is broken. `--out <dir>` and `--tally <url>` exist for the checks
 * and the emulator runs.
 */

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ORIGIN = 'https://home-accounter.web.app';
export const BASE = '/welcome/';

/** The three pages, English first: the first one is also the x-default. */
export const LANGUAGES = [
  { code: 'en', folder: '', tag: 'en', label: 'English' },
  { code: 'ja', folder: 'ja/', tag: 'ja', label: '日本語' },
  { code: 'tc', folder: 'zh-hant/', tag: 'zh-Hant', label: '繁體中文' },
];

const SLOT = /\[\[([@\w.:-]+)\]\]/g;

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function pathOf(language) {
  return `${BASE}${language.folder}`;
}

export function addressOf(language) {
  return `${ORIGIN}${pathOf(language)}`;
}

/** The `<link rel="alternate">` lines: every page names every page, itself included. */
export function alternateLinks() {
  const lines = LANGUAGES.map(
    language => `<link rel="alternate" hreflang="${language.tag}" href="${addressOf(language)}">`,
  );
  lines.push(`<link rel="alternate" hreflang="x-default" href="${addressOf(LANGUAGES[0])}">`);
  return lines.join('\n  ');
}

/** The links between the three pages, the current one marked and not a link to itself. */
export function languageLinks(current) {
  return LANGUAGES.map(language =>
    language.code === current.code
      ? `<li><span lang="${language.tag}" aria-current="page">${language.label}</span></li>`
      : `<li><a href="${pathOf(language)}" lang="${language.tag}" hreflang="${language.tag}">${language.label}</a></li>`,
  ).join('');
}

/**
 * The ids the page's script needs, read out of an environment file's text.
 * Anything but a `G-` id is no id, the rule the app's own start-up follows.
 */
export function readEnvironment(text) {
  const measurement = /measurementId:\s*['"](G-[A-Z0-9]+)['"]/.exec(text ?? '');
  const project = /projectId:\s*['"]([a-z0-9-]+)['"]/.exec(text ?? '');
  return {
    measurementId: measurement ? measurement[1] : null,
    projectId: project ? project[1] : null,
  };
}

export function tallyAddress(projectId) {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
}

function digestOf(content) {
  return createHash('sha256').update(content).digest('hex').slice(0, 10);
}

/**
 * One page. `assets` maps a file name under /welcome/ to its digest, and
 * `config` holds `measurementId` and `tally`, either of them null.
 */
export function render(template, copy, language, assets, config) {
  const used = new Set();
  const computed = name => {
    if (name === '@lang') return language.tag;
    if (name === '@canonical') return addressOf(language);
    if (name === '@path') return pathOf(language);
    if (name === '@alternates') return alternateLinks();
    if (name === '@languages') return languageLinks(language);
    if (name === '@img') return `${BASE}img/${language.code}`;
    if (name === '@social') return `${ORIGIN}${BASE}img/${language.code}/social.png`;
    if (name === '@jsonld') {
      return JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'HomeAccount',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web, iOS',
        inLanguage: language.tag,
        url: addressOf(language),
        description: copy['meta.description'] ?? '',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      }).replaceAll('<', '\\u003c');
    }
    if (name === '@analytics') {
      if (!config.measurementId) return '';
      const tally = config.tally ? ` data-tally="${escapeHtml(config.tally)}"` : '';
      return `<script defer src="${BASE}analytics.js?v=${assets['analytics.js']}" data-measurement-id="${config.measurementId}"${tally} data-lang="${language.code}"></script>`;
    }
    if (name.startsWith('@asset:')) {
      const file = name.slice('@asset:'.length);
      if (!(file in assets)) throw new Error(`the template asks for an asset nobody copied: ${file}`);
      return `${BASE}${file}?v=${assets[file]}`;
    }
    throw new Error(`the template has a slot this script does not know: [[${name}]]`);
  };

  const page = template.replace(SLOT, (_, name) => {
    if (name.startsWith('@')) return computed(name);
    if (!(name in copy)) {
      throw new Error(`the ${language.code} copy has no text for the slot [[${name}]]`);
    }
    used.add(name);
    return escapeHtml(copy[name]);
  });

  const idle = Object.keys(copy).filter(key => !used.has(key) && key !== 'meta.description');
  if (idle.length > 0) {
    throw new Error(`the ${language.code} copy has text no slot shows: ${idle.join(', ')}`);
  }
  return page;
}

function argument(name) {
  const at = process.argv.indexOf(name);
  return at === -1 ? null : process.argv[at + 1];
}

function build() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const source = join(root, 'landing');
  const site = argument('--out') ?? join(root, 'dist/home-account/browser');
  const out = join(site, 'welcome');
  if (!existsSync(site)) {
    throw new Error(`${site} does not exist: the pages are written into a finished build`);
  }

  const environmentFile = join(root, 'src/environments/environment.prod-local.ts');
  const environment = readEnvironment(existsSync(environmentFile) ? readFileSync(environmentFile, 'utf8') : '');
  const tally = argument('--tally') ?? (environment.projectId ? tallyAddress(environment.projectId) : null);
  const config = { measurementId: environment.measurementId, tally };

  const assets = {};
  mkdirSync(out, { recursive: true });
  const served = config.measurementId ? ['landing.css', 'analytics.js'] : ['landing.css'];
  for (const file of served) {
    const content = readFileSync(join(source, file));
    assets[file] = digestOf(content);
    writeFileSync(join(out, file), content);
  }
  if (existsSync(join(source, 'img'))) {
    cpSync(join(source, 'img'), join(out, 'img'), { recursive: true });
  }
  for (const file of ['robots.txt', 'sitemap.xml']) {
    writeFileSync(join(site, file), readFileSync(join(source, file)));
  }

  const template = readFileSync(join(source, 'template.html'), 'utf8');
  for (const language of LANGUAGES) {
    const copy = JSON.parse(readFileSync(join(source, 'copy', `${language.code}.json`), 'utf8'));
    const folder = join(out, language.folder);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'index.html'), render(template, copy, language, assets, config));
  }
  const measured = config.measurementId ? 'measured' : 'with no measurement script';
  console.log(`build-landing: ${LANGUAGES.length} pages written under ${out}, ${measured}`);
}

function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }
  function refusal(run) {
    try {
      run();
      return null;
    } catch (error) {
      return error.message;
    }
  }
  const [en, ja, tc] = LANGUAGES;
  const assets = { 'landing.css': 'abc', 'analytics.js': 'def' };
  const off = { measurementId: null, tally: null };
  const on = { measurementId: 'G-ABC123', tally: 'https://example.test/documents' };

  check('a slot takes its text', render('<p>[[a]]</p>', { a: 'one' }, en, assets, off), '<p>one</p>');
  check(
    'text is written escaped',
    render('<p title="[[a]]">[[a]]</p>', { a: `<b> & "q" 'r'` }, en, assets, off),
    '<p title="&lt;b&gt; &amp; &quot;q&quot; &#39;r&#39;">&lt;b&gt; &amp; &quot;q&quot; &#39;r&#39;</p>',
  );
  check(
    'a slot with no key is refused by name',
    refusal(() => render('[[a]] [[missing.key]]', { a: 'x' }, ja, assets, off)),
    'the ja copy has no text for the slot [[missing.key]]',
  );
  check(
    'a key with no slot is refused by name',
    refusal(() => render('[[a]]', { a: 'x', spare: 'y', other: 'z' }, tc, assets, off)),
    'the tc copy has text no slot shows: spare, other',
  );
  check(
    'the description may be shown only in the structured data',
    render('[[a]]', { a: 'x', 'meta.description': 'd' }, en, assets, off),
    'x',
  );
  check(
    'an unknown computed slot is refused',
    refusal(() => render('[[@nothing]]', {}, en, assets, off)),
    'the template has a slot this script does not know: [[@nothing]]',
  );
  check(
    'an asset nobody copied is refused',
    refusal(() => render('[[@asset:x.css]]', {}, en, assets, off)),
    'the template asks for an asset nobody copied: x.css',
  );

  check('the page language is the tag, not the file code', render('[[@lang]]', {}, tc, assets, off), 'zh-Hant');
  check('English sits at the base', render('[[@canonical]]', {}, en, assets, off), `${ORIGIN}/welcome/`);
  check('a link to the page itself stays on the host that served it', render('[[@path]]', {}, ja, assets, off), '/welcome/ja/');
  check('Japanese has its folder', render('[[@canonical]]', {}, ja, assets, off), `${ORIGIN}/welcome/ja/`);
  check('Chinese has its folder', render('[[@canonical]]', {}, tc, assets, off), `${ORIGIN}/welcome/zh-hant/`);

  const alternates = alternateLinks();
  check('every page carries the same alternates', render('[[@alternates]]', {}, ja, assets, off), alternates);
  check(
    'the alternates name each language once and the default once',
    ['hreflang="en"', 'hreflang="ja"', 'hreflang="zh-Hant"', 'hreflang="x-default"'].map(
      mark => alternates.split(mark).length - 1,
    ),
    [1, 1, 1, 1],
  );
  check(
    'the default is the English page',
    alternates.includes(`hreflang="x-default" href="${ORIGIN}/welcome/"`),
    true,
  );

  const links = languageLinks(ja);
  check('the current language is marked and is not a link', links.includes('<span lang="ja" aria-current="page">日本語</span>'), true);
  check('the other two are links', links.split('<a ').length - 1, 2);
  check('a link names its language', links.includes('<a href="/welcome/zh-hant/" lang="zh-Hant" hreflang="zh-Hant">繁體中文</a>'), true);

  check('an image is taken from the language folder', render('[[@img]]/a.webp', {}, tc, assets, off), '/welcome/img/tc/a.webp');
  check('the social image is a whole address', render('[[@social]]', {}, ja, assets, off), `${ORIGIN}/welcome/img/ja/social.png`);
  check('an asset carries its digest', render('[[@asset:landing.css]]', {}, en, assets, off), '/welcome/landing.css?v=abc');

  check('no measurement id, no script', render('a[[@analytics]]b', {}, en, assets, off), 'ab');
  check(
    'a measurement id writes one deferred script with the page language',
    render('[[@analytics]]', {}, ja, assets, on),
    '<script defer src="/welcome/analytics.js?v=def" data-measurement-id="G-ABC123" data-tally="https://example.test/documents" data-lang="ja"></script>',
  );
  check(
    'a measurement id with no project leaves the tally out',
    render('[[@analytics]]', {}, en, assets, { measurementId: 'G-ABC123', tally: null }),
    '<script defer src="/welcome/analytics.js?v=def" data-measurement-id="G-ABC123" data-lang="en"></script>',
  );

  const structured = JSON.parse(render('[[@jsonld]]', { 'meta.description': 'reads <receipts>' }, ja, assets, off).replaceAll('\\u003c', '<'));
  check('the structured data names the page', [structured.url, structured.inLanguage], [`${ORIGIN}/welcome/ja/`, 'ja']);
  check('the structured data carries the description', structured.description, 'reads <receipts>');
  check(
    'the structured data cannot close its script element',
    render('[[@jsonld]]', { 'meta.description': '</script>' }, en, assets, off).includes('</script>'),
    false,
  );

  check(
    'an environment file gives both ids',
    readEnvironment(`firebase: { projectId: 'home-x', measurementId: 'G-AB12CD' }`),
    { measurementId: 'G-AB12CD', projectId: 'home-x' },
  );
  check(
    'a placeholder is no measurement id',
    readEnvironment(`projectId: 'your-project', measurementId: 'YOUR_MEASUREMENT_ID'`),
    { measurementId: null, projectId: 'your-project' },
  );
  check('no file is no ids', readEnvironment(''), { measurementId: null, projectId: null });
  check(
    'the tally is the project\'s own documents address',
    tallyAddress('home-x'),
    'https://firestore.googleapis.com/v1/projects/home-x/databases/(default)/documents',
  );

  const failed = cases.filter(c => !c.ok);
  for (const c of cases) {
    console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}`);
    if (!c.ok) {
      console.error(`       expected ${JSON.stringify(c.expected)}`);
      console.error(`       actual   ${JSON.stringify(c.actual)}`);
    }
  }
  if (failed.length > 0) {
    console.error(`\n${failed.length} self-test failure(s) — the script itself is broken.`);
    process.exit(1);
  }
  console.log(`build-landing self-test: ${cases.length} passed`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) {
    selfTest();
  } else {
    build();
  }
}
