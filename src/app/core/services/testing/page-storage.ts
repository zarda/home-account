/// <reference types="jasmine" />

const storages = (): Storage[] => [localStorage, sessionStorage];

/**
 * Puts localStorage and sessionStorage back as each case of the calling
 * describe found them: a key it wrote is taken out, one it changed or took
 * out is put back. Called first in a describe's body, so its `afterEach`
 * runs after the describe's own, a fake clock's removal among them.
 *
 * It waits one turn before it reads them. A component's work can end after
 * its case does, as an AI summary asked for on the first render is stored
 * once the answer resolves, and a clear made as the case ends comes before
 * that write. The page guard (page-guard.ts) takes out a key left behind and
 * names the spec that left it; a describe that calls this leaves none.
 */
export function keepTheStorageWhereFound(): void {
  let found: Map<string, string>[] = [];
  beforeEach(() => {
    found = storages().map(storage => new Map(Object.keys(storage).map(key => [key, storage.getItem(key) ?? ''])));
  });
  afterEach(async () => {
    await new Promise<void>(resolve => setTimeout(resolve));
    storages().forEach((storage, index) => {
      for (const key of Object.keys(storage)) if (!found[index].has(key)) storage.removeItem(key);
      for (const [key, value] of found[index]) if (storage.getItem(key) !== value) storage.setItem(key, value);
    });
  });
}
