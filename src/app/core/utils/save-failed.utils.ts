/**
 * The sentence for a setting the account did not save: `settings.saveFailed`
 * with the words the control draws as its label in it, so the notice and the
 * page cannot drift apart (ADR 0293). `labelKey` is the catalog key of that
 * label. The parameter is named `t` so the i18n gate sees the key.
 */
export function saveFailedNotice(
  labelKey: string,
  t: (key: string, params?: Record<string, string | number>) => string
): string {
  return t('settings.saveFailed', { setting: t(labelKey) });
}
