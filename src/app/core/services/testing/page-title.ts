/// <reference types="jasmine" />

/**
 * Puts the document's title back as each case of the calling describe found
 * it. Called in a describe's body: a `beforeEach` records the title and an
 * `afterEach` restores it.
 *
 * A navigation through the real route table hands each page's name to
 * AppTitleStrategy, which writes the document's title, and nothing takes it
 * back when the module goes: the title belongs to the page, not to an
 * injector. The page guard (page-guard.ts) puts a title left behind back and
 * names the spec that left it; a describe that navigates calls this, so it
 * leaves none.
 */
export function keepTheTitleWhereFound(): void {
  let found = '';
  beforeEach(() => {
    found = document.title;
  });
  afterEach(() => {
    document.title = found;
  });
}
