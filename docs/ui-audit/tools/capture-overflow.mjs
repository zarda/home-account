import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { HOSTILE } from './hostile-rows.mjs';

const LABEL = process.argv[2] ?? 'shot';
/**
 * localhost, not 127.0.0.1: `ng serve` binds to ::1 only on some setups, and
 * localhost resolves to whichever family is actually listening.
 */
const APP = 'http://localhost:4200';
const AUTH = 'http://127.0.0.1:9099';
const FSTORE = 'http://127.0.0.1:8080/v1/projects/demo-home-account/databases/(default)/documents';
const OUT = new URL('./shots/', import.meta.url).pathname;
const NM = new URL('./node_modules/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const idpRes = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-api-key`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: 'demo-alex', email: 'alex.chen@example.com', email_verified: true, name: 'Alex Chen' }))}&providerId=google.com`,
    requestUri: 'http://127.0.0.1',
    returnIdpCredential: true,
    returnSecureToken: true,
  }),
});
const idp = await idpRes.json();
if (!idp.localId) { console.error('auth precreate failed', idp); process.exit(1); }
const uid = idp.localId;
execFileSync(process.execPath, [new URL('./seed.mjs', import.meta.url).pathname, uid], { stdio: 'inherit' });

const ts = (iso) => ({ timestampValue: iso });
const str = (s) => ({ stringValue: s });
const num = (n) => (Number.isInteger(n) ? { integerValue: String(n) } : { doubleValue: n });
const bool = (b) => ({ booleanValue: b });

for (const t of HOSTILE) {
  const fields = {
    userId: str(uid), type: str(t.type), amount: num(t.amount),
    currency: str(t.currency), amountInBaseCurrency: num(t.base ?? t.amount),
    exchangeRate: num(t.rate ?? 1), categoryId: str(t.cat), description: str(t.desc),
    date: ts(t.date), createdAt: ts(t.date), updatedAt: ts(t.date), isRecurring: bool(false),
  };
  if (t.tags) fields.tags = { arrayValue: { values: t.tags.map((x) => ({ stringValue: x })) } };
  if (t.note) fields.note = str(t.note);
  if (t.location) fields.location = { mapValue: { fields: { name: str(t.location) } } };
  const res = await fetch(`${FSTORE}/users/${uid}/transactions/${t.id}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) { console.error('hostile seed failed', t.id, await res.text()); process.exit(1); }
}
console.log(`Seeded ${HOSTILE.length} hostile transactions for ${uid}`);

async function setPref(fieldPath, stringVal) {
  const inner = fieldPath.split('.')[1];
  const res = await fetch(`${FSTORE}/users/${uid}?updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { preferences: { mapValue: { fields: { [inner]: { stringValue: stringVal } } } } } }),
  });
  if (!res.ok) console.error('setPref failed', await res.text());
}

const authRecord = {
  uid,
  email: 'alex.chen@example.com',
  emailVerified: true,
  displayName: 'Alex Chen',
  isAnonymous: false,
  photoURL: null,
  providerData: [{
    providerId: 'google.com', uid: 'demo-alex', displayName: 'Alex Chen',
    email: 'alex.chen@example.com', phoneNumber: null, photoURL: null,
  }],
  stsTokenManager: {
    refreshToken: idp.refreshToken,
    accessToken: idp.idToken,
    expirationTime: Date.now() + 55 * 60 * 1000,
  },
  createdAt: String(Date.now()),
  lastLoginAt: String(Date.now()),
  apiKey: 'demo-api-key',
  appName: '[DEFAULT]',
};

const FONT_CSS_ICONS = `
@font-face { font-family: 'Material Icons'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/local/material-icons.woff2) format('woff2'); }
@font-face { font-family: 'Material Icons Outlined'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/local/material-icons-outlined.woff2) format('woff2'); }
.material-icons { font-family: 'Material Icons'; font-weight: normal; font-style: normal; font-size: 24px; line-height: 1; letter-spacing: normal; text-transform: none; display: inline-block; white-space: nowrap; word-wrap: normal; direction: ltr; -webkit-font-feature-settings: 'liga'; -webkit-font-smoothing: antialiased; }
`;
const FONT_CSS_PTSANS = `
@font-face { font-family: 'PT Sans'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/local/pt-sans-latin-400-normal.woff2) format('woff2'); }
@font-face { font-family: 'PT Sans'; font-style: normal; font-weight: 700; src: url(https://fonts.gstatic.com/local/pt-sans-latin-700-normal.woff2) format('woff2'); }
`;
const FONT_FILES = {
  'material-icons.woff2': `${NM}material-icons/iconfont/material-icons.woff2`,
  'material-icons-outlined.woff2': `${NM}material-icons/iconfont/material-icons-outlined.woff2`,
  'pt-sans-latin-400-normal.woff2': `${NM}@fontsource/pt-sans/files/pt-sans-latin-400-normal.woff2`,
  'pt-sans-latin-700-normal.woff2': `${NM}@fontsource/pt-sans/files/pt-sans-latin-700-normal.woff2`,
};

/**
 * What is watched is what probe P1 watches, and how it is measured is how P1
 * measures it: `probes/p1-overflow.js` is one expression, evaluated in the
 * page as it stands, so the sweep and the probe a walk pastes by hand cannot
 * differ. Absence is reported, never failed: `.col-actions` does not exist
 * below 768px and `.nav-label` does not exist above it, and a run that failed
 * on that would cry wolf at half its cells.
 */
const P1 = fs.readFileSync(new URL('./probes/p1-overflow.js', import.meta.url), 'utf8');

/**
 * 320 is the narrowest phone still in use and the width at which the two
 * min-width:300px dialog bodies overflow. 768 is where the desktop table
 * switches on and has the least room it will ever have. The rest bracket them.
 */
const WIDTHS = [320, 375, 390, 600, 768, 1024, 1440];
const ROUTES = [
  { route: '/transactions?showAll=true', name: 'transactions' },
  { route: '/dashboard', name: 'dashboard' },
  { route: '/budgets', name: 'budgets' },
  { route: '/reports', name: 'reports' },
  { route: '/settings', name: 'settings' },
];

const SAFE_AREA_CSS = ':root{--safe-top:44px;--safe-bottom:34px;--safe-left:44px;--safe-right:44px}';

/**
 * Evaluates P1 in the page and gives its rows as this script prints them: a
 * failed row is a finding, the summary says what was on the page, and the
 * rows given as information are left to the walk. A probe that could not read
 * the page (a dialog still opening) throws, and its cell is counted as
 * errored rather than clean.
 */
async function measure(page) {
  const rows = await page.evaluate(P1);
  const refused = rows.find((row) => row.verdict === 'error');
  if (refused) throw new Error(refused.reading);
  const summary = rows.find((row) => row.selector === '(summary)');
  const findings = rows
    .filter((row) => row.verdict === 'fail' && row !== summary)
    .map(({ selector, reading }) => ({
      kind: reading.kind,
      label: reading.label ?? (reading.text ? `${selector} "${reading.text}"` : selector),
      detail: reading.detail,
    }));
  return { findings, present: summary.reading.watched };
}

const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ['--no-sandbox'],
});

const results = [];

/** One full matrix pass: every route at every width. */
async function sweep(passName, { lang = 'en', safeArea = false } = {}) {
  await setPref('preferences.language', lang);

  const ctx = await browser.newContext({
    viewport: { width: WIDTHS[0], height: 844 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: true,
  });
  await ctx.route('**fonts.googleapis.com/icon*', (r) => r.fulfill({ contentType: 'text/css', body: FONT_CSS_ICONS }));
  await ctx.route('**fonts.googleapis.com/css2*', (r) => r.fulfill({ contentType: 'text/css', body: FONT_CSS_PTSANS }));
  await ctx.route('**fonts.gstatic.com/local/*', (r) => {
    const name = r.request().url().split('/').pop();
    const file = FONT_FILES[name];
    if (file) r.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(file) });
    else r.abort();
  });
  await ctx.addInitScript((rec) => {
    const open = indexedDB.open('firebaseLocalStorageDb', 1);
    open.onupgradeneeded = () => {
      try { open.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' }); } catch { }
    };
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction('firebaseLocalStorage', 'readwrite');
        tx.objectStore('firebaseLocalStorage').put({ fbase_key: 'firebase:authUser:demo-api-key:[DEFAULT]', value: rec });
      } catch { }
    };
  }, authRecord);

  const page = await ctx.newPage();

  for (const { route, name } of ROUTES) {
    for (const w of WIDTHS) {
      const cell = `${passName}/${name}@${w}`;
      try {
        await page.setViewportSize({ width: w, height: 844 });
        await page.goto(`${APP}${route}`, { waitUntil: 'load' });
        await page.waitForTimeout(3800);
        if (safeArea) await page.addStyleTag({ content: SAFE_AREA_CSS });
        await page.waitForTimeout(safeArea ? 600 : 200);

        const { findings, present } = await measure(page);
        console.log(
          `${findings.length ? 'FAIL' : 'PASS'}  ${cell.padEnd(34)} ` +
          `${findings.length} finding(s), watched ${present.length} kinds`
        );
        for (const f of findings.slice(0, 6)) {
          console.log(`        ${f.kind.padEnd(22)} ${f.label} — ${f.detail}`);
        }
        results.push({ cell, findings, ok: findings.length === 0 });

        if (findings.length && (w === WIDTHS[0] || w === 768)) {
          await page.screenshot({ path: `${OUT}ovf-${passName}-${name}-w${w}-${LABEL}.png`, fullPage: false });
        }
      } catch (e) {
        console.log(`ERROR ${cell.padEnd(34)} ${e.message.split('\n')[0]}`);
        results.push({ cell, error: e.message.split('\n')[0] });
      }
    }
  }

  await ctx.close();
}

await sweep('en');
await sweep('ja', { lang: 'ja' });
await sweep('safe-area', { lang: 'en', safeArea: true });
await setPref('preferences.language', 'en');

/** The cells whose sweep ran and found something; a cell that errored is counted apart. */
const failed = results.filter((r) => !r.ok && !r.error);
const errored = results.filter((r) => r.error);
const byKind = {};
for (const r of failed) for (const f of r.findings) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;

console.log(`\n[${LABEL}] SUMMARY  (widths: ${WIDTHS.join(', ')} × en, ja, safe-area)`);
console.log(`  ${results.length - failed.length - errored.length}/${results.length} cells clean`);
if (errored.length) console.log(`  ${errored.length} cell(s) errored`);
for (const [kind, n] of Object.entries(byKind).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(n).padStart(4)}  ${kind}`);
}
if (failed.length) {
  console.log('\n  Worst cells:');
  for (const r of failed.sort((a, b) => b.findings.length - a.findings.length).slice(0, 10)) {
    console.log(`    ${String(r.findings.length).padStart(3)}  ${r.cell}`);
  }
}

await browser.close();
process.exit(failed.length || errored.length ? 1 : 0);
