import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALES } from './seed-landing.mjs';

/**
 * Photographs the app for the public landing page, in each language the page
 * is written in, from the three fictional households `seed-landing.mjs` put
 * into the Firebase emulators.
 *
 * Usage: node capture-landing.mjs <sessions.json> [--full <directory>]
 *
 * It serves the built `emulators` configuration (`npx ng build --configuration
 * emulators`) itself, on 127.0.0.1 at LANDING_PORT (4410 unless set), so no
 * dev server reloads the page between two shots. Each picture is taken on a
 * 390 by 844 phone at twice the density (the dashboard on a taller screen of
 * the same width: DASHBOARD_VIEWPORT), in light, cut to its subject, and
 * written to `landing/img/<language>/` as `<name>-780.webp` and
 * `<name>-390.webp`; `social.png` is drawn beside them from the dashboard's
 * picture. With `--full`, the whole screen behind each cut is kept in the
 * directory named, for checking a cut against what it was taken from.
 *
 * A name's cut has one size in every language: the page's one template
 * carries one width and height per name.
 */

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIST = path.join(ROOT, 'dist/home-account-emulators/browser');
const FONTS = path.join(ROOT, 'src/assets/fonts');
const OUT = path.join(ROOT, 'landing/img');
const PORT = Number(process.env.LANDING_PORT ?? 4410);
const APP = `http://127.0.0.1:${PORT}`;
const CWEBP = process.env.CWEBP_PATH ?? '/opt/homebrew/bin/cwebp';
const VIEWPORT = { width: 390, height: 844 };

/** The height of each cut, in CSS pixels of the 390-wide phone. */
const HEIGHTS = { dashboard: 1114, receipt: 382, search: 399, budgets: 308, household: 592 };

/**
 * The three totals and the whole of the spending card stand 1114 pixels
 * tall, more than the phone shows at once, so the dashboard alone is taken
 * on a screen of the same width and this height.
 */
const DASHBOARD_VIEWPORT = { width: 390, height: 1280 };

/** The bottom navigation lies over the last pixels of the screen; no cut reaches into it. */
const BOTTOM_BAR = 72;

/** The headline of each language's link preview, a line to an entry: Japanese and Chinese are broken between phrases, never inside a word. */
const HEADLINES = {
  en: ['A household account book that reads your receipts.'],
  ja: ['レシートを読み取る', '家計簿です。'],
  tc: ['會讀收據的', '家庭記帳本。'],
};

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.map': 'application/json', '.webp': 'image/webp',
};

/** The built app, with `index.html` for every path that names no file, as the hosting rewrite answers. */
function serveBuild() {
  const server = http.createServer((req, res) => {
    const asked = decodeURIComponent(new URL(req.url, APP).pathname);
    let file = path.join(DIST, asked);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(DIST, 'index.html');
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

async function settle(page, ms = 1200) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

async function open(page, route, landmark) {
  await page.goto(`${APP}${route}`, { waitUntil: 'load' });
  await page.waitForSelector(landmark, { state: 'visible', timeout: 20000 });
  await settle(page);
}

/**
 * Brings the first match of `from` to `offset` pixels under the top of the
 * screen and returns the cut that starts `lead` pixels above it, of the
 * name's height. The app scrolls inside its shell, so the element is asked
 * to scroll itself there. The subject runs to the bottom of the last match
 * of `to`; its own height is printed, for setting HEIGHTS, and a cut that
 * would end short of it is refused. With `hug`, the cut is also narrowed to
 * the subject and the same lead on either side, for a card that stands
 * inside a panel whose edges would otherwise frame it.
 */
async function cutFrom(page, name, from, to = from, { offset = 16, lead = 10, hug = false } = {}) {
  const first = page.locator(from).first();
  await first.evaluate((el, top) => {
    el.style.scrollMarginTop = `${top}px`;
    el.scrollIntoView({ block: 'start', behavior: 'instant' });
    el.style.scrollMarginTop = '';
  }, offset);
  await settle(page, 700);
  const start = await first.boundingBox();
  const end = await page.locator(to).last().boundingBox();
  const y = Math.max(0, Math.round(start.y - lead));
  const needed = Math.ceil(end.y + end.height + lead) - y;
  const height = HEIGHTS[name];
  console.log(`  ${name}: subject ${needed}px, cut ${height}px, from y=${y}`);
  if (needed > height) throw new Error(`${name}: the subject is ${needed}px tall and the cut ${height}px`);
  const floor = page.viewportSize().height - BOTTOM_BAR;
  if (y + height > floor) throw new Error(`${name}: the cut runs ${y + height - floor}px into the bottom bar`);
  if (!hug) return { x: 0, y, width: VIEWPORT.width, height };
  const x = Math.max(0, Math.round(start.x - lead));
  return { x, y, width: Math.min(VIEWPORT.width - x, Math.round(start.width + 2 * lead)), height };
}

function writeWebp(png, base, width) {
  execFileSync(CWEBP, ['-quiet', '-q', '82', png, '-o', `${base}-780.webp`]);
  execFileSync(CWEBP, ['-quiet', '-q', '82', '-resize', String(width), '0', png, '-o', `${base}-390.webp`]);
}

/**
 * One fictional purchase in the shape a receipt's reader hands the wizard
 * (ImportResult, src/app/models/import-history.model.ts), dated today so the
 * review asks nothing about its date, with the amount graded under
 * VERIFY_FIELD_THRESHOLD so the card marks it for a second look.
 */
function handOff(receipt, currency) {
  const row = {
    id: 'landing-receipt-1', description: receipt.shop, amount: receipt.amount, currency,
    date: new Date(), type: 'expense', suggestedCategoryId: receipt.cat, categoryConfidence: 0.93,
    fieldConfidence: { amount: 0.58, date: 0.96 }, isDuplicate: false, selected: true,
  };
  return {
    importResult: {
      source: 'image', fileType: 'receipt_image', fileName: 'receipt.jpg', fileSize: 412760,
      transactions: [row], confidence: 0.9, warnings: [], duplicates: [],
    },
    fromCamera: true,
    door: 'camera',
  };
}

const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;

/** The link-preview picture: the name and the headline on the left, the dashboard on the right. */
function socialPage(code, dashboardPng) {
  const face = (weight) =>
    `@font-face { font-family: 'PT Sans'; font-weight: ${weight}; src: url(${dataUrl(path.join(FONTS, `pt-sans-latin-${weight}-normal.woff2`), 'font/woff2')}) format('woff2'); }`;
  return `<!doctype html><html lang="${code}"><head><meta charset="utf-8"><style>
${face(400)}
${face(700)}
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #fff; color: #1a1b1f; overflow: hidden;
  font-family: 'PT Sans', 'Hiragino Sans', 'PingFang TC', sans-serif; }
.text { position: absolute; left: 80px; top: 0; width: 560px; height: 630px;
  display: flex; flex-direction: column; justify-content: center; }
.name { font-size: 34px; font-weight: 700; color: #3F51B5; }
.rule { width: 56px; height: 4px; background: #3F51B5; margin: 22px 0 30px; }
.headline { font-size: 60px; line-height: 1.16; font-weight: 700; letter-spacing: -0.01em; }
:lang(ja) .headline, :lang(tc) .headline { font-size: 56px; line-height: 1.3; letter-spacing: 0; }
.shot { position: absolute; left: 730px; top: 56px; width: 390px; border: 1px solid #d9dbe3; border-radius: 14px; }
</style></head><body>
<div class="text"><p class="name">HomeAccount</p><div class="rule"></div><p class="headline">${HEADLINES[code].join('<br>')}</p></div>
<img class="shot" src="${dataUrl(dashboardPng, 'image/png')}" alt="">
</body></html>`;
}

async function captureLocale(browser, code, session, work, fullDir) {
  const locale = LOCALES[code];
  const out = path.join(OUT, code);
  fs.mkdirSync(out, { recursive: true });

  const context = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: 'light', locale: locale.browserLocale, serviceWorkers: 'block',
  });
  await context.addInitScript((record) => {
    try { localStorage.setItem(record.fbase_key, JSON.stringify(record.value)); } catch { }
    const request = indexedDB.open('firebaseLocalStorageDb', 1);
    request.onupgradeneeded = () => {
      try { request.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' }); } catch { }
    };
    request.onsuccess = () => {
      try {
        request.result.transaction('firebaseLocalStorage', 'readwrite').objectStore('firebaseLocalStorage').put(record);
      } catch { }
    };
  }, session);
  const page = await context.newPage();

  const shoot = async (name, clip) => {
    const png = path.join(work, `${code}-${name}.png`);
    await page.screenshot({ path: png, clip });
    if (fullDir) await page.screenshot({ path: path.join(fullDir, `${code}-${name}-full.png`) });
    writeWebp(png, path.join(out, name), clip.width);
    console.log(`${code} ${name}: ${clip.width * 2}x${clip.height * 2}`);
    return png;
  };

  await page.setViewportSize(DASHBOARD_VIEWPORT);
  await open(page, '/dashboard', 'app-financial-summary');
  await page.waitForSelector('app-spending-chart canvas', { state: 'visible', timeout: 20000 });
  await settle(page, 1500);
  const dashboardPng = await shoot('dashboard', await cutFrom(page, 'dashboard', 'app-financial-summary', 'app-spending-chart'));

  await page.setViewportSize(VIEWPORT);
  await open(page, '/budgets', 'app-budget-progress-card');
  await shoot('budgets', await cutFrom(page, 'budgets', 'app-budget-progress-card'));

  await open(page, '/household', 'app-household-overview .overview-rows');
  await shoot('household', await cutFrom(page, 'household', '.overview-card:has(#household-rows-title)'));

  await open(page, '/search-history', '.history-open');
  await page.locator('.history-open').first().click();
  await page.waitForSelector('app-nl-answer-card .answer-value', { state: 'visible', timeout: 20000 });
  await shoot('search', await cutFrom(page, 'search', '.history-row', '.history-refresh'));

  await open(page, '/import/file', 'app-import-wizard');
  await page.evaluate(({ build, receipt, currency }) => {
    const state = new Function(`return (${build})`)()(receipt, currency);
    history.replaceState({ ...(history.state ?? {}), ...state }, '');
  }, { build: handOff.toString(), receipt: locale.receipt, currency: locale.base });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('app-transaction-preview-table', { state: 'visible', timeout: 20000 });
  await settle(page, 1500);
  await shoot('receipt', await cutFrom(page, 'receipt', '.transaction-card', '.transaction-card', { hug: true }));
  await context.close();

  const social = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const card = await social.newPage();
  await card.setContent(socialPage(code, dashboardPng), { waitUntil: 'load' });
  await card.evaluate(() => document.fonts.ready);
  await card.screenshot({ path: path.join(out, 'social.png') });
  await social.close();
  console.log(`${code} social: 1200x630`);
}

async function main() {
  const args = process.argv.slice(2);
  const fullAt = args.indexOf('--full');
  const fullDir = fullAt >= 0 ? path.resolve(args.splice(fullAt, 2)[1]) : null;
  const sessionsPath = args[0];
  if (!sessionsPath) throw new Error('usage: node capture-landing.mjs <sessions.json> [--full <directory>]');
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error(`no build at ${DIST}: run "npx ng build --configuration emulators" first`);
  }
  const sessions = JSON.parse(fs.readFileSync(sessionsPath, 'utf8'));
  if (fullDir) fs.mkdirSync(fullDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'landing-shots-'));

  const server = await serveBuild();
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    for (const code of Object.keys(LOCALES)) {
      if (!sessions[code]) throw new Error(`no session for ${code} in ${sessionsPath}: run seed-landing.mjs first`);
      await captureLocale(browser, code, sessions[code], work, fullDir);
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(work, { recursive: true, force: true });
  }
  console.log(`done: ${OUT}`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
