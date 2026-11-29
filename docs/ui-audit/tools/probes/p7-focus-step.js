/**
 * P7, one focus step: a single read of `document.activeElement`, taken after
 * the walk has pressed one real Tab (or Shift+Tab), so `:focus-visible` means
 * what a keyboard sees. It reads the element's selector, role and name (axe's
 * when axe-core is loaded and idle, else its label, `aria-label`,
 * `aria-labelledby` or words), whether it matches `:focus-visible`, every
 * indicator it paints, and whether something else covers its centre. The
 * indicators read: its own outline, marked invisible when the element is
 * painted at opacity 0 (Material's native checkbox and radio inputs, which
 * the app's outline still lands on); its box-shadow; Material's
 * `.mat-focus-indicator::before`, on or inside the element or, for those
 * native checkbox and radio inputs, beside it in the box they share
 * (`.mdc-checkbox`, `.mdc-radio`), where Material draws their ring; a form
 * field's edge; the outline of the nearest ancestor drawn while it holds the
 * focus, a11y.frame-ring's frame round a transaction row, the filter pills
 * and the upload area; and the state layer Material paints for focus on a
 * menu item, a button toggle, a chip, a tab, a switch, a checkbox or a
 * radio. A step count kept on
 * `window` numbers the reads of one page load. The one row passes when the
 * element is focus-visible, is not covered and paints a visible outline, a
 * drawn focus indicator, a focused field's edge or a frame outline. One
 * whose only look is a state layer reads as information, for the walk and
 * P8 to judge, since styles.scss leaves those controls Material's own focus
 * look. A box-shadow is listed but never counts as the indicator, since an
 * elevation paints one whether or not the element has focus. A dialog still
 * opening or closing is refused, and the step is not counted.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P7', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const step = (window.__auditFocusStep = (window.__auditFocusStep ?? 0) + 1);
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) {
    return [{ probe: 'P7', route, selector: el ? el.tagName.toLowerCase() : 'none', reading: { step, focus: 'the page itself' }, verdict: 'fail' }];
  }

  const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = () => {
    if (typeof axe !== 'undefined' && axe.commons?.text?.accessibleText) {
      try {
        axe.setup(document);
        try {
          return { name: tidy(axe.commons.text.accessibleText(el)), by: 'axe' };
        } finally {
          axe.teardown();
        }
      } catch (error) {
        return { name: null, by: `axe refused: ${error.message}` };
      }
    }
    const labelledBy = tidy((el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent).join(' '));
    const labels = tidy([...(el.labels ?? [])].map((l) => l.textContent).join(' '));
    return { name: tidy(el.getAttribute('aria-label')) || labelledBy || labels || tidy(el.textContent).slice(0, 60), by: 'markup' };
  };

  const alpha = (c) => {
    if (c === 'transparent') return 0;
    const m = /\/\s*([\d.]+%?)\s*\)$/.exec(c) ?? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+%?)\s*\)$/.exec(c);
    if (!m) return 1;
    return m[1].endsWith('%') ? parseFloat(m[1]) / 100 : Number(m[1]);
  };
  const LAYERS = [
    ['.mat-mdc-menu-item', (n) => n, null],
    ['.mat-button-toggle-button', (n) => n.closest('.mat-button-toggle')?.querySelector('.mat-button-toggle-focus-overlay'), null],
    ['.mat-mdc-chip-remove, .mat-mdc-chip-edit', (n) => n, '::after'],
    ['.mat-mdc-chip, .mat-mdc-chip *', (n) => n.closest('.mat-mdc-chip')?.querySelector('.mat-mdc-chip-focus-overlay'), null],
    ['.mat-mdc-tab, .mat-mdc-tab-link', (n) => n.querySelector('.mdc-tab__ripple'), '::before'],
    ['.mdc-switch', (n) => n.querySelector('.mdc-switch__ripple'), '::after'],
    ['.mdc-checkbox__native-control', (n) => n.parentElement?.querySelector('.mdc-checkbox__ripple'), null],
    ['.mdc-radio__native-control', (n) => n.parentElement?.querySelector('.mdc-radio__background'), '::before'],
  ];
  const stateLayer = (n) => {
    const found = LAYERS.find(([match]) => n.matches(match));
    const node = found?.[1](n);
    if (!node) return null;
    const s = getComputedStyle(node, found[2]);
    return {
      kind: 'state layer', on: `${node === n ? 'itself' : sel(node)}${found[2] ?? ''}`,
      color: s.backgroundColor, opacity: s.opacity,
      drawn: s.display !== 'none' && Number(s.opacity) > 0 && alpha(s.backgroundColor) > 0,
    };
  };

  const cs = getComputedStyle(el);
  const seen = el.checkVisibility({ opacityProperty: true });
  const indicators = [];
  if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) {
    indicators.push({
      kind: 'outline', style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor, offset: cs.outlineOffset,
      ...(seen ? {} : { invisible: true, note: 'painted at opacity 0' }),
    });
  }
  if (cs.boxShadow && cs.boxShadow !== 'none') indicators.push({ kind: 'box-shadow', value: cs.boxShadow });
  const host = el.classList.contains('mat-focus-indicator') ? el
    : el.querySelector(':scope > .mat-focus-indicator') ?? el.querySelector('.mat-focus-indicator')
      ?? (el.matches('.mdc-checkbox__native-control, .mdc-radio__native-control')
        ? el.parentElement?.querySelector(':scope > .mat-focus-indicator') ?? null : null);
  if (host) {
    const b = getComputedStyle(host, '::before');
    const drawn = b.display !== 'none' && b.content !== 'none' && b.borderTopStyle !== 'none' && parseFloat(b.borderTopWidth) > 0;
    indicators.push({
      kind: 'mat-focus-indicator', on: host === el ? 'itself' : sel(host), drawn, display: b.display,
      style: b.borderTopStyle, width: b.borderTopWidth, color: b.borderTopColor,
      inset: b.top, radius: b.borderTopLeftRadius,
    });
  }
  const field = el.closest('.mat-mdc-form-field');
  const edge = field?.querySelector('.mdc-notched-outline__leading, .mdc-line-ripple');
  if (edge) {
    const e = getComputedStyle(edge);
    const ripple = edge.classList.contains('mdc-line-ripple');
    const after = ripple ? getComputedStyle(edge, '::after') : null;
    indicators.push({
      kind: ripple ? 'field underline' : 'field outline',
      width: ripple ? after.borderBottomWidth : e.borderTopWidth,
      color: ripple ? after.borderBottomColor : e.borderTopColor,
      focused: field.classList.contains('mat-focused'),
    });
  }
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (a.matches(':has(:focus-visible)') && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) {
      indicators.push({ kind: 'frame outline', on: sel(a), style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor, offset: s.outlineOffset });
      break;
    }
  }
  const layer = stateLayer(el);
  if (layer) indicators.push(layer);

  const r = el.getBoundingClientRect();
  const x = (r.left + r.right) / 2;
  const y = (r.top + r.bottom) / 2;
  const inView = x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
  const hit = inView ? document.elementFromPoint(x, y) : null;
  const coveredBy = !inView ? 'out of view' : hit && hit !== el && !el.contains(hit) && !hit.contains(el) ? sel(hit) : null;

  const focusVisible = el.matches(':focus-visible');
  const paints = indicators.some((i) => (i.kind === 'outline' && !i.invisible)
    || i.kind === 'frame outline'
    || (i.kind === 'mat-focus-indicator' && i.drawn)
    || (i.kind.startsWith('field') && i.focused));
  const layered = indicators.some((i) => i.kind === 'state layer' && i.drawn);
  return [{
    probe: 'P7', route, selector: sel(el),
    reading: {
      step, tag: el.tagName.toLowerCase(), role: el.getAttribute('role'), ...nameOf(), focusVisible, seen, indicators,
      rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`, coveredBy,
    },
    verdict: !focusVisible || coveredBy ? 'fail' : paints ? 'pass' : layered ? 'info' : 'fail',
  }];
})()
