import ja from '../../../assets/i18n/ja.json';
import tc from '../../../assets/i18n/tc.json';

type Entry = readonly [key: string, text: string];

/** Every string value in a catalog with its dotted key, plural members included. */
function entries(node: unknown, prefix = ''): Entry[] {
  if (typeof node === 'string') return [[prefix, node]];
  if (node === null || typeof node !== 'object') return [];
  return Object.entries(node as Record<string, unknown>).flatMap(([name, child]) =>
    entries(child, prefix ? `${prefix}.${name}` : name),
  );
}

const TC = entries(tc);
const JA = entries(ja);

const KEPT_CATEGORISE_KEYS = [
  'settings.deleteCategoryConfirm',
  'settings.categorizationProvider',
  'import.featureAutoCategory',
  'import.categorizingTransactions',
] as const;

const JA_MEMORY_KEYS = [
  'aiPage.categoryMemoryTitle',
  'aiPage.categoryMemoryClearLabel',
  'aiPage.categoryMemoryCleared',
  'aiPage.tagMemoryTitle',
  'aiPage.tagMemoryClearLabel',
  'aiPage.tagMemoryCleared',
  'settings.confirmRestoreMessage',
] as const;

function textOf(list: readonly Entry[], key: string): string | undefined {
  return list.find(([k]) => k === key)?.[1];
}

describe('catalog words (#581)', () => {
  it('addresses the reader in tc as 你 only, because 您 and 你 side by side read as two voices', () => {
    const offenders = TC.filter(([, text]) => text.includes('您')).map(([key]) => key);

    expect(offenders.join(', ')).toBe('');
  });

  it('names a category in tc as 類別, keeping 分類 only for the verb to categorise and inside 未分類', () => {
    const offenders = TC.filter(
      ([key, text]) =>
        !(KEPT_CATEGORISE_KEYS as readonly string[]).includes(key) && text.includes('分類'),
    ).map(([key]) => key);

    expect(offenders.join(', ')).toBe('');
  });

  for (const key of KEPT_CATEGORISE_KEYS) {
    it(`still holds 分類 at ${key}, so the allowlist cannot rot`, () => {
      expect(textOf(TC, key)).withContext(key).toContain('分類');
    });
  }

  it('says 未分類 where the uncategorised bucket is named, never 未類別', () => {
    expect(textOf(TC, 'settings.deleteCategoryConfirm')).toContain('未分類');
  });

  it('writes no remembered thing in ja in the passive 記憶された, because the cards say 記憶した', () => {
    const offenders = JA.filter(([, text]) => text.includes('記憶された')).map(([key]) => key);

    expect(offenders.join(', ')).toBe('');
  });

  for (const key of JA_MEMORY_KEYS) {
    it(`says 記憶した at ${key}, so the two memory cards and the restore message share one verb form`, () => {
      const text = textOf(JA, key);

      expect(text).withContext(key).toContain('記憶した');
    });
  }
});
