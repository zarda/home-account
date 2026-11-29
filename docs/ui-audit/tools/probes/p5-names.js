/**
 * P5, names. Every shown control's accessible name as axe computes it for its
 * own rules (`axe.commons.text.accessibleText`, over a tree `axe.setup`
 * builds for this read and `axe.teardown` removes, as accessibleName in
 * src/app/core/services/testing/axe.ts reads it). A control with no name
 * fails. Controls of one role sharing a name fail when they repeat one
 * structure, as a list's rows do, since a reader cannot tell them apart; the
 * same name in different structures reads as information. A focusable
 * element with no role whose tag is not a control (a `div` with `routerLink`
 * or a `tabindex`) is listed as information with its tag and name, since
 * nothing tells a reader what it is or what it does. Every canvas is read
 * too, for a role, a name and fallback content: it passes on a name or
 * fallback content alone, a role without either being no text alternative,
 * and one marked `presentation` or `none` reads as information. axe-core
 * must be loaded on the page first, as journey 77 loads it; a pass still
 * running refuses the read, and so does a dialog still opening or closing.
 * Rows { probe, route, selector, reading, verdict }, the last one the
 * summary.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P5', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const add = (selector, reading, verdict) => rows.push({ probe: 'P5', route, selector, reading, verdict });

  if (typeof axe === 'undefined' || !axe.commons?.text?.accessibleText) {
    add('(page)', 'axe-core is not loaded on this page', 'error');
    return rows;
  }
  try {
    axe.setup(document);
  } catch (error) {
    add('(page)', `axe.setup refused, so a pass is still running: ${error.message}`, 'error');
    return rows;
  }

  const CONTROLS = [
    'a[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea', 'summary',
    '[role="button"]', '[role="link"]', '[role="tab"]', '[role="menuitem"]', '[role="menuitemcheckbox"]',
    '[role="menuitemradio"]', '[role="option"]', '[role="checkbox"]', '[role="radio"]', '[role="switch"]',
    '[role="slider"]', '[role="combobox"]', '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  const ROLELESS = '[tabindex]:not([tabindex="-1"]):not(a, button, input, select, textarea, summary, [role])';
  const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (el) => el.checkVisibility({ visibilityProperty: true })
    && !el.closest('[aria-hidden="true"], [inert]')
    && el.getBoundingClientRect().width > 1 && el.getBoundingClientRect().height > 1;

  const named = [];
  let unnamed = 0;
  let shared = 0;
  let roleless = 0;
  try {
    for (const el of document.querySelectorAll(CONTROLS)) {
      if (!shown(el)) continue;
      const role = el.getAttribute('role') ?? (el.matches('input') ? `input[${el.type}]` : el.tagName.toLowerCase());
      let name;
      try {
        name = tidy(axe.commons.text.accessibleText(el));
      } catch (error) {
        add(sel(el), { role, error: error.message }, 'error');
        continue;
      }
      named.push({ el, role, name, selector: sel(el) });
      if (el.matches(ROLELESS)) {
        roleless++;
        add(sel(el), { role: null, tag: el.tagName.toLowerCase(), name, note: 'focusable, with no role' }, 'info');
      }
      if (!name) {
        unnamed++;
        add(sel(el), { role, name: '', html: el.outerHTML.replace(/\s+/g, ' ').slice(0, 120) }, 'fail');
      }
    }

    const byName = new Map();
    for (const entry of named.filter((e) => e.name)) {
      const key = `${entry.role}\u0000${entry.name.toLocaleLowerCase(document.documentElement.lang || 'en')}`;
      byName.set(key, [...(byName.get(key) ?? []), entry]);
    }
    for (const group of byName.values()) {
      if (group.length < 2) continue;
      const byShape = new Map();
      for (const entry of group) {
        const shape = entry.selector.replace(/:nth-of-type\(\d+\)/g, '');
        byShape.set(shape, [...(byShape.get(shape) ?? []), entry]);
      }
      for (const [shape, siblings] of byShape) {
        if (siblings.length < 2) continue;
        shared += siblings.length;
        add(shape, { role: group[0].role, name: group[0].name, sharedBy: siblings.length, controls: siblings.map((s) => s.selector).slice(0, 6) }, 'fail');
      }
      if (byShape.size > 1) {
        add(group.map((e) => e.selector).slice(0, 4).join(' | '), { role: group[0].role, name: group[0].name, sharedBy: group.length, structures: byShape.size }, 'info');
      }
    }

    for (const canvas of document.querySelectorAll('canvas')) {
      if (!shown(canvas)) continue;
      const role = canvas.getAttribute('role');
      const name = tidy(axe.commons.text.accessibleText(canvas));
      const fallback = tidy(canvas.textContent);
      const decorative = role === 'presentation' || role === 'none';
      add(sel(canvas), { role, name, fallback: fallback.slice(0, 60) }, name || fallback ? 'pass' : decorative ? 'info' : 'fail');
    }
  } finally {
    axe.teardown();
  }

  add('(summary)', { controls: named.length, unnamed, sharedNames: shared, roleless }, unnamed || shared ? 'fail' : 'pass');
  return rows;
})()
