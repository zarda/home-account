/**
 * The notice of a setting the account did not save, in the catalog's English
 * words, for a spec whose translator reads the catalog: `setting` is the
 * control's label as the page draws it. The one copy of the sentence the
 * settings specs expect; `save-failed.utils.spec.ts` holds it to the catalog
 * and to what the app builds.
 */
export const saveFailed = (setting: string): string => `Couldn't save “${setting}” to your account.`;

/**
 * The same notice as a translator that echoes its key and parameters writes
 * it, for a spec that reads the key: `labelKey` is the catalog key of the
 * control's label.
 */
export const saveFailedKeyed = (labelKey: string): string => `settings.saveFailed:{"setting":"${labelKey}"}`;
