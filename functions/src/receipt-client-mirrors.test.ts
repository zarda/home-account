import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { receiptObjectPath, slotOfObject } from './receipt-reconcile-handler';
import { TIER_FIELD_PATH, receiptPrefixFor } from './receipt-quota';

/**
 * The app names a transaction's receipt objects in its StorageService, and the
 * reconcile triggers delete by those names: the object of an emptied slot by
 * its slot, a deleted transaction's by the names a listing gives back. The app
 * cannot be imported from here, so its naming is read as source text and held
 * to the triggers'. The tests run from lib/, two levels below the repository
 * root.
 */
const STORAGE_SERVICE = resolve(__dirname, '..', '..', 'src', 'app', 'core', 'services', 'storage.service.ts');

/**
 * The app's receipt path, rebuilt from receiptPath's two lines: slot 0 the bare
 * id, slot n the id, a separator and n, under the owner's prefix. A body
 * written another way fails here rather than go unread.
 */
function appReceiptPath(source: string): (uid: string, transactionId: string, slot: number) => string {
  const match =
    /private receiptPath\(userId: string, transactionId: string, slot: number\): string \{\s*const objectName = slot === 0 \? transactionId : `\$\{transactionId\}([^`$]*)\$\{slot\}`;\s*return `([^`$]*)\$\{userId\}([^`$]*)\$\{objectName\}`;\s*\}/.exec(
      source
    );
  assert.ok(match, 'storage.service.ts names a receipt object in the two lines this reads');
  const [, separator, head, middle] = match;
  return (uid, transactionId, slot) =>
    `${head}${uid}${middle}${slot === 0 ? transactionId : `${transactionId}${separator}${slot}`}`;
}

/** The app's cap on a transaction's receipt images, as a number literal. */
function appSlotCap(source: string): number {
  const match = /\bconst MAX_RECEIPTS_PER_TRANSACTION\s*=\s*(\d+)\s*;/.exec(source);
  assert.ok(match, 'storage.service.ts declares MAX_RECEIPTS_PER_TRANSACTION as a number literal');
  return Number(match[1]);
}

void test("the objects the receipt triggers delete are the ones the app's StorageService names", () => {
  const source = readFileSync(STORAGE_SERVICE, 'utf8');
  const app = appReceiptPath(source);
  const uid = 'sam-uid';
  const ids = ['k2Jd9QpLx0aB7cD1eF3g', '0f3a9c1e5b7d2f4a6c8e0b1d3f5a7c9e', 'img_1731000000000_k3x9-1', 'rec-r1-1731000000000'];
  const slots = [...Array.from({ length: appSlotCap(source) }, (_, slot) => slot), 12];
  for (const transactionId of ids) {
    for (const slot of slots) {
      const name = app(uid, transactionId, slot);
      assert.equal(receiptObjectPath(uid, transactionId, slot), name, `${transactionId} slot ${slot}`);
      assert.ok(name.startsWith(receiptPrefixFor(uid)), `${name} sits under the prefix the recount lists`);
      assert.equal(
        slotOfObject(transactionId, name.slice(receiptPrefixFor(uid).length)),
        slot,
        `a deleted transaction's listing keeps ${name} as slot ${slot}`
      );
    }
  }
});

/**
 * The rules every client write of a profile passes through, read as source
 * text for the reason the app's naming is: they cannot be imported from here.
 */
const FIRESTORE_RULES = resolve(__dirname, '..', '..', 'firestore.rules');

/** Where the string opened at `at` closes; `at` itself where none opens there. */
function stringEnd(source: string, at: number): number {
  const quote = source[at];
  if (quote !== "'" && quote !== '"') return at;
  let end = at + 1;
  while (end < source.length && source[end] !== quote) end += source[end] === '\\' ? 2 : 1;
  return end;
}

/**
 * Rules source with its comments taken out, line and block alike, so that a
 * clause switched off by one is not read as standing. A string is left as it
 * is, an apostrophe or two slashes inside it included.
 */
function withoutComments(source: string): string {
  let code = '';
  for (let at = 0; at < source.length; at++) {
    const end = stringEnd(source, at);
    if (end !== at) {
      code += source.slice(at, end + 1);
      at = end;
    } else if (source.startsWith('//', at)) {
      const lineEnd = source.indexOf('\n', at);
      at = (lineEnd === -1 ? source.length : lineEnd) - 1;
    } else if (source.startsWith('/*', at)) {
      const close = source.indexOf('*/', at + 2);
      at = (close === -1 ? source.length : close + 2) - 1;
    } else {
      code += source[at];
    }
  }
  return code;
}

/** Where the bracket opened at `open` closes, whatever kind it is and whatever a string between holds. */
function closing(source: string, open: number): number {
  let depth = 0;
  for (let at = open; at < source.length; at++) {
    at = stringEnd(source, at);
    if ('([{'.includes(source[at])) depth++;
    else if (')]}'.includes(source[at]) && --depth === 0) return at;
  }
  return assert.fail('a bracket in firestore.rules never closes');
}

/** Source on one line, each run of white space one space. */
const oneLine = (source: string): string => source.replace(/\s+/g, ' ').trim();

/**
 * The body of the one rules function of that name. A second declaration, in
 * whatever block, would answer for some rule in place of the first, so there
 * must be one.
 */
function rulesFunction(rules: string, name: string): string {
  const headers = [...rules.matchAll(new RegExp(`\\bfunction\\s+${name}\\s*\\(`, 'g'))];
  assert.equal(headers.length, 1, `firestore.rules declares ${name}() once`);
  const open = rules.indexOf('{', headers[0].index);
  return rules.slice(open + 1, closing(rules, open));
}

/** The expression a rules function returns, whatever it binds first. */
function returned(body: string): string {
  const match = /\breturn\s([\s\S]*);\s*$/.exec(body);
  assert.ok(match, 'the rules function ends in one return');
  return match[1];
}

/**
 * The terms an expression joins with && outside every bracket, each on one
 * line, in single quotes and out of any brackets that wrap the whole of it.
 * An || or a ?: out there would let the whole pass without one of them, so
 * either fails here rather than be read as part of a term.
 */
function conjuncts(expression: string): string[] {
  const terms: string[] = [];
  let from = 0;
  let depth = 0;
  for (let at = 0; at < expression.length; at++) {
    at = stringEnd(expression, at);
    const character = expression[at];
    if ('([{'.includes(character)) {
      depth++;
    } else if (')]}'.includes(character)) {
      depth--;
    } else if (depth === 0 && (character === '?' || expression.startsWith('||', at))) {
      assert.fail(`an || or a ?: outside every bracket lets the rest pass unmet: ${oneLine(expression)}`);
    } else if (depth === 0 && expression.startsWith('&&', at)) {
      terms.push(expression.slice(from, at));
      from = at + 2;
      at++;
    }
  }
  return [...terms, expression.slice(from)].map(term => {
    let plain = oneLine(term);
    while (plain.startsWith('(') && closing(plain, 0) === plain.length - 1) plain = plain.slice(1, -1).trim();
    return plain.replace(/"/g, "'");
  });
}

/** One match block of the rules. */
interface MatchBlock {
  /** Its path under the documents root, a segment an entry, the blocks around it included. */
  path: string[];
  /** Its own allow statements, each on one line. A nested block's are that block's. */
  allows: string[];
}

/** The segments every rule's path starts with. */
const DOCUMENTS_ROOT = ['databases', '{database}', 'documents'];

/**
 * A block's own allow statements: what is left of its body once every
 * bracketed stretch inside it, a nested block or a function, is taken out.
 */
function ownAllows(body: string): string[] {
  let own = '';
  for (let at = 0; at < body.length; at++) {
    const end = stringEnd(body, at);
    if (end !== at) {
      own += body.slice(at, end + 1);
      at = end;
    } else if (body[at] === '{') {
      at = closing(body, at);
    } else {
      own += body[at];
    }
  }
  return (own.match(/\ballow\b[^;]*;/g) ?? []).map(oneLine);
}

/** Every match block under the documents root, however it is indented or nested. */
function matchBlocks(rules: string): MatchBlock[] {
  const blocks = [...rules.matchAll(/\bmatch\s+((?:\/(?:\{[^{}]+\}|[^\s/{}]+))+)\s*\{/g)].map(header => {
    const open = header.index + header[0].length - 1;
    const close = closing(rules, open);
    return {
      open,
      close,
      segments: header[1].split('/').filter(Boolean),
      allows: ownAllows(rules.slice(open + 1, close)),
    };
  });
  assert.deepEqual(blocks[0]?.segments, DOCUMENTS_ROOT, 'firestore.rules opens on the documents root');

  return blocks.map(block => ({
    path: blocks
      .filter(around => around.open <= block.open && block.close <= around.close)
      .flatMap(around => around.segments)
      .slice(DOCUMENTS_ROOT.length),
    allows: block.allows,
  }));
}

/**
 * Whether a block at that path can match a profile, users/<any id>. A plain
 * wildcard takes one segment. A recursive one takes whatever is left over,
 * none included, which is version 2 of the rules language; the first line of
 * firestore.rules is held to it below. `matched` is how much of the profile's
 * two segments the path before this one has taken.
 */
function reachesAProfile(path: string[], matched = 0): boolean {
  if (path.length === 0) return matched === 2;
  const [segment, ...rest] = path;
  if (segment.includes('=**')) {
    return [0, 1, 2].some(taken => matched + taken <= 2 && reachesAProfile(rest, matched + taken));
  }
  if (matched === 2) return false;
  const fits = matched === 1 || segment.startsWith('{') || segment === 'users';
  return fits && reachesAProfile(rest, matched + 1);
}

void test("the field the recount reads an account's tier from is one no client may write", () => {
  const rules = withoutComments(readFileSync(FIRESTORE_RULES, 'utf8').replace(/\r\n/g, '\n'));
  const [field] = TIER_FIELD_PATH.split('.');
  const create = rulesFunction(rules, 'userCreateValid');

  assert.equal(TIER_FIELD_PATH, 'subscription.tier');
  assert.match(rules, /^\s*rules_version = '2';/, 'the rules are read as version 2');
  assert.equal(
    oneLine(returned(rulesFunction(rules, 'touched'))),
    'request.resource.data.diff(resource.data).affectedKeys().hasAny([field])',
    'touched() asks whether the write adds, changes or removes the field'
  );
  assert.equal(
    oneLine(create.slice(0, create.search(/\breturn\s/))),
    'let d = request.resource.data;',
    'a create is judged on the document it would write'
  );
  assert.ok(conjuncts(returned(create)).includes(`!('${field}' in d)`), `a profile is created without ${field}`);
  assert.ok(
    conjuncts(returned(rulesFunction(rules, 'userUpdateValid'))).includes(`!touched('${field}')`),
    `an update of a profile leaves ${field} untouched`
  );
  assert.deepEqual(
    matchBlocks(rules).filter(
      block => reachesAProfile(block.path) && block.allows.some(allow => !/: if false;$/.test(allow))
    ),
    [
      {
        path: ['users', '{userId}'],
        allows: [
          'allow read: if isOwner(userId);',
          'allow create: if isOwner(userId) && userCreateValid();',
          'allow update: if isOwner(userId) && userUpdateValid();',
          'allow delete: if isOwner(userId);',
        ],
      },
    ],
    'one block alone can match a profile and grant, and its create and update go through those two functions'
  );
});
