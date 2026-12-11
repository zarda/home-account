/**
 * Names written as a list, joined by the catalog's `common.listSeparator`
 * (`, ` in en, `、` in ja and tc) rather than an ASCII comma every language
 * borrows. No word goes before the last name: a list of categories is read
 * as a run, and `and` or `和` would each need a rule of its own per language.
 * One name stands bare and an empty list is an empty string.
 */
export function joinList(
  t: (key: string, params?: Record<string, string | number>) => string,
  names: readonly string[],
): string {
  return names.join(t('common.listSeparator'));
}
