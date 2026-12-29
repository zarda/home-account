/**
 * Asks a running Hosting emulator for the introduction, the way a visitor's
 * browser and a crawler do, and holds the answers to what firebase.json and
 * the build are meant to serve:
 *
 * - /welcome/, /welcome/ja/ and /welcome/zh-hant/ answer 200 with their own
 *   page, in their own language, as HTML that needs no script to be read;
 * - /welcome, without the slash, ends at the English page;
 * - /robots.txt and /sitemap.xml answer with their own text, not the app;
 * - /dashboard and /login still answer the app's shell, so the rewrite that
 *   serves every route of the app is untouched;
 * - /welcome/xx/, a language the page is not written in, is not a page of
 *   the introduction.
 *
 * It is run by `npm run landing:served` under `firebase emulators:exec
 * --only hosting`, after a build. `--self-test` runs the reading over canned
 * answers and exits non-zero if the script itself is broken.
 */
import { fileURLToPath } from 'node:url';
import { BASE, LANGUAGES, ORIGIN } from './build-landing.mjs';

const SERVED_AT = 'http://127.0.0.1:5050';
const SHELL = '<app-root';
const PAGE = 'data-cta="hero"';

/** What is wrong with what `ask(path)` answers; `ask` resolves `{ status, type, body }`. */
export async function servedFindings(ask) {
  const found = [];
  const pages = {};
  for (const language of LANGUAGES) {
    const path = `${BASE}${language.folder}`;
    const answer = await ask(path);
    pages[language.code] = answer.body;
    if (answer.status !== 200) found.push(`${path} answered ${answer.status}`);
    if (!answer.type.includes('text/html')) found.push(`${path} is served as ${answer.type}`);
    if (!answer.body.includes(PAGE) || answer.body.includes(SHELL)) found.push(`${path} is not the introduction`);
    if (!answer.body.includes(`<html lang="${language.tag}"`)) found.push(`${path} is not in ${language.tag}`);
    if (!/<h1>[^<]+<\/h1>/.test(answer.body)) found.push(`${path} has no heading in its HTML`);
  }

  const bare = await ask(BASE.slice(0, -1));
  if (bare.status !== 200 || bare.body !== pages.en) found.push(`${BASE.slice(0, -1)} does not end at the English page`);

  const robots = await ask('/robots.txt');
  if (robots.status !== 200 || !/^User-agent:/m.test(robots.body) || !robots.body.includes(`${ORIGIN}/sitemap.xml`)) {
    found.push('/robots.txt is not the robots file');
  }
  const sitemap = await ask('/sitemap.xml');
  if (sitemap.status !== 200 || !sitemap.body.includes('<urlset')) found.push('/sitemap.xml is not the sitemap');
  for (const language of LANGUAGES) {
    if (!sitemap.body.includes(`<loc>${ORIGIN}${BASE}${language.folder}</loc>`)) {
      found.push(`/sitemap.xml does not list the ${language.code} page`);
    }
  }

  for (const path of ['/dashboard', '/login']) {
    const answer = await ask(path);
    if (answer.status !== 200 || !answer.body.includes(SHELL)) found.push(`${path} no longer answers the app`);
  }
  const unknown = await ask(`${BASE}xx/`);
  if (unknown.body.includes(PAGE)) found.push(`${BASE}xx/ is served as a page of the introduction`);
  return found;
}

async function askServer(path) {
  const response = await fetch(`${SERVED_AT}${path}`);
  return { status: response.status, type: response.headers.get('content-type') ?? '', body: await response.text() };
}

async function check() {
  const found = await servedFindings(askServer);
  if (found.length > 0) {
    for (const finding of found) console.error(`  ${finding}`);
    console.error(`\nlanding:served: ${found.length} finding(s).`);
    process.exit(1);
  }
  console.log('landing:served: the three pages, the robots file and the sitemap are served, and the app still answers its routes.');
}

async function selfTest() {
  const cases = [];
  const check = (name, actual, expected) =>
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  const page = tag => `<html lang="${tag}"><h1>a</h1><a data-cta="hero"></a></html>`;
  const shell = '<html lang="en"><app-root></app-root></html>';
  const sound = {
    '/welcome/': page('en'),
    '/welcome': page('en'),
    '/welcome/ja/': page('ja'),
    '/welcome/zh-hant/': page('zh-Hant'),
    '/robots.txt': `User-agent: *\nSitemap: ${ORIGIN}/sitemap.xml\n`,
    '/sitemap.xml': `<urlset>${LANGUAGES.map(l => `<loc>${ORIGIN}${BASE}${l.folder}</loc>`).join('')}</urlset>`,
  };
  const server = changes => async path => {
    const answers = { ...sound, ...changes };
    const body = answers[path] ?? shell;
    return typeof body === 'object' ? body : { status: 200, type: 'text/html; charset=utf-8', body };
  };

  check('a sound site has no finding', await servedFindings(server({})), []);
  check('a page the rewrite swallowed', await servedFindings(server({ '/welcome/ja/': shell })), [
    '/welcome/ja/ is not the introduction',
    '/welcome/ja/ is not in ja',
    '/welcome/ja/ has no heading in its HTML',
  ]);
  check('a page in the wrong language', await servedFindings(server({ '/welcome/ja/': page('en') })), ['/welcome/ja/ is not in ja']);
  check(
    'a page that is not found',
    await servedFindings(server({ '/welcome/zh-hant/': { status: 404, type: 'text/html', body: page('zh-Hant') } })),
    ['/welcome/zh-hant/ answered 404'],
  );
  check('the address without its slash goes elsewhere', await servedFindings(server({ '/welcome': shell })), [
    '/welcome does not end at the English page',
  ]);
  check('the app answers for the robots file', await servedFindings(server({ '/robots.txt': shell })), [
    '/robots.txt is not the robots file',
  ]);
  check('a sitemap with a page missing', await servedFindings(server({ '/sitemap.xml': `<urlset><loc>${ORIGIN}/welcome/</loc></urlset>` })), [
    '/sitemap.xml does not list the ja page',
    '/sitemap.xml does not list the tc page',
  ]);
  check('an app route that answers the introduction', await servedFindings(server({ '/dashboard': page('en') })), [
    '/dashboard no longer answers the app',
  ]);
  check('an unknown language served as a page', await servedFindings(server({ '/welcome/xx/': page('en') })), [
    '/welcome/xx/ is served as a page of the introduction',
  ]);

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
  console.log(`check-landing-served self-test: ${cases.length} passed`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await (process.argv.includes('--self-test') ? selfTest() : check());
}
