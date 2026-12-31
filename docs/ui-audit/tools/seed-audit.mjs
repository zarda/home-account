/**
 * Seeds what the whole-app audit reads and no other seed writes, into the
 * Auth, Firestore and Storage emulators of the demo project, after
 * seed-household.mjs and from the sessions file it wrote:
 * `node seed-audit.mjs <sessions.json outside the repo> [--detected-recurring] [--maps-link] [--split] [--more-months] [--two-countries]`.
 *
 * For Alex: per-user goals, one custom category with two rows this month, a
 * budget on it that the rows exceed and a paused rule on it, a year of rows
 * a year back (Reports' year-ago figures), part of them through a bank CSV
 * import and the rest carrying receipt photos in Storage two short of the
 * free limit, with the quota document the storage triggers would write for
 * them, a failed receipt import, saved answers (a sum, pinned; a count; a
 * filter), saved searches (one pinned), feedback, sign-in events, the
 * overflow harness's four hostile rows in this month, and two household
 * invites as the invite callable writes them: one Alex sent from Chen home to
 * Kai whose mail failed, and one Sam sent from Trip fund to Alex whose mail
 * was held. For Sam and Kai, the sign-in their session began with. Then an
 * empty fourth account, Robin Park, with only its first sign-in in
 * Firestore, whose session record joins the others in the sessions file as
 * `robin`.
 *
 * With `--detected-recurring`, wherever it stands on the command line, Alex
 * also gets five payments to one merchant, thirty days apart and under no
 * rule, which Reports' Patterns tab finds as a detected monthly payment.
 * Without the flag none of them is written, and every figure a journey pins
 * on this seed stands.
 *
 * Four more flags, each alone or with any other, and each writing nothing
 * without it: `--maps-link` gives the hostile row *Airport transfer* the
 * coordinates of the place it names, so the row carries a maps link beside
 * its place on every list it heads (#690); `--split` gives Alex one
 * purchase of this month split over three categories, the rows an existing
 * split's edit form opens on; `--more-months` gives him three rows in
 * each of the five whole months before this one, which no other seed
 * reaches once seed.mjs's own July 2026 is behind (#621); and
 * `--two-countries` gives him four purchases of this month, two in the
 * United States and two in Japan, since no other seeded row names a country
 * and Reports' By Country has nothing to rank without them (#664).
 *
 * Every date is computed from the moment the script runs. Everything is
 * written past the rules, with the owner bypass, to the loopback emulator
 * hosts and the demo project, exactly as seed.mjs and seed-household.mjs
 * write; there is no other address it can reach. Every document id and
 * Storage object name is fixed, whatever the month, so a second run, in this
 * month or a later one, rewrites what the first wrote with its dates moved.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import { HOSTILE } from './hostile-rows.mjs';

const AUTH = 'http://127.0.0.1:9099';
const FSTORE = 'http://127.0.0.1:8080/v1/projects/demo-home-account/databases/(default)/documents';
const STORAGE = 'http://127.0.0.1:9199';
const BUCKET = 'demo-home-account.appspot.com';
const HDRS = { 'Authorization': 'Bearer owner', 'Content-Type': 'application/json' };
const API_KEY = 'demo-api-key';
const SESSION_KEY = `firebase:authUser:${API_KEY}:[DEFAULT]`;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** The empty fourth account: a sub, a name and an address no seeded account uses. */
const EMPTY = { key: 'robin', sub: 'demo-robin', email: 'robin.park@example.com', name: 'Robin Park' };

/**
 * FREE_TIER_RECEIPT_IMAGE_LIMIT in src/app/models/user.model.ts, which
 * FALLBACK_FREE_LIMIT in functions/src/receipt-quota.ts mirrors: Alex holds no
 * subscription, so the free limit is his.
 */
const FREE_LIMIT = 200;

/** Two short of the limit: two more photos are taken, and a third is refused. */
const RECEIPT_IMAGES = FREE_LIMIT - 2;

/** MAX_RECEIPTS_PER_TRANSACTION in src/app/core/services/storage.service.ts. */
const MAX_RECEIPTS_PER_ROW = 5;

/**
 * defaultCategories (src/app/core/utils/category-merge.utils.ts) numbers the
 * 133 built-ins from 0, and CategoryService.addCategory gives a new category
 * the highest order plus one, so an account's first custom category takes 133.
 */
const FIRST_CUSTOM_ORDER = 133;

/** INVITE_TTL_MS in functions/src/household-invite.ts. */
const INVITE_TTL_MS = 7 * DAY_MS;

/** The version the About page shows, which FeedbackService stamps on an entry. */
const APP_VERSION = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version;

/** Alex's custom category, which the exceeded budget and the paused rule both name. */
const CUSTOM = { id: 'audit-board-games', name: 'Board games & tabletop', icon: 'sports_esports', color: '#8b5cf6' };

/**
 * The payments `--detected-recurring` adds, sized against
 * DEFAULT_RECURRING_OPTIONS and CADENCE_RANGES in
 * src/app/core/utils/recurring-pattern.utils.ts: five where a detected
 * cluster needs three, one description and one amount where the detector
 * allows a similar name and 15% either way, and every gap thirty days where
 * monthly is a median gap of 26 to 35. The newest stands two days back, so
 * the oldest is 122 days old, inside the six months and more that
 * insightWindow (src/app/core/services/insights.service.ts) reads back from
 * today.
 */
const DETECTED = {
  flag: '--detected-recurring', cat: 'subscriptions', desc: 'Streaming subscription', amount: 12.99,
  count: 5, everyDays: 30, newestDaysAgo: 2,
};

/**
 * What `--maps-link` adds to one hostile row: the coordinates of the place
 * its `location` already names. mapsUrl in
 * src/app/shared/components/transaction-row/transaction-row.component.ts and
 * in the list's table gives a row its link only when the location holds both
 * a `lat` and a `lng`, and every other seed writes a name alone.
 */
const MAPPED = { flag: '--maps-link', id: 'ovf-004', lat: 37.6213, lng: -122.379 };

/**
 * The purchase `--split` writes, as TransactionService's split seam leaves
 * one (src/app/core/services/transaction.service.ts): the first row holds
 * what is left of the total after the parts, each part holds its own amount
 * and category, every row carries the purchase's description, date and
 * creation stamp, and all of them, the first too, carry the first row's id as
 * `splitGroupId`. The note stays on the first row alone, as the seam leaves
 * it.
 */
const SPLIT = {
  flag: '--split', desc: 'Hardware store run', total: 96.4, note: 'Shelf, bulbs and a book for the trip',
  first: { id: 'audit-split-0', cat: 'shopping_homeAndGarden' },
  parts: [
    { id: 'audit-split-1', cat: 'bills_electricity', amount: 18.9 },
    { id: 'audit-split-2', cat: 'education_booksAndSupplies', amount: 22.5 },
  ],
};

/**
 * The rows `--more-months` writes in each of the whole months before this
 * one, `months` of them counted back: a salary, a grocery run and a power
 * bill, on fixed days no month lacks. An amount moves a little with the
 * month, so a trend over them is not flat.
 */
const EARLIER = {
  flag: '--more-months', months: 5,
  rows: [
    { key: 'salary', type: 'income', cat: 'employment', desc: 'Salary', amount: 4200, day: 1, step: 0 },
    { key: 'groceries', cat: 'food_groceries', desc: 'Grocery run', amount: 86.4, day: 9, step: 7.5 },
    { key: 'power', cat: 'bills_electricity', desc: 'Power bill', amount: 61.2, day: 18, step: -3.1 },
  ],
};

/**
 * The purchases `--two-countries` writes, each with the country its location
 * holds (TransactionLocation in src/app/models/transaction.model.ts): two
 * with a place's name beside it, and one in each country as a scanned receipt
 * with no printed address leaves it, the country alone. The yen rows carry
 * the rate they were entered at, as every row of another currency does.
 * groupExpensesByCountry (src/app/core/utils/transaction-aggregation.utils.ts)
 * reads them.
 */
const COUNTRIES = {
  flag: '--two-countries',
  rows: [
    { id: 'audit-country-us-1', cat: 'food_groceries', desc: 'Corner market', amount: 41.3, country: 'US', location: 'Corner market, Valencia St' },
    { id: 'audit-country-us-2', cat: 'shopping_homeAndGarden', desc: 'Garden centre', amount: 58, country: 'US' },
    { id: 'audit-country-jp-1', cat: 'food_restaurants', desc: 'Ramen in Kyoto', amount: 2400, currency: 'JPY', rate: 0.0067, country: 'JP', location: 'Kyoto Station' },
    { id: 'audit-country-jp-2', cat: 'transport_publicTransit', desc: 'Rail day ticket', amount: 3000, currency: 'JPY', rate: 0.0067, country: 'JP' },
  ],
};

/** Every flag the script takes. */
const FLAGS = [DETECTED.flag, MAPPED.flag, SPLIT.flag, EARLIER.flag, COUNTRIES.flag];

/**
 * The real path of `p`, or of its nearest existing ancestor with the rest
 * appended. The native call returns the on-disk case: on a case-insensitive
 * volume the JS realpath keeps the case as typed, so a differently-cased path
 * into the repository would not start with the repository's root.
 */
function realish(p) {
  const rest = [];
  let cur = path.resolve(p);
  while (!fs.existsSync(cur)) {
    rest.unshift(path.basename(cur));
    cur = path.dirname(cur);
  }
  return path.join(fs.realpathSync.native(cur), ...rest);
}

/** This checkout, and the main checkout when this one is a git worktree; outside git, this tree alone. */
function repoRoots() {
  const own = fileURLToPath(new URL('../../../', import.meta.url));
  let common = null;
  try {
    common = execFileSync('git', ['-C', own, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    common = null;
  }
  return (common ? [own, path.dirname(common)] : [own]).map(realish);
}

/**
 * The sessions file's real path, checked before anything is written anywhere
 * and refused inside either checkout: the records carry live refresh tokens
 * for the emulator accounts, and inside a checkout they are one `git add` away
 * from being committed.
 */
function sessionsPath(arg) {
  if (!arg) {
    console.error(`usage: node seed-audit.mjs <the sessions.json seed-household.mjs wrote, outside the repo> ${FLAGS.map((flag) => `[${flag}]`).join(' ')}`);
    process.exit(1);
  }
  const resolved = realish(arg);
  const holder = repoRoots().find((root) => resolved === root || resolved.startsWith(root + path.sep));
  if (holder) {
    console.error(`refusing to write sessions inside the repository (${holder}): ${resolved}`);
    process.exit(1);
  }
  if (!fs.existsSync(resolved)) {
    console.error(`no sessions file at ${resolved}: run seed-household.mjs with this path first`);
    process.exit(1);
  }
  return resolved;
}

/**
 * A flag is taken out wherever it stands, before or after the path, so the
 * sessions path is the first of what is left. A word that starts as a flag
 * does and is none of them stops the run before anything is written, so a
 * mistyped flag is not taken for the path.
 */
const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg.startsWith('--') && !FLAGS.includes(arg));
if (unknown.length > 0) {
  console.error(`unknown flag ${unknown.join(', ')}: the flags are ${FLAGS.join(', ')}`);
  process.exit(1);
}
const withDetected = args.includes(DETECTED.flag);
const withMapsLink = args.includes(MAPPED.flag);
const withSplit = args.includes(SPLIT.flag);
const withEarlier = args.includes(EARLIER.flag);
const withCountries = args.includes(COUNTRIES.flag);
const outPath = sessionsPath(args.find((arg) => !FLAGS.includes(arg)));
const sessions = JSON.parse(fs.readFileSync(outPath, 'utf8'));
for (const key of ['alex', 'sam', 'kai']) {
  if (!sessions[key]?.value?.uid) {
    console.error(`${outPath} holds no "${key}" record: run seed-household.mjs with this path first`);
    process.exit(1);
  }
}

/** One seeded account as its session record names it. */
const account = (key) => ({
  uid: sessions[key].value.uid, name: sessions[key].value.displayName, email: sessions[key].value.email,
});
const alex = account('alex');
const sam = account('sam');
const kai = account('kai');

const now = new Date();
const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
const ago = (ms) => new Date(now.getTime() - ms);

/** A moment this month between its first midnight and now: never in the future, never last month. */
const thisMonth = (fraction) => new Date(monthStart.getTime() + (now.getTime() - monthStart.getTime()) * fraction);

const pad = (n) => String(n).padStart(2, '0');
const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

/** dayKey in src/app/core/utils/transaction-date.utils.ts: the local date, `yyyy-MM-dd`. */
const dayKey = (d) => `${monthKey(d)}-${pad(d.getDate())}`;

const cents = (n) => Math.round(n * 100) / 100;

const ts = (d) => ({ timestampValue: d.toISOString() });
const str = (s) => ({ stringValue: s });
const num = (n) => (Number.isInteger(n) ? { integerValue: String(n) } : { doubleValue: n });
const bool = (b) => ({ booleanValue: b });
const list = (values) => ({ arrayValue: { values } });
const map = (fields) => ({ mapValue: { fields } });
const nul = () => ({ nullValue: null });

async function put(docPath, fields) {
  const res = await fetch(`${FSTORE}/${docPath}`, { method: 'PATCH', headers: HDRS, body: JSON.stringify({ fields }) });
  if (!res.ok) { console.error('FAIL', docPath, res.status, await res.text()); process.exit(1); }
}

/** A document's fields past the rules, or null when there is none. */
async function get(docPath) {
  const res = await fetch(`${FSTORE}/${docPath}`, { headers: HDRS });
  if (res.status === 404) return null;
  if (!res.ok) { console.error('FAIL', docPath, res.status, await res.text()); process.exit(1); }
  return (await res.json()).fields;
}

/**
 * Alex's expenses in one category from `start` to the end of `end`'s day, past
 * the rules: the window an answer's day-key scope is replayed over.
 */
async function expensesIn(categoryId, start, end) {
  const field = (fieldPath, op, value) => ({ fieldFilter: { field: { fieldPath }, op, value } });
  const until = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999);
  const res = await fetch(`${FSTORE}/users/${alex.uid}:runQuery`, {
    method: 'POST',
    headers: HDRS,
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'transactions' }],
      where: { compositeFilter: { op: 'AND', filters: [
        field('categoryId', 'EQUAL', str(categoryId)),
        field('date', 'GREATER_THAN_OR_EQUAL', ts(start)),
        field('date', 'LESS_THAN_OR_EQUAL', ts(until)),
      ] } },
    } }),
  });
  if (!res.ok) { console.error('FAIL query', categoryId, res.status, await res.text()); process.exit(1); }
  const value = (v) => Number(v?.doubleValue ?? v?.integerValue ?? 0);
  return (await res.json())
    .filter((entry) => entry.document && entry.document.fields.type?.stringValue === 'expense')
    .map((entry) => value(entry.document.fields.amountInBaseCurrency));
}

async function signIn(user) {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: user.sub, email: user.email, email_verified: true, name: user.name }))}&providerId=google.com`,
      requestUri: 'http://127.0.0.1',
      returnIdpCredential: true,
      returnSecureToken: true,
    }),
  });
  const idp = await res.json();
  if (!idp.localId) { console.error('auth precreate failed', user.email, idp); process.exit(1); }
  return idp;
}

/** seed-household.mjs's session record: the IndexedDB row the Auth SDK keeps for the demo app. */
function sessionRecord(user, idp) {
  return {
    fbase_key: SESSION_KEY,
    value: {
      uid: idp.localId,
      email: user.email,
      emailVerified: true,
      displayName: user.name,
      isAnonymous: false,
      photoURL: null,
      providerData: [{
        providerId: 'google.com', uid: user.sub, displayName: user.name,
        email: user.email, phoneNumber: null, photoURL: null,
      }],
      stsTokenManager: {
        refreshToken: idp.refreshToken,
        accessToken: idp.idToken,
        expirationTime: Date.now() + 55 * 60 * 1000,
      },
      createdAt: String(Date.now()),
      lastLoginAt: String(Date.now()),
      apiKey: API_KEY,
      appName: '[DEFAULT]',
    },
  };
}

const profile = await get(`users/${alex.uid}`);
const chenHome = await get('households/chen-home');
const tripFund = await get('households/trip-fund');
if (!profile || !chenHome || !tripFund) {
  console.error(`the emulators hold no seeded data for ${outPath}: run seed-household.mjs with this path first`);
  process.exit(1);
}
const BASE = profile.preferences?.mapValue?.fields?.baseCurrency?.stringValue ?? 'USD';

/**
 * A row as composeRow in src/app/core/services/transaction.service.ts builds
 * it, stamped with the base as the app writes a row today, the shape of
 * src/app/models/transaction.model.ts. A row with photos carries receiptUrl,
 * receiptUrls and receiptCount as the service's upload writes them, a row
 * with `coordinates` the `lat` and `lng` beside its place's name and one with
 * a `country` its code, with a name or alone (TransactionLocation), and a part of a split its `splitGroupId`.
 */
function rowFields(row) {
  const stamp = row.createdAt ?? row.date;
  const fields = {
    userId: str(alex.uid), type: str(row.type ?? 'expense'), amount: num(row.amount),
    currency: str(row.currency ?? BASE), amountInBaseCurrency: num(row.base ?? row.amount),
    exchangeRate: num(row.rate ?? 1), baseCurrency: str(BASE),
    categoryId: str(row.cat), description: str(row.desc),
    date: ts(row.date), createdAt: ts(stamp), updatedAt: ts(stamp), isRecurring: bool(false),
  };
  if (row.note) fields.note = str(row.note);
  if (row.tags) fields.tags = list(row.tags.map(str));
  if (row.location || row.country) {
    fields.location = map({
      ...(row.location ? { name: str(row.location) } : {}),
      ...(row.country ? { country: str(row.country) } : {}),
      ...(row.coordinates ? { lat: num(row.coordinates.lat), lng: num(row.coordinates.lng) } : {}),
    });
  }
  if (row.splitGroupId) fields.splitGroupId = str(row.splitGroupId);
  if (row.receiptUrls) {
    fields.receiptUrl = str(row.receiptUrls[0]);
    fields.receiptUrls = list(row.receiptUrls.map(str));
    fields.receiptCount = num(row.receiptUrls.length);
  }
  return fields;
}

/**
 * The custom category as CategoryService.addCategory writes it through
 * FirestoreService.addDocument (src/app/core/services/category.service.ts,
 * src/app/models/category.model.ts), its icon from the form's CATEGORY_ICONS
 * and its colour from CATEGORY_PALETTE, so the edit dialog opens with one of
 * each pressed, and two rows in it this month.
 */
async function seedCustomCategory() {
  const madeAt = ago(20 * DAY_MS);
  await put(`users/${alex.uid}/categories/${CUSTOM.id}`, {
    userId: str(alex.uid), name: str(CUSTOM.name), icon: str(CUSTOM.icon), color: str(CUSTOM.color),
    type: str('expense'), order: num(FIRST_CUSTOM_ORDER), isActive: bool(true), isDefault: bool(false),
    createdAt: ts(madeAt), updatedAt: ts(madeAt),
  });
  const rows = [
    { id: 'audit-bg-1', cat: CUSTOM.id, desc: 'Board game café', amount: 32.5, date: thisMonth(0.3) },
    { id: 'audit-bg-2', cat: CUSTOM.id, desc: 'Expansion pack', amount: 27.99, date: thisMonth(0.6) },
  ];
  for (const row of rows) await put(`users/${alex.uid}/transactions/${row.id}`, rowFields(row));
  return rows;
}

/**
 * A monthly budget on the custom category, below what its rows spend, as
 * BudgetService.createBudget leaves it once recalculateBudgetSpent has stamped
 * the spend, summed from the stored rows over this period, and the period it
 * was computed for (src/app/core/services/budget.service.ts,
 * src/app/models/budget.model.ts).
 */
async function seedExceededBudget() {
  const spent = cents((await expensesIn(CUSTOM.id, monthStart, monthEnd)).reduce((sum, amount) => sum + amount, 0));
  const madeAt = ago(20 * DAY_MS);
  await put(`users/${alex.uid}/budgets/audit-board-games`, {
    userId: str(alex.uid), categoryId: str(CUSTOM.id), name: str('Board games'), amount: num(50),
    currency: str(BASE), period: str('monthly'), startDate: ts(monthStart), spent: num(spent),
    spentPeriod: str(dayKey(monthStart)), isActive: bool(true), alertThreshold: num(80),
    createdAt: ts(madeAt), updatedAt: ts(now),
  });
  return spent;
}

/**
 * A rule set up to start next month and paused before its first posting, as
 * RecurringService.createRecurring writes it and pauseRecurring then sets
 * `isActive` false (src/app/core/services/recurring.service.ts,
 * src/app/models/recurring-transaction.model.ts). It has posted nothing, so no
 * row names it, and the dashboard's first open posts nothing for it.
 */
async function seedPausedRule() {
  const start = new Date(now.getFullYear(), now.getMonth() + 1, 15);
  await put(`users/${alex.uid}/recurring/audit-board-game-club`, {
    userId: str(alex.uid), name: str('Board game club'), type: str('expense'), amount: num(15),
    currency: str(BASE), categoryId: str(CUSTOM.id), description: str('Monthly club fee'),
    frequency: map({ type: str('monthly'), interval: num(1), dayOfMonth: num(15) }),
    startDate: ts(start), nextOccurrence: ts(start), isActive: bool(false),
    salt: str(randomBytes(16).toString('hex')),
    createdAt: ts(ago(5 * DAY_MS)), updatedAt: ts(ago(2 * DAY_MS)),
  });
}

/**
 * Three goals as GoalService.createGoal writes them, each funded through
 * contribute (src/app/core/services/goal.service.ts, src/app/models/goal.model.ts):
 * a saving goal under way, a project with its checklist part done, and a
 * saving goal already reached. No row links to any of them, so each
 * `linkedAmount` is 0.
 */
async function seedGoals() {
  const goals = [
    {
      id: 'audit-emergency-fund', kind: 'saving', name: 'Emergency fund', target: 10000, contributed: 6250,
      targetDate: new Date(now.getFullYear() + 1, now.getMonth(), 1), madeDaysAgo: 120,
    },
    {
      id: 'audit-kitchen', kind: 'project', name: 'Kitchen renovation', target: 4800, contributed: 1200,
      targetDate: new Date(now.getFullYear(), now.getMonth() + 5, 1), madeDaysAgo: 45,
      note: 'Quotes from two contractors, the second due next week',
      items: [
        { name: 'Cabinets', amount: 2400, done: true },
        { name: 'Countertop', amount: 1600, done: false },
        { name: 'Lighting', amount: 800, done: false },
      ],
    },
    { id: 'audit-concert', kind: 'saving', name: 'Concert tickets', target: 300, contributed: 300, madeDaysAgo: 60 },
  ];
  for (const g of goals) {
    const fields = {
      userId: str(alex.uid), kind: str(g.kind), name: str(g.name), targetAmount: num(g.target),
      contributedAmount: num(g.contributed), linkedAmount: num(0), currency: str(BASE), isActive: bool(true),
      createdAt: ts(ago(g.madeDaysAgo * DAY_MS)), updatedAt: ts(ago(3 * DAY_MS)),
    };
    if (g.targetDate) fields.targetDate = ts(g.targetDate);
    if (g.items) {
      fields.items = list(g.items.map((item) => map({ name: str(item.name), amount: num(item.amount), done: bool(item.done) })));
    }
    if (g.note) fields.note = str(g.note);
    await put(`users/${alex.uid}/goals/${g.id}`, fields);
  }
  return goals.length;
}

/**
 * A small grey receipt, a PNG built here: a white strip with ten printed
 * lines, enough for a thumbnail and the viewer to show a picture.
 */
function receiptImage() {
  const width = 48;
  const height = 96;
  const lines = [];
  for (let y = 0; y < height; y++) {
    const line = Buffer.alloc(width + 1, 255);
    line[0] = 0;
    const band = Math.floor(y / 8);
    if (band > 0 && band < 11 && y % 8 >= 3 && y % 8 <= 4) {
      for (let x = 6; x < 10 + ((band * 13) % 30); x++) line[1 + x] = 150;
    }
    lines.push(line);
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(lines))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * One receipt object at the slot StorageService.receiptPath names
 * (src/app/core/services/storage.service.ts), uploaded through the Storage
 * emulator's own upload endpoint, and the download URL the app stores for it.
 */
async function uploadReceipt(txId, slot, bytes) {
  const name = `users/${alex.uid}/receipts/${slot === 0 ? txId : `${txId}_${slot}`}`;
  const res = await fetch(`${STORAGE}/v0/b/${BUCKET}/o?name=${encodeURIComponent(name)}`, {
    method: 'POST', headers: { 'Authorization': 'Bearer owner', 'Content-Type': 'image/png' }, body: bytes,
  });
  if (!res.ok) { console.error('FAIL upload', name, res.status, await res.text()); process.exit(1); }
  const token = String((await res.json()).downloadTokens ?? '').split(',')[0];
  if (!token) { console.error('FAIL upload', name, 'came back with no download token'); process.exit(1); }
  return `${STORAGE}/v0/b/${BUCKET}/o/${encodeURIComponent(name)}?alt=media&token=${token}`;
}

/**
 * Twelve months a year back, from the same month last year to the month
 * before it a year earlier, so every period Reports offers up to a year finds
 * its year-ago window full. Each month holds a salary and a rent, both written
 * by the bank CSV import below, and four purchases entered by hand with their
 * receipts photographed: RECEIPT_IMAGES photos in all, four or five to a row,
 * each an object in Storage. A row's id names its month by its distance from
 * the first, `audit-py-00-…` to `audit-py-11-…`, not by the calendar, so a
 * run in a later month rewrites the same documents and objects.
 */
async function seedPriorYear(importedAt) {
  const imported = [];
  const photographed = [];
  for (let back = 12; back < 24; back++) {
    const y = now.getFullYear();
    const m = now.getMonth() - back;
    const n = String(back - 12).padStart(2, '0');
    imported.push(
      { id: `audit-py-${n}-pay`, type: 'income', cat: 'employment', desc: 'Payroll deposit', amount: 6500, date: new Date(y, m, 1, 8) },
      { id: `audit-py-${n}-rent`, cat: 'bills', desc: 'Rent payment', amount: 2100, date: new Date(y, m, 1, 9) },
    );
    photographed.push(
      { id: `audit-py-${n}-hardware`, cat: 'shopping_homeAndGarden', desc: 'Ace Hardware', amount: cents(27.3 + (back % 6) * 3.9), date: new Date(y, m, 23, 14) },
      { id: `audit-py-${n}-pharmacy`, cat: 'health_pharmacyAndMedicine', desc: 'CVS pharmacy', amount: cents(18.75 + (back % 3) * 4.2), date: new Date(y, m, 16, 11) },
      { id: `audit-py-${n}-dinner`, cat: 'food_restaurants', desc: 'Ramen Nagi', amount: cents(42 + (back % 4) * 6.5), date: new Date(y, m, 9, 20) },
      { id: `audit-py-${n}-groceries`, cat: 'food_groceries', desc: 'Trader Joes', amount: cents(58.4 + (back % 5) * 7.15), date: new Date(y, m, 3, 18) },
    );
  }

  const each = Math.floor(RECEIPT_IMAGES / photographed.length);
  const extra = RECEIPT_IMAGES - each * photographed.length;
  if (each + (extra > 0 ? 1 : 0) > MAX_RECEIPTS_PER_ROW) {
    console.error(`${RECEIPT_IMAGES} photos do not fit ${photographed.length} rows of ${MAX_RECEIPTS_PER_ROW}`);
    process.exit(1);
  }
  const bytes = receiptImage();
  for (const [i, row] of photographed.entries()) {
    const count = each + (i < extra ? 1 : 0);
    row.receiptUrls = [];
    for (let slot = 0; slot < count; slot++) row.receiptUrls.push(await uploadReceipt(row.id, slot, bytes));
  }

  for (const row of imported) {
    await put(`users/${alex.uid}/transactions/${row.id}`, rowFields({ ...row, createdAt: importedAt }));
  }
  for (const row of photographed) await put(`users/${alex.uid}/transactions/${row.id}`, rowFields(row));
  return { imported, photographed };
}

/**
 * The count the storage triggers write after a recount, as recountReceiptQuota
 * in functions/src/index.ts sets it: the objects under the receipt prefix,
 * listed from the Storage emulator past its rules as the trigger lists them,
 * so photos the walk has added since count too, and the free tier's limit.
 * storage.rules reads it on every upload.
 */
async function seedQuota() {
  const prefix = `users/${alex.uid}/receipts/`;
  let count = 0;
  let pageToken = '';
  do {
    const page = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(`${STORAGE}/v0/b/${BUCKET}/o?prefix=${encodeURIComponent(prefix)}${page}`, {
      headers: { 'Authorization': 'Bearer owner' },
    });
    if (!res.ok) { console.error('FAIL list', prefix, res.status, await res.text()); process.exit(1); }
    const listing = await res.json();
    count += (listing.items ?? []).length;
    pageToken = listing.nextPageToken ?? '';
  } while (pageToken);
  await put(`users/${alex.uid}/quota/receiptImages`, {
    count: num(count), limit: num(FREE_LIMIT), updatedAt: ts(now),
  });
  return count;
}

/**
 * Two import records (src/app/models/import-history.model.ts). The bank CSV
 * as ImportHistoryService.createPendingImport writes it and completeImport
 * finishes it with the counters AIImportService builds
 * (src/app/core/services/import-history.service.ts, ai-import.service.ts),
 * naming the rows it wrote, its file type the `generic_csv` the app records
 * for every CSV; and a receipt the wizard could not read, as
 * ReceiptAttemptService.recordFailure writes it
 * (src/app/core/services/receipt-attempt.service.ts): no provider is
 * configured on the emulators, which is the failure a real attempt meets there.
 */
async function seedImports(importedAt, imported) {
  const csv = [...imported].sort((a, b) => a.date - b.date);
  const income = cents(csv.filter((r) => r.type === 'income').reduce((sum, r) => sum + r.amount, 0));
  const expenses = cents(csv.filter((r) => r.type !== 'income').reduce((sum, r) => sum + r.amount, 0));
  await put(`users/${alex.uid}/imports/audit-import-csv`, {
    userId: str(alex.uid), importedAt: ts(importedAt), source: str('csv'), fileType: str('generic_csv'),
    fileName: str(`checking-${monthKey(csv[0].date)}-to-${monthKey(csv[csv.length - 1].date)}.csv`),
    fileSize: num(64 * csv.length + 48), transactionCount: num(csv.length), successCount: num(csv.length),
    skippedCount: num(0), errorCount: num(0), totalIncome: num(income), totalExpenses: num(expenses),
    totalsByCurrency: list([map({ currency: str(BASE), income: num(income), expenses: num(expenses) })]),
    status: str('completed'), duplicatesSkipped: num(0), transactionIds: list(csv.map((r) => str(r.id))),
    createdAt: ts(importedAt), updatedAt: ts(importedAt),
  });
  const failedAt = ago(2 * DAY_MS);
  await put(`users/${alex.uid}/imports/audit-import-receipt`, {
    userId: str(alex.uid), importedAt: ts(failedAt), source: str('image'), fileType: str('receipt_image'),
    fileName: str('IMG_2041.jpg'), fileSize: num(1843200), transactionCount: num(0), successCount: num(0),
    skippedCount: num(0), errorCount: num(1), totalIncome: num(0), totalExpenses: num(0),
    status: str('failed'), duplicatesSkipped: num(0),
    errors: list([map({ message: str('No AI provider is configured.') })]),
    door: str('wizard'), errorType: str('no_provider'),
    createdAt: ts(failedAt), updatedAt: ts(failedAt),
  });
}

/**
 * Three stored interpretations as SearchAnswerHistoryService.create writes
 * them from buildAnswerFields and buildFilterFields
 * (src/app/core/services/search-answer-history.service.ts,
 * src/app/core/utils/search-answer.utils.ts, src/app/models/search-answer.model.ts):
 * a sum over the custom category this month, pinned; a count of last calendar
 * year's dinners out; and a filter, which carries no figures. Each figure is
 * read from the stored rows over the record's own scope, as a Refresh
 * recomputes it. The sum is rounded to cents, and so is the figure the app
 * stores (NlSearchService.computeAggregate rounds a sum or an average to the
 * cent), so a Refresh of the seeded sum with its rows unchanged stores 60.49
 * again.
 */
async function seedAnswers() {
  const lastYear = now.getFullYear() - 1;
  const boardGames = await expensesIn(CUSTOM.id, monthStart, monthEnd);
  const dinners = await expensesIn('food_restaurants', new Date(lastYear, 0, 1), new Date(lastYear, 11, 31));
  const record = (fields, at, pinned) => ({
    userId: str(alex.uid), schemaVersion: num(2), ...fields, pinned: bool(pinned),
    computedAt: ts(at), lastUsedAt: ts(at), createdAt: ts(at), updatedAt: ts(at),
  });
  const month = { startDate: str(dayKey(monthStart)), endDate: str(dayKey(monthEnd)) };
  await put(`users/${alex.uid}/searchAnswers/audit-answer-sum`, record({
    kind: str('aggregate'), query: str('how much did I spend on board games this month'),
    operation: str('sum'), limit: num(3),
    scope: map({ type: str('expense'), categoryId: str(CUSTOM.id), ...month }),
    baseCurrency: str(BASE), value: num(cents(boardGames.reduce((sum, amount) => sum + amount, 0))),
    currency: str(BASE), transactionCount: num(boardGames.length),
  }, ago(10 * 60 * 1000), true));
  await put(`users/${alex.uid}/searchAnswers/audit-answer-count`, record({
    kind: str('aggregate'), query: str('how many times did I eat out last year'),
    operation: str('count'), limit: num(3),
    scope: map({
      type: str('expense'), categoryId: str('food_restaurants'),
      startDate: str(`${lastYear}-01-01`), endDate: str(`${lastYear}-12-31`),
    }),
    baseCurrency: str(BASE), value: num(dinners.length), transactionCount: num(dinners.length),
  }, ago(DAY_MS), false));
  await put(`users/${alex.uid}/searchAnswers/audit-filter-taxi`, record({
    kind: str('filter'), query: str('taxi rides this month'),
    scope: map({ type: str('expense'), categoryId: str('transport_taxiAndRideShare'), ...month }),
  }, ago(3 * DAY_MS), false));
}

/**
 * Two saved searches (src/app/models/saved-search.model.ts): one pinned with
 * its label, as SearchHistoryService.saveSearch writes a new one, and one
 * recent, as recordRecent does (src/app/core/services/search-history.service.ts).
 */
async function seedSavedSearches() {
  const pinnedAt = ago(6 * DAY_MS);
  const usedAt = ago(5 * HOUR_MS);
  await put(`users/${alex.uid}/savedSearches/audit-search-pinned`, {
    userId: str(alex.uid), query: str('coffee'), label: str('Coffee runs'), pinned: bool(true),
    lastUsedAt: ts(pinnedAt), createdAt: ts(pinnedAt), updatedAt: ts(pinnedAt),
  });
  await put(`users/${alex.uid}/savedSearches/audit-search-recent`, {
    userId: str(alex.uid), query: str('hardware'), pinned: bool(false),
    lastUsedAt: ts(usedAt), createdAt: ts(usedAt), updatedAt: ts(usedAt),
  });
}

/**
 * Two feedback entries as FeedbackService.add writes them
 * (src/app/core/services/feedback.service.ts, src/app/models/feedback.model.ts).
 * Without the functions emulator no mail trigger runs for them. With it, as
 * in journey 130's second half, onFeedbackCreated runs once for each, and
 * its send fails on the secrets file's dead mail host, 127.0.0.1 port 1
 * (docs/e2e.md, pre-flight check 2).
 */
async function seedFeedback() {
  const entries = [
    { id: 'audit-feedback-bug', category: 'bug', daysAgo: 6, message: 'The budget card cuts off the last digit of the amount at the largest text size.' },
    { id: 'audit-feedback-idea', category: 'idea', daysAgo: 2, message: "It would help to see last year's figure beside each month in Reports." },
  ];
  for (const e of entries) {
    const at = ago(e.daysAgo * DAY_MS);
    await put(`users/${alex.uid}/feedback/${e.id}`, {
      userId: str(alex.uid), category: str(e.category), message: str(e.message), appVersion: str(APP_VERSION),
      platform: str('web'), locale: str('en'), createdAt: ts(at), updatedAt: ts(at),
    });
  }
}

/**
 * One sign-in as SecurityLogService.record writes it
 * (src/app/core/services/security-log.service.ts, src/app/models/security-event.model.ts).
 * A session record restores a session without signing in, and AuthService
 * records a sign-in only on the two interactive paths, so what is written
 * here is all the log will hold.
 */
async function putSignIn(uid, id, at, platform) {
  await put(`users/${uid}/securityEvents/${id}`, {
    userId: str(uid), type: str('signIn'), occurredAt: ts(at), platform: str(platform),
    createdAt: ts(at), updatedAt: ts(at),
  });
}

/**
 * Three sign-ins for Alex, and for Sam and Kai the one their session began
 * with: every account the app made has signed in at least once, so none of
 * them shows the log's empty state.
 */
async function seedSecurityEvents() {
  const events = [
    { id: 'audit-signin-1', platform: 'web', at: ago(2 * HOUR_MS) },
    { id: 'audit-signin-2', platform: 'ios', at: ago(3 * DAY_MS) },
    { id: 'audit-signin-3', platform: 'web', at: ago(12 * DAY_MS) },
  ];
  for (const e of events) await putSignIn(alex.uid, e.id, e.at, e.platform);
  for (const who of [sam, kai]) await putSignIn(who.uid, 'audit-signin-session', now, 'web');
}

/**
 * The overflow harness's four hostile rows (./hostile-rows.mjs), moved to the
 * newest moments of this month in their own order, so they head the lists
 * every page opens on, as they head seed.mjs's July in the harness. They make
 * Alex's month the hostile state; Sam and Kai carry seed.mjs's rows without
 * them.
 */
async function seedHostileRows() {
  for (const [i, row] of HOSTILE.entries()) {
    const coordinates = withMapsLink && row.id === MAPPED.id ? { lat: MAPPED.lat, lng: MAPPED.lng } : undefined;
    await put(
      `users/${alex.uid}/transactions/${row.id}`,
      rowFields({ ...row, date: thisMonth(0.98 - 0.02 * i), ...(coordinates ? { coordinates } : {}) })
    );
  }
}

/**
 * Only under `--split`: SPLIT's purchase, a third of the way into this month
 * so the hostile rows still head every list. Returns the rows written, the
 * first row first.
 */
async function seedSplit() {
  const date = thisMonth(0.33);
  const taken = SPLIT.parts.reduce((sum, part) => sum + part.amount, 0);
  const shared = { desc: SPLIT.desc, date, splitGroupId: SPLIT.first.id };
  const rows = [
    { ...shared, id: SPLIT.first.id, cat: SPLIT.first.cat, amount: cents(SPLIT.total - taken), note: SPLIT.note },
    ...SPLIT.parts.map((part) => ({ ...shared, id: part.id, cat: part.cat, amount: part.amount })),
  ];
  for (const row of rows) await put(`users/${alex.uid}/transactions/${row.id}`, rowFields(row));
  return rows;
}

/**
 * Only under `--more-months`: EARLIER's rows in each of the whole months
 * before this one, at ten in the morning of a local day. A row's id names
 * how many months back it stands and what it is, `audit-earlier-1-salary` to
 * `audit-earlier-5-power`, so a later run moves the same documents.
 */
async function seedEarlierMonths() {
  const rows = [];
  for (let back = 1; back <= EARLIER.months; back++) {
    for (const row of EARLIER.rows) {
      rows.push({
        id: `audit-earlier-${back}-${row.key}`, type: row.type, cat: row.cat, desc: row.desc,
        amount: cents(row.amount + row.step * (EARLIER.months - back)),
        date: new Date(now.getFullYear(), now.getMonth() - back, row.day, 10),
      });
    }
  }
  for (const row of rows) await put(`users/${alex.uid}/transactions/${row.id}`, rowFields(row));
  return rows;
}

/**
 * Only under `--two-countries`: COUNTRIES' purchases, between a third and a half of
 * the way into this month so far, so the hostile rows still head every list.
 */
async function seedCountries() {
  const rows = COUNTRIES.rows.map((row, i) => ({
    ...row, base: cents(row.amount * (row.rate ?? 1)), date: thisMonth(0.35 + 0.05 * i),
  }));
  for (const row of rows) await put(`users/${alex.uid}/transactions/${row.id}`, rowFields(row));
  return rows;
}

/**
 * Only under `--detected-recurring`: DETECTED's payments, entered by hand as
 * the custom category's rows are, in Alex's base and the built-in
 * Subscriptions category seed.mjs's rows use. None carries a `recurringId`
 * and none is ticked `isRecurring`, so computeRecurringGroups
 * (src/app/core/utils/recurring-pattern.utils.ts) clusters them by their
 * description as a detected group, never a declared one, and the group's
 * transaction ids are the payments its row opens. No active rule seed.mjs
 * writes (Rent, Salary, Netflix, Gym) matches the name, so isGroupCovered
 * (src/app/core/utils/recurring-conversion.utils.ts) leaves the group in the
 * list. Each stands at ten in the morning of a local day, so every gap is
 * thirty whole days across a clock change and none is in the future. A row's
 * id names its distance from the newest, `audit-streaming-0` to
 * `audit-streaming-4`, so a later run moves the same five documents.
 */
async function seedDetectedRecurring() {
  const rows = [];
  for (let back = 0; back < DETECTED.count; back++) {
    const daysAgo = DETECTED.newestDaysAgo + DETECTED.everyDays * back;
    rows.push({
      id: `audit-streaming-${back}`, cat: DETECTED.cat, desc: DETECTED.desc, amount: DETECTED.amount,
      date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 10),
    });
  }
  for (const row of rows) await put(`users/${alex.uid}/transactions/${row.id}`, rowFields(row));
  return rows;
}

/**
 * Two invites at `householdInvites/{householdId}_{inviteeUid}`, each field as
 * handleHouseholdInvite writes it (HouseholdInviteRecord in
 * functions/src/household-invite-handler.ts; HouseholdInvite in
 * src/app/models/household.model.ts), with the household's own createdAt as
 * the generation it admits to, copied from the household document. The mail
 * field is the one the callable settles on: `failed` for Chen home's invite to
 * Kai, old enough not to read as still sending, and `held` for Trip fund's
 * invite to Alex.
 */
async function seedInvites() {
  const invites = [
    { household: 'chen-home', record: chenHome, inviter: alex, invitee: kai, sentAgo: 3 * HOUR_MS, mail: 'failed' },
    { household: 'trip-fund', record: tripFund, inviter: sam, invitee: alex, sentAgo: DAY_MS, mail: 'held' },
  ];
  for (const i of invites) {
    const createdAt = ago(i.sentAgo);
    await put(`householdInvites/${i.household}_${i.invitee.uid}`, {
      householdId: str(i.household), householdCreatedAt: i.record.createdAt, householdName: i.record.name,
      inviterUid: str(i.inviter.uid), inviterName: str(i.inviter.name),
      inviterEmail: i.inviter.email ? str(i.inviter.email) : nul(),
      inviteeUid: str(i.invitee.uid), inviteeEmail: str(i.invitee.email), locale: str('en'),
      createdAt: ts(createdAt), expiresAt: ts(new Date(createdAt.getTime() + INVITE_TTL_MS)), mail: str(i.mail),
    });
  }
  return invites;
}

const importedAt = ago(9 * DAY_MS);
const customRows = await seedCustomCategory();
const spent = await seedExceededBudget();
await seedPausedRule();
const goalCount = await seedGoals();
const { imported, photographed } = await seedPriorYear(importedAt);
const quota = await seedQuota();
await seedImports(importedAt, imported);
await seedAnswers();
await seedSavedSearches();
await seedFeedback();
await seedSecurityEvents();
await seedHostileRows();
const detected = withDetected ? await seedDetectedRecurring() : [];
const split = withSplit ? await seedSplit() : [];
const earlier = withEarlier ? await seedEarlierMonths() : [];
const abroad = withCountries ? await seedCountries() : [];
const invites = await seedInvites();

const emptyIdp = await signIn(EMPTY);
await putSignIn(emptyIdp.localId, 'audit-signin-session', now, 'web');
sessions[EMPTY.key] = sessionRecord(EMPTY, emptyIdp);
fs.rmSync(outPath, { force: true });
fs.writeFileSync(outPath, JSON.stringify(sessions, null, 2), { mode: 0o600, flag: 'wx' });

const first = imported.reduce((a, r) => (r.date < a ? r.date : a), imported[0].date);
const last = imported.reduce((a, r) => (r.date > a ? r.date : a), imported[0].date);
console.log(`alex ${alex.uid}: category ${CUSTOM.id} with ${customRows.length} rows this month; budget audit-board-games $50, spent ${spent}`);
console.log(`alex: paused rule audit-board-game-club; ${goalCount} goals; ${HOSTILE.length} hostile rows this month`);
console.log(`alex: ${imported.length + photographed.length} rows from ${monthKey(first)} to ${monthKey(last)}, ${imported.length} through the CSV import audit-import-csv, ${photographed.length} with ${RECEIPT_IMAGES} receipt photos in Storage`);
console.log(`alex: quota ${quota} of ${FREE_LIMIT}; failed import audit-import-receipt; 3 saved answers (the sum pinned), 2 saved searches, 2 feedback entries, 3 sign-ins`);
if (detected.length > 0) {
  const newest = detected[0];
  const oldest = detected[detected.length - 1];
  console.log(`alex: ${detected.length} payments "${DETECTED.desc}" of ${DETECTED.amount} ${BASE} in ${DETECTED.cat}, ${oldest.id} on ${dayKey(oldest.date)} to ${newest.id} on ${dayKey(newest.date)}, ${DETECTED.everyDays} days apart, under no rule`);
}
if (withMapsLink) console.log(`alex: ${MAPPED.id} carries the coordinates ${MAPPED.lat}, ${MAPPED.lng}, so its row has a maps link`);
if (split.length > 0) {
  console.log(`alex: "${SPLIT.desc}" of ${SPLIT.total} ${BASE} on ${dayKey(split[0].date)}, split as ${split.map((row) => `${row.id} ${row.amount} in ${row.cat}`).join(', ')}`);
}
if (earlier.length > 0) {
  const oldest = earlier[earlier.length - 1];
  console.log(`alex: ${earlier.length} rows in the ${EARLIER.months} months before this one, ${monthKey(oldest.date)} to ${monthKey(earlier[0].date)}, ${EARLIER.rows.length} a month`);
}
if (abroad.length > 0) {
  console.log(`alex: ${abroad.length} purchases this month that name a country, ${[...new Set(abroad.map((row) => row.country))].join(' and ')}`);
}
console.log(`sam, kai: one sign-in each, audit-signin-session`);
for (const i of invites) {
  console.log(`invite ${i.household}_${i.invitee.uid}: ${i.inviter.name} -> ${i.invitee.name}, mail ${i.mail}`);
}
console.log(`${EMPTY.key}: ${EMPTY.name} <${EMPTY.email}> uid=${emptyIdp.localId}, only its first sign-in in Firestore`);
console.log(`session records for ${Object.keys(sessions).join(', ')} -> ${outPath}`);
