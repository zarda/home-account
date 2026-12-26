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
 * clause switched off by one is not read as standing. A block comment leaves
 * a space behind, as it does for the compiler, which reads the words on either
 * side of one as two. A string is left as it is, an apostrophe or two slashes
 * inside it included.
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
      code += ' ';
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
 * Source with the white space outside its strings taken out and each string in
 * single quotes, so that neither spacing nor the choice of quote tells two
 * spellings of one expression apart. What a string holds is left alone: a
 * field's name with a space in it is another field.
 */
function plain(source: string): string {
  let text = '';
  for (let at = 0; at < source.length; at++) {
    const end = stringEnd(source, at);
    if (end !== at) {
      text += `'${source.slice(at + 1, end)}'`;
      at = end;
    } else if (!/\s/.test(source[at])) {
      text += source[at];
    }
  }
  return text;
}

/** Source out of every pair of brackets that wraps the whole of it. */
function unwrapped(source: string): string {
  let inner = source.trim();
  while (inner.startsWith('(') && closing(inner, 0) === inner.length - 1) inner = inner.slice(1, -1).trim();
  return inner;
}

/**
 * Where a keyword of the rules language stands outside every string: on its
 * own, neither a property of something nor part of a longer name.
 */
function keywordsAt(source: string, keyword: string): number[] {
  const found: number[] = [];
  for (let at = 0; at < source.length; at++) {
    const end = stringEnd(source, at);
    if (end !== at) {
      at = end;
    } else if (
      source.startsWith(keyword, at) &&
      !/[\w$.]/.test(source.charAt(at - 1)) &&
      !/[\w$]/.test(source.charAt(at + keyword.length))
    ) {
      found.push(at);
      at += keyword.length - 1;
    }
  }
  return found;
}

/**
 * The statements a stretch of rules source holds: what stands between the
 * semicolons outside every bracket and string. The last may go without one,
 * as the compiler lets a return and an allow.
 */
function statements(source: string): string[] {
  const found: string[] = [];
  let from = 0;
  let depth = 0;
  for (let at = 0; at < source.length; at++) {
    at = stringEnd(source, at);
    if ('([{'.includes(source[at])) {
      depth++;
    } else if (')]}'.includes(source[at])) {
      depth--;
    } else if (source[at] === ';' && depth === 0) {
      found.push(source.slice(from, at));
      from = at + 1;
    }
  }
  return [...found, source.slice(from)].map(statement => statement.trim()).filter(Boolean);
}

/**
 * The terms an expression joins with && outside every bracket; null where an
 * || or a ?: stands out there, which would let the whole pass without one of
 * them.
 */
function joined(expression: string): string[] | null {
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
      return null;
    } else if (depth === 0 && expression.startsWith('&&', at)) {
      terms.push(expression.slice(from, at));
      from = at + 2;
      at++;
    }
  }
  return [...terms, expression.slice(from)];
}

/**
 * What one term of a conjunction needs, as plain() spells it: itself, or, where
 * it is a conjunction in brackets of its own, each term of that.
 */
function needed(term: string): string[] {
  const inner = unwrapped(term);
  const within = inner === term.trim() ? null : joined(inner);
  return within === null ? [plain(term)] : within.flatMap(needed);
}

/**
 * Every term an expression cannot pass without. An || or a ?: outside every
 * bracket would let it pass without any one of them, so either fails here
 * rather than be read as part of a term.
 */
function conjuncts(expression: string): string[] {
  const terms = joined(unwrapped(expression));
  if (terms === null) {
    return assert.fail(`an || or a ?: outside every bracket lets the rest pass unmet: ${oneLine(expression)}`);
  }
  return terms.flatMap(needed);
}

/** One function of the rules, as it is declared. */
interface RulesFunction {
  /** Its name. */
  name: string;
  /** Its parameters' names, in order. */
  parameters: string[];
  /** What stands between its brackets. */
  body: string;
  /** Where its declaration starts in the source. */
  start: number;
  /** Where its body closes. */
  close: number;
}

/** A function's declaration down to the bracket that opens its body, read from the word `function`. */
const FUNCTION_HEADER = /function\s+([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*\{/y;

/** Every function the rules declare, in whatever block. One this cannot read fails here rather than go unread. */
function rulesFunctions(rules: string): RulesFunction[] {
  return keywordsAt(rules, 'function').map(start => {
    FUNCTION_HEADER.lastIndex = start;
    const header = FUNCTION_HEADER.exec(rules);
    if (header === null) return assert.fail(`a function this cannot read: ${oneLine(rules.slice(start, start + 80))}`);
    const open = FUNCTION_HEADER.lastIndex - 1;
    const close = closing(rules, open);
    return {
      name: header[1],
      parameters: header[2]
        .split(',')
        .map(parameter => parameter.trim())
        .filter(Boolean),
      body: rules.slice(open + 1, close),
      start,
      close,
    };
  });
}

/**
 * The one rules function of that name. A second declaration, in whatever
 * block, would answer for some rule in place of the first, so there must be
 * one.
 */
function rulesFunction(declared: RulesFunction[], name: string): RulesFunction {
  const named = declared.filter(candidate => candidate.name === name);
  assert.equal(named.length, 1, `firestore.rules declares ${name}() once`);
  return named[0];
}

/**
 * The names a binding inside a profile validator may not take: one named for
 * the write, for the stored document or for touched() would change what the
 * terms after it read.
 */
const NOT_TO_BE_REBOUND = ['request', 'resource', 'touched'];

/**
 * The terms a profile validator cannot pass without. It takes nothing, binds
 * the document the write would leave as `d` before anything else, may bind
 * more under other names, and ends in its one return.
 */
function validatorTerms(declared: RulesFunction[], name: string): string[] {
  const validator = rulesFunction(declared, name);
  const lines = statements(validator.body);
  const bound = lines.slice(0, -1).map(line => /^let\s+([A-Za-z_$][\w$]*)\s*=(?!=)/.exec(line)?.[1]);
  const result = /^return\b([\s\S]*)$/.exec(lines.length === 0 ? '' : lines[lines.length - 1]);

  assert.deepEqual(validator.parameters, [], `${name}() takes nothing`);
  assert.equal(
    plain(lines.length === 0 ? '' : lines[0]),
    plain('let d = request.resource.data'),
    `${name}() judges the document the write would leave`
  );
  assert.ok(
    bound.every(binding => binding !== undefined && !NOT_TO_BE_REBOUND.includes(binding)) &&
      bound.filter(binding => binding === 'd').length === 1,
    `${name}() binds d once, and nothing named ${NOT_TO_BE_REBOUND.join(', ')}, before its one return`
  );
  if (result === null) return assert.fail(`${name}() ends in its one return`);
  return conjuncts(result[1]);
}

/** One segment of a match path. */
interface Segment {
  /** What a literal segment must equal, decoded; absent for a wildcard. */
  literal?: string;
  /** A wildcard's name; absent for a literal. */
  wildcard?: string;
  /** Whether it is a recursive wildcard, which takes any number of segments, none included. */
  recursive: boolean;
}

/** One allow statement. */
interface Allow {
  /** The methods it names. */
  methods: string[];
  /** What follows its `if`; null where it has none and so grants outright. */
  condition: string | null;
}

/** One match block of the rules. */
interface MatchBlock {
  /** Its whole path from the service's root, the blocks around it included. */
  path: Segment[];
  /** Its own allow statements. A nested block's are that block's. */
  allows: Allow[];
}

/**
 * A match's path down to the bracket that opens its block, read from just
 * after the word `match`. It takes the spacing the compiler takes and more:
 * some or none after the word, round a slash and inside a wildcard's brackets.
 */
const MATCH_PATH = /\s*((?:\/\s*(?:\{\s*[A-Za-z_$][\w$]*\s*(?:=\s*\*\*\s*)?\}|[^\s/{}]+)\s*)+)\{/y;

/** One segment of such a path: a wildcard's name and whether it is recursive, or a literal. */
const MATCH_SEGMENT = /\/\s*(?:\{\s*([A-Za-z_$][\w$]*)\s*(=\s*\*\*\s*)?\}|([^\s/{}]+))/g;

/** The methods an allow can name. */
const METHODS = ['read', 'get', 'list', 'write', 'create', 'update', 'delete'];

/** A literal path segment as the rules engine compares it, its percent escapes resolved. */
function decoded(literal: string): string {
  try {
    return decodeURIComponent(literal);
  } catch {
    return assert.fail(`a path segment this cannot read: ${literal}`);
  }
}

/**
 * The allow statements in a block's own text, the nested blocks and the
 * functions taken out of it first. An allow ends where the next begins, with
 * or without a semicolon, and one with no condition grants outright. Anything
 * else in there fails here rather than go unread.
 */
function ownAllows(own: string): Allow[] {
  const starts = keywordsAt(own, 'allow');
  const first = starts.length === 0 ? own.length : starts[0];
  assert.equal(own.slice(0, first).trim(), '', `a block holds allows, functions and blocks alone: ${oneLine(own)}`);

  return starts.map((start, index) => {
    const text = own.slice(start, index + 1 < starts.length ? starts[index + 1] : own.length);
    const parts = statements(text);
    const read = parts.length === 1 ? /^allow\s+([a-z\s,]+?)\s*(?::\s*if\b([\s\S]*))?$/.exec(parts[0]) : null;
    if (read === null) return assert.fail(`an allow this cannot read: ${oneLine(text)}`);
    const methods = read[1].split(',').map(method => method.trim());
    const condition: string | undefined = read[2];
    assert.ok(
      methods.every(method => METHODS.includes(method)),
      `an allow names methods this cannot read: ${oneLine(text)}`
    );
    return { methods, condition: condition === undefined ? null : condition };
  });
}

/**
 * Every match block of the rules with the whole path it stands at, however it
 * is spelled, indented or nested. A match this cannot read fails here, and so
 * does an allow that stands in no block it read.
 */
function matchBlocks(rules: string, declared: RulesFunction[]): MatchBlock[] {
  const headers = keywordsAt(rules, 'match').map(start => {
    MATCH_PATH.lastIndex = start + 'match'.length;
    const header = MATCH_PATH.exec(rules);
    if (header === null) return assert.fail(`a match this cannot read: ${oneLine(rules.slice(start, start + 80))}`);
    const open = MATCH_PATH.lastIndex - 1;
    const segments = [...header[1].matchAll(MATCH_SEGMENT)].map((segment): Segment => {
      const wildcard: string | undefined = segment[1];
      const recursive: string | undefined = segment[2];
      return wildcard === undefined
        ? { literal: decoded(segment[3]), recursive: false }
        : { wildcard, recursive: recursive !== undefined };
    });
    return { start, open, close: closing(rules, open), segments };
  });
  const stretches = [...headers, ...declared].sort((one, other) => one.start - other.start);

  const blocks = headers.map(block => {
    let own = '';
    let at = block.open + 1;
    for (const inner of stretches) {
      if (inner.start < at || inner.close > block.close) continue;
      own += `${rules.slice(at, inner.start)} `;
      at = inner.close + 1;
    }
    return {
      path: headers
        .filter(around => around.open <= block.open && block.close <= around.close)
        .flatMap(around => around.segments),
      allows: ownAllows(own + rules.slice(at, block.close)),
    };
  });
  assert.equal(
    blocks.reduce((count, block) => count + block.allows.length, 0),
    keywordsAt(rules, 'allow').length,
    'every allow of firestore.rules stands in a block this read'
  );
  return blocks;
}

/** A profile's path from the service's root: the two ids are any, the rest must be these words. */
const PROFILE_PATH: (string | null)[] = ['databases', null, 'documents', 'users', null];

/**
 * Whether a block at that path can match a document at `target`, a profile
 * unless told otherwise. A plain wildcard takes one segment and so does a
 * literal, which must equal the word there or stand where an id does. A
 * recursive wildcard takes whatever is left over, none included, which is
 * version 2 of the rules language; firestore.rules is held to it below.
 */
function reaches(path: Segment[], target: (string | null)[] = PROFILE_PATH): boolean {
  if (path.length === 0) return target.length === 0;
  const [segment, ...rest] = path;
  if (segment.recursive) {
    return Array.from({ length: target.length + 1 }, (_, taken) => taken).some(taken =>
      reaches(rest, target.slice(taken))
    );
  }
  if (target.length === 0) return false;
  const fits = segment.literal === undefined || target[0] === null || segment.literal === target[0];
  return fits && reaches(rest, target.slice(1));
}

/** Whether an allow grants nothing, its condition being the word false. */
const denies = (allow: Allow): boolean => allow.condition !== null && plain(unwrapped(allow.condition)) === 'false';

/**
 * An allow that lets a create or an update round the profile's validators,
 * spelled out, in a list of one; an empty list where it does not. Reads and
 * deletes write no field, and a denial grants nothing. A `write`, or no
 * condition at all, goes round both. A create must need userCreateValid() and
 * an update userUpdateValid(), as terms of the condition and not as a branch
 * of it.
 */
function roundTheValidators(allow: Allow): string[] {
  const writes: string[] = allow.methods.filter(
    method => method === 'write' || method === 'create' || method === 'update'
  );
  if (writes.length === 0 || denies(allow)) return [];

  const { condition } = allow;
  if (condition === null) return [`allow ${allow.methods.join(', ')}`];
  const spelled = `allow ${allow.methods.join(', ')}: if ${oneLine(condition)}`;
  if (writes.includes('write')) return [spelled];

  const terms = conjuncts(condition);
  const held = (method: string, validator: string): boolean =>
    !writes.includes(method) || terms.includes(`${validator}()`);
  return held('create', 'userCreateValid') && held('update', 'userUpdateValid') ? [] : [spelled];
}

void test("the field the recount reads an account's tier from is one no client may write", () => {
  const rules = withoutComments(readFileSync(FIRESTORE_RULES, 'utf8').replace(/\r\n/g, '\n'));
  const [field] = TIER_FIELD_PATH.split('.');
  const declared = rulesFunctions(rules);
  const blocks = matchBlocks(rules, declared);
  const onAProfile = blocks.filter(block => reaches(block.path)).flatMap(block => block.allows);
  const touched = rulesFunction(declared, 'touched');

  assert.equal(TIER_FIELD_PATH, 'subscription.tier');
  assert.match(rules, /^\s*rules_version\s*=\s*(['"])2\1/, 'the rules are read as version 2');
  assert.deepEqual(
    blocks
      .flatMap(block => block.path)
      .map(segment => segment.wildcard)
      .filter(name => name === 'request' || name === 'resource'),
    [],
    'no wildcard takes the name of the write or of the stored document'
  );

  assert.ok(
    touched.parameters.length === 1 && !NOT_TO_BE_REBOUND.includes(touched.parameters[0]),
    'touched() takes the field alone'
  );
  assert.deepEqual(
    statements(touched.body).map(plain),
    [plain(`return request.resource.data.diff(resource.data).affectedKeys().hasAny([${touched.parameters[0]}])`)],
    'touched() asks whether the write adds, changes or removes the field, and binds nothing first'
  );
  assert.ok(
    validatorTerms(declared, 'userCreateValid').includes(plain(`!('${field}' in d)`)),
    `a profile is created without ${field}`
  );
  assert.ok(
    validatorTerms(declared, 'userUpdateValid').includes(plain(`!touched('${field}')`)),
    `an update of a profile leaves ${field} untouched`
  );

  assert.deepEqual(
    onAProfile.flatMap(roundTheValidators),
    [],
    'every create and update that can reach a profile needs the function that refuses the field'
  );
  assert.deepEqual(
    ['create', 'update'].filter(
      method => !onAProfile.some(allow => allow.methods.includes(method) && !denies(allow))
    ),
    [],
    'a profile can still be created and updated, through those two functions'
  );
});
