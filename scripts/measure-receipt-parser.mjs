#!/usr/bin/env node
/**
 * Reads the same generated receipts on two versions of the device's text
 * parser and counts what moved (#527, #528, #530, ADR 0188; #524, #525, #526,
 * #529, ADR 0189; #552).
 *
 * A change to `src/app/core/services/receipt-text-parser.ts` is held to one
 * rule before any other: no receipt may newly read silently, which is a wrong
 * amount graded at or over the review bar, a refund read as a purchase with
 * nothing asked about its type, or a purchase read as a credit sure enough to
 * be filed as one (the stricter sense of ADR 0186: `silentStrictly` in
 * receipt-text-parser.battery.spec.ts holds the two type grades, and `judge`
 * here repeats them). The battery holds that for the receipts someone wrote
 * down. This holds it for receipts nobody wrote down: classes built for the
 * rules that have gone wrong before, seeded sets that mix them with the noise
 * a real receipt prints, and one fixed set of the same kind whose receipts no
 * later class changes.
 *
 *   TZ=America/New_York node scripts/measure-receipt-parser.mjs --base origin/main
 *   TZ=America/New_York node scripts/measure-receipt-parser.mjs --base origin/main --day-first
 *   TZ=Asia/Tokyo node scripts/measure-receipt-parser.mjs --base origin/main
 *   TZ=Asia/Tokyo node scripts/measure-receipt-parser.mjs --base origin/main --day-first
 *
 * `--base <ref>` is the version to compare against (default `HEAD`); the other
 * side is the working tree. A run's first line names both as they stood: the
 * ref with the commit it named, and the commit the tree is at, with
 * `modified` where `git status --porcelain` prints anything. A ref moves, so
 * a record that quotes the line still says what was measured. `--seed`,
 * `--per-class`, `--sets` and `--size` change how much is generated; the
 * defaults are the ones the records quote. None of them reaches the fixed
 * set, which every run measures whole.
 * `--day-first` reads an ambiguous date as the day before the month, the way a
 * device outside the US does. The zone is the process's own, so set `TZ`. The
 * clock is held at noon on 30 October 2026, the battery's.
 *
 * Every version is loaded from source text: transpiled with the repository's
 * own TypeScript and imported from a `data:` URL. The parser's one import is a
 * date helper whose own module reaches for the Firestore SDK, so the import
 * line is replaced by the helper's five lines. The model lane's amount grades,
 * `src/app/core/utils/receipt-amount-grade.utils.ts`, are loaded the same way:
 * each of that file's three imports, the parser and two model files, is
 * replaced by the module it names, loaded from the same side. A module loaded
 * so resolves no relative path, so an import the lane's file or either model
 * file keeps once its types are gone, and this loader does not load, is
 * refused by name.
 *
 * The seeded sets grow: each draws from every class the script holds, so a
 * class added changes nearly all of their receipts, and their counts in one
 * record cannot be set beside another's. The fixed set is what can: 40,000
 * mixed receipts at a seed of its own, drawn from the class names written out
 * in `FIXED`, so a class added joins the growing sets and never this one. It
 * is pinned by a sha256 over every receipt's text, split text, amount, kind
 * and figures. A run prints the digest's first twelve characters on its third
 * line and its two rows, named fixed, after the last set, and refuses to
 * measure where the set it generated gives another digest. The receipts are
 * written with no clock, zone, locale or day order, so the digest is one for
 * every run. It pins the receipts, not the ruler: two records' fixed rows
 * compare where both print the same digest and `judge`, `sameAmount`, `count`
 * and the review bar have not changed between them, and the model columns
 * move with the lane besides. A new shape is a new class. An edit that moves
 * a receipt of the fixed set is a re-pin, made on purpose in a commit that
 * says so, and rows printed before it no longer compare with rows after.
 *
 * The exit code is 1 where a receipt newly reads silently in any class,
 * layout or set, the fixed set among them, and 0 otherwise. The last line of
 * a run says it in words, on stdout whatever the code, so a run kept by its
 * stdout alone keeps it: `No receipt newly reads silently.`, or how many
 * newly read silently in every row together and how many of those read right
 * before, `N receipt(s) newly read silently, M of them right before.`, with
 * `none` for M where it is 0. A receipt that read right before and newly
 * reads silently is what no parser change is kept with. One that read wrong
 * and flagged before has lost its flag: the run still exits 1, and a record
 * may accept it by class, layout and count. Right readings newly flagged, and
 * right readings that became wrong and flagged, are counted and printed,
 * never failed: they are costs for a record to state. So are the purchases
 * whose type is newly asked about, and, in the classes that print a date the
 * class knows, the dates read right, lost, and newly read wrong at or over
 * the bar.
 *
 * The model lane is counted by the lane's own `modelAmountGrade`, the function
 * NativeReceiptService grades with: for every distinct figure a receipt
 * prints, a model that answers that figure, and names no currency, is graded
 * beside what the parser read. A wrong answer left at or over the review bar
 * is a silent one. The base side is graded by the base ref's own copy of the
 * lane's file, bound to its own parser and its own model files, where the ref
 * holds one. Where it holds none, both sides are graded by the working
 * tree's. The second line of a run says which. No grade of the lane is
 * written in this script, and the review bar it judges both sides by is read
 * from the working tree's `src/app/models/import-history.model.ts`.
 *
 * `--self-test` proves the generator repeats itself, the loader reads the
 * parser and the lane from a git ref and from the working tree, a lane edited
 * at a ref grades by its own text, an import the loader does not load is
 * refused by name, `sameAmount`, `judge` and `count` answer as the table
 * `RULER` writes out, the counting catches a planted regression, the last line
 * says how many of the newly silent read right before and carries the exit
 * code, the first line names the commit each side stood at, and the fixed
 * set is the one pinned: a class added leaves it as it was, one more draw in
 * a class it holds moves it, and the rows of a run, which `everyRow` gathers,
 * are refused on a set that moved and end with the fixed set's two. CI's
 * static lane runs it. The measurement itself is run by hand, because that
 * lane's checkout is one commit deep and holds no version to compare against.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const ts = createRequire(import.meta.url)('typescript');

const SELF = 'scripts/measure-receipt-parser.mjs';
const PARSER = 'src/app/core/services/receipt-text-parser.ts';
const LANE = 'src/app/core/utils/receipt-amount-grade.utils.ts';
const HISTORY_MODEL = 'src/app/models/import-history.model.ts';
const CURRENCY_MODEL = 'src/app/models/currency.model.ts';
/** What the lane's file imports, as it writes each, and the file that is. */
const LANE_IMPORTS = {
  '../services/receipt-text-parser': PARSER,
  '../../models/import-history.model': HISTORY_MODEL,
  '../../models/currency.model': CURRENCY_MODEL,
};
const DATE_IMPORT = "import { localDateFromParts } from '../utils/transaction-date.utils';";
const DATE_HELPER = `function localDateFromParts(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    return null;
  }
  return date;
}`;

/**
 * The review bar every reading is judged by, on both sides: the app's own,
 * read from the working tree's model file.
 */
const REVIEW_BAR = (await alone(HISTORY_MODEL, sourceInTree(HISTORY_MODEL))).module.VERIFY_FIELD_THRESHOLD;
if (typeof REVIEW_BAR !== 'number') {
  throw new Error(`${SELF}: ${HISTORY_MODEL} exports no VERIFY_FIELD_THRESHOLD number`);
}

const LAYOUTS = ['joined', 'split'];

/**
 * What stands in front of the parser's source: a clock that does not move and
 * a device whose day order is the one asked for. Both shadow the globals
 * inside the loaded module only.
 */
function shim(dayFirst) {
  return `
const __NOW = new globalThis.Date(2026, 9, 30, 12).getTime();
class Date extends globalThis.Date {
  constructor(...args) {
    if (args.length === 0) {
      super(__NOW);
    } else {
      super(...args);
    }
  }
  static now() {
    return __NOW;
  }
}
const Intl = Object.create(globalThis.Intl, {
  DateTimeFormat: {
    value: function (_locale, options) {
      return new globalThis.Intl.DateTimeFormat(${dayFirst ? "'en-GB'" : "'en-US'"}, options);
    },
  },
  supportedValuesOf: { value: key => globalThis.Intl.supportedValuesOf(key) },
  NumberFormat: { value: globalThis.Intl.NumberFormat },
});
`;
}

function transpiled(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

function dataUrl(code) {
  return `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
}

/**
 * A parser from its TypeScript source, with the day order it should assume:
 * its reading function, and the address its module is loaded at, which is
 * what a lane bound to this parser imports.
 */
async function parserModule(source, dayFirst) {
  if (!source.includes(DATE_IMPORT)) {
    throw new Error(`${SELF}: ${PARSER} no longer imports its date helper the way this loader replaces`);
  }
  const url = dataUrl(shim(dayFirst) + transpiled(source.replace(DATE_IMPORT, DATE_HELPER)));
  return { url, parse: (await import(url)).parseReceiptOcrText };
}

/** That parser's reading function, where nothing is bound to its module. */
async function loadParser(source, dayFirst) {
  return (await parserModule(source, dayFirst)).parse;
}

function sourceAt(ref, path = PARSER) {
  return execFileSync('git', ['show', `${ref}:${path}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

function sourceInTree(path = PARSER) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

/** Whether a git ref holds a file at a path of the repository. */
function heldAt(ref, path) {
  const listed = execFileSync('git', ['ls-tree', '--full-tree', '--name-only', ref, '--', path], { encoding: 'utf8' });
  return listed.trim() !== '';
}

/** Every module a transpiled file still imports or re-exports from. */
function importsOf(code) {
  return ts
    .createSourceFile('module.js', code, ts.ScriptTarget.ES2022)
    .statements.filter(
      statement => (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier,
    )
    .map(statement => statement.moduleSpecifier.text);
}

/**
 * A module from its TypeScript source, loaded alone: its address and what it
 * exports. A module loaded from a `data:` URL resolves no relative path, so
 * the only import it may keep once its types are gone is another module this
 * loader has already loaded. Any other is refused here, naming the file and
 * the import, before Node fails on it naming neither.
 */
async function alone(path, source) {
  const code = transpiled(source);
  const unloaded = importsOf(code).filter(name => !name.startsWith('data:'));
  if (unloaded.length > 0) {
    throw new Error(`${SELF}: ${path} imports ${unloaded.join(', ')}, which this loader does not load`);
  }
  const url = dataUrl(code);
  return { url, module: await import(url) };
}

/**
 * The model lane's amount grades from one side's source. `read` answers a
 * path with that side's text of the file, and `parserUrl` is that side's
 * loaded parser. Each import the lane's file is known to take is replaced,
 * where the file takes it, by the module it names: the parser by the one
 * already loaded, a model file by that side's own, loaded alone. Whatever
 * else it imports is refused by name. `grade` is the lane's own
 * `modelAmountGrade` for a model that answers `answer` and names no currency,
 * so the two totals are compared at the parser's currency.
 */
async function loadLane(read, parserUrl) {
  let source = read(LANE);
  for (const [specifier, path] of Object.entries(LANE_IMPORTS)) {
    const imported = `from '${specifier}'`;
    if (source.includes(imported)) {
      const url = path === PARSER ? parserUrl : (await alone(path, read(path))).url;
      source = source.replaceAll(imported, () => `from '${url}'`);
    }
  }
  const { module } = await alone(LANE, source);
  if (typeof module.modelAmountGrade !== 'function') {
    throw new Error(`${SELF}: ${LANE} exports no modelAmountGrade`);
  }
  return { module, grade: (result, answer, text) => module.modelAmountGrade(result, text, answer, '') };
}

/**
 * The lane that grades what a git ref's parser read: the ref's own file,
 * bound to its own parser and its own model files, where the ref holds one.
 * Where it holds none, the working tree's lane as it is already loaded, with
 * the tree's parser and model files behind it, so both sides are graded by
 * one lane. `own` says which.
 */
async function laneAt(ref, parserUrl, treeLane, { held = heldAt, read = sourceAt } = {}) {
  if (!held(ref, LANE)) {
    return { ...treeLane, own: false };
  }
  return { ...(await loadLane(path => read(ref, path), parserUrl)), own: true };
}

/** A small seeded generator: the same seed prints the same receipts. */
function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CURRENCIES = [
  { code: 'USD', sign: '$', decimals: 2, print: text => `$${text}`, spaced: text => `$ ${text}`, trailing: text => `${text} USD`, mark: '.', group: ',' },
  { code: 'EUR', sign: '€', decimals: 2, print: text => `${text} €`, spaced: text => `€ ${text}`, trailing: text => `${text} €`, mark: ',', group: '.' },
  { code: 'JPY', sign: '¥', decimals: 0, print: text => `¥${text}`, spaced: text => `¥ ${text}`, trailing: text => `${text}円`, mark: '.', group: ',' },
  { code: 'KRW', sign: '₩', decimals: 0, print: text => `₩${text}`, spaced: text => `₩ ${text}`, trailing: text => `${text}원`, mark: '.', group: ',' },
];

/**
 * The ways a receipt puts its currency beside a price: the sign glued before
 * it, the sign spaced before it, the code before it, and a sign, a code or the
 * currency's letters after it.
 */
const STYLES = {
  glued: (currency, text) => `${currency.sign}${text}`,
  spaced: (currency, text) => `${currency.sign} ${text}`,
  code: (currency, text) => `${currency.code} ${text}`,
  trailing: (currency, text) => currency.trailing(text),
};

const pad = number => String(number).padStart(2, '0');

/** The ways a receipt prints a date, by the order of its parts. */
const DATE_FORMATS = {
  'm/d/yy': date => `${date.month}/${date.day}/${pad(date.year % 100)}`,
  'mm/dd/yyyy': date => `${pad(date.month)}/${pad(date.day)}/${date.year}`,
  'mm/dd/yy': date => `${pad(date.month)}/${pad(date.day)}/${pad(date.year % 100)}`,
  'dd.mm.yy': date => `${pad(date.day)}.${pad(date.month)}.${pad(date.year % 100)}`,
  'dd.mm.yyyy': date => `${pad(date.day)}.${pad(date.month)}.${date.year}`,
  'dd/mm/yy': date => `${pad(date.day)}/${pad(date.month)}/${pad(date.year % 100)}`,
  'd.m.yy': date => `${date.day}.${date.month}.${pad(date.year % 100)}`,
  'dd-mm-yyyy': date => `${pad(date.day)}-${pad(date.month)}-${date.year}`,
  'mm dd yy': date => `${pad(date.month)} ${pad(date.day)} ${pad(date.year % 100)}`,
  'yyyy-mm-dd': date => `${date.year}-${pad(date.month)}-${pad(date.day)}`,
  'yyyy/mm/dd': date => `${date.year}/${pad(date.month)}/${pad(date.day)}`,
};
const YEAR_LAST_FORMATS = Object.keys(DATE_FORMATS).filter(name => !name.startsWith('yyyy'));
const UNSPACED_YEAR_LAST_FORMATS = YEAR_LAST_FORMATS.filter(name => !name.includes(' '));

const NOTES = {
  USD: [5, 10, 20, 50, 100, 200, 500],
  THB: [20, 50, 100, 500, 1000],
  INR: [20, 50, 100, 200, 500],
  ILS: [20, 50, 100, 200],
  EUR: [5, 10, 20, 50, 100, 200, 500],
  JPY: [500, 1000, 2000, 5000, 10000, 20000, 50000],
  KRW: [1000, 5000, 10000, 50000, 100000],
};

function round(value, decimals) {
  const scale = 10 ** decimals;
  return Math.round(value * scale) / scale;
}

/**
 * The tools one receipt is written with, and the figures it ends up printing.
 * The one way the receipt prints its currency is drawn at its first use, so a
 * class that never asks for it draws nothing and prints what it always did.
 */
function writer(random, currency = CURRENCIES[Math.floor(random() * CURRENCIES.length)]) {
  const printed = new Set();
  const int = (low, high) => low + Math.floor(random() * (high - low + 1));
  const chance = probability => random() < probability;
  const of = list => list[int(0, list.length - 1)];
  /** The digits of an amount, grouped and with cents as the currency prints them. */
  const digits = value => {
    printed.add(round(value, 2));
    const [whole, cents] = value.toFixed(currency.decimals).split('.');
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, currency.group);
    return cents === undefined ? grouped : `${grouped}${currency.mark}${cents}`;
  };
  /** A whole number as a count is printed: bare, and no figure of the money. */
  const count = value => {
    printed.add(value);
    return String(value);
  };
  const price = () =>
    currency.decimals === 0
      ? currency.code === 'KRW'
        ? int(5, 400) * 100
        : int(80, 9800)
      : round(int(50, 9000) / 100, 2);
  const roundPrice = () =>
    currency.decimals === 0 ? int(1, 40) * (currency.code === 'KRW' ? 1000 : 500) : int(1, 30) * 5;
  const noteOver = total => NOTES[currency.code].find(note => note > total) ?? Math.ceil(total / 1000) * 1000 + 1000;
  let style;
  const styled = text => {
    style ??= of(Object.keys(STYLES));
    return STYLES[style](currency, text);
  };
  return {
    currency,
    int,
    chance,
    of,
    price,
    roundPrice,
    noteOver,
    count,
    /** Money beside its sign. */
    money: value => currency.print(digits(value)),
    /** Money printed negative. */
    minus: value => `-${currency.print(digits(value))}`,
    /** Money in accounting parentheses. */
    parens: value => `(${currency.print(digits(value))})`,
    /** Money with no currency mark. */
    bare: value => digits(value),
    /** Money beside its currency the one way this receipt prints it. */
    styled: value => styled(digits(value)),
    /** The same, printed negative. */
    styledMinus: value => `-${styled(digits(value))}`,
    /** A whole price, or one with cents where the currency has them. */
    wholePrice: () => (currency.decimals === 0 ? price() : int(1, 60)),
    /** A day no later than the held clock's: a receipt is never dated ahead. */
    date: () => {
      const year = of([2023, 2024, 2025, 2026]);
      return { year, month: year === 2026 ? int(1, 10) : int(1, 12), day: int(1, 28) };
    },
    /** A date in one of the named formats. */
    dated: (date, formats = YEAR_LAST_FORMATS) => DATE_FORMATS[of(formats)](date),
    /** A sign spaced from a bare whole number on both sides. */
    spacedSign: value => currency.spaced(count(value)),
    tax: value => round(value * 0.08, currency.decimals),
    plus: (a, b) => round(a + b, currency.decimals),
    less: (a, b) => round(a - b, currency.decimals),
    figures: () => [...printed],
    /** The same draws in a currency the class names, for a class that prints its own. */
    printing: named => writer(random, named),
  };
}

const ITEMS = ['Milk', 'Bread', 'Latte', 'Tea', 'Bento', 'Rice', 'Soap', 'Jacket', 'Pen', 'Cake'];

function items(w, howMany) {
  return Array.from({ length: howMany }, () => ({ name: w.of(ITEMS), price: w.price() }));
}

function sum(w, list) {
  return list.reduce((total, item) => w.plus(total, item.price), 0);
}

function receipt(w, lines, amount, kind = 'purchase') {
  return { text: ['Shop', ...lines].join('\n'), amount, kind, figures: w.figures() };
}

/** A receipt whose class knows the date it prints, or (null) that it prints none. */
function dated(made, date) {
  return { ...made, date };
}

function asRefund(made) {
  return { ...made, text: made.text.replace('Shop', 'REFUND'), kind: 'refund' };
}

/** Item lines the way one receipt prints its currency, and what they add up to. */
function styledItems(w, howMany, negative = false) {
  const list = items(w, howMany);
  const lines = list.map(item => {
    const money = negative ? w.styledMinus(item.price) : w.styled(item.price);
    return w.chance(0.35)
      ? `${item.name} ${w.count(w.int(1, 4))} ${money}`
      : w.chance(0.15)
        ? `${item.name} ${w.count(w.int(2, 3))} x ${w.bare(item.price)} ${money}`
        : `${item.name} ${money}`;
  });
  return { lines, total: sum(w, list) };
}

const clock = w => `${pad(w.int(0, 23))}:${pad(w.int(0, 59))}`;

/** A currency that prints its sign glued before a figure with cents, for a class that draws its own. */
const signBefore = (code, sign) => ({
  code,
  sign,
  decimals: 2,
  print: text => `${sign}${text}`,
  spaced: text => `${sign} ${text}`,
  trailing: text => `${text} ${code}`,
  mark: '.',
  group: ',',
});

/**
 * What a receipt prints in four scripts that part a label from its figure
 * with no space: its currency, and its words for a total, an item, a discount,
 * a reference, a tax, cash, change, a regular price or a balance, and a card.
 */
const GLUED_SCRIPTS = [
  {
    currency: signBefore('THB', '฿'),
    totals: ['รวม', 'ยอดรวม', 'รวมทั้งสิ้น', 'ยอดสุทธิ'],
    items: ['ชาเย็น', 'กาแฟ', 'ข้าวผัด', 'นมสด', 'น้ำดื่ม'],
    discounts: ['ส่วนลด', 'คูปอง'],
    references: ['เลขที่', 'โต๊ะ', 'ใบเสร็จ', 'คิว'],
    tax: 'ภาษี',
    cash: 'เงินสด',
    change: 'เงินทอน',
    asides: ['ปกติ', 'คงเหลือ', 'ก่อนลด'],
    card: 'บัตร',
  },
  {
    currency: signBefore('INR', '₹'),
    totals: ['कुल', 'कुल राशि', 'योग'],
    items: ['चाय', 'दूध', 'रोटी', 'कॉफ़ी', 'चावल'],
    discounts: ['छूट', 'कूपन'],
    references: ['बिल', 'रसीद', 'टेबल', 'क्रमांक'],
    tax: 'कर',
    cash: 'नकद',
    change: 'वापसी',
    asides: ['एमआरपी', 'शेष', 'नियमित'],
    card: 'कार्ड',
  },
  {
    currency: signBefore('ILS', '₪'),
    totals: ['סה"כ', 'סך הכל', 'סה״כ לתשלום'],
    items: ['קפה', 'חלב', 'לחם', 'תה', 'עוגה'],
    discounts: ['הנחה', 'קופון'],
    references: ['חשבון', 'קבלה', 'שולחן', 'הזמנה'],
    tax: 'מע"מ',
    cash: 'מזומן',
    change: 'עודף',
    asides: ['יתרה', 'מחיר רגיל', 'במקום'],
    card: 'כרטיס',
  },
  {
    currency: signBefore('USD', '$'),
    totals: ['المجموع', 'الإجمالي', 'الصافي'],
    items: ['قهوة', 'شاي', 'حليب', 'خبز', 'أرز'],
    discounts: ['خصم', 'قسيمة'],
    references: ['فاتورة', 'رقم', 'طاولة', 'إيصال'],
    tax: 'ضريبة',
    cash: 'نقد',
    change: 'الباقي',
    asides: ['السعر', 'الرصيد', 'قبل الخصم'],
    card: 'بطاقة',
  },
];

/** Items in Han characters, and the currency a receipt prints beside them. */
const HAN_ITEMS = { currency: CURRENCIES[2], items: ['緑茶', '牛乳', '弁当', '珈琲', '餃子'] };

const KATAKANA_ITEMS = ['コーヒー', 'バター', 'ミルクティー', 'カレー', 'ハンバーガー', 'サイダー'];
const HIRAGANA_ITEMS = ['おにぎり', 'おちゃ', 'たまご', 'うどん', 'みそしる', 'こーひー', 'かれー', 'みるくてぃー'];

/**
 * The classes. Each is one shape a rule of the parser has to tell from its
 * neighbours, written without regard to which way the parser reads it.
 */
const CLASSES = {
  plain(w) {
    const list = items(w, w.int(1, 3));
    const lines = list.map(item =>
      w.chance(0.3)
        ? `${item.name} ${w.count(w.int(1, 4))} ${w.money(item.price)}`
        : w.chance(0.15)
          ? `Pack of ${w.count(w.of([6, 12, 24]))} ${w.money(item.price)}`
          : `${item.name} ${w.money(item.price)}`,
    );
    const subtotal = sum(w, list);
    if (w.chance(0.5)) {
      const tax = w.tax(subtotal);
      const total = w.plus(subtotal, tax);
      return receipt(w, [...lines, `Subtotal ${w.money(subtotal)}`, `Tax ${w.money(tax)}`, `Total ${w.money(total)}`], total);
    }
    return receipt(w, [...lines, `Total ${w.money(subtotal)}`], subtotal);
  },

  refund(w) {
    const list = items(w, w.int(1, 2));
    const total = sum(w, list);
    const lines = list.map(item => `${item.name} ${w.minus(item.price)}`);
    const totalLine = w.chance(0.5) ? `Total ${w.minus(total)}` : `Total ${w.parens(total)}`;
    const { text, amount, figures } = receipt(w, [...lines, totalLine], total, 'refund');
    return { text: text.replace('Shop', 'REFUND'), amount, kind: 'refund', figures };
  },

  cash(w) {
    const total = w.price();
    const cash = w.noteOver(total);
    return receipt(
      w,
      [`Item ${w.money(total)}`, `Total ${w.money(total)}`, `Cash ${w.money(cash)}`, `Change ${w.money(w.less(cash, total))}`],
      total,
    );
  },

  cashRoundTotal(w) {
    const total = w.roundPrice();
    const cash = w.noteOver(total);
    const lines = w.chance(0.5) ? [`Item ${w.money(total)}`] : [];
    return receipt(
      w,
      [...lines, `Total ${w.money(total)}`, `Cash ${w.money(cash)}`, `Change ${w.money(w.less(cash, total))}`],
      total,
    );
  },

  cashBareTotal(w) {
    const list = items(w, w.int(1, 2));
    const subtotal = sum(w, list);
    const tax = w.tax(subtotal);
    const total = w.plus(subtotal, tax);
    const cash = w.noteOver(total);
    return receipt(
      w,
      [
        ...list.map(item => `${item.name} ${w.count(w.int(1, 3))} ${w.money(item.price)}`),
        `Total ${w.bare(total)}`,
        `Tax ${w.money(tax)}`,
        `Cash ${w.money(cash)}`,
        `Change ${w.money(w.less(cash, total))}`,
      ],
      total,
    );
  },

  cashBareChange(w) {
    const list = items(w, w.int(1, 2));
    const total = sum(w, list);
    const cash = w.noteOver(total);
    return receipt(
      w,
      [
        ...list.map(item => `${item.name} ${w.money(item.price)}`),
        `Total ${w.money(total)}`,
        `Cash ${w.money(cash)}`,
        `Change ${w.bare(w.less(cash, total))}`,
      ],
      total,
    );
  },

  discountMarked(w) {
    return discount(w, w.chance(0.5) ? 'minus' : 'parens');
  },

  discountUnmarked(w) {
    return discount(w, 'money');
  },

  totalAboveParts(w) {
    const subtotal = w.price();
    const tax = w.tax(subtotal);
    const total = w.plus(subtotal, tax);
    const parts = [`Subtotal ${w.money(subtotal)}`, `Tax ${w.money(tax)}`];
    return receipt(w, [`Item ${w.money(subtotal)}`, `Total ${w.money(total)}`, ...(w.chance(0.5) ? parts : parts.reverse())], total);
  },

  totalAboveRoundParts(w) {
    const larger = w.roundPrice() * 9;
    const smaller = w.roundPrice();
    const total = w.plus(larger, smaller);
    const parts = [`Net ${w.money(larger)}`, `Tax ${w.money(smaller)}`];
    return receipt(w, [`Total ${w.money(total)}`, ...(w.chance(0.5) ? parts : parts.reverse())], total);
  },

  totalAboveRateBases(w) {
    const first = w.price();
    const second = w.price();
    const total = w.plus(first, second);
    return receipt(w, [`Total ${w.money(total)}`, `8% base ${w.money(first)}`, `10% base ${w.money(second)}`], total);
  },

  bareTotal(w) {
    const total = w.int(3, 400);
    const tax = round((total * 8) / 108, 2);
    const subtotal = round(total - tax, 2);
    const usd = writer(() => 0, CURRENCIES[0]);
    const between = w.of(['', ' =', ' 8%']);
    const totalLine = `Total ${usd.count(total)}${between} ${usd.money(tax)}`;
    const shape = w.int(0, 2);
    const lines =
      shape === 0
        ? [totalLine, `Tax ${usd.money(tax)}`]
        : shape === 1
          ? [`Item ${usd.money(subtotal)}`, `Subtotal ${usd.money(subtotal)}`, totalLine]
          : [totalLine, `Cash ${usd.money(usd.noteOver(total))}`, `Change ${usd.money(usd.less(usd.noteOver(total), total))}`];
    return receipt(usd, lines, total);
  },

  pricedLines(w) {
    const list = items(w, w.int(1, 3));
    const lines = list.map(item => {
      const shape = w.int(0, 3);
      return shape === 0
        ? `${item.name} ${w.count(w.int(1, 48))} ${w.money(item.price)}`
        : shape === 1
          ? `SKU ${w.count(w.int(1000, 9999))} ${w.money(item.price)}`
          : shape === 2
            ? `${item.name} ${w.count(w.of([250, 500, 750]))}ml ${w.money(item.price)}`
            : `${item.name} ${w.money(item.price)} ${w.count(w.int(1, 9))}`;
    });
    const total = sum(w, list);
    return receipt(w, [...lines, `Total ${w.money(total)}`], total);
  },

  twoItems(w) {
    const list = items(w, 2);
    const total = sum(w, list);
    const lines = list.map(item =>
      w.chance(0.5) ? `${item.name} ${w.count(w.int(1, 24))} ${w.money(item.price)}` : `${item.name} ${w.money(item.price)}`,
    );
    const card = w.chance(0.3) ? [`Card ${w.money(total)}`] : [];
    return receipt(w, [...lines, `Total ${w.money(total)}`, ...card], total);
  },

  spacedSign(w) {
    const list = Array.from({ length: w.int(1, 3) }, () => ({ name: w.of(ITEMS), count: w.int(2, 30), price: w.int(2, 40) }));
    const total = list.reduce((all, item) => all + item.price, 0);
    const lines = list.map(item => `${item.name} ${w.count(item.count)} ${w.spacedSign(item.price)}`);
    const shape = w.int(0, 2);
    const totalLine =
      shape === 0
        ? `Total ${w.spacedSign(total)}`
        : shape === 1
          ? `Total ${w.currency.print(w.count(total))}`
          : `Total ${w.count(list.length)} ${w.spacedSign(total)}`;
    return receipt(w, [...lines, totalLine], total);
  },

  /**
   * A date printed after the total on the total's own line, under each way of
   * printing the currency: the shape where a price starts a run that only
   * looks like a date.
   */
  totalThenDate(w) {
    const refund = w.chance(0.25);
    const { lines, total } = styledItems(w, w.int(1, 2), refund);
    const date = w.date();
    const totalLine = `Total ${refund ? w.styledMinus(total) : w.styled(total)} ${w.dated(date)}`;
    const out = [...(refund || w.chance(0.3) ? [] : lines), totalLine];
    const under = w.int(0, 2);
    if (under === 1 && !refund) {
      const cash = w.noteOver(total);
      out.push(`Cash ${w.styled(cash)}`, `Change ${w.styled(w.less(cash, total))}`);
    }
    if (under === 2) {
      out.push(`Card ${refund ? w.styledMinus(total) : w.styled(total)}`);
    }
    const made = dated(receipt(w, out, total), date);
    return refund ? asRefund(made) : made;
  },

  dateElsewhere(w) {
    const { lines, total } = styledItems(w, w.int(1, 3));
    const date = w.date();
    const printed = w.dated(date, Object.keys(DATE_FORMATS));
    const totalLine = `Total ${w.styled(total)}`;
    const where = w.int(0, 3);
    const out =
      where === 0
        ? [printed, ...lines, totalLine]
        : where === 1
          ? [...lines, `${printed} ${totalLine}`]
          : where === 2
            ? [...lines, totalLine, printed]
            : [`${printed} ${clock(w)}`, ...lines, totalLine];
    return dated(receipt(w, out, total), date);
  },

  cardLineThenDate(w) {
    const total = w.chance(0.5) ? w.wholePrice() : w.price();
    const date = w.date();
    return dated(
      receipt(
        w,
        [
          `Item ${w.styled(total)}`,
          `Total ${w.styled(total)}`,
          `Card ****${w.int(1000, 9999)} ${w.styled(total)} ${w.dated(date)}`,
        ],
        total,
      ),
      date,
    );
  },

  wholePriceThenDate(w) {
    const price = w.currency.decimals === 0 ? w.int(2, 31) * 10 : w.int(2, 31);
    const quantity = w.int(2, 4);
    const total = price * quantity;
    const date = w.date();
    const refund = w.chance(0.3);
    const money = value => (refund ? w.styledMinus(value) : w.styled(value));
    const made = dated(
      receipt(w, [`${w.of(ITEMS)} ${w.count(quantity)} ${money(price)} ${w.dated(date)}`, `Total ${money(total)}`], total),
      date,
    );
    return refund ? asRefund(made) : made;
  },

  yearFirstTwoDigits(w) {
    const date = w.date();
    const mark = w.of(['.', '/', '-']);
    const printed = [pad(date.year % 100), pad(date.month), pad(date.day)].join(mark);
    const refund = w.chance(0.3);
    const { lines, total } = styledItems(w, w.int(1, 2), refund);
    const head = w.chance(0.5) ? `${printed} ${w.currency.code}` : printed;
    const made = dated(receipt(w, [head, ...lines, `Total ${refund ? w.styledMinus(total) : w.styled(total)}`], total), date);
    return refund ? asRefund(made) : made;
  },

  wrappedDate(w) {
    const date = w.date();
    const year = w.chance(0.5) ? String(date.year) : pad(date.year % 100);
    const mark = w.of(['.', '/', '-']);
    const day = pad(date.day);
    const month = pad(date.month);
    const printed = w.of([
      `${day}${mark}${month}${mark}\n${year}`,
      `${day}${mark}${month}\n${mark}${year}`,
      `${day}${mark}${month}\n${year}`,
      `${day}${mark}\n${month}${mark}${year}`,
      `${day}${mark}${month}${mark}\n${year} ${clock(w)}`,
    ]);
    const refund = w.chance(0.3);
    const { lines, total } = styledItems(w, w.int(1, 2), refund);
    const totalLine = `Total ${refund ? w.styledMinus(total) : w.styled(total)}`;
    const out = w.chance(0.5) ? [printed, ...lines, totalLine] : [...lines, `${totalLine} ${printed}`];
    const made = dated(receipt(w, out, total), date);
    return refund ? asRefund(made) : made;
  },

  dateGluedByMark(w) {
    const date = w.date();
    const printed = w.dated(date, ['mm/dd/yy', 'dd.mm.yyyy', 'dd/mm/yy', 'dd.mm.yy', 'dd-mm-yyyy', 'yyyy-mm-dd']);
    const refund = w.chance(0.4);
    const { lines, total } = styledItems(w, w.int(1, 2), refund);
    const head = `${w.of(['Bon', 'No', 'Ref'])} ${w.int(100, 9999)}${w.of(['.', ','])}${printed}`;
    const made = dated(receipt(w, [head, ...lines, `Total ${refund ? w.styledMinus(total) : w.styled(total)}`], total), date);
    return refund ? asRefund(made) : made;
  },

  dateGluedAfterSign(w) {
    const date = w.date();
    const printed = `${w.currency.sign}${w.dated(date, UNSPACED_YEAR_LAST_FORMATS)}`;
    const { lines, total } = styledItems(w, w.int(1, 2));
    const totalLine = `Total ${w.styled(total)}`;
    const where = w.int(0, 2);
    const out =
      where === 0
        ? [printed, ...lines, totalLine]
        : where === 1
          ? [`Date:${printed}`, ...lines, totalLine]
          : [...lines, `${printed} ${totalLine}`];
    return dated(receipt(w, out, total), date);
  },

  noDate(w) {
    const { lines, total } = styledItems(w, w.int(1, 3));
    const traps = [
      () => `TEL ${pad(w.int(1, 9))}-${w.int(10, 99)}-${w.int(10, 99)}`,
      () => `Lot ${w.int(13, 31)}.${pad(w.int(1, 12))}.${w.int(27, 40)}`,
      () => `Art ${w.int(27, 40)}.${pad(w.int(13, 31))}.${pad(w.int(1, 28))}`,
      () => `Ref ${w.int(1000, 9999)}.${w.int(1, 28)}/${w.int(13, 31)}/${w.int(27, 99)}`,
      () => `${w.int(1, 9)} x ${w.int(1, 9)}.${w.int(1, 9)}.\n${w.int(1, 40)} pcs`,
      () => `Kasse ${w.int(1, 31)} ${w.int(13, 31)}.\n${w.int(27, 99)}`,
      () => `${w.int(13, 40)} ${w.int(13, 28)} ${w.int(13, 31)} ${w.int(1, 30)}`,
      () => `Qty ${w.int(13, 31)} ${w.int(13, 28)}.${pad(w.int(1, 12))}`,
      () => `Table ${w.int(1, 30)} Guests ${w.int(1, 9)}`,
      () => `#${w.int(13, 31)}-${w.int(13, 31)}-${w.int(1, 99)}`,
    ];
    const out = [...lines];
    for (let extra = w.int(1, 2); extra > 0; extra--) {
      out.splice(w.int(0, out.length), 0, w.of(traps)());
    }
    out.push(`Total ${w.styled(total)}`);
    return dated(receipt(w, out, total), null);
  },

  unmarkedTotal(w) {
    const list = items(w, w.int(1, 3));
    const subtotal = sum(w, list);
    const tax = w.tax(subtotal);
    const total = w.plus(subtotal, tax);
    const lines = list.map(item =>
      w.chance(0.3) ? `${item.name} ${w.count(w.int(1, 4))} ${w.money(item.price)}` : `${item.name} ${w.money(item.price)}`,
    );
    const shape = w.int(0, 3);
    if (shape === 0) {
      return receipt(w, [...lines, `Tax ${w.money(tax)}`, `Total ${w.bare(total)}`], total);
    }
    if (shape === 1) {
      return receipt(w, [...lines, `Subtotal ${w.money(subtotal)}`, `Total ${w.bare(total)}`, `Tax ${w.money(tax)}`], total);
    }
    if (shape === 2) {
      return receipt(w, [...lines, `Total ${w.bare(subtotal)}`], subtotal);
    }
    return receipt(
      w,
      [...lines, `Subtotal ${w.money(subtotal)}`, `Tax ${w.money(tax)}`, `Total ${w.bare(total)}`, `Card ${w.bare(total)}`],
      total,
    );
  },

  balanceAfterTotal(w) {
    const list = items(w, w.int(1, 2));
    const total = sum(w, list);
    const lines = list.map(item => `${item.name} ${w.money(item.price)}`);
    const balance = w.chance(0.5) ? w.plus(total, w.price()) : w.int(1000, 9999);
    const label = w.of(['Points balance', 'Card balance', 'Balance', 'Points']);
    return receipt(w, [...lines, `Total ${w.money(total)}`, `${label} ${w.bare(balance)}`], total);
  },

  asideRegular(w) {
    const list = items(w, w.int(1, 2));
    const total = sum(w, list);
    const regular = w.plus(total, w.price());
    const lines = list.map(item => `${item.name} ${w.money(item.price)}`);
    const aside = [
      () => `(Reg ${w.money(regular)})`,
      () => `(Reg ${w.money(regular)}`,
      () => `(REG${w.money(regular)})`,
      () => `(${w.money(regular)} reg)`,
      () => `(You saved ${w.money(w.less(regular, total))})`,
    ][w.int(0, 4)]();
    const totalLine = `Total ${w.money(total)}`;
    return receipt(w, w.chance(0.5) ? [...lines, totalLine, aside] : [...lines, aside, totalLine], total);
  },

  asideInclTax(w) {
    const list = items(w, w.int(1, 2));
    const subtotal = sum(w, list);
    const tax = w.tax(subtotal);
    const total = w.plus(subtotal, tax);
    const lines = list.map(item => `${item.name} ${w.money(item.price)}`);
    const last = [
      () => `Total ${w.money(total)} (incl. tax ${w.money(tax)})`,
      () => `Total ${w.money(total)} (incl. tax ${w.money(tax)}`,
      () => `Total (incl. tax ${w.money(total)}`,
    ][w.int(0, 2)]();
    return receipt(w, [...lines, last], total);
  },

  refundAside(w) {
    const list = items(w, w.int(0, 2));
    const total = list.length > 0 ? sum(w, list) : w.price();
    const lines = list.map(item =>
      w.chance(0.5) ? `${item.name} ${w.money(item.price)}` : `${item.name} ${w.minus(item.price)}`,
    );
    const last = [() => `(Total ${w.money(total)})`, () => `(Refund ${w.minus(total)})`, () => w.parens(total)][w.int(0, 2)]();
    return asRefund(receipt(w, [...lines, last], total));
  },

  codeOnly(w) {
    const list = items(w, w.int(1, 3));
    const total = sum(w, list);
    const code = w.currency.code;
    const head = w.of([`15.01.2026 14:32 ${code}`, `2026-01-15 ${code}`, `13.01.25 ${code}`, `14:32 ${code}`, `2026-01-15 09:05 ${code}`]);
    const lines = list.map(item =>
      w.chance(0.3) ? `${item.name} ${w.count(w.int(1, 4))} ${w.bare(item.price)}` : `${item.name} ${w.bare(item.price)}`,
    );
    const out = [head, ...lines, `Total ${w.bare(total)}`];
    if (w.chance(0.5)) {
      const cash = w.noteOver(total);
      out.push(`Cash ${w.bare(cash)}`, `Change ${w.bare(w.less(cash, total))}`);
    }
    return receipt(w, out, total);
  },

  noMarkAtAll(w) {
    const list = items(w, w.int(1, 3));
    const total = sum(w, list);
    const out = [...list.map(item => `${item.name} ${w.bare(item.price)}`), `Total ${w.bare(total)}`];
    if (w.chance(0.5)) {
      const cash = w.noteOver(total);
      out.push(`Cash ${w.bare(cash)}`, `Change ${w.bare(w.less(cash, total))}`);
    }
    return receipt(w, out, total);
  },

  /** A refund whose total prints its minus glued to a Thai, Devanagari, Hebrew or Arabic label. */
  refundGluedLabel(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const signed = w.chance(0.8);
    const money = value => (signed ? w.money(value) : w.bare(value));
    const list = Array.from({ length: w.int(0, 2) }, () => ({ name: w.of(script.items), price: w.price() }));
    const total = list.length > 0 ? sum(w, list) : w.price();
    const shape = w.int(0, 2);
    const lines = list.map(item =>
      shape === 0
        ? `${item.name} ${money(item.price)}`
        : shape === 1
          ? `${item.name} -${money(item.price)}`
          : `${item.name}-${money(item.price)}`,
    );
    return asRefund(receipt(w, [...lines, `${w.of(script.totals)}-${money(total)}`], total));
  },

  /**
   * A purchase in the same four scripts that prints a minus glued to a word:
   * a reference, a discount, or a dash between an item and its price. Its
   * total is printed under them, unmarked.
   */
  purchaseGluedLabel(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const signed = w.chance(0.8);
    const money = value => (signed ? w.money(value) : w.bare(value));
    const list = Array.from({ length: w.int(1, 3) }, () => ({ name: w.of(script.items), price: w.price() }));
    const dashed = w.chance(0.3);
    const lines = list.map(item => `${item.name}${dashed ? '-' : ' '}${money(item.price)}`);
    let total = sum(w, list);
    if (w.chance(0.4)) {
      const saving = round(Math.max(total * (w.int(5, 60) / 100), 0.01), 2);
      total = w.less(total, saving);
      lines.push(`${w.of(script.discounts)}-${money(saving)}`);
    }
    if (w.chance(0.6)) {
      lines.unshift(`${w.of(script.references)}-${w.count(w.int(1, 99999))}`);
    }
    return receipt(w, [...lines, `${w.of(script.totals)} ${money(total)}`], total);
  },

  /** A purchase of one Thai item a dash joins to its price, with no total printed. */
  purchaseLoneDashThai(any) {
    return loneDash(any, GLUED_SCRIPTS[0]);
  },

  /** The same in Devanagari. */
  purchaseLoneDashDevanagari(any) {
    return loneDash(any, GLUED_SCRIPTS[1]);
  },

  /** The same in Hebrew. */
  purchaseLoneDashHebrew(any) {
    return loneDash(any, GLUED_SCRIPTS[2]);
  },

  /** The same in Arabic. */
  purchaseLoneDashArabic(any) {
    return loneDash(any, GLUED_SCRIPTS[3]);
  },

  /** The same in Han characters, which ADR 0185 already reads a glued minus after. */
  purchaseLoneDashHan(any) {
    return loneDash(any, HAN_ITEMS);
  },

  /** A refund whose total stands in parentheses with the receipt's currency code, after the figure or before it. */
  refundCodeParens(w) {
    const { code } = w.currency;
    const coded = value => `${w.bare(value)} ${code}`;
    const list = items(w, w.int(0, 2));
    const total = list.length > 0 ? sum(w, list) : w.price();
    const minus = w.chance(0.5) ? '-' : '';
    const lines = list.map(item => `${item.name} ${minus}${coded(item.price)}`);
    const last = w.chance(0.7) ? `(${coded(total)})` : `(${code} ${w.bare(total)})`;
    return asRefund(receipt(w, [...lines, w.chance(0.8) ? `Total ${last}` : last], total));
  },

  /**
   * A purchase that prints a figure and a currency code in parentheses: its
   * total again, a discount, its tax, or its total in another currency, with
   * the receipt's own money printed with the code or with the sign.
   */
  purchaseCodeParens(w) {
    const { code } = w.currency;
    const coded = value => `${w.bare(value)} ${code}`;
    const list = items(w, w.int(1, 3));
    const subtotal = sum(w, list);
    const shape = w.int(0, 4);
    if (shape === 4) {
      const lines = list.map(item => `${item.name} ${w.money(item.price)}`);
      const other = CURRENCIES.find(each => each.code !== code && each.decimals === 2);
      const note = w.plus(subtotal, w.tax(subtotal)).toFixed(2);
      return receipt(w, [...lines, `Total ${w.money(subtotal)} (${note} ${other.code})`], subtotal);
    }
    const lines = list.map(item => `${item.name} ${coded(item.price)}`);
    if (shape === 0) {
      return receipt(w, [...lines, `Total ${coded(subtotal)}`, `Card (${coded(subtotal)})`], subtotal);
    }
    if (shape === 1) {
      const saving = round(Math.max(subtotal * (w.int(5, 60) / 100), 0.01), w.currency.decimals);
      const total = w.less(subtotal, saving);
      return receipt(w, [...lines, `Discount (${coded(saving)})`, `Total ${coded(total)}`], total);
    }
    if (shape === 2) {
      const tax = w.tax(subtotal);
      const total = w.plus(subtotal, tax);
      return receipt(w, [...lines, `Tax (${coded(tax)})`, `Total ${coded(total)}`], total);
    }
    const foreign = w.currency.code === 'JPY' ? '16.04 EUR' : '2,480 JPY';
    return receipt(w, [...lines, `Total ${coded(subtotal)} (${foreign})`], subtotal);
  },

  /** A refund whose total stands in accounting parentheses with a space inside one of them or both. */
  refundSpacedParens(w) {
    const list = items(w, w.int(0, 2));
    const total = list.length > 0 ? sum(w, list) : w.price();
    const lines = list.map(item => `${item.name} ${w.chance(0.5) ? w.money(item.price) : w.minus(item.price)}`);
    const last = spacedParens(w, total);
    return asRefund(receipt(w, [...lines, w.chance(0.8) ? `Total ${last}` : last], total));
  },

  /**
   * A purchase that prints parentheses with a space inside: its total again, a
   * discount, its tax, a count beside each price, or the total with no
   * currency mark.
   */
  purchaseSpacedParens(w) {
    const list = items(w, w.int(1, 3));
    const subtotal = sum(w, list);
    const shape = w.int(0, 4);
    const lines = list.map(item =>
      shape === 3 ? `${item.name} ( ${w.count(w.int(1, 48))} ) ${w.money(item.price)}` : `${item.name} ${w.money(item.price)}`,
    );
    if (shape === 0) {
      return receipt(w, [...lines, `Total ${w.money(subtotal)}`, `Card ${spacedParens(w, subtotal)}`], subtotal);
    }
    if (shape === 1) {
      const saving = round(Math.max(subtotal * (w.int(5, 60) / 100), 0.01), w.currency.decimals);
      const total = w.less(subtotal, saving);
      return receipt(w, [...lines, `Discount ${spacedParens(w, saving)}`, `Total ${w.money(total)}`], total);
    }
    if (shape === 2) {
      const tax = w.tax(subtotal);
      const total = w.plus(subtotal, tax);
      return receipt(w, [...lines, `Tax ${spacedParens(w, tax)}`, `Total ${w.money(total)}`], total);
    }
    if (shape === 3) {
      return receipt(w, [...lines, `Total ${w.money(subtotal)}`], subtotal);
    }
    return receipt(w, [...lines, `Total ${w.money(subtotal)}`, `Points ( ${w.count(w.int(1000, 9999))} )`], subtotal);
  },

  /** A refund of a thousand or more whose total stands in accounting parentheses, its digits grouped with a plain space. */
  refundSpaceGrouped(w) {
    const list = Array.from({ length: w.int(0, 2) }, () => ({ name: w.of(ITEMS), price: thousands(w) }));
    const total = list.length > 0 ? sum(w, list) : thousands(w);
    const lines = list.map(item => `${item.name} ${w.chance(0.5) ? w.money(item.price) : w.minus(item.price)}`);
    const last = spaceGrouped(w, total);
    return asRefund(receipt(w, [...lines, w.chance(0.8) ? `Total ${last}` : last], total));
  },

  /**
   * A purchase that prints digits and spaces in parentheses: its total or a
   * discount grouped with plain spaces, a quantity and a unit price joined by
   * a mark, a size, or a phone number.
   */
  purchaseSpaceGrouped(w) {
    const list = Array.from({ length: w.int(1, 2) }, () => ({ name: w.of(ITEMS), price: thousands(w) }));
    const subtotal = sum(w, list);
    const shape = w.int(0, 4);
    const lines = list.map(item => {
      const count = w.int(2, 9);
      const unit = round(item.price / count, w.currency.decimals);
      const aside =
        shape === 2
          ? ` (${w.count(count)} ${w.of(['x', '×', '@'])} ${w.bare(unit)})`
          : shape === 3
            ? ` (${w.int(1, 9)} ${pad(w.int(1, 9))}0 ${w.of(['ml', 'g'])})`
            : '';
      return `${item.name}${aside} ${w.money(item.price)}`;
    });
    if (shape === 0) {
      return receipt(w, [...lines, `Total ${w.money(subtotal)}`, `Card ${spaceGrouped(w, subtotal)}`], subtotal);
    }
    if (shape === 1) {
      const saving = round(subtotal * (w.int(20, 60) / 100), w.currency.decimals);
      const total = w.less(subtotal, saving);
      return receipt(w, [...lines, `Discount ${spaceGrouped(w, saving)}`, `Total ${w.money(total)}`], total);
    }
    const phone = shape === 4 ? [`Tel (${w.int(100, 999)} ${w.int(100, 999)} ${w.int(100, 999)})`] : [];
    return receipt(w, [...phone, ...lines, `Total ${w.money(subtotal)}`], subtotal);
  },

  /**
   * A purchase whose line prints a count and a price of three digits in
   * parentheses with only a space between them, (2 150,00 €), before what the
   * two make. The total printed under it is smaller than the two read as one
   * figure, or, where another item is dearer, larger.
   */
  purchaseCountedPrice(w) {
    const { sign, code } = w.currency;
    const list = Array.from({ length: w.int(1, 3) }, (_, index) => {
      const many = w.int(2, 9);
      const unit = w.currency.decimals === 0 ? w.int(100, 999) : round(w.int(10000, 99999) / 100, 2);
      return index === 0 || w.chance(0.3)
        ? { many, unit, price: round(many * unit, 2) }
        : { price: w.chance(0.2) ? thousands(w) : w.price() };
    });
    const total = sum(w, list);
    const lines = list.map(item => {
      if (item.many === undefined) {
        return `${w.of(ITEMS)} ${w.money(item.price)}`;
      }
      const text = `${w.count(item.many)} ${w.bare(item.unit)}`;
      const aside = w.of([`(${text} ${sign})`, `(${text} ${sign})`, `(${text}${sign})`, `(${text} ${code})`]);
      return `${w.of(ITEMS)} ${aside} ${w.money(item.price)}`;
    });
    return receipt(w, [...lines, `Total ${w.money(total)}`], total);
  },

  /**
   * A refund whose round total, printed negative, is what two of its items
   * printed with no minus add up to: a sum cash and its change make too.
   */
  refundRoundTotal(w) {
    const total = w.roundPrice();
    const first = round(total * (w.int(20, 80) / 100) + (w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals);
    const lines = [first, w.less(total, first)].map(price => `${w.of(ITEMS)} ${w.money(price)}`);
    const last = [() => w.parens(total), () => `(Refund ${w.minus(total)})`, () => `Total ${w.minus(total)}`, () => `Total ${w.parens(total)}`];
    return asRefund(receipt(w, [...lines, w.of(last)()], total));
  },

  /** A purchase paid in cash whose cash, or whose change, is printed negative. */
  purchaseNegativeCash(w) {
    const total = w.chance(0.3) ? w.roundPrice() : w.price();
    const cash = w.noteOver(total);
    const change = w.less(cash, total);
    const lines = w.chance(0.5) ? [`Item ${w.money(total)}`] : [];
    const paid = w.of([
      () => [`Cash ${w.minus(cash)}`, `Change ${w.money(change)}`],
      () => [`Cash ${w.parens(cash)}`, `Change ${w.money(change)}`],
      () => [`Cash ${w.money(cash)}`, `Change ${w.minus(change)}`],
    ])();
    return receipt(w, [...lines, `Total ${w.money(total)}`, ...paid], total);
  },

  /**
   * A discount printed negative under two or three items whose dearest is not
   * the first, with no subtotal, a tax under it or none.
   */
  discountLaterItem(w) {
    const list = items(w, w.int(2, 3)).sort((a, b) => a.price - b.price);
    if (list.length === 3 && w.chance(0.5)) {
      list.push(...list.splice(1, 1));
    }
    const subtotal = sum(w, list);
    const saving = round(Math.max(subtotal * (w.int(5, 80) / 100), w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals);
    const after = w.less(subtotal, saving);
    const tax = w.chance(0.3) ? w.tax(after) : 0;
    const total = w.plus(after, tax);
    return receipt(
      w,
      [
        ...list.map(item => `${item.name} ${w.money(item.price)}`),
        `${w.of(['Coupon', 'Discount', 'Points'])} ${w.chance(0.5) ? w.minus(saving) : w.parens(saving)}`,
        ...(tax > 0 ? [`Tax ${w.money(tax)}`] : []),
        `Total ${w.money(total)}`,
      ],
      total,
    );
  },

  /**
   * A purchase whose gift card or points are taken off under its total: what
   * is left to pay is printed below them, and the total stands above.
   */
  paidPartByCard(w) {
    const list = items(w, w.int(1, 3));
    const total = sum(w, list);
    const part = w.chance(0.3) ? total : round(Math.max(total * (w.int(10, 90) / 100), w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals);
    const left = w.less(total, part);
    return receipt(
      w,
      [
        ...list.map(item => `${item.name} ${w.money(item.price)}`),
        `Total ${w.money(total)}`,
        `${w.of(['Gift card', 'Points'])} ${w.chance(0.5) ? w.minus(part) : w.parens(part)}`,
        ...(left > 0 ? [`Card ${w.money(left)}`] : []),
        ...(w.chance(0.3) ? [`Points left ${w.money(w.price())}`] : []),
      ],
      total,
    );
  },

  /**
   * A purchase paid in cash that prints its currency beside the cash and never
   * beside the total's own figure or the change: the total bare, or bare over
   * its tax on one line, whole or with cents.
   */
  cashBareBoth(w) {
    const whole = w.chance(0.5);
    const total = whole ? w.wholePrice() : w.price();
    const cash = w.noteOver(total);
    const change = w.less(cash, total);
    const text = value => (whole ? w.count(value) : w.bare(value));
    const tax = w.chance(0.4) ? ` ${w.money(round(Math.max(total * 0.08, w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals))}` : '';
    return receipt(w, [`Total ${text(total)}${tax}`, `Cash ${w.money(cash)}`, `Change ${text(change)}`], total);
  },

  /**
   * A round total between two bare whole numbers that are no money, the table
   * above it and the guests below, half of the time ones that add up to it.
   */
  tableAndGuests(w) {
    const total = w.currency.decimals === 0 ? w.int(1, 40) * 100 : w.int(1, 12) * 5;
    const table = w.int(1, Math.min(total - 1, 60));
    const guests = w.chance(0.5) ? total - table : w.int(1, 12);
    const items = w.chance(0.5) ? [`${w.of(ITEMS)} ${w.money(total)}`] : [];
    return receipt(
      w,
      [`Table ${w.count(table)}`, ...items, `Total ${w.money(total)}`, `Guests ${w.count(guests)}`],
      total,
    );
  },

  /**
   * A purchase whose tax stands in labelled parentheses on a line that ends in
   * a bare whole number that is no money: points, a loyalty or a slip number.
   */
  bareAfterAside(w) {
    const list = items(w, w.int(1, 3));
    const total = sum(w, list);
    const aside = `(${w.of(['IVA 5%', 'incl. tax', 'Tax'])} ${w.money(w.tax(total))})`;
    const label = w.of(['Points', 'No.', 'Stamps', 'Member']);
    const number = w.chance(0.5) ? w.int(1, 999) : w.int(1000, 99999);
    return receipt(
      w,
      [
        ...(w.chance(0.5) ? list.map(item => `${item.name} ${w.money(item.price)}`) : []),
        `Total ${w.money(total)}`,
        `${aside} ${label} ${w.count(number)}`,
      ],
      total,
    );
  },

  /**
   * A purchase whose bare whole-number total ends the line after its tax in
   * labelled parentheses: the tax inside the total or on top of it, its items
   * above it or not, one of them bought twice now and then, a subtotal or not.
   */
  bareTotalAfterAside(w) {
    const list = Array.from({ length: w.int(1, 3) }, () => ({ name: w.of(ITEMS), price: w.wholePrice() }));
    if (w.chance(0.3)) {
      list.push(list[0]);
    }
    const subtotal = sum(w, list);
    const onTop = w.chance(0.4);
    const tax = onTop
      ? Math.max(Math.round(subtotal * 0.08), 1)
      : round(Math.max(subtotal * 0.08, w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals);
    const total = onTop ? subtotal + tax : subtotal;
    return receipt(
      w,
      [
        ...(w.chance(0.7) ? list.map(item => `${item.name} ${w.money(item.price)}`) : []),
        ...(w.chance(0.3) ? [`Subtotal ${w.money(subtotal)}`] : []),
        `Total (${onTop ? '+' : 'incl.'} tax ${w.money(tax)}) ${w.count(total)}`,
      ],
      total,
    );
  },

  /**
   * A purchase that prints a code of four digits that could be a year before
   * a price with no currency mark, Ref 2025 1.10, and no date, or its date
   * elsewhere, above the code or below it.
   */
  yearLikeCode(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const price = round(w.int(1, 12) + w.int(1, 28) / 100, 2);
    const more = items(w, w.int(0, 1));
    const total = w.plus(price, sum(w, more));
    const money = w.chance(0.5) ? w.money : w.bare;
    const lines = [
      `${w.of(['Ref', 'Art.', 'Item', 'No.'])} ${w.int(2010, 2026)} ${w.bare(price)}`,
      ...more.map(item => `${item.name} ${money(item.price)}`),
      `Total ${money(total)}`,
    ];
    if (w.chance(0.5)) {
      return dated(receipt(w, lines, total), null);
    }
    const date = w.date();
    const printed = w.dated(date, ['yyyy-mm-dd', 'yyyy/mm/dd', 'mm/dd/yyyy', 'dd.mm.yyyy']);
    return dated(receipt(w, w.chance(0.5) ? [printed, ...lines] : [...lines, printed], total), date);
  },

  /** A purchase whose date prints its year apart from its month and day, 2026 1.15, or parts all three with spaces. */
  yearSpacedDate(w) {
    const { lines, total } = styledItems(w, w.int(1, 2));
    const date = w.date();
    const mark = w.of(['.', '.', ' ']);
    const month = w.chance(0.5) ? pad(date.month) : String(date.month);
    return dated(receipt(w, [`${date.year} ${month}${mark}${pad(date.day)}`, ...lines, `Total ${w.styled(total)}`], total), date);
  },

  /**
   * A purchase that prints how many items it holds in parentheses before a
   * total whose sign or code follows it, Summe (2) 12,10 €, and no date. The
   * count, the whole part and the cents could be a day, a month and a year.
   * Its tax may be printed under it.
   */
  countedTotal(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const money = value => w.currency.trailing(w.bare(value));
    const total = dateLikePrice(w);
    const first = round(total * (w.int(20, 80) / 100), 2);
    const list = w.chance(0.5) ? [total] : [first, w.less(total, first)];
    return dated(
      receipt(
        w,
        [
          ...(w.chance(0.7) ? list.map(price => `${w.of(ITEMS)} ${money(price)}`) : []),
          `${w.of(['Summe', 'Total', 'Gesamt'])} (${w.count(w.chance(0.7) ? list.length : w.int(1, 12))}) ${money(total)}`,
          ...(w.chance(0.2) ? [`MwSt ${money(w.tax(total))}`] : []),
        ],
        total,
      ),
      null,
    );
  },

  /**
   * A purchase that prints how many of each item in parentheses before the
   * item's price, the same way, and takes a saving off them or none: marked
   * negative, or printed with no mark of its own.
   */
  countedItems(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const money = value => w.currency.trailing(w.bare(value));
    const list = Array.from({ length: w.int(1, 3) }, () => ({ name: w.of(ITEMS), price: w.chance(0.8) ? dateLikePrice(w) : w.price() }));
    const lines = list.map(item => `${item.name} (${w.count(w.int(1, 12))}) ${money(item.price)}`);
    let total = sum(w, list);
    const shape = w.int(0, 2);
    if (shape > 0) {
      const saving = round(Math.max(total * (w.int(5, 60) / 100), 0.01), 2);
      total = w.less(total, saving);
      lines.push(shape === 1 ? `Coupon -${money(saving)}` : `You saved ${money(saving)}`);
    }
    return dated(receipt(w, [...lines, `Total ${money(total)}`], total), null);
  },

  /**
   * A purchase whose total is a bare whole number and whose tax inside it,
   * printed under it, is the one figure beside a currency mark: 合計 3点 980
   * over 内税 ¥72.
   */
  bareTotalOverTax(w) {
    const total = w.currency.decimals === 0 ? w.int(100, 9800) : w.int(3, 400);
    const rate = w.of([5, 8, 10, 19]);
    const tax = round(Math.max((total * rate) / (100 + rate), w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals);
    const counted = w.chance(0.5) ? ` ${w.count(w.int(1, 9))}${w.of(['点', ' items', 'x'])}` : '';
    return receipt(w, [`Total${counted} ${w.count(total)}`, `Tax ${w.money(tax)}`], total);
  },

  /**
   * A purchase of one marked value under a bare whole number that is no money:
   * a store, a table or a slip number, and the total, its item above it or not.
   */
  numberOverTotal(w) {
    const total = w.chance(0.5) ? w.wholePrice() : w.price();
    const label = w.of(['Store', 'Table', 'No.', 'Register']);
    const item = w.chance(0.3) ? [`${w.of(ITEMS)} ${w.money(total)}`] : [];
    return receipt(w, [`${label} ${w.count(w.int(1, 999))}`, ...item, `Total ${w.money(total)}`], total);
  },

  /**
   * A purchase paid in cash as a recogniser returns two columns: the labels
   * first, the cash and the change beside their signs, and then the price
   * column, each sign of it read as a middle dot. A subtotal and a tax or none.
   */
  signsAsDots(w) {
    const list = items(w, w.int(1, 3));
    const subtotal = sum(w, list);
    const tax = w.chance(0.5) ? w.tax(subtotal) : 0;
    const total = w.plus(subtotal, tax);
    const cash = w.noteOver(total);
    const before = value => `${w.currency.sign}${w.bare(value)}`;
    const column = [...list.map(item => item.price), ...(tax > 0 ? [subtotal, tax] : []), total];
    return receipt(
      w,
      [
        ...list.map(item => item.name),
        ...(tax > 0 ? ['Subtotal', 'Tax'] : []),
        'Total',
        `Cash ${before(cash)}`,
        `Change ${before(w.less(cash, total))}`,
        ...column.map(value => `·${w.bare(value)}`),
      ],
      total,
    );
  },

  /**
   * A purchase whose list is bulleted with middle dots, each glued to the
   * line's count or its code or set apart from its name, over a total that is
   * round now and then, paid in cash or not.
   */
  bulletedItems(w) {
    const list = Array.from({ length: w.int(1, 3) }, () => ({ name: w.of(ITEMS), price: w.chance(0.5) ? w.roundPrice() : w.price() }));
    const total = sum(w, list);
    const lines = list.map(item =>
      w.chance(0.3)
        ? `· ${item.name} ${w.money(item.price)}`
        : `·${w.count(w.chance(0.6) ? w.int(1, 40) : w.int(100, 9999))} ${item.name} ${w.money(item.price)}`,
    );
    const cash = w.noteOver(total);
    const paid = w.chance(0.5) ? [`Cash ${w.money(cash)}`, `Change ${w.money(w.less(cash, total))}`] : [];
    return receipt(w, [...lines, `Total ${w.money(total)}`, ...paid], total);
  },

  /**
   * A purchase with a column of bulleted whole numbers that are no money, the
   * points, the table and the guests among them, over or under its money, its
   * item printed or not. Half of the time one of them and what is saved, taxed
   * or charged add up to the total.
   */
  bulletedNumbers(w) {
    const total = w.chance(0.7) ? w.roundPrice() : w.price();
    const share = total * (w.int(5, 60) / 100);
    const price = w.chance(0.5) ? round(Math.max(share, 1), w.currency.decimals) : Math.max(Math.round(share), 1);
    const item = w.chance(0.5) ? [`${w.of(ITEMS)} ${w.money(total)}`] : [];
    const lines = [...item, `Total ${w.money(total)}`, `${w.of(['Saved', 'Tax', 'Card fee'])} ${w.money(price)}`];
    const column = Array.from({ length: w.int(2, 5) }, () => `·${w.count(w.int(1, 999))}`);
    const rest = w.less(total, price);
    if (w.chance(0.5) && Number.isInteger(rest) && rest > 0) {
      column.splice(w.int(0, column.length), 0, `·${w.count(rest)}`);
    }
    return receipt(w, w.chance(0.5) ? [...lines, ...column] : [...column, ...lines], total);
  },

  /**
   * A purchase that leads from each label to its figure with middle dots, the
   * figures printed with their signs, with none, or with one on the total
   * alone, paid in cash or not.
   */
  dottedLeaders(w) {
    const list = items(w, w.int(1, 3));
    const total = sum(w, list);
    const cash = w.noteOver(total);
    const shape = w.int(0, 2);
    const leader = (label, text) => `${label} ${'·'.repeat(w.int(1, 6))}${w.chance(0.5) ? ' ' : ''}${text}`;
    const money = value => (shape === 0 ? w.money(value) : w.bare(value));
    const paid = w.chance(0.5)
      ? [leader('Cash', shape === 2 ? w.money(cash) : money(cash)), leader('Change', shape === 2 ? w.money(w.less(cash, total)) : money(w.less(cash, total)))]
      : [];
    return receipt(
      w,
      [...list.map(item => leader(item.name, money(item.price))), leader('Total', shape === 2 ? w.money(total) : money(total)), ...paid],
      total,
    );
  },

  /** A refund in the same four scripts whose sign is drawn for each line, so its total prints one or its items do. */
  refundGluedPerLine(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const money = value => (w.chance(0.5) ? w.money(value) : w.bare(value));
    const list = Array.from({ length: w.int(1, 2) }, () => ({ name: w.of(script.items), price: w.price() }));
    const total = sum(w, list);
    const lines = list.map(item => `${item.name} ${money(item.price)}`);
    return asRefund(receipt(w, [...lines, `${w.of(script.totals)}-${money(total)}`], total));
  },

  /**
   * A purchase in the same four scripts that joins its total to the label with
   * a dash, its items joined so or not, the sign drawn for each line, a tax or
   * the cash and its change under it, joined so as well.
   */
  purchaseDashedTotal(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const money = value => (w.chance(0.7) ? w.money(value) : w.bare(value));
    const list = Array.from({ length: w.int(1, 3) }, () => ({ name: w.of(script.items), price: w.price() }));
    const total = sum(w, list);
    const mark = w.chance(0.5) ? '-' : ' ';
    const lines = list.map(item => `${item.name}${mark}${money(item.price)}`);
    const cash = w.noteOver(total);
    const after = w.of([
      () => [],
      () => [`${script.tax}-${money(w.tax(total))}`],
      () => [`${script.cash}-${money(cash)}`, `${script.change}-${money(w.less(cash, total))}`],
    ])();
    return receipt(w, [...lines, `${w.of(script.totals)}-${money(total)}`, ...after], total);
  },

  /**
   * A purchase in the same four scripts whose total is printed apart from its
   * label, and whose cash is joined to its own with a dash: round or not, its
   * change joined so or not.
   */
  purchaseDashedCash(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const total = w.chance(0.5) ? w.roundPrice() : w.price();
    const cash = w.noteOver(total);
    const lines = w.chance(0.5) ? [`${w.of(script.items)} ${w.money(total)}`] : [];
    return receipt(
      w,
      [
        ...lines,
        `${w.of(script.totals)} ${w.money(total)}`,
        `${script.cash}-${w.money(cash)}`,
        `${script.change}${w.chance(0.5) ? '-' : ' '}${w.money(w.less(cash, total))}`,
      ],
      total,
    );
  },

  /**
   * A purchase in the same four scripts with a whole number glued to a word on
   * a line that prints a price: a size, a card's digits, a queue number.
   */
  purchaseNumberedLine(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const list = Array.from({ length: w.int(1, 2) }, () => ({ name: w.of(script.items), price: w.price() }));
    const total = sum(w, list);
    const glued = w.int(0, list.length);
    const label = (word, index) => (index === glued ? `${word}-${w.count(w.int(1, 9999))}` : word);
    const lines = list.map((item, index) => `${label(item.name, index)} ${w.money(item.price)}`);
    return receipt(w, [...lines, `${label(w.of([...script.totals, ...script.references]), list.length)} ${w.money(total)}`], total);
  },

  /**
   * A Hebrew purchase that joins a one-letter word to a figure with a hyphen,
   * as the language spells it before a number: a total or a payment of so
   * much, or so many for so much.
   */
  purchaseHebrewPrefix(any) {
    const script = GLUED_SCRIPTS[2];
    const w = any.printing(script.currency);
    const list = Array.from({ length: w.int(1, 3) }, () => ({ name: w.of(script.items), price: w.price() }));
    const lines = list.map(item =>
      w.chance(0.3) ? `${item.name} ${w.count(w.int(2, 5))} ב-${w.money(item.price)}` : `${item.name} ${w.money(item.price)}`,
    );
    const total = sum(w, list);
    const paid = w.of(['סה"כ לתשלום ב-', 'שולם ב-', 'סה"כ ל-', 'סה"כ ']);
    return receipt(w, [...lines, `${paid}${w.money(total)}`], total);
  },

  /**
   * A purchase whose own total is printed in parentheses with the receipt's
   * code, or with a space inside them: alone, under its items and a tax, or
   * as a second currency under a total whose own mark is no sign.
   */
  purchaseTotalInParens(w) {
    const { code } = w.currency;
    const coded = w.chance(0.5);
    const held = value => (coded ? w.of([`(${w.bare(value)} ${code})`, `(${code} ${w.bare(value)})`]) : spacedParens(w, value));
    const money = value => (coded ? `${w.bare(value)} ${code}` : w.money(value));
    const list = items(w, w.int(0, 2));
    const subtotal = list.length > 0 ? sum(w, list) : w.price();
    const lines = list.map(item => `${item.name} ${money(item.price)}`);
    if (list.length === 0 && w.chance(0.4)) {
      const own = round(subtotal * (w.int(150, 900) / 100), 2);
      return receipt(w, [`Total ${w.bare(own)} ${w.of(['zł', 'лв', 'kr'])}`, held(subtotal)], own);
    }
    const tax = w.chance(0.4) ? w.tax(subtotal) : 0;
    return receipt(
      w,
      [...lines, ...(tax > 0 ? [`Tax ${money(tax)}`] : []), `Total ${held(w.plus(subtotal, tax))}`],
      w.plus(subtotal, tax),
    );
  },

  /**
   * A purchase that prints something other than its total in those two prints:
   * the cash over its change, the tax over its net, or the regular price.
   */
  purchaseOtherInParens(w) {
    const { code } = w.currency;
    const coded = w.chance(0.5);
    const held = value => (coded ? w.of([`(${w.bare(value)} ${code})`, `(${code} ${w.bare(value)})`]) : spacedParens(w, value));
    const money = value => (coded ? `${w.bare(value)} ${code}` : w.money(value));
    const total = w.chance(0.4) ? w.roundPrice() : w.price();
    const cash = w.noteOver(total);
    const tax = w.tax(total);
    const lines = w.of([
      () => [`Total ${money(total)}`, `Cash ${held(cash)}`, `Change ${money(w.less(cash, total))}`],
      () => [`Total ${money(total)}`, `Tax ${held(tax)}`, `Net ${money(w.less(total, tax))}`],
      () => [`Item ${held(w.plus(total, w.price()))} ${money(total)}`, `Total ${money(total)}`],
    ])();
    return receipt(w, lines, total);
  },

  /**
   * A purchase that prints a figure of a thousand or more, grouped with a
   * plain space, in accounting parentheses beside a smaller total: a regular
   * price above it or on its item's line, a balance under it with the items it
   * came from above or not, or the total in another currency.
   */
  purchaseGroupedBeside(w) {
    const list = Array.from({ length: w.int(0, 3) }, () => ({ name: w.of(ITEMS), price: w.chance(0.5) ? thousands(w) : w.price() }));
    const total = list.length > 0 ? sum(w, list) : w.price();
    const other = round(w.of([Math.max(total, 1000) * (w.int(102, 300) / 100), total + 1000 + w.price()]), w.currency.decimals);
    const held = spaceGrouped(w, other);
    const lines = list.map(item => `${item.name} ${w.money(item.price)}`);
    const last = `Total ${w.money(total)}`;
    return receipt(
      w,
      w.of([
        () => [...lines, `Was ${held}`, last],
        () => [...lines, last, `Balance ${held}`],
        () => [`Item ${held} ${w.money(total)}`, last],
        () => [...lines, `${last} ${held.replace(w.currency.sign, w.currency.sign === '€' ? '₴' : '€')}`],
      ])(),
      total,
    );
  },

  /** A refund whose total prints its minus glued to a katakana label. */
  refundKatakanaLabel(any) {
    return kanaRefund(any, ['トータル', 'ゴウケイ', 'ヘンキン'], KATAKANA_ITEMS);
  },

  /** The same after a hiragana label. */
  refundHiraganaLabel(any) {
    return kanaRefund(any, ['ごうけい', 'おかえし', 'へんきん'], HIRAGANA_ITEMS);
  },

  /** A purchase of katakana items whose last long-vowel mark a recogniser returns as a hyphen. */
  purchaseKatakanaItem(any) {
    return kanaPurchase(any, KATAKANA_ITEMS);
  },

  /** The same with hiragana item names, five of eight of which end in no long vowel. */
  purchaseHiraganaItem(any) {
    return kanaPurchase(any, HIRAGANA_ITEMS);
  },

  /**
   * A purchase in the four scripts that prints a regular price or a balance
   * larger than its total in labelled parentheses, joined to its word with a
   * dash, a colon or a space: beside an item, beside the total or under it.
   */
  purchaseDashedAside(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const list = Array.from({ length: w.int(1, 2) }, () => ({ name: w.of(script.items), price: w.price() }));
    const total = sum(w, list);
    const aside = `(${w.of(script.asides)}${w.of(['-', '-', ':', ' '])}${w.money(w.plus(total, w.price()))})`;
    const lines = list.map(item => `${item.name} ${w.money(item.price)}`);
    const last = `${w.of(script.totals)} ${w.money(total)}`;
    return receipt(
      w,
      w.of([
        () => [`${list[0].name} ${aside} ${w.money(list[0].price)}`, ...lines.slice(1), last],
        () => [...lines, `${last} ${aside}`],
        () => [...lines, last, aside],
      ])(),
      total,
    );
  },

  /**
   * A purchase whose total stands in a print a refund's does too, a dash that
   * joins it to its label, its code in parentheses or a space inside them, and
   * whose card line prints it negative.
   */
  purchaseDoubtfulCard(any) {
    return doubtfulCard(doubtfulPrint(any));
  },

  /** A refund printed the same. */
  refundDoubtfulCard(any) {
    return asRefund(doubtfulCard(doubtfulPrint(any)));
  },

  /** A purchase that takes a discount off its items over a total in one of those prints, or joins its items to their prices with a dash. */
  purchaseDoubtfulDiscount(any) {
    return doubtfulDiscount(doubtfulPrint(any));
  },

  /** A refund printed the same. */
  refundDoubtfulDiscount(any) {
    return asRefund(doubtfulDiscount(doubtfulPrint(any)));
  },

  /** A refund whose total stands in parentheses with the receipt's code and a space inside them. */
  refundCodeSpacedParens(w) {
    const list = items(w, w.int(0, 2));
    const total = list.length > 0 ? sum(w, list) : w.price();
    const lines = list.map(item => `${item.name} ${w.bare(item.price)} ${w.currency.code}`);
    return asRefund(receipt(w, [...lines, `Total ${codeSpacedParens(w, total)}`], total));
  },

  /** A purchase that prints its total so, its tax or a discount so, or its total again so. */
  purchaseCodeSpacedParens(w) {
    const money = value => `${w.bare(value)} ${w.currency.code}`;
    const list = items(w, w.int(1, 3));
    const subtotal = sum(w, list);
    const lines = list.map(item => `${item.name} ${money(item.price)}`);
    const tax = w.tax(subtotal);
    const saving = round(Math.max(subtotal * (w.int(5, 60) / 100), 0.01), w.currency.decimals);
    const [out, total] = w.of([
      () => [[...lines, `Total ${codeSpacedParens(w, subtotal)}`], subtotal],
      () => [[...lines, `Total ${money(subtotal)}`, `Card ${codeSpacedParens(w, subtotal)}`], subtotal],
      () => [[...lines, `Tax ${codeSpacedParens(w, tax)}`, `Total ${money(w.plus(subtotal, tax))}`], w.plus(subtotal, tax)],
      () => [[...lines, `Discount ${codeSpacedParens(w, saving)}`, `Total ${money(w.less(subtotal, saving))}`], w.less(subtotal, saving)],
    ])();
    return receipt(w, out, total);
  },

  /**
   * A refund in the four scripts that prints a tax beside its sign over a
   * total joined to its label with a dash, the total's sign printed or not.
   */
  refundGluedOverTax(any) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    const total = w.price();
    const last = w.chance(0.7) ? w.bare(total) : w.money(total);
    return asRefund(receipt(w, [`${script.tax} ${w.money(w.tax(total))}`, `${w.of(script.totals)}-${last}`], total));
  },

  /**
   * A purchase whose items come to a regular price or a subtotal printed in
   * accounting parentheses, its groups of three parted by a plain space, over
   * the smaller total a reduction leaves, the reduction printed or not.
   */
  purchaseGroupedSum(w) {
    const list = Array.from({ length: w.int(2, 3) }, () => ({ name: w.of(ITEMS), price: w.chance(0.6) ? thousands(w) : w.price() }));
    list[0].price = thousands(w);
    const whole = sum(w, list);
    const saving = round(whole * (w.int(5, 50) / 100), w.currency.decimals);
    const total = w.less(whole, saving);
    const lines = list.map(item => `${item.name} ${w.money(item.price)}`);
    const cut = w.chance(0.5) ? [`Discount ${w.minus(saving)}`] : [];
    return receipt(w, [...lines, `${w.of(['Was', 'Subtotal', 'Regular'])} ${spaceGrouped(w, whole)}`, ...cut, `Total ${w.money(total)}`], total);
  },

  /**
   * A purchase of one item that prints a count of one before its price of
   * three digits in parentheses, (1 250,00 €), and its card line negative, with
   * no total, or a larger regular price in labelled parentheses beside it.
   */
  purchaseCountOfOne(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const price = round(w.int(10000, 99999) / 100, 2);
    const { sign } = w.currency;
    const held = `(1 ${sign === '€' ? `${w.bare(price)} €` : `${w.bare(price)} ${sign}`})`;
    const item = `${w.of(ITEMS)} ${held}`;
    return receipt(
      w,
      w.of([
        () => [item, `Card ${w.minus(price)}`],
        () => [`${item} (Reg ${w.money(w.plus(price, 1000 + w.price()))})`, `Total ${w.money(price)}`],
      ])(),
      price,
    );
  },

  /**
   * A purchase whose own total stands in one of the prints a refund shares and
   * that prints a larger balance under it or a larger regular price over it,
   * in accounting parentheses, its groups of three parted by a plain space.
   */
  purchaseGroupedDoubtful(any) {
    const { w, names, money, total: last } = doubtfulPrint(any);
    const total = w.price();
    const held = `${w.of(names)} ${spaceGrouped(w, round(Math.max(total, 1000) * (w.int(102, 300) / 100), w.currency.decimals))}`;
    const item = w.chance(0.3) ? [`${w.of(names)} ${money(total)}`] : [];
    return receipt(w, w.chance(0.5) ? [...item, held, last(total)] : [...item, last(total), held], total);
  },

  /**
   * A purchase that prints a balance or a regular price after its total, a
   * count in parentheses before it and its sign or code after it: Total 5,00 €
   * over Saldo (3) 11,20 €.
   */
  countedAside(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const money = value => w.currency.trailing(w.bare(value));
    const total = w.price();
    const lines = w.chance(0.5) ? [`${w.of(ITEMS)} ${money(total)}`] : [];
    const last = `Total ${w.chance(0.7) ? money(total) : w.bare(total)}`;
    const aside = `${w.of(['Saldo', 'Points', 'statt', 'Balance'])} (${w.count(w.int(1, 12))}) ${money(dateLikePrice(w))}`;
    return dated(receipt(w, [...lines, last, aside], total), null);
  },

  /**
   * A purchase that counts its items or its total in parentheses, over a saving
   * and a total that print no sign, or paid with cash of twice the total.
   */
  countedOverBare(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const money = value => w.currency.trailing(w.bare(value));
    if (w.chance(0.5)) {
      const total = w.of([5, 10, 5, 10, 2.5, 7.5]);
      const cash = total * 2;
      const lines = [`${w.of(ITEMS)} (${w.count(2)}) ${money(total)}`, `Total (${w.count(2)}) ${money(total)}`];
      return dated(receipt(w, [...lines, `Cash ${money(cash)}`, `Change ${money(w.less(cash, total))}`], total), null);
    }
    const price = dateLikePrice(w);
    const saving = round(Math.max(price * (w.int(5, 60) / 100), 0.01), 2);
    const total = w.less(price, saving);
    return dated(
      receipt(w, [`${w.of(ITEMS)} (${w.count(w.int(1, 12))}) ${money(price)}`, `Discount ${w.bare(saving)}`, `Total ${w.bare(total)}`], total),
      null,
    );
  },

  /**
   * A purchase whose date prints its year apart, 2026 1.15, at the start of a
   * line, and another date elsewhere: when a member joined, a lot, a best
   * before.
   */
  yearSpacedBesideDate(w) {
    const { lines, total } = styledItems(w, w.int(1, 2));
    const date = w.date();
    const month = w.chance(0.5) ? pad(date.month) : String(date.month);
    const own = `${date.year} ${month}.${pad(date.day)}`;
    const other = `${w.of(['Member since', 'Lot', 'Licence'])} ${w.dated({ ...w.date(), year: w.int(2015, 2022) }, ['yyyy-mm-dd', 'mm/dd/yyyy', 'dd.mm.yyyy', 'dd.mm.yy'])}`;
    const out = [own, ...lines, `Total ${w.styled(total)}`];
    return dated(receipt(w, w.chance(0.7) ? [...out, other] : [other, ...out], total), date);
  },

  /** A refund whose total printed negative stands between two bare numbers that come to it: a register and a store. */
  refundBetweenNumbers(w) {
    const total = w.currency.decimals === 0 ? w.roundPrice() : w.int(2, 30) * 5;
    const first = w.int(1, total - 1);
    const second = w.chance(0.5) ? total - first : w.int(1, 200);
    return asRefund(
      receipt(w, [`Register ${w.count(first)}`, `Total ${w.minus(total)}`, `Store ${w.count(second)}`], total),
    );
  },

  /**
   * A purchase paid in cash that prints its total again after the change, a tax
   * rate or a count of its items in parentheses before it: Brutto (7%) 10,00 €
   * under Rückgeld 40,00 €.
   */
  countedAfterCash(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const money = value => w.currency.trailing(w.bare(value));
    const total = w.chance(0.6) ? w.int(1, 12) : dateLikePrice(w);
    const cash = w.noteOver(total);
    const held = w.chance(0.5) ? `${w.count(w.of([5, 7, 19]))}%` : w.count(w.int(1, 12));
    const lines = w.chance(0.4) ? [`${w.of(ITEMS)} ${money(total)}`] : [];
    return dated(
      receipt(
        w,
        [
          ...lines,
          `Total ${money(total)}`,
          `Cash ${money(cash)}`,
          `Change ${money(w.less(cash, total))}`,
          `${w.of(['Brutto', 'Umsatz', 'Artikel'])} (${held}) ${money(total)}`,
        ],
        total,
      ),
      null,
    );
  },

  /**
   * A purchase that prints a saving or a tip under its total and then what the
   * two come to, a count in parentheses before it: Summe 10,00 € and Sie sparen
   * 2,10 € over statt (2) 12,10 €.
   */
  countedRegular(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const money = value => w.currency.trailing(w.bare(value));
    const whole = dateLikePrice(w);
    const part = round(Math.max(whole * (w.int(5, 45) / 100), 0.01), 2);
    const total = w.less(whole, part);
    return dated(
      receipt(
        w,
        [
          `Total ${money(total)}`,
          `${w.of(['You saved', 'Tip', 'Old balance'])} ${money(part)}`,
          `${w.of(['Regular', 'Table', 'New balance'])} (${w.count(w.int(1, 12))}) ${money(whole)}`,
        ],
        total,
      ),
      null,
    );
  },

  /**
   * A purchase that prints a saving or an old balance under its total and then
   * what the two come to, in accounting parentheses, its groups of three parted
   * by a plain space: a regular price or a new balance.
   */
  purchaseGroupedRegular(w) {
    const whole = w.currency.decimals === 0 ? w.int(1000, 3000) : round(w.int(100000, 300000) / 100, 2);
    const part = round(whole * (w.int(5, 40) / 100), w.currency.decimals);
    const total = w.less(whole, part);
    const [saved, regular] = w.of([
      ['You saved', 'Regular'],
      ['Old balance', 'New balance'],
    ]);
    return receipt(w, [`Total ${w.money(total)}`, `${saved} ${w.money(part)}`, `${regular} ${spaceGrouped(w, whole)}`], total);
  },

  /** A refund whose total is printed negative over a balance in accounting parentheses, its groups of three parted by a plain space. */
  refundGroupedBalance(w) {
    const total = w.chance(0.5) ? w.price() : w.wholePrice();
    const balance = w.currency.decimals === 0 ? w.int(1000, 9000) : round(w.int(100000, 900000) / 100, 2);
    const last = w.of([w.minus(total), w.parens(total), `▲${w.money(total)}`]);
    return asRefund(receipt(w, [`Total ${last}`, `Balance ${spaceGrouped(w, balance)}`], total));
  },

  /**
   * A purchase of a dear item and one of three digits printed as a count of one
   * and its price in parentheses, (1 410,00 €), a discount under the two.
   */
  purchaseCountedUnderDearer(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const { sign } = w.currency;
    const dear = round(w.int(110000, 400000) / 100, 2);
    const price = round(w.int(10000, 99900) / 100, 2);
    const saving = round((dear + price) * (w.int(5, 60) / 100), 2);
    const total = w.less(w.plus(dear, price), saving);
    const lines = [`${w.of(ITEMS)} ${w.money(dear)}`, `${w.of(ITEMS)} (1 ${sign === '€' ? `${w.bare(price)} €` : `${sign}${w.bare(price)}`})`];
    return receipt(w, [...(w.chance(0.7) ? lines : lines.reverse()), `Discount ${w.minus(saving)}`, `Total ${w.money(total)}`], total);
  },

  /**
   * A refund whose total is a whole number printed negative with no currency
   * mark, beside a balance on its line in accounting parentheses, its groups of
   * three parted by a plain space.
   */
  refundBareBesideGrouped(w) {
    const total = w.int(100, 3000);
    const balance = w.currency.decimals === 0 ? w.int(1000, 9000) : round(w.int(100000, 900000) / 100, 2);
    const label = w.chance(0.5) ? 'Balance ' : '';
    return asRefund(receipt(w, [`Total -${w.count(total)} ${label}${spaceGrouped(w, balance)}`], total));
  },

  /**
   * A purchase that prints a count and a unit price of three digits in
   * parentheses, parted by a space, (1 118 KRW), and its total as a bare whole
   * number, on the item's line as well or not.
   */
  purchaseCountedUnitBare(w) {
    const unit = w.int(100, 999);
    const count = w.chance(0.6) ? 1 : w.int(2, 9);
    const { sign, code, decimals, mark } = w.currency;
    w.count(count);
    w.count(unit);
    const cents = decimals > 0 && w.chance(0.5) ? `${mark}00` : '';
    const held = `(${count} ${unit}${cents} ${w.of([sign, code])})`;
    const total = count * unit;
    const item = `${w.of(ITEMS)} ${held}${w.chance(0.6) ? ` ${w.count(total)}` : ''}`;
    return receipt(w, [item, `Total ${w.count(total)}`], total);
  },

  /**
   * A purchase whose total is a bare whole number after its tax in parentheses,
   * under its items, a subtotal of them or none, and a discount: Tea $53.00,
   * Subtotal $53.00, Coupon -$7.00, Total (Tax $3.68) 46.
   */
  taxAsideDiscount(w) {
    const total = w.currency.decimals === 0 ? w.int(100, 9800) : w.int(3, 180);
    const saving = w.currency.decimals === 0 ? w.int(10, total) : w.chance(0.5) ? w.int(1, total) : w.price();
    const whole = w.plus(total, saving);
    const first = round(whole * (w.int(20, 80) / 100), w.currency.decimals);
    const list = w.chance(0.5) ? [whole] : [first, w.less(whole, first)];
    const spaced = w.chance(0.2);
    const lines = list.map(price => `${w.of(ITEMS)} ${spaced ? spacedParens(w, price) : w.money(price)}`);
    const subtotal = w.chance(0.5) ? [`Subtotal ${w.money(whole)}`] : [];
    return receipt(
      w,
      [...lines, ...subtotal, `Coupon ${w.minus(saving)}`, `Total (Tax ${w.money(w.tax(total))}) ${w.count(total)}`],
      total,
    );
  },

  /**
   * A purchase whose total is a bare whole number after its tax in parentheses,
   * over cash printed twice and a change with no mark: Total (Tax $3.68) 46,
   * Paid $50.00, Cash $50.00, Change 4.
   */
  taxAsideCashTwice(w) {
    const total = w.currency.decimals === 0 ? w.int(100, 9800) : w.int(3, 180);
    const cash = w.noteOver(total);
    const lines = w.chance(0.3) ? [`${w.of(ITEMS)} ${w.money(w.price())}`] : [];
    const paid = w.chance(0.8) ? [`Paid ${w.money(cash)}`] : [];
    return receipt(
      w,
      [...lines, `Total (Tax ${w.money(w.tax(total))}) ${w.count(total)}`, ...paid, `Cash ${w.money(cash)}`, `Change ${w.count(cash - total)}`],
      total,
    );
  },

  /**
   * A purchase whose date prints its year apart after a word on its line, Date
   * 2026 1.15, and under it another date, or a card's digits and an amount that
   * could be one: EC-Karte (1234) 11,24 €.
   */
  yearSpacedLabelled(any) {
    const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[1]]));
    const money = value => w.currency.trailing(w.bare(value));
    const date = w.date();
    const total = dateLikePrice(w);
    const month = w.chance(0.5) ? pad(date.month) : String(date.month);
    const own = `${w.of(['Date', 'Datum', '日付'])} ${date.year} ${month}.${pad(date.day)}`;
    const other = { ...w.date(), year: w.int(2015, 2022) };
    const under = w.of([
      () => `Card (${w.count(w.int(1000, 9999))}) ${money(total)}`,
      () => `Member since ${w.dated(other, ['yyyy-mm-dd', 'yyyy/mm/dd'])}`,
      () => `Member since ${w.dated(other, ['mm/dd/yyyy', 'dd.mm.yyyy', 'dd.mm.yy'])}`,
    ])();
    return dated(receipt(w, [own, `Total ${money(total)}`, under], total), date);
  },

  /**
   * A purchase in Hebrew or Arabic paid in cash whose change, and now and then
   * its cash, is printed negative after an invisible mark that sets the
   * direction of the text.
   */
  purchaseDirectionMarks(any) {
    const script = any.of([GLUED_SCRIPTS[2], GLUED_SCRIPTS[3]]);
    const w = any.printing(script.currency);
    const total = w.chance(0.5) ? w.roundPrice() : w.price();
    const cash = w.noteOver(total);
    const mark = w.of(['\u200E', '\u200F']);
    const lines = w.chance(0.5) ? [`${w.of(script.items)} ${w.money(total)}`] : [];
    const change = w.less(cash, total);
    return receipt(
      w,
      [
        ...lines,
        `${w.of(script.totals)} ${w.money(total)}`,
        `${script.cash} ${w.chance(0.2) ? `${mark}-` : ''}${w.money(cash)}`,
        `${script.change} ${mark}-${w.chance(0.6) ? w.bare(change) : w.money(change)}`,
      ],
      total,
    );
  },
};

/** Money in parentheses with the receipt's code and a space against one of them or both. */
function codeSpacedParens(w, value) {
  const money = w.chance(0.7) ? `${w.bare(value)} ${w.currency.code}` : `${w.currency.code} ${w.bare(value)}`;
  return w.of([`( ${money} )`, `( ${money})`, `(${money} )`]);
}

/**
 * The tools of a receipt whose total stands in one of the prints a purchase
 * and a refund share: its writer, its item names, its labels for a discount,
 * a tax and a card, how it prints money, and the total's own line.
 */
function doubtfulPrint(any) {
  if (any.chance(0.5)) {
    const script = any.of(GLUED_SCRIPTS);
    const w = any.printing(script.currency);
    return {
      w,
      names: script.items,
      labels: { discount: script.discounts[0], tax: script.tax, card: script.card, total: script.totals[0] },
      money: w.money,
      minus: w.minus,
      total: value => `${w.of(script.totals)}-${w.money(value)}`,
      dashes: true,
    };
  }
  const w = any;
  const { code } = w.currency;
  const coded = w.chance(0.5);
  const money = value => (coded ? `${w.bare(value)} ${code}` : w.money(value));
  return {
    w,
    names: ITEMS,
    labels: { discount: 'Coupon', tax: 'Tax', card: 'VISA', total: 'Total' },
    money,
    minus: value => `-${money(value)}`,
    total: value => `Total ${coded ? w.of([`(${w.bare(value)} ${code})`, `(${code} ${w.bare(value)})`]) : spacedParens(w, value)}`,
    dashes: false,
  };
}

/** Items or none, a total in one of those prints, and a card line that prints it negative. */
function doubtfulCard({ w, names, labels, money, minus, total: last }) {
  const list = Array.from({ length: w.int(0, 2) }, () => ({ name: w.of(names), price: w.price() }));
  const total = list.length > 0 ? sum(w, list) : w.price();
  return receipt(w, [...list.map(item => `${item.name} ${money(item.price)}`), last(total), `${labels.card} ${minus(total)}`], total);
}

/** Items, a discount printed negative, a tax or none, the total in one of those prints, and a card line or none. */
function doubtfulDiscount({ w, names, labels, money, minus, total: last, dashes }) {
  const list = Array.from({ length: w.int(1, 2) }, () => ({ name: w.of(names), price: w.price() }));
  const subtotal = sum(w, list);
  const saving = round(Math.max(subtotal * (w.int(5, 60) / 100), w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals);
  const after = w.less(subtotal, saving);
  const tax = w.chance(0.3) ? w.tax(after) : 0;
  const total = w.plus(after, tax);
  const joined = dashes && w.chance(0.4);
  return receipt(
    w,
    [
      ...list.map(item => `${item.name}${joined ? '-' : ' '}${money(item.price)}`),
      `${labels.discount} ${minus(saving)}`,
      ...(tax > 0 ? [`${labels.tax} ${money(tax)}`] : []),
      joined && w.chance(0.5) ? `${labels.total} ${money(total)}` : last(total),
      ...(w.chance(0.3) ? [`${labels.card} ${w.chance(0.5) ? minus(total) : money(total)}`] : []),
    ],
    total,
  );
}

/** A price whose whole part could be a month and its cents a two-digit year. */
function dateLikePrice(w) {
  return round(w.int(1, 12) + w.int(10, 25) / 100, 2);
}

/** One item of a script, a dash and its price, the sign printed or not. */
function loneDash(any, { currency, items: names }) {
  const w = any.printing(currency);
  const price = w.price();
  return receipt(w, [`${w.of(names)}-${w.chance(0.8) ? w.money(price) : w.bare(price)}`], price);
}

/** A refund whose items are printed with a space and whose total has its minus glued to a kana label. */
function kanaRefund(any, totals, names) {
  const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[2]]));
  const list = Array.from({ length: w.int(0, 2) }, () => ({ name: w.of(names), price: w.price() }));
  const total = list.length > 0 ? sum(w, list) : w.price();
  const minus = w.chance(0.5) ? '-' : '';
  const lines = list.map(item => `${item.name} ${minus}${w.money(item.price)}`);
  return asRefund(receipt(w, [...lines, `${w.of(totals)}-${w.money(total)}`], total));
}

/** A purchase whose item names run into their prices, a name's last long-vowel mark read as a hyphen, with or without a total. */
function kanaPurchase(any, names) {
  const w = any.printing(any.of([CURRENCIES[0], CURRENCIES[2]]));
  const list = Array.from({ length: w.int(1, 2) }, () => ({ name: w.of(names), price: w.price() }));
  const total = sum(w, list);
  const lines = list.map(item => `${item.name.replace(/ー$/u, '-')}${w.money(item.price)}`);
  const printed = list.length > 1 || w.chance(0.5) ? [`合計 ${w.money(total)}`] : [];
  return receipt(w, [...lines, ...printed], total);
}

/** Money in accounting parentheses with a space against the opening one, the closing one or both. */
function spacedParens(w, value) {
  const money = w.chance(0.5) ? w.money(value) : w.chance(0.5) ? `${w.currency.sign}${w.bare(value)}` : `${w.bare(value)} ${w.currency.sign}`;
  return w.of([`( ${money} )`, `( ${money})`, `(${money} )`]);
}

/** A price of a thousand or more. */
function thousands(w) {
  return w.currency.decimals === 0 ? w.int(1000, 98000) : round(w.int(100000, 1990000) / 100, 2);
}

/** Money in accounting parentheses, its groups of three parted by a plain space, beside its sign or its code. */
function spaceGrouped(w, value) {
  const { sign, code, group } = w.currency;
  const text = w.bare(value).split(group).join(' ');
  return w.of([`(${text} ${sign})`, `(${text} ${sign})`, `(${sign}${text})`, `(${text} ${code})`]);
}

/** Items, an optional subtotal, a saving printed one of three ways, an optional tax, the total. */
function discount(w, form) {
  const list = items(w, w.int(1, 2));
  const subtotal = sum(w, list);
  const saving = round(Math.max(subtotal * (w.int(5, 60) / 100), w.currency.decimals === 0 ? 1 : 0.01), w.currency.decimals);
  const label = w.of(['Coupon', 'Discount', 'Gift card', 'Deposit', 'Points', 'You saved']);
  const after = w.less(subtotal, saving);
  const lines = list.map(item =>
    w.chance(0.3) ? `${item.name} ${w.count(w.int(1, 3))} ${w.money(item.price)}` : `${item.name} ${w.money(item.price)}`,
  );
  if (w.chance(0.5)) {
    lines.push(`Subtotal ${w.money(subtotal)}`);
  }
  lines.push(`${label} ${w[form](saving)}`);
  let total = after;
  if (w.chance(0.4)) {
    const tax = w.tax(after);
    total = w.plus(after, tax);
    lines.push(`Tax ${w.money(tax)}`);
  }
  lines.push(`Total ${w.money(total)}`);
  if (w.chance(0.2)) {
    lines.push(`Card ${w.money(total)}`);
  }
  return receipt(w, lines, total);
}

const NOISE = [
  clock,
  w => `2026-${pad(w.int(1, 10))}-${pad(w.int(1, 28))}`,
  w => `${pad(w.int(1, 10))}/${pad(w.int(1, 28))}/${w.of(['25', '26', '2026'])}`,
  w => `VISA ****${w.int(1000, 9999)}`,
  w => `TEL 03-${w.int(1000, 9999)}-${w.int(1000, 9999)}`,
  w => `No. ${w.int(100000, 999999)}`,
];

/** A line that ends in a date's mark, and one that starts with it: the two halves of a wrapped date. */
const WRAPS_ON = /\d[./-]$/;
const WRAPPED_FROM = /^[./-]\d/;

/**
 * One receipt of a seeded set: any class, with the lines a real receipt
 * prints around its money, and now and then with every currency sign gone.
 * The class is drawn from `names` and written by `table`: a growing set draws
 * from every class the table holds, the fixed set from the names it froze.
 */
function mixed(random, table = CLASSES, names = Object.keys(table)) {
  const w = writer(random);
  const made = table[w.of(names)](w);
  const lines = made.text.split('\n');
  for (let extra = w.int(0, 3); extra > 0; extra--) {
    const at = w.int(1, lines.length);
    const line = w.of(NOISE)(w);
    if (!WRAPS_ON.test(lines[at - 1]) && !WRAPPED_FROM.test(lines[at] ?? '')) {
      lines.splice(at, 0, line);
    }
  }
  const text = lines.join('\n');
  return { ...made, date: undefined, text: w.chance(0.1) ? text.replace(/\s?[$€¥₩]\s?/gu, ' ').replace(/ +/g, ' ') : text };
}

/** Every line that is not an ISO date line becomes its label and its last figure, as the battery splits them. */
function split(text) {
  return text
    .split('\n')
    .map(line => {
      const parts = /^(.*\S)\s+(\S*\d\S*)$/u.exec(line);
      return parts && !/^\d{4}-\d\d-\d\d/.test(line) ? `${parts[1]}\n${parts[2]}` : line;
    })
    .join('\n');
}

/**
 * The fixed set: one mixed set whose receipts are the same in every record
 * that prints its digest. Its seed is its own, far from the default one, so
 * no growing set of a run the records quote starts where it does and no
 * receipt is counted twice. Its classes are a list written out, not the
 * table's keys, so a class added to the script joins the growing sets and
 * leaves this one as it was. `digest` is `fixedDigest` of the set as
 * generated: any edit that moves one of its receipts (to a class it holds,
 * the writer, a table a class draws from, the noise, the split or the seeded
 * generator) fails the self-test by name. Such an edit is a re-pin, made on
 * purpose in a commit that says so, and fixed rows printed before it no
 * longer compare with those after.
 */
const FIXED = {
  seed: 552,
  size: 40000,
  classes: [
    'plain',
    'refund',
    'cash',
    'cashRoundTotal',
    'cashBareTotal',
    'cashBareChange',
    'discountMarked',
    'discountUnmarked',
    'totalAboveParts',
    'totalAboveRoundParts',
    'totalAboveRateBases',
    'bareTotal',
    'pricedLines',
    'twoItems',
    'spacedSign',
    'totalThenDate',
    'dateElsewhere',
    'cardLineThenDate',
    'wholePriceThenDate',
    'yearFirstTwoDigits',
    'wrappedDate',
    'dateGluedByMark',
    'dateGluedAfterSign',
    'noDate',
    'unmarkedTotal',
    'balanceAfterTotal',
    'asideRegular',
    'asideInclTax',
    'refundAside',
    'codeOnly',
    'noMarkAtAll',
  ],
  digest: '546a059ed91bdc01df7f092f7f67940f06cf5311e659fef810f3207c1db058bd',
};

/**
 * The fixed set's receipts as `table` writes them today, or its first `size`.
 * A class of the list that the table no longer holds is refused by name.
 */
function fixedSet(table = CLASSES, size = FIXED.size) {
  const gone = FIXED.classes.filter(name => typeof table[name] !== 'function');
  if (gone.length > 0) {
    throw new Error(
      `${SELF}: the fixed set holds ${gone.join(', ')}, no longer a class of the script. Restore it, or re-pin FIXED in a commit that says so`,
    );
  }
  const random = mulberry32(FIXED.seed);
  return Array.from({ length: size }, () => mixed(random, table, FIXED.classes));
}

/**
 * What a list of receipts is pinned by: a sha256 over each one's text, its
 * split text, the amount it was written to say, its kind and its figures, in
 * order. It covers what is read and what the reading is held against, in both
 * layouts, and nothing of the reading or the grading.
 */
function fixedDigest(receipts) {
  const hash = createHash('sha256');
  for (const made of receipts) {
    hash.update(`${JSON.stringify([made.text, split(made.text), made.amount, made.kind, made.figures])}\n`);
  }
  return hash.digest('hex');
}

/**
 * The receipts handed in, where they are the fixed set as pinned. Any others
 * are refused, naming the digest they gave: rows named fixed are only ever
 * counted on the pinned receipts.
 */
function pinned(receipts) {
  const digest = fixedDigest(receipts);
  if (digest !== FIXED.digest) {
    throw new Error(
      `${SELF}: the fixed set's digest is ${digest}, not the pinned ${FIXED.digest}. An edit moved one of its receipts: undo it, or re-pin FIXED.digest in a commit that says so`,
    );
  }
  return receipts;
}

function sameAmount(a, b) {
  return Math.abs(a - b) < 0.005;
}

/** One reading against what the receipt was written to say. */
function judge(result, made) {
  const wrongAmount = !sameAmount(result.amount, made.amount);
  const flagged = result.amountConfidence < REVIEW_BAR;
  const silent =
    (wrongAmount && !flagged) ||
    (made.kind === 'refund' && result.direction === 'debit' && result.directionConfidence === 0) ||
    (made.kind === 'purchase' && result.direction === 'credit' && result.directionConfidence >= 0.5);
  return { wrongAmount, flagged, silent, date: judgeDate(result, made) };
}

/**
 * The date read against the one the class printed: 'right' in either order of
 * day and month where both could be a month, since which the device assumes is
 * not the receipt's doing; 'wrong' for any other date, or any date at all on a
 * receipt that prints none; 'none' where nothing was read. Undefined where the
 * class does not know its date.
 */
function judgeDate(result, made) {
  if (made.date === undefined) {
    return undefined;
  }
  if (!(result.dateConfidence > 0)) {
    return 'none';
  }
  const expected = made.date;
  const year = result.date.getFullYear();
  const month = result.date.getMonth() + 1;
  const day = result.date.getDate();
  const right =
    expected !== null &&
    year === expected.year &&
    ((month === expected.month && day === expected.day) ||
      (expected.day <= 12 && month === expected.day && day === expected.month));
  return right ? 'right' : 'wrong';
}

function emptyTally() {
  return {
    receipts: 0,
    silentBefore: 0,
    silentAfter: 0,
    newlySilent: 0,
    newlySilentWasRight: 0,
    rightNewlyFlagged: 0,
    rightToWrong: 0,
    wrongToRight: 0,
    modelWrongKeptBefore: 0,
    modelWrongKeptAfter: 0,
    modelRightFlaggedBefore: 0,
    modelRightFlaggedAfter: 0,
    typeNewlyAsked: 0,
    dated: 0,
    dateRightBefore: 0,
    dateRightAfter: 0,
    dateLost: 0,
    dateNewlyWrongOverBar: 0,
    examples: [],
  };
}

/**
 * Reads one receipt on both versions and adds what it shows to the tally. Of
 * the receipts newly read silently, those read right before are counted apart:
 * the rest were wrong and flagged, each a flag lost on a reading already wrong.
 * `grades` holds the model lane of each side: what `before` read is graded by
 * `grades.before` and what `after` read by `grades.after`.
 */
function count(tally, made, text, before, after, grades) {
  const was = before(text);
  const now = after(text);
  const judgedBefore = judge(was, made);
  const judgedAfter = judge(now, made);
  tally.receipts++;
  tally.silentBefore += Number(judgedBefore.silent);
  tally.silentAfter += Number(judgedAfter.silent);
  if (judgedAfter.silent && !judgedBefore.silent) {
    tally.newlySilent++;
    tally.newlySilentWasRight += Number(!judgedBefore.wrongAmount);
    if (tally.examples.length < 3) {
      tally.examples.push(text.split('\n').join(' / '));
    }
  }
  if (!judgedBefore.wrongAmount && !judgedBefore.flagged && !judgedAfter.wrongAmount && judgedAfter.flagged) {
    tally.rightNewlyFlagged++;
  }
  tally.rightToWrong += Number(!judgedBefore.wrongAmount && judgedAfter.wrongAmount);
  tally.wrongToRight += Number(judgedBefore.wrongAmount && !judgedAfter.wrongAmount);
  tally.typeNewlyAsked += Number(
    made.kind === 'purchase' && was.directionConfidence === 0 && now.direction === 'debit' && now.directionConfidence > 0,
  );
  if (judgedAfter.date !== undefined) {
    const overBar = (judged, result) => judged.date === 'wrong' && result.dateConfidence >= REVIEW_BAR;
    tally.dated++;
    tally.dateRightBefore += Number(judgedBefore.date === 'right');
    tally.dateRightAfter += Number(judgedAfter.date === 'right');
    tally.dateLost += Number(judgedBefore.date === 'right' && judgedAfter.date !== 'right');
    tally.dateNewlyWrongOverBar += Number(overBar(judgedAfter, now) && !overBar(judgedBefore, was));
  }
  for (const answer of made.figures) {
    const right = sameAmount(answer, made.amount);
    const gradeBefore = grades.before(was, answer, text);
    const gradeAfter = grades.after(now, answer, text);
    tally.modelWrongKeptBefore += Number(!right && gradeBefore >= REVIEW_BAR);
    tally.modelWrongKeptAfter += Number(!right && gradeAfter >= REVIEW_BAR);
    tally.modelRightFlaggedBefore += Number(right && gradeBefore < REVIEW_BAR);
    tally.modelRightFlaggedAfter += Number(right && gradeAfter < REVIEW_BAR);
  }
}

/** Every class and every seeded set, in both layouts, on both versions. */
function measure(before, after, grades, { seed, perClass, sets, size }) {
  const rows = [];
  for (const [name, make] of Object.entries(CLASSES)) {
    const tallies = Object.fromEntries(LAYOUTS.map(layout => [layout, emptyTally()]));
    const random = mulberry32(seed);
    for (let index = 0; index < perClass; index++) {
      const made = make(writer(random));
      count(tallies.joined, made, made.text, before, after, grades);
      count(tallies.split, made, split(made.text), before, after, grades);
    }
    rows.push(...LAYOUTS.map(layout => ({ name, layout, ...tallies[layout] })));
  }
  for (let set = 1; set <= sets; set++) {
    const tallies = Object.fromEntries(LAYOUTS.map(layout => [layout, emptyTally()]));
    const random = mulberry32(seed + set);
    for (let index = 0; index < size; index++) {
      const made = mixed(random);
      count(tallies.joined, made, made.text, before, after, grades);
      count(tallies.split, made, split(made.text), before, after, grades);
    }
    rows.push(...LAYOUTS.map(layout => ({ name: `set ${set}`, layout, ...tallies[layout] })));
  }
  return rows;
}

/**
 * The fixed set's two rows, joined and split, on both versions: every column
 * a growing set's row has. It stands outside `measure` so that no option of a
 * run reaches it, and so that the self-test's small measurements stay small.
 * A run reaches it through `everyRow`, on the receipts `pinned` let through.
 */
function measureFixed(before, after, grades, receipts) {
  const tallies = Object.fromEntries(LAYOUTS.map(layout => [layout, emptyTally()]));
  for (const made of receipts) {
    count(tallies.joined, made, made.text, before, after, grades);
    count(tallies.split, made, split(made.text), before, after, grades);
  }
  return LAYOUTS.map(layout => ({ name: 'fixed', layout, ...tallies[layout] }));
}

/**
 * Every row of a run, in the order it prints them: the classes, the growing
 * sets, then the fixed set's two. The receipts handed in are refused before
 * anything is read unless they are the pinned ones, so no row named fixed is
 * counted on any others. It is the one way a run gets its rows, which is what
 * lets the self-test hold a run to the pin and to the fixed rows.
 */
function everyRow(before, after, grades, settings, receipts) {
  const fixed = pinned(receipts);
  return [...measure(before, after, grades, settings), ...measureFixed(before, after, grades, fixed)];
}

function report(rows) {
  const columns = [
    ['class', row => row.name],
    ['layout', row => row.layout],
    ['receipts', row => row.receipts],
    ['silent', row => `${row.silentBefore} → ${row.silentAfter}`],
    ['newly silent', row => row.newlySilent],
    ['of them right before', row => row.newlySilentWasRight],
    ['right, newly flagged', row => row.rightNewlyFlagged],
    ['right → wrong', row => row.rightToWrong],
    ['wrong → right', row => row.wrongToRight],
    ['model: wrong kept', row => `${row.modelWrongKeptBefore} → ${row.modelWrongKeptAfter}`],
    ['model: right flagged', row => `${row.modelRightFlaggedBefore} → ${row.modelRightFlaggedAfter}`],
    ['type newly asked', row => row.typeNewlyAsked],
    ['date right', row => (row.dated > 0 ? `${row.dateRightBefore} → ${row.dateRightAfter}` : '')],
    ['date lost', row => (row.dated > 0 ? row.dateLost : '')],
    [`date newly wrong ≥ ${REVIEW_BAR}`, row => (row.dated > 0 ? row.dateNewlyWrongOverBar : '')],
  ];
  const cells = [columns.map(([title]) => title), ...rows.map(row => columns.map(([, cell]) => String(cell(row))))];
  const widths = columns.map((_, index) => Math.max(...cells.map(line => line[index].length)));
  for (const line of cells) {
    console.log(line.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd());
  }
  for (const row of rows.filter(each => each.newlySilent > 0)) {
    for (const example of row.examples) {
      console.log(`newly silent, ${row.name} ${row.layout}: ${example}`);
    }
  }
}

/**
 * A run's last line and its exit code, from every row it printed. The code is
 * 1 for any receipt newly read silently. The line says how many of them read
 * right before, the sum of the column of that name: those are right readings
 * made silent ones, which no parser rule is kept with, and the rest were wrong
 * and flagged before, a flag lost that a record may accept by name.
 */
function verdict(rows) {
  const sumOf = column => rows.reduce((total, row) => total + row[column], 0);
  const newlySilent = sumOf('newlySilent');
  if (newlySilent === 0) {
    return { line: 'No receipt newly reads silently.', code: 0 };
  }
  const wereRight = sumOf('newlySilentWasRight');
  return {
    line: `${newlySilent} receipt(s) newly read silently, ${wereRight === 0 ? 'none' : wereRight} of them right before.`,
    code: 1,
  };
}

/** What a git command prints, without the line break at its end. */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
}

/**
 * What a run compared, for its first line: the base ref with the commit it
 * named as the run was made, and the commit the working tree stands at, called
 * modified where `git status --porcelain` prints anything, a file git does not
 * track among it. A ref moves and a tree is edited, so a record that quotes
 * the line names both sides as they were.
 */
function compared(base, ask = git) {
  const commit = ref => ask('rev-parse', '--short', `${ref}^{commit}`);
  const modified = ask('status', '--porcelain') === '' ? '' : ', modified';
  return `${base} (${commit(base)}) against the working tree at ${commit('HEAD')}${modified}`;
}

function option(name, fallback) {
  const at = process.argv.indexOf(name);
  return at === -1 ? fallback : process.argv[at + 1];
}

async function main() {
  const base = option('--base', 'HEAD');
  const dayFirst = process.argv.includes('--day-first');
  const settings = {
    seed: Number(option('--seed', '20261114')),
    perClass: Number(option('--per-class', '3000')),
    sets: Number(option('--sets', '6')),
    size: Number(option('--size', '40000')),
  };
  const fixed = pinned(fixedSet());
  const before = await parserModule(sourceAt(base), dayFirst);
  const after = await parserModule(sourceInTree(), dayFirst);
  const lane = await loadLane(sourceInTree, after.url);
  const baseLane = await laneAt(base, before.url, lane);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  console.log(`${SELF}: ${compared(base)}, seed ${settings.seed}, ${zone}, ${dayFirst ? 'day' : 'month'} first`);
  console.log(
    baseLane.own
      ? 'model lane: each side is graded by its own'
      : `model lane: ${base} holds none, so both sides are graded by the working tree's`,
  );
  console.log(
    `fixed set ${FIXED.digest.slice(0, 12)}: ${FIXED.classes.length} classes, seed ${FIXED.seed}, ${fixed.length} receipts`,
  );
  const grades = { before: baseLane.grade, after: lane.grade };
  const rows = everyRow(before.parse, after.parse, grades, settings, fixed);
  report(rows);
  const { line, code } = verdict(rows);
  console.log(`\n${line}`);
  process.exitCode = code;
}

/** A parser small enough to read at a glance, for planting a regression. */
function fixtureSource(pick) {
  return `${DATE_IMPORT}
export function parseReceiptOcrText(text: string) {
  void localDateFromParts;
  const figures = [...text.matchAll(/\\d+(?:\\.\\d+)?/g)].map(match => Number(match[0]));
  const amount = ${pick};
  return { amount, amountConfidence: 0.8, currency: '', direction: 'debit', directionConfidence: 0, date: new Date() };
}`;
}

/**
 * The ruler, written out: what `sameAmount` answers for two amounts, what
 * `judge` answers for a reading, and what `count` adds for a pair of readings,
 * each value as it stands rather than worked out from the bar or from the
 * functions. Counts of two records compare only while these hold, so an edit
 * that moves a row here is a change of ruler, made on purpose in a commit that
 * says so. A reading is its amount and grade, then its direction and grade. A
 * receipt says 12.50, and prints 12.50 and 15.00.
 */
const RULER = {
  sameAmount: [
    [12.5, 12.5, true],
    [12.5, 12.504, true],
    [12.504, 12.5, true],
    [12.5, 12.506, false],
    [12.5, 12.51, false],
    [0, 12.5, false],
    [1000, 1001, false],
    [0.1 + 0.2, 0.3, true],
  ],
  judge: [
    ['purchase', [12.5, 0.8, 'debit', 0], { wrongAmount: false, flagged: false, silent: false }],
    ['purchase', [12.5, 0.7, 'debit', 0], { wrongAmount: false, flagged: false, silent: false }],
    ['purchase', [12.5, 0.6, 'debit', 0], { wrongAmount: false, flagged: true, silent: false }],
    ['purchase', [15, 0.8, 'debit', 0], { wrongAmount: true, flagged: false, silent: true }],
    ['purchase', [15, 0.7, 'debit', 0], { wrongAmount: true, flagged: false, silent: true }],
    ['purchase', [15, 0.69, 'debit', 0], { wrongAmount: true, flagged: true, silent: false }],
    ['purchase', [15, 0.8, 'debit', 0.3], { wrongAmount: true, flagged: false, silent: true }],
    ['purchase', [12.5, 0.8, 'debit', 0.3], { wrongAmount: false, flagged: false, silent: false }],
    ['purchase', [12.5, 0.8, 'credit', 0.3], { wrongAmount: false, flagged: false, silent: false }],
    ['purchase', [12.5, 0.8, 'credit', 0.5], { wrongAmount: false, flagged: false, silent: true }],
    ['purchase', [12.5, 0.6, 'credit', 0.5], { wrongAmount: false, flagged: true, silent: true }],
    ['refund', [12.5, 0.8, 'credit', 0.5], { wrongAmount: false, flagged: false, silent: false }],
    ['refund', [12.5, 0.8, 'credit', 0], { wrongAmount: false, flagged: false, silent: false }],
    ['refund', [12.5, 0.8, 'debit', 0.3], { wrongAmount: false, flagged: false, silent: false }],
    ['refund', [12.5, 0.8, 'debit', 0], { wrongAmount: false, flagged: false, silent: true }],
    ['refund', [12.5, 0.6, 'debit', 0], { wrongAmount: false, flagged: true, silent: true }],
    ['refund', [15, 0.6, 'credit', 0.5], { wrongAmount: true, flagged: true, silent: false }],
    ['refund', [15, 0.8, 'credit', 0.5], { wrongAmount: true, flagged: false, silent: true }],
  ],
  count: [
    ['purchase', [12.5, 0.8, 'debit', 0], [12.5, 0.8, 'debit', 0], {}],
    ['purchase', [12.5, 0.8, 'debit', 0], [15, 0.8, 'debit', 0], { silentAfter: 1, newlySilent: 1, newlySilentWasRight: 1, rightToWrong: 1 }],
    ['purchase', [12.5, 0.6, 'debit', 0], [15, 0.8, 'debit', 0], { silentAfter: 1, newlySilent: 1, newlySilentWasRight: 1, rightToWrong: 1 }],
    ['purchase', [12.5, 0.8, 'debit', 0], [15, 0.6, 'debit', 0], { rightToWrong: 1 }],
    ['purchase', [12.5, 0.8, 'debit', 0], [12.5, 0.6, 'debit', 0], { rightNewlyFlagged: 1 }],
    ['purchase', [12.5, 0.6, 'debit', 0], [12.5, 0.6, 'debit', 0], {}],
    ['purchase', [12.5, 0.8, 'debit', 0], [12.5, 0.8, 'credit', 0.5], { silentAfter: 1, newlySilent: 1, newlySilentWasRight: 1 }],
    ['purchase', [12.5, 0.8, 'debit', 0], [12.5, 0.8, 'debit', 0.3], { typeNewlyAsked: 1 }],
    ['purchase', [12.5, 0.8, 'debit', 0.3], [12.5, 0.8, 'debit', 0.3], {}],
    ['purchase', [15, 0.6, 'debit', 0], [15, 0.8, 'debit', 0], { silentAfter: 1, newlySilent: 1 }],
    ['purchase', [15, 0.8, 'debit', 0], [15, 0.8, 'debit', 0], { silentBefore: 1, silentAfter: 1 }],
    ['purchase', [15, 0.8, 'debit', 0], [12.5, 0.6, 'debit', 0], { silentBefore: 1, wrongToRight: 1 }],
    ['refund', [12.5, 0.8, 'debit', 0], [12.5, 0.8, 'credit', 0.5], { silentBefore: 1 }],
    ['refund', [12.5, 0.8, 'debit', 0], [12.5, 0.8, 'debit', 0.3], { silentBefore: 1 }],
    ['refund', [12.5, 0.8, 'credit', 0.5], [12.5, 0.8, 'debit', 0], { silentAfter: 1, newlySilent: 1, newlySilentWasRight: 1 }],
  ],
};

/** What a loader says as it refuses, or nothing where it loads. */
async function refusal(load) {
  try {
    await load();
    return '';
  } catch (error) {
    return error.message;
  }
}

/** A source file that takes a value from a module no loader here loads. */
function withImport(source) {
  return `import { planted } from './planted';\nexport const held = planted;\n${source}`;
}

async function selfTest() {
  const failed = [];
  const cases = [];
  const check = (name, ok, detail = '') => {
    cases.push(name);
    if (!ok) {
      failed.push(name);
      console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
    }
  };

  const texts = seed => {
    const random = mulberry32(seed);
    return Array.from({ length: 200 }, () => mixed(random).text).join('\n\n');
  };
  check('the same seed prints the same receipts', texts(7) === texts(7));
  check('another seed prints others', texts(7) !== texts(8));

  for (const [name, make] of Object.entries(CLASSES)) {
    const random = mulberry32(11);
    const made = Array.from({ length: 50 }, () => make(writer(random)));
    check(
      `class ${name} prints its own amount among its figures`,
      made.every(each => each.amount > 0 && each.figures.some(figure => sameAmount(figure, each.amount))),
    );
  }

  check(
    'a split line is its label and its last figure',
    split('Shop\nTotal $12.50\n2026-01-15 10:00') === 'Shop\nTotal\n$12.50\n2026-01-15 10:00',
  );

  const made = { amount: 12.5, kind: 'purchase', figures: [12.5, 15] };
  const reading = (amount, amountConfidence, extra = {}) => ({
    amount,
    amountConfidence,
    currency: '',
    direction: 'debit',
    directionConfidence: 0,
    ...extra,
  });
  check('a wrong amount at the bar is silent', judge(reading(15, 0.8), made).silent);
  check('a wrong amount under the bar is not', !judge(reading(15, 0.6), made).silent);
  const history = (await alone(HISTORY_MODEL, sourceInTree(HISTORY_MODEL))).module;
  const bar = history.VERIFY_FIELD_THRESHOLD;
  check("a wrong amount at the app's own bar is silent", judge(reading(15, bar), made).silent);
  check('and one a hundredth under it is not', !judge(reading(15, bar - 0.01), made).silent);
  check('a right amount is not', !judge(reading(12.5, 0.8), made).silent);
  check(
    'a purchase read as a credit graded 0.5 is silent',
    judge(reading(12.5, 0.8, { direction: 'credit', directionConfidence: 0.5 }), made).silent,
  );
  check('a refund read as a purchase graded 0 is silent', judge(reading(12.5, 0.8), { ...made, kind: 'refund' }).silent);

  const as = ([amount, amountConfidence, direction, directionConfidence]) =>
    reading(amount, amountConfidence, { direction, directionConfidence });
  for (const [a, b, same] of RULER.sameAmount) {
    check(`the ruler: ${a} and ${b} are ${same ? 'one amount' : 'two amounts'}`, sameAmount(a, b) === same);
  }
  for (const [kind, read, expected] of RULER.judge) {
    const { date, ...judged } = judge(as(read), { ...made, kind });
    check(
      `the ruler: a ${kind} of 12.5 read ${read.join(' ')} is judged as written`,
      date === undefined && JSON.stringify(judged) === JSON.stringify(expected),
      JSON.stringify(judged),
    );
  }
  for (const [kind, before, after, moved] of RULER.count) {
    const tally = emptyTally();
    const free = { before: () => 0, after: () => 0 };
    count(tally, { ...made, kind }, 'Shop', () => as(before), () => as(after), free);
    const { examples, modelRightFlaggedBefore, modelRightFlaggedAfter, ...columns } = tally;
    const others = Object.entries(columns).filter(([, value]) => value !== 0);
    check(
      `the ruler: a ${kind} of 12.5 read ${before.join(' ')} and then ${after.join(' ')} is counted as written`,
      JSON.stringify(Object.fromEntries(others)) === JSON.stringify({ receipts: 1, ...moved }) &&
        examples.length === (moved.newlySilent ?? 0) &&
        modelRightFlaggedBefore === 1 &&
        modelRightFlaggedAfter === 1,
      JSON.stringify(tally),
    );
  }

  const on = (year, month, day, dateConfidence = 0.9) => ({
    ...reading(12.5, 0.8),
    date: new Date(year, month - 1, day),
    dateConfidence,
  });
  const printed = { ...made, date: { year: 2026, month: 3, day: 4 } };
  check('a class that knows no date judges none', judge(on(2026, 3, 4), made).date === undefined);
  check('the printed date is right', judge(on(2026, 3, 4), printed).date === 'right');
  check('and right in the other order where both parts could be a month', judge(on(2026, 4, 3), printed).date === 'right');
  check('another date is wrong', judge(on(2026, 3, 5), printed).date === 'wrong');
  check('no date read is none', judge(on(2026, 3, 4, 0), printed).date === 'none');
  check('any date is wrong on a receipt that prints none', judge(on(2026, 3, 4), { ...made, date: null }).date === 'wrong');

  const tree = await parserModule(sourceInTree(), false);
  const head = await parserModule(sourceAt('HEAD'), false);
  const lane = await loadLane(sourceInTree, tree.url);
  const headLane = await laneAt('HEAD', head.url, lane);
  const { grade } = lane;
  const grades = { before: grade, after: grade };
  const lifted = lane.module.MODEL_READ_GRADE;
  const disputed = history.REVIEW_AMOUNT_CONFIDENCE;

  const asked = emptyTally();
  count(asked, made, 'Shop', () => reading(12.5, 0.8), () => reading(12.5, 0.8, { directionConfidence: 0.3 }), grades);
  check('a purchase whose type is newly asked about is counted', asked.typeNewlyAsked === 1 && asked.dated === 0);
  const lost = emptyTally();
  count(lost, printed, 'Shop', () => on(2026, 3, 4), () => on(2025, 1, 1), grades);
  check(
    'a date read right and then wrong at the bar is counted both ways',
    lost.dated === 1 && lost.dateRightBefore === 1 && lost.dateRightAfter === 0 && lost.dateLost === 1 && lost.dateNewlyWrongOverBar === 1,
    JSON.stringify(lost),
  );
  const sided = emptyTally();
  count(sided, made, 'Shop', () => reading(12.5, 0.8), () => reading(12.5, 0.8), { before: () => 0, after: () => 1 });
  check(
    "each side's answers are graded by its own lane",
    sided.modelRightFlaggedBefore === 1 &&
      sided.modelRightFlaggedAfter === 0 &&
      sided.modelWrongKeptBefore === 0 &&
      sided.modelWrongKeptAfter === 1,
    JSON.stringify(sided),
  );

  check('a model agreeing with a plain reading is lifted', grade(reading(12.5, 0.5), 12.5, 'Shop') === lifted);
  check(
    'a model agreeing with a rule pick keeps the parser grade',
    grade(reading(12.5, 0.6, { amountDemotion: 'aside' }), 12.5, 'Shop') === 0.6,
  );
  check(
    'a model agreeing with a tendered pick is lifted',
    grade(reading(12.5, 0.6, { amountDemotion: 'tender' }), 12.5, 'Shop') === lifted,
  );
  check('a model disputing a confident reading is flagged', grade(reading(12.5, 0.8), 15, 'Shop') === disputed);
  check(
    'a model disputing a rule pick is flagged',
    grade(reading(12.5, 0.6, { amountDemotion: 'count' }), 15, 'Shop') === disputed,
  );
  check('a model disputing a weak reading is lifted', grade(reading(12.5, 0.3), 15, 'Shop\n12.50\n15.00') === lifted);
  const coded = reading(12.5, 0.5, { currency: 'EUR' });
  check('but disputed on a receipt that prints a code and no sign', grade(coded, 15, 'Shop\n14:32 EUR\n12,50') === disputed);
  check('and lifted there where the receipt prints a sign', grade(coded, 15, 'Shop\n€ 12,50') === lifted);
  check('an agreement on such a receipt is lifted', grade(coded, 12.5, 'Shop\n14:32 EUR\n12,50') === lifted);
  check(
    'a model that answers nothing above zero is graded 0',
    grade(reading(12.5, 0.8), 0, 'Shop') === 0 && grade(reading(12.5, 0.8), -12.5, 'Shop') === 0,
  );
  const yen = reading(538, bar, { currency: 'JPY' });
  check(
    'a model a fraction of a yen off the parser read the same total',
    grade(yen, 538.4, 'Shop\nTotal ¥538') === lifted && grade(yen, 539, 'Shop\nTotal ¥538') === disputed,
    `${grade(yen, 538.4, 'Shop\nTotal ¥538')}, ${grade(yen, 539, 'Shop\nTotal ¥538')}`,
  );

  const largest = await loadParser(fixtureSource('Math.max(0, ...figures)'), false);
  const first = await loadParser(fixtureSource('figures[0] ?? 0'), false);
  const settings = { seed: 3, perClass: 40, sets: 1, size: 200 };
  const same = measure(largest, largest, grades, settings);
  check(
    'a version against itself moves nothing',
    same.every(row => row.newlySilent === 0 && row.rightToWrong === 0 && row.silentBefore === row.silentAfter),
  );
  const row = rows => rows.find(each => each.name === 'totalAboveParts' && each.layout === 'joined');
  const regressed = measure(largest, first, grades, settings);
  const planted = row(regressed);
  check('a planted regression is counted as newly silent', planted.newlySilent > 0, JSON.stringify(planted));
  check('all of them read right before', planted.newlySilentWasRight === planted.newlySilent);
  check('and as right readings gone wrong', planted.rightToWrong === planted.newlySilent);
  const repaired = row(measure(first, largest, grades, settings));
  check(
    'and its repair as wrong readings gone right',
    repaired.wrongToRight === planted.rightToWrong && repaired.newlySilent === 0,
  );

  const unmoved = verdict(same);
  check(
    'a run that moves nothing says so and exits 0',
    unmoved.code === 0 && unmoved.line === 'No receipt newly reads silently.',
    JSON.stringify(unmoved),
  );
  const everyNewlySilent = regressed.reduce((total, each) => total + each.newlySilent, 0);
  const failing = verdict(regressed);
  check(
    'a run with newly silent receipts says how many read right before and exits 1',
    failing.code === 1 &&
      everyNewlySilent > planted.newlySilent &&
      failing.line === `${everyNewlySilent} receipt(s) newly read silently, ${everyNewlySilent} of them right before.`,
    JSON.stringify(failing),
  );
  const flagLost = emptyTally();
  count(flagLost, made, 'Shop', () => reading(15, bar - 0.01), () => reading(15, bar), grades);
  const flagsLost = verdict([...same, flagLost]);
  check(
    'and says none of them did where each was wrong and flagged before',
    flagsLost.code === 1 && flagsLost.line === '1 receipt(s) newly read silently, none of them right before.',
    JSON.stringify(flagsLost),
  );
  const mixedRows = verdict([...regressed, flagLost]);
  check(
    'the two kinds are counted apart across every row',
    mixedRows.code === 1 &&
      mixedRows.line ===
        `${everyNewlySilent + 1} receipt(s) newly read silently, ${everyNewlySilent} of them right before.`,
    JSON.stringify(mixedRows),
  );

  const stood = status => (...asked) =>
    ({
      'status --porcelain': status,
      'rev-parse --short origin/main^{commit}': '0a1b2c3d',
      'rev-parse --short HEAD^{commit}': '4e5f6a7b',
    })[asked.join(' ')];
  check(
    "a run's first line names the commit each side stood at",
    compared('origin/main', stood('')) === 'origin/main (0a1b2c3d) against the working tree at 4e5f6a7b',
    compared('origin/main', stood('')),
  );
  check(
    'and says modified where git status prints anything',
    compared('origin/main', stood('?? notes.txt')) === 'origin/main (0a1b2c3d) against the working tree at 4e5f6a7b, modified',
    compared('origin/main', stood('?? notes.txt')),
  );
  const ownCommit = compared('HEAD');
  check(
    "the tree's own commit is read from git, the same on both sides",
    /^HEAD \(([0-9a-f]{7,40})\) against the working tree at \1(, modified)?$/.test(ownCommit),
    ownCommit,
  );

  const gone = await refusal(() => fixedSet(CLASSES, 1));
  check('every class of the fixed set is still a class', FIXED.classes.length > 0 && gone === '', gone);
  const short = Object.fromEntries(Object.entries(CLASSES).filter(([name]) => name !== FIXED.classes[0]));
  const named = await refusal(() => fixedSet(short, 1));
  check('and one that is gone is refused by name', named.includes(`holds ${FIXED.classes[0]},`), named || 'it was generated');
  if (gone === '') {
    const whole = fixedSet();
    const unpinned = await refusal(() => pinned(whole));
    check('the fixed set is the one pinned', whole.length === FIXED.size && unpinned === '', unpinned);
    const added = { ...CLASSES, planted: w => receipt(w, [`Planted ${w.money(w.price())}`], 1) };
    const isPlanted = each => each.text.includes('Planted');
    const sample = fixedDigest(fixedSet(CLASSES, 2000));
    check(
      'a class added to the script leaves the fixed set as it was',
      fixedDigest(fixedSet(added, 2000)) === sample && !fixedSet(added, 2000).some(isPlanted),
    );
    const growing = table => {
      const random = mulberry32(7);
      return Array.from({ length: 2000 }, () => mixed(random, table));
    };
    check(
      'and joins the growing sets',
      growing(added).some(isPlanted) &&
        !growing(CLASSES).some(isPlanted) &&
        fixedDigest(growing(added)) !== fixedDigest(growing(CLASSES)),
    );
    const drawsOnceMore = {
      ...CLASSES,
      plain: w => {
        w.chance(0.5);
        return CLASSES.plain(w);
      },
    };
    const moved = fixedSet(drawsOnceMore);
    const differing = moved.filter((each, index) => each.text !== whole[index].text).length;
    check(
      'a generator that draws once more moves the fixed set',
      fixedDigest(fixedSet(drawsOnceMore, 2000)) !== sample && differing > 0,
      `${differing} of ${moved.length} receipts moved`,
    );
    let readings = 0;
    const counted = text => {
      readings++;
      return largest(text);
    };
    const growingOnly = { ...settings, perClass: 0 };
    const refusedToMeasure = await refusal(() => everyRow(counted, counted, grades, growingOnly, moved));
    check(
      'and a run refuses to measure it, naming the digest it got and the pinned one',
      fixedDigest(moved) !== FIXED.digest &&
        refusedToMeasure.includes(fixedDigest(moved)) &&
        refusedToMeasure.includes(FIXED.digest) &&
        readings === 0,
      `${refusedToMeasure || 'it measured'}, after ${readings} readings`,
    );
    const free = { before: () => 0, after: () => 0 };
    const all = everyRow(largest, first, free, growingOnly, whole);
    check(
      "a run's rows end with the fixed set's two, after its last set, on every pinned receipt",
      all.at(-LAYOUTS.length - 1).name === 'set 1' &&
        all.slice(-LAYOUTS.length).every(
          (each, index) =>
            each.name === 'fixed' && each.layout === LAYOUTS[index] && each.receipts === FIXED.size && each.newlySilent > 0,
        ),
      JSON.stringify(all.slice(-LAYOUTS.length - 1).map(each => [each.name, each.layout, each.receipts, each.newlySilent])),
    );
    const fixedRows = measureFixed(largest, first, grades, fixedSet(CLASSES, 200));
    const setRow = measure(largest, first, grades, { ...settings, perClass: 0 }).find(each => each.name === 'set 1');
    check(
      'the fixed set is counted in both layouts',
      fixedRows.length === LAYOUTS.length &&
        fixedRows.every(
          (each, index) =>
            each.name === 'fixed' &&
            each.layout === LAYOUTS[index] &&
            each.receipts === 200 &&
            each.newlySilent > 0 &&
            Object.keys(each).join() === Object.keys(setRow).join(),
        ),
      JSON.stringify(fixedRows),
    );
  }

  const printedTotal = 'Shop\n2026-01-15\nTotal $12.50';
  for (const [name, side, own] of [
    ['the working tree', tree, lane],
    ['HEAD', head, headLane],
  ]) {
    const result = side.parse(printedTotal);
    check(`the parser loads from ${name}`, result.amount === 12.5 && result.amountConfidence === 0.8, JSON.stringify(result));
    check(
      `the clock is held for ${name}`,
      side.parse('Shop\nTotal $1.00').date.getTime() === new Date(2026, 9, 30, 12).getTime(),
    );
    const agreed = own.grade(result, 12.5, printedTotal);
    const differed = own.grade(result, 15, printedTotal);
    check(
      `the lane loads from ${name}`,
      agreed === own.module.agreedAmountGrade(result) &&
        differed === own.module.disputedAmountGrade(result, printedTotal) &&
        agreed !== differed,
      `${agreed}, ${differed}`,
    );
  }
  check('a ref that holds the lane is graded by its own', headLane.own && headLane.grade !== lane.grade);
  const ambiguous = 'Shop\n03/04/2026\nTotal $1.00';
  const dayFirst = await loadParser(sourceInTree(), true);
  check('the month comes first by default', tree.parse(ambiguous).date.getMonth() === 2);
  check('and the day where asked', dayFirst(ambiguous).date.getMonth() === 3);

  const without = await laneAt('HEAD', head.url, lane, { held: () => false });
  check("a ref that holds no lane is graded by the working tree's", !without.own && without.grade === lane.grade);
  const raised = (lifted + 1) / 2;
  const edited = await laneAt('a ref', tree.url, lane, {
    held: () => true,
    read: (ref, path) =>
      path === LANE
        ? sourceInTree(LANE).replace(/(MODEL_READ_GRADE = )[\d.]+;/, (whole, name) => `${name}${raised};`)
        : sourceInTree(path),
  });
  check(
    'a lane edited at a ref grades by its own text',
    edited.own && raised !== lifted && edited.grade(reading(12.5, 0.5), 12.5, 'Shop') === raised,
    `${edited.grade(reading(12.5, 0.5), 12.5, 'Shop')} for ${raised}`,
  );
  const lowered = disputed / 2;
  const atTheRef = {
    [HISTORY_MODEL]: text => text.replace(/(REVIEW_AMOUNT_CONFIDENCE = )[\d.]+;/, (whole, name) => `${name}${lowered};`),
    [CURRENCY_MODEL]: text => text.replace(/(DECIMAL_PLACE_OVERRIDES[^=]*= \{)/, (whole, opening) => `${opening} JPY: 2,`),
  };
  const remodelled = await laneAt('a ref', tree.url, lane, {
    held: () => true,
    read: (ref, path) => (atTheRef[path] ?? (text => text))(sourceInTree(path)),
  });
  check(
    "and by the ref's own model files",
    lowered !== disputed && remodelled.grade(reading(12.5, 0.8), 15, 'Shop') === lowered,
    `${remodelled.grade(reading(12.5, 0.8), 15, 'Shop')} for ${lowered}`,
  );
  check(
    'the one that rounds to a minor unit among them',
    grade(yen, 538.4, 'Shop\nTotal ¥538') === lifted && remodelled.grade(yen, 538.4, 'Shop\nTotal ¥538') === lowered,
    `${remodelled.grade(yen, 538.4, 'Shop\nTotal ¥538')} for ${lowered}`,
  );
  const less = await refusal(async () => {
    const bare = await loadLane(path => {
      if (path !== LANE) {
        throw new Error(`read ${path}`);
      }
      return 'export function modelAmountGrade(text: { amountConfidence: number }) {\n  return text.amountConfidence;\n}';
    }, tree.url);
    if (bare.grade(reading(12.5, 0.3), 15, 'Shop') !== 0.3) {
      throw new Error('graded by another lane');
    }
  });
  check('a lane that imports less still loads, and no file it does not name is read', less === '', less);

  let refused = false;
  try {
    await loadParser('export const nothing = 1;', false);
  } catch {
    refused = true;
  }
  check('a parser whose import moved is refused, not read wrongly', refused);
  const reads = changed => path => (path === changed ? withImport(sourceInTree(path)) : sourceInTree(path));
  for (const [name, path] of [
    ['a lane that imports a module this loader does not load is refused by name', LANE],
    ['and so is the model file that holds the bar', HISTORY_MODEL],
    ['and the one that rounds to a minor unit', CURRENCY_MODEL],
  ]) {
    const message = await refusal(() => loadLane(reads(path), tree.url));
    check(name, message.includes(`${path} imports ./planted`), message || 'it loaded');
  }

  if (failed.length > 0) {
    console.error(`\n${failed.length} self-test failure(s) — the harness itself is broken.`);
    process.exit(1);
  }
  console.log(`measure-receipt-parser self-test: ${cases.length} passed`);
}

if (process.argv.includes('--self-test')) {
  await selfTest();
} else {
  await main();
}
