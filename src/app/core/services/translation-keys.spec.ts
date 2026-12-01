import en from '../../../assets/i18n/en.json';
import ja from '../../../assets/i18n/ja.json';
import tc from '../../../assets/i18n/tc.json';
import { INTL_LOCALES, type SupportedLocale } from './translation.service';

/**
 * TranslationService.t() returns the key itself when a lookup misses, and setLocale()
 * replaces the whole dictionary rather than layering over English. A key present in one
 * locale but not another therefore renders as raw text (`import.noTransactions`) for
 * users on the locale that lacks it — nothing throws, so only a check like this catches it.
 *
 * category.model.spec.ts asserts the same parity for the categoryNames block alone;
 * this covers every namespace in the file. Keys referenced by the source but defined in
 * no locale at all are checked separately by scripts/check-i18n.mjs, which can read
 * templates off disk.
 *
 * A leaf may be a plural object (#272): members drawn from the CLDR cardinal
 * categories, string values, English only — ja and tc have no number agreement
 * and stay plain strings. Parity is asserted on the bare leaf path, and a
 * plural object's members must be exactly its locale's cardinal categories.
 */

type Tree = Record<string, unknown>;

const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/** A leaf may be a plural object: every member a CLDR category name, every value a string. */
function isPluralObject(value: unknown): value is Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.length > 0 &&
    keys.every(key => PLURAL_CATEGORIES.has(key)) &&
    Object.values(value).every(member => typeof member === 'string')
  );
}

const REFERENCE = 'en';
const LOCALES: { name: SupportedLocale; tree: Tree }[] = [
  { name: REFERENCE, tree: en },
  { name: 'ja', tree: ja },
  { name: 'tc', tree: tc },
];

/** Dotted paths of every leaf, e.g. `import.noTransactions`. */
function leafKeys(tree: Tree, prefix = '', out: string[] = []): string[] {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value) && !isPluralObject(value)) {
      leafKeys(value as Tree, path, out);
    } else {
      out.push(path);
    }
  }
  return out;
}

function leafValue(tree: Tree, key: string): unknown {
  return key.split('.').reduce<unknown>((node, segment) => {
    return node !== null && typeof node === 'object'
      ? (node as Record<string, unknown>)[segment]
      : undefined;
  }, tree);
}

describe('translation files', () => {
  const keysByLocale = new Map(LOCALES.map(l => [l.name, leafKeys(l.tree).sort()]));
  const reference = keysByLocale.get(REFERENCE)!;

  it('defines at least one key', () => {
    expect(reference.length).toBeGreaterThan(0);
  });

  it('names an AI provider one way in tc: 供應商, never 服務商 or 服務供應商', () => {
    const strings = (value: unknown): string[] =>
      typeof value === 'string' ? [value] : isPluralObject(value) ? Object.values(value) : [];
    const otherWords = keysByLocale
      .get('tc')!
      .filter(key => strings(leafValue(tc, key)).some(text => /服務商|服務供應商/.test(text)));
    const naming = keysByLocale
      .get('tc')!
      .filter(key => strings(leafValue(tc, key)).some(text => text.includes('供應商')));

    expect(otherWords.join(', ')).toBe('', 'tc keys naming the provider another way');
    expect(naming.length).withContext('tc keys naming the provider').toBeGreaterThanOrEqual(11);
  });

  for (const { name } of LOCALES.filter(l => l.name !== REFERENCE)) {
    it(`keeps the same key set in ${name} as in ${REFERENCE}`, () => {
      const keys = keysByLocale.get(name)!;
      const present = new Set(keys);
      const expected = new Set(reference);

      const missing = reference.filter(k => !present.has(k));
      const extra = keys.filter(k => !expected.has(k));

      expect(missing.join(', ')).toBe('', `missing from ${name}, but defined in ${REFERENCE}`);
      expect(extra.join(', ')).toBe('', `defined in ${name}, but not in ${REFERENCE}`);
    });
  }

  for (const { name, tree } of LOCALES) {
    it(`gives every key a non-empty string in ${name}`, () => {
      const bad = keysByLocale
        .get(name)!
        .filter(key => {
          const value = leafValue(tree, key);
          if (isPluralObject(value)) {
            return Object.values(value).some(member => member.trim() === '');
          }
          return typeof value !== 'string' || value.trim() === '';
        });
      expect(bad.join(', ')).toBe('', `blank or non-string values in ${name}`);
    });
  }

  for (const { name, tree } of LOCALES) {
    it(`shapes every plural entry after ${name}'s cardinal categories`, () => {
      const expected = [...new Intl.PluralRules(INTL_LOCALES[name]).resolvedOptions().pluralCategories]
        .sort()
        .join(',');
      const bad = keysByLocale.get(name)!.filter(key => {
        const value = leafValue(tree, key);
        return isPluralObject(value) && Object.keys(value).sort().join(',') !== expected;
      });
      expect(bad.join(', ')).toBe('', `plural members out of shape in ${name}`);
    });
  }

  for (const { name, tree } of LOCALES.filter(l => l.name !== REFERENCE)) {
    it(`fills the same placeholders in ${name} as in ${REFERENCE}`, () => {
      const drift = reference
        .map(key => {
          const optional = OPTIONAL_PLACEHOLDERS[key] ?? [];
          const wanted = placeholders(leafValue(en, key));
          const got = placeholders(leafValue(tree, key));
          const missing = [...wanted].filter(p => !got.has(p) && !optional.includes(p));
          /**
           * The slots a translation has and English lacks, with no carve-out:
           * a call site builds its params from the English string, so such a
           * slot is never filled and renders with its braces showing.
           */
          const extra = [...got].filter(p => !wanted.has(p));
          return missing.length || extra.length
            ? `${key} (missing ${missing.join('/') || 'none'}, extra ${extra.join('/') || 'none'})`
            : '';
        })
        .filter(Boolean);

      expect(drift.join('; ')).toBe('', `placeholder drift in ${name}`);
    });
  }

  it('lists only optional slots that English interpolates', () => {
    const stale = Object.entries(OPTIONAL_PLACEHOLDERS).flatMap(([key, slots]) => {
      const wanted = placeholders(leafValue(en, key));
      return slots.filter(slot => !wanted.has(slot)).map(slot => `${key} (${slot})`);
    });

    expect(stale.join(', ')).toBe('', `optional placeholders ${REFERENCE} no longer has`);
  });

  for (const { name, tree } of LOCALES) {
    it(`quotes a description in ${name} only where its caller never hands it a stand-in`, () => {
      const strays = keysByLocale
        .get(name)!
        .filter(key => quotesDescription(leafValue(tree, key)) && !(key in QUOTES_A_REAL_DESCRIPTION));

      expect(strays.join(', ')).toBe('', `keys that quote {{description}} in ${name}`);
    });
  }

  it('lists only keys some catalog still quotes a description in', () => {
    const stale = Object.keys(QUOTES_A_REAL_DESCRIPTION).filter(
      key => !LOCALES.some(({ tree }) => quotesDescription(leafValue(tree, key)))
    );

    expect(stale.join(', ')).toBe('', 'keys listed as quoting a description that no catalog quotes');
  });
});

/**
 * The keys that may quote {{description}} themselves, each with why its
 * caller never hands it a stand-in.
 */
const QUOTES_A_REAL_DESCRIPTION: Record<string, string> = {
  'transactions.deleteConfirmMessage': 'an untitled transaction is asked about by deleteUntitledMessage (isUntitled)',
  'transactions.deleteSplitPartMessage': 'an untitled part is asked about by deleteUntitledSplitPartMessage (isUntitled)',
  'transactions.share.stopMessage': 'an untitled transaction is asked about by stopUntitledMessage (isUntitled)',
  'transactions.share.stopMessageOffline': 'an untitled transaction is asked about by stopUntitledMessageOffline (isUntitled)',
  'import.splitRowLabel': 'a blank row\'s trigger is named import.splitRow (splitLabel, descriptionIsUnfilled)',
  'import.mergeIntoLabel': 'the trigger is offered only under canMerge, which refuses a blank row (mergeableRow)',
  'import.removeRowLabel': 'a blank row\'s trigger is named common.remove (removeLabel, descriptionIsUnfilled)',
};

/** Whether a value, or any member of a plural one, puts quotation marks round its description. */
function quotesDescription(value: unknown): boolean {
  if (isPluralObject(value)) return Object.values(value).some(quotesDescription);
  return typeof value === 'string' && /["“「『]\{\{description\}\}["”」』]/.test(value);
}

/**
 * Placeholders a translation may leave out on purpose, with the reason.
 *
 * An allow-list rather than a looser rule: each of these is a judgement call
 * about one string, and the whole value of the check is that adding a slot to
 * English and forgetting the other two files fails loudly.
 *
 * An entry whose slot English no longer interpolates fails its own case: it
 * excuses nothing, and would go on excusing the next string worded the same way.
 */
const OPTIONAL_PLACEHOLDERS: Record<string, string[]> = {
  'settings.everyMonthOn': ['suffix'],
  'settings.everyNMonthsOn': ['suffix'],
};

/** The `{{name}}` slots a value interpolates; for a plural object, the union across members. */
function placeholders(value: unknown): Set<string> {
  if (isPluralObject(value)) {
    const union = new Set<string>();
    for (const member of Object.values(value)) {
      for (const slot of placeholders(member)) union.add(slot);
    }
    return union;
  }
  if (typeof value !== 'string') return new Set();
  return new Set([...value.matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]));
}
