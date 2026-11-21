/**
 * P6, the heading outline, read as journey 124 reads it: every shown h1–h6
 * and `role="heading"` outside an `aria-hidden` or `inert` subtree and not
 * hidden by `visibility` (a tab body that is leaving is inert, and keeps its
 * content while a pane the host is not showing holds its transition), its
 * level from `aria-level`, else its tag, else 2 as ARIA reads a bare
 * `role="heading"`.
 * A heading that sits more than one level under the one before it fails, and
 * so does one with no words. The summary also fails a page that does not
 * hold exactly one h1, or that opens below it, unless a dialog is open: an
 * open dialog leaves the page `aria-hidden`, so the read is the dialog's own
 * outline. A dialog still opening or closing is refused. Rows { probe, route,
 * selector, reading, verdict }, the last one the summary.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P6', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
  }
  const sel = (el) => {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && n !== document.body && parts.length < 5; n = n.parentElement) {
      if (n.id && !/^(mat-|cdk-)/.test(n.id)) { parts.unshift(`#${CSS.escape(n.id)}`); break; }
      let part = n.tagName.toLowerCase();
      const classes = [...n.classList].filter((c) => !/^(ng-|cdk-|mdc-|mat-mdc-|mat-focus)/.test(c)).slice(0, 2);
      if (classes.length) part += `.${classes.map((c) => CSS.escape(c)).join('.')}`;
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`;
      parts.unshift(part);
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  };
  const rows = [];
  const add = (selector, reading, verdict) => rows.push({ probe: 'P6', route, selector, reading, verdict });

  const dialog = !!document.querySelector('.cdk-overlay-container :is(mat-dialog-container, .mat-mdc-dialog-container, [aria-modal="true"])');
  const heads = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')]
    .filter((h) => h.checkVisibility({ visibilityProperty: true }) && !h.closest('[aria-hidden="true"], [inert]'))
    .map((h) => ({
      h,
      level: Number(h.getAttribute('aria-level') ?? (/^H\d$/.test(h.tagName) ? h.tagName[1] : 2)),
      text: h.textContent.replace(/\s+/g, ' ').trim(),
    }));

  let jumps = 0;
  let empty = 0;
  heads.forEach(({ h, level, text }, i) => {
    const jump = i > 0 && level > heads[i - 1].level + 1;
    if (jump) jumps++;
    if (!text) empty++;
    add(sel(h), jump ? `H${level} ${text.slice(0, 60)} (after H${heads[i - 1].level})` : `H${level} ${text.slice(0, 60)}`,
      jump || !text ? 'fail' : 'pass');
  });

  const h1 = heads.filter((x) => x.level === 1).length;
  const opensAt = heads[0]?.level ?? null;
  const pageFails = !dialog && (h1 !== 1 || opensAt !== 1);
  add('(summary)', {
    outline: heads.map(({ level, text }) => `H${level} ${text.slice(0, 30)}`),
    h1, opensAt, jumps, empty, dialog,
  }, !heads.length || jumps || empty || pageFails ? 'fail' : 'pass');
  return rows;
})()
