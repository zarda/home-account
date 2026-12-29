import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Seeds the three fictional households the public landing page photographs,
 * one per language the page is written in, into the Firebase emulators of the
 * demo project. `capture-landing.mjs` reads the session records this writes.
 *
 * Usage: node seed-landing.mjs <sessions.json outside the repo>
 *
 * Every date is computed from the moment it runs: this month's rows fall
 * between the 1st and now, last month's on fixed days of last month. Every
 * document id is fixed, so a second run rewrites what the first wrote.
 */

const AUTH = 'http://127.0.0.1:9099';
const FSTORE = 'http://127.0.0.1:8080/v1/projects/demo-home-account/databases/(default)/documents';
const HDRS = { 'Authorization': 'Bearer owner', 'Content-Type': 'application/json' };
const API_KEY = 'demo-api-key';
const SESSION_KEY = `firebase:authUser:${API_KEY}:[DEFAULT]`;

/** LEDGER_PROJECTION_VERSION in src/app/models/household-ledger.model.ts. */
const PROJECTION_VERSION = 1;

/**
 * The built-in categories the rows use, as defaultCategories()
 * (src/app/core/utils/category-merge.utils.ts) builds them: a subcategory's
 * id is `${group}_${key}`, its name the translation key, its colour its
 * group's. A household copy's category snapshot is these three strings.
 */
const BUILT_INS = {
  food_groceries: { group: 'food', name: 'categoryNames.groceries', icon: 'shopping_cart', color: '#FF5722' },
  food_restaurants: { group: 'food', name: 'categoryNames.restaurants', icon: 'restaurant', color: '#FF5722' },
  food_coffeeAndDrinks: { group: 'food', name: 'categoryNames.coffeeAndDrinks', icon: 'local_cafe', color: '#FF5722' },
  food_delivery: { group: 'food', name: 'categoryNames.delivery', icon: 'delivery_dining', color: '#FF5722' },
  transport_publicTransit: {
    group: 'transport', name: 'categoryNames.publicTransit', icon: 'directions_bus', color: '#2196F3',
  },
  transport_fuelAndGas: { group: 'transport', name: 'categoryNames.fuelAndGas', icon: 'local_gas_station', color: '#2196F3' },
  transport_taxiAndRideShare: {
    group: 'transport', name: 'categoryNames.taxiAndRideShare', icon: 'local_taxi', color: '#2196F3',
  },
  bills_rentAndMortgage: { group: 'bills', name: 'categoryNames.rentAndMortgage', icon: 'apartment', color: '#607D8B' },
  bills_electricity: { group: 'bills', name: 'categoryNames.electricity', icon: 'bolt', color: '#607D8B' },
  bills_water: { group: 'bills', name: 'categoryNames.water', icon: 'water_drop', color: '#607D8B' },
  bills_gasAndHeating: {
    group: 'bills', name: 'categoryNames.gasAndHeating', icon: 'local_fire_department', color: '#607D8B',
  },
  bills_internetAndPhone: { group: 'bills', name: 'categoryNames.internetAndPhone', icon: 'wifi', color: '#607D8B' },
  subscriptions_streamingServices: {
    group: 'subscriptions', name: 'categoryNames.streamingServices', icon: 'live_tv', color: '#B39DDB',
  },
  health_pharmacyAndMedicine: {
    group: 'health', name: 'categoryNames.pharmacyAndMedicine', icon: 'medication', color: '#4CAF50',
  },
  health_gymAndFitness: { group: 'health', name: 'categoryNames.gymAndFitness', icon: 'fitness_center', color: '#4CAF50' },
  personal_hairAndBeauty: { group: 'personal', name: 'categoryNames.hairAndBeauty', icon: 'face', color: '#FF9800' },
  entertainment_moviesAndShows: {
    group: 'entertainment', name: 'categoryNames.moviesAndShows', icon: 'theaters', color: '#E91E63',
  },
  entertainment_booksAndMagazines: {
    group: 'entertainment', name: 'categoryNames.booksAndMagazines', icon: 'menu_book', color: '#E91E63',
  },
  shopping_clothingAndFashion: {
    group: 'shopping', name: 'categoryNames.clothingAndFashion', icon: 'checkroom', color: '#9C27B0',
  },
};

/**
 * One row is `[category, description, amount, flags]`. `share` copies the row
 * into the household's ledger; `income` makes it income. The partner's rows
 * are all shared: the household page is the only place they are read.
 *
 * `question` is the saved answer's wording, a sum over last month's
 * groceries. `receipt` is the one purchase the import review shows.
 */
export const LOCALES = {
  en: {
    language: 'en', base: 'USD', dateFormat: 'MM/DD/YYYY', browserLocale: 'en-US',
    owner: { sub: 'landing-en-owner', email: 'alex.chen@example.org', name: 'Alex Chen' },
    partner: { sub: 'landing-en-partner', email: 'jamie.chen@example.org', name: 'Jamie Chen' },
    household: { id: 'landing-en-home', name: 'Chen home' },
    budgets: [
      { id: 'landing-food', name: 'Food', cat: 'food', amount: 520 },
      { id: 'landing-transport', name: 'Transport', cat: 'transport', amount: 142 },
    ],
    question: 'how much did I spend on groceries last month',
    receipt: { shop: 'Greenleaf Market', amount: 43.67, cat: 'food_groceries' },
    thisMonth: [
      ['employment_salary', 'Salary', 4850, { income: true }],
      ['bills_rentAndMortgage', 'Rent', 1650, {}],
      ['transport_publicTransit', 'Metro pass top-up', 60, {}],
      ['food_groceries', 'Greenleaf Market', 64.18, { share: true }],
      ['subscriptions_streamingServices', 'Streaming subscription', 15.99, {}],
      ['food_coffeeAndDrinks', 'Corner Coffee', 5.25, {}],
      ['health_gymAndFitness', 'Gym membership', 39, {}],
      ['food_restaurants', 'Luna Trattoria', 46.8, {}],
      ['bills_internetAndPhone', 'Internet and phone', 65, { share: true }],
      ['food_groceries', 'Harbor Foods', 48.72, {}],
      ['transport_fuelAndGas', 'Gas station', 42.5, {}],
      ['health_pharmacyAndMedicine', 'Pharmacy', 22.3, {}],
      ['food_delivery', 'Dinner delivery', 31.4, {}],
      ['bills_electricity', 'Electric bill', 86.4, { share: true }],
      ['food_groceries', 'Greenleaf Market', 71.05, {}],
      ['entertainment_booksAndMagazines', 'Bookshop', 19.99, {}],
      ['food_restaurants', 'Noodle House', 28.5, {}],
      ['transport_taxiAndRideShare', 'Ride home', 18.9, {}],
      ['personal_hairAndBeauty', 'Haircut', 32, {}],
      ['food_coffeeAndDrinks', 'Corner Coffee', 4.75, {}],
      ['bills_water', 'Water bill', 31.2, {}],
      ['food_groceries', 'Corner Grocer', 23.4, {}],
      ['other_income_saleOfItems', 'Sold the old bike', 180, { income: true }],
    ],
    lastMonth: [
      ['employment_salary', 'Salary', 4850, { income: true, day: 1 }],
      ['bills_rentAndMortgage', 'Rent', 1650, { day: 1 }],
      ['transport_publicTransit', 'Metro pass top-up', 60, { day: 2 }],
      ['food_groceries', 'Greenleaf Market', 58.9, { day: 3 }],
      ['subscriptions_streamingServices', 'Streaming subscription', 15.99, { day: 4 }],
      ['health_gymAndFitness', 'Gym membership', 39, { day: 5 }],
      ['food_restaurants', 'Luna Trattoria', 52.4, { day: 7 }],
      ['bills_internetAndPhone', 'Internet and phone', 65, { day: 9 }],
      ['food_groceries', 'Harbor Foods', 72.35, { day: 11 }],
      ['transport_fuelAndGas', 'Gas station', 38.2, { day: 13 }],
      ['bills_electricity', 'Electric bill', 79.85, { day: 15 }],
      ['food_groceries', 'Corner Grocer', 41.2, { day: 17 }],
      ['entertainment_moviesAndShows', 'Cinema tickets', 27, { day: 19 }],
      ['food_restaurants', 'Noodle House', 24.9, { day: 21 }],
      ['shopping_clothingAndFashion', 'Winter coat', 129, { day: 22 }],
      ['food_groceries', 'Greenleaf Market', 66.75, { day: 24 }],
      ['bills_water', 'Water bill', 29.6, { day: 26 }],
      ['food_coffeeAndDrinks', 'Corner Coffee', 5.25, { day: 27 }],
    ],
    partnerRows: [
      ['food_groceries', 'Harbor Foods', 57.3],
      ['bills_gasAndHeating', 'Gas bill', 44.1],
      ['food_restaurants', 'Family dinner', 62],
    ],
  },
  ja: {
    language: 'ja', base: 'JPY', dateFormat: 'YYYY-MM-DD', browserLocale: 'ja-JP',
    owner: { sub: 'landing-ja-owner', email: 'misaki.sato@example.org', name: '佐藤 美咲' },
    partner: { sub: 'landing-ja-partner', email: 'kenta.sato@example.org', name: '佐藤 健太' },
    household: { id: 'landing-ja-home', name: '佐藤家' },
    budgets: [
      { id: 'landing-food', name: '食費', cat: 'food', amount: 40000 },
      { id: 'landing-transport', name: '交通費', cat: 'transport', amount: 22500 },
    ],
    question: '先月、食料品にいくら使った？',
    receipt: { shop: 'みどりスーパー', amount: 2846, cat: 'food_groceries' },
    thisMonth: [
      ['employment_salary', '給料', 320000, { income: true }],
      ['bills_rentAndMortgage', '家賃', 98000, {}],
      ['transport_publicTransit', '通勤定期券', 12400, {}],
      ['food_groceries', 'みどりスーパー', 3480, { share: true }],
      ['subscriptions_streamingServices', '動画配信サービス', 1490, {}],
      ['food_coffeeAndDrinks', '喫茶こもれび', 680, {}],
      ['health_gymAndFitness', 'ジム月会費', 7700, {}],
      ['food_restaurants', '焼肉たけ', 7800, {}],
      ['bills_internetAndPhone', 'インターネット・携帯', 6580, { share: true }],
      ['food_groceries', 'まるや食品館', 2760, {}],
      ['transport_publicTransit', 'ICカード チャージ', 5000, {}],
      ['health_pharmacyAndMedicine', '薬局', 1240, {}],
      ['food_delivery', '夕食の出前', 2400, {}],
      ['bills_electricity', '電気料金', 7860, { share: true }],
      ['food_groceries', 'みどりスーパー', 4120, {}],
      ['entertainment_booksAndMagazines', '書店', 1870, {}],
      ['food_restaurants', 'そば処 ふじ乃', 1650, {}],
      ['transport_taxiAndRideShare', 'タクシー', 1900, {}],
      ['personal_hairAndBeauty', '美容院', 5500, {}],
      ['food_restaurants', 'ラーメン一番星', 980, {}],
      ['bills_water', '水道料金', 3950, {}],
      ['food_groceries', '八百屋さくら', 1280, {}],
      ['other_income_saleOfItems', 'フリマの売上', 8500, { income: true }],
    ],
    lastMonth: [
      ['employment_salary', '給料', 320000, { income: true, day: 1 }],
      ['bills_rentAndMortgage', '家賃', 98000, { day: 1 }],
      ['transport_publicTransit', '通勤定期券', 12400, { day: 2 }],
      ['food_groceries', 'みどりスーパー', 3260, { day: 3 }],
      ['subscriptions_streamingServices', '動画配信サービス', 1490, { day: 4 }],
      ['health_gymAndFitness', 'ジム月会費', 7700, { day: 5 }],
      ['food_restaurants', '焼肉たけ', 6900, { day: 7 }],
      ['bills_internetAndPhone', 'インターネット・携帯', 6580, { day: 9 }],
      ['food_groceries', 'まるや食品館', 4480, { day: 11 }],
      ['transport_publicTransit', 'ICカード チャージ', 3000, { day: 13 }],
      ['bills_electricity', '電気料金', 6940, { day: 15 }],
      ['food_groceries', '八百屋さくら', 1640, { day: 17 }],
      ['entertainment_moviesAndShows', '映画館', 3800, { day: 19 }],
      ['food_restaurants', 'そば処 ふじ乃', 1480, { day: 21 }],
      ['shopping_clothingAndFashion', '冬物コート', 14800, { day: 22 }],
      ['food_groceries', 'みどりスーパー', 2950, { day: 24 }],
      ['bills_water', '水道料金', 3820, { day: 26 }],
      ['food_coffeeAndDrinks', '喫茶こもれび', 680, { day: 27 }],
    ],
    partnerRows: [
      ['food_groceries', 'まるや食品館', 3920],
      ['bills_gasAndHeating', 'ガス料金', 4320],
      ['food_restaurants', '家族で外食', 6200],
    ],
  },
  tc: {
    language: 'tc', base: 'TWD', dateFormat: 'YYYY-MM-DD', browserLocale: 'zh-TW',
    owner: { sub: 'landing-tc-owner', email: 'yichun.chen@example.org', name: '陳怡君' },
    partner: { sub: 'landing-tc-partner', email: 'chiahao.lin@example.org', name: '林家豪' },
    household: { id: 'landing-tc-home', name: '我們家' },
    budgets: [
      { id: 'landing-food', name: '伙食費', cat: 'food', amount: 8500 },
      { id: 'landing-transport', name: '交通費', cat: 'transport', amount: 1900 },
    ],
    question: '上個月買菜花了多少錢？',
    receipt: { shop: '青田超市', amount: 736, cat: 'food_groceries' },
    thisMonth: [
      ['employment_salary', '薪資', 68000, { income: true }],
      ['bills_rentAndMortgage', '房租', 22000, {}],
      ['transport_publicTransit', '捷運卡加值', 1000, {}],
      ['food_groceries', '青田超市', 1280, { share: true }],
      ['subscriptions_streamingServices', '影音串流訂閱', 390, {}],
      ['food_coffeeAndDrinks', '巷口咖啡館', 150, {}],
      ['health_gymAndFitness', '健身房月費', 1288, {}],
      ['food_restaurants', '麻辣火鍋', 1360, {}],
      ['bills_internetAndPhone', '網路與手機', 1299, { share: true }],
      ['food_groceries', '好鄰生鮮', 860, {}],
      ['transport_fuelAndGas', '機車加油', 320, {}],
      ['health_pharmacyAndMedicine', '藥局', 350, {}],
      ['food_delivery', '晚餐外送', 320, {}],
      ['bills_electricity', '電費', 1860, { share: true }],
      ['food_groceries', '傳統市場', 540, {}],
      ['entertainment_booksAndMagazines', '書店', 520, {}],
      ['food_restaurants', '小籠包店', 480, {}],
      ['transport_taxiAndRideShare', '計程車', 285, {}],
      ['personal_hairAndBeauty', '理髮', 600, {}],
      ['food_restaurants', '巷口麵店', 160, {}],
      ['bills_water', '水費', 420, {}],
      ['food_restaurants', '早餐店', 95, {}],
      ['other_income_saleOfItems', '二手拍賣收入', 2400, { income: true }],
    ],
    lastMonth: [
      ['employment_salary', '薪資', 68000, { income: true, day: 1 }],
      ['bills_rentAndMortgage', '房租', 22000, { day: 1 }],
      ['transport_publicTransit', '捷運卡加值', 1000, { day: 2 }],
      ['food_groceries', '青田超市', 1150, { day: 3 }],
      ['subscriptions_streamingServices', '影音串流訂閱', 390, { day: 4 }],
      ['health_gymAndFitness', '健身房月費', 1288, { day: 5 }],
      ['food_restaurants', '麻辣火鍋', 1180, { day: 7 }],
      ['bills_internetAndPhone', '網路與手機', 1299, { day: 9 }],
      ['food_groceries', '好鄰生鮮', 920, { day: 11 }],
      ['transport_fuelAndGas', '機車加油', 300, { day: 13 }],
      ['bills_electricity', '電費', 1640, { day: 15 }],
      ['food_groceries', '傳統市場', 610, { day: 17 }],
      ['entertainment_moviesAndShows', '電影票', 640, { day: 19 }],
      ['food_restaurants', '小籠包店', 440, { day: 21 }],
      ['shopping_clothingAndFashion', '冬季外套', 2480, { day: 22 }],
      ['food_groceries', '青田超市', 780, { day: 24 }],
      ['bills_water', '水費', 395, { day: 26 }],
      ['food_coffeeAndDrinks', '巷口咖啡館', 150, { day: 27 }],
    ],
    partnerRows: [
      ['food_groceries', '好鄰生鮮', 940],
      ['bills_gasAndHeating', '瓦斯費', 690],
      ['food_restaurants', '家庭聚餐', 1680],
    ],
  },
};

/**
 * The account's own arrangement of its dashboard (StoredDashboardLayout,
 * src/app/models/user.model.ts): spending by category first, under the
 * three totals.
 */
const DASHBOARD_ORDER = ['chart', 'recent', 'budgets', 'upcoming', 'insights'];

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const ts = (d) => ({ timestampValue: d.toISOString() });
const str = (s) => ({ stringValue: s });
const num = (n) => (Number.isInteger(n) ? { integerValue: String(n) } : { doubleValue: n });
const bool = (b) => ({ booleanValue: b });
const list = (values) => ({ arrayValue: { values } });
const map = (fields) => ({ mapValue: { fields } });
const cents = (n) => Math.round(n * 100) / 100;
const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The real path of `p`, or of its nearest existing ancestor with the rest
 * appended, in the case the disk holds it in.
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

/** This checkout, and the main checkout when this one is a git worktree. */
function repoRoots() {
  const own = fileURLToPath(new URL('../../../', import.meta.url));
  const roots = [own];
  try {
    const common = execFileSync('git', ['-C', own, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    roots.push(path.dirname(common));
  } catch { }
  return roots.map(realish);
}

async function put(docPath, fields) {
  const res = await fetch(`${FSTORE}/${docPath}`, { method: 'PATCH', headers: HDRS, body: JSON.stringify({ fields }) });
  if (!res.ok) throw new Error(`write failed: ${docPath} ${res.status} ${await res.text()}`);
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
  if (!idp.localId) throw new Error(`sign-in failed for ${user.email}: ${JSON.stringify(idp)}`);
  if (/[_/]/.test(idp.localId)) throw new Error(`unusable account id for ${user.email}: ${idp.localId}`);
  return idp;
}

/** The session as the web SDK stores it: put into IndexedDB, the app carries it into local storage on its next load. */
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

async function seedProfile(uid, user, locale, now) {
  await put(`users/${uid}`, {
    email: str(user.email),
    displayName: str(user.name),
    createdAt: ts(new Date(now.getTime() - 200 * DAY_MS)),
    lastLoginAt: ts(now),
    preferences: map({
      baseCurrency: str(locale.base),
      language: str(locale.language),
      dateFormat: str(locale.dateFormat),
      theme: str('light'),
      defaultCategories: { arrayValue: {} },
      onboardingCompleted: bool(true),
      dashboardLayout: map({ order: list(DASHBOARD_ORDER.map(str)) }),
      enableUsageAnalytics: bool(false),
    }),
  });
}

function rowFields(uid, locale, row) {
  const fields = {
    userId: str(uid), type: str(row.type), amount: num(row.amount), currency: str(locale.base),
    amountInBaseCurrency: num(row.amount), exchangeRate: num(1), baseCurrency: str(locale.base),
    categoryId: str(row.cat), description: str(row.desc),
    date: ts(row.date), createdAt: ts(row.date), updatedAt: ts(row.date), isRecurring: bool(false),
  };
  if (row.share) fields.sharedWith = list([str(`households/${locale.household.id}`)]);
  return fields;
}

/** projectRow's copy of a row in a built-in category, as the app writes it. */
function copyFields(uid, locale, row, createdAt, now) {
  const category = BUILT_INS[row.cat];
  if (!category) throw new Error(`${row.id}: ${row.cat} is not in BUILT_INS`);
  return {
    memberUid: str(uid), sourceId: str(row.id), gen: ts(createdAt), pv: num(PROJECTION_VERSION),
    type: str(row.type), amount: num(row.amount), currency: str(locale.base), date: ts(row.date),
    description: str(row.desc), categoryId: str(row.cat),
    category: map({ name: str(category.name), icon: str(category.icon), color: str(category.color) }),
    bucket: str(row.cat), bucketGroup: str(category.group),
    updatedAt: ts(now),
  };
}

/**
 * One membership as HouseholdService's create (the owner) or accept (a
 * joiner) commits it: the member document and the account's index entry.
 */
async function seedMembership(locale, uid, user, role, createdAt, joinedAt) {
  const hid = locale.household.id;
  const member = {
    uid: str(uid), displayName: str(user.name), role: str(role), since: ts(createdAt), joinedAt: ts(joinedAt),
  };
  if (role === 'member') member.inviteId = str(`${hid}_${uid}`);
  await put(`households/${hid}/members/${uid}`, member);
  await put(`users/${uid}/households/${hid}`, {
    since: ts(createdAt), role: str(role), name: str(locale.household.name), joinedAt: ts(joinedAt),
  });
}

async function seedLocale(locale, now) {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  const spread = (i, count) =>
    new Date(monthStart.getTime() + ((now.getTime() - monthStart.getTime()) * (i + 1)) / (count + 1));

  const ownerIdp = await signIn(locale.owner);
  const partnerIdp = await signIn(locale.partner);
  const uid = ownerIdp.localId;
  const partnerUid = partnerIdp.localId;
  await seedProfile(uid, locale.owner, locale, now);
  await seedProfile(partnerUid, locale.partner, locale, now);

  const createdAt = new Date(now.getTime() - 60 * DAY_MS);
  const hid = locale.household.id;
  await put(`households/${hid}`, { name: str(locale.household.name), ownerId: str(uid), createdAt: ts(createdAt) });
  await seedMembership(locale, uid, locale.owner, 'owner', createdAt, createdAt);
  await seedMembership(locale, partnerUid, locale.partner, 'member', createdAt, new Date(createdAt.getTime() + 2 * HOUR_MS));

  const current = locale.thisMonth.map(([cat, desc, amount, flags], i) => ({
    id: `landing-now-${String(i + 1).padStart(2, '0')}`, cat, desc, amount,
    type: flags.income ? 'income' : 'expense', share: !!flags.share, date: spread(i, locale.thisMonth.length),
  }));
  const earlier = locale.lastMonth.map(([cat, desc, amount, flags], i) => ({
    id: `landing-last-${String(i + 1).padStart(2, '0')}`, cat, desc, amount,
    type: flags.income ? 'income' : 'expense', share: false,
    date: new Date(lastMonthStart.getFullYear(), lastMonthStart.getMonth(), flags.day, 12 + (i % 7)),
  }));
  for (const row of [...current, ...earlier]) {
    await put(`users/${uid}/transactions/${row.id}`, rowFields(uid, locale, row));
    if (row.share) await put(`households/${hid}/ledger/${uid}_${row.id}`, copyFields(uid, locale, row, createdAt, now));
  }

  const theirs = locale.partnerRows.map(([cat, desc, amount], i) => ({
    id: `landing-shared-${i + 1}`, cat, desc, amount, type: 'expense', share: true,
    date: new Date(spread(i, locale.partnerRows.length).getTime() + 3 * HOUR_MS),
  }));
  for (const row of theirs) {
    await put(`users/${partnerUid}/transactions/${row.id}`, rowFields(partnerUid, locale, row));
    await put(`households/${hid}/ledger/${partnerUid}_${row.id}`, copyFields(partnerUid, locale, row, createdAt, now));
  }

  const report = [];
  for (const budget of locale.budgets) {
    const spent = cents(current
      .filter((row) => row.type === 'expense' && BUILT_INS[row.cat]?.group === budget.cat)
      .reduce((sum, row) => sum + row.amount, 0));
    await put(`users/${uid}/budgets/${budget.id}`, {
      userId: str(uid), categoryId: str(budget.cat), name: str(budget.name), amount: num(budget.amount),
      currency: str(locale.base), period: str('monthly'), startDate: ts(monthStart),
      spent: num(spent), spentPeriod: str(dayKey(monthStart)), isActive: bool(true), alertThreshold: num(90),
      createdAt: ts(createdAt), updatedAt: ts(now),
    });
    report.push(`${budget.name} ${Math.round((spent / budget.amount) * 100)}%`);
  }

  /**
   * The stored interpretation SearchAnswerHistoryService.create writes for a
   * sum (src/app/models/search-answer.model.ts), over the resolved range of
   * last month, its figure read from the rows above.
   */
  const groceries = earlier.filter((row) => row.cat === 'food_groceries');
  const askedAt = new Date(now.getTime() - 20 * 60 * 1000);
  await put(`users/${uid}/searchAnswers/landing-groceries`, {
    userId: str(uid), schemaVersion: num(2), kind: str('aggregate'), query: str(locale.question),
    operation: str('sum'), limit: num(3),
    scope: map({
      type: str('expense'), categoryId: str('food_groceries'),
      startDate: str(dayKey(lastMonthStart)), endDate: str(dayKey(lastMonthEnd)),
    }),
    baseCurrency: str(locale.base), value: num(cents(groceries.reduce((sum, row) => sum + row.amount, 0))),
    currency: str(locale.base), transactionCount: num(groceries.length), pinned: bool(false),
    computedAt: ts(askedAt), lastUsedAt: ts(askedAt), createdAt: ts(askedAt), updatedAt: ts(askedAt),
  });

  console.log(`${locale.language}: ${locale.owner.name} ${locale.base} uid=${uid}, ${current.length + earlier.length} rows, `
    + `${theirs.length} from ${locale.partner.name}, budgets ${report.join(', ')}`);
  return sessionRecord(locale.owner, ownerIdp);
}

async function main() {
  const outArg = process.argv[2];
  if (!outArg) throw new Error('usage: node seed-landing.mjs <sessions.json outside the repo>');
  const outPath = realish(outArg);
  /** The records carry live refresh tokens for the emulator accounts. */
  const holder = repoRoots().find((root) => outPath === root || outPath.startsWith(root + path.sep));
  if (holder) throw new Error(`refusing to write sessions inside the repository (${holder}): ${outPath}`);

  const now = new Date();
  const sessions = {};
  for (const [code, locale] of Object.entries(LOCALES)) sessions[code] = await seedLocale(locale, now);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.rmSync(outPath, { force: true });
  fs.writeFileSync(outPath, JSON.stringify(sessions, null, 2), { mode: 0o600, flag: 'wx' });
  console.log(`session records for ${Object.keys(sessions).join(', ')} -> ${outPath}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  main().catch((error) => { console.error(error.message); process.exit(1); });
}
