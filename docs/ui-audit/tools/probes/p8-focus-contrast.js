/**
 * P8, the focused element's indicator against what it is painted on, with
 * the arithmetic of docs/e2e.md's "Reading a painted colour" (ch, over,
 * painted, lum and ratio, unchanged), run after one real Tab as P7 is. An
 * outline drawn outside the box (an offset of 0 or more) is scored against
 * the parent's chain and, beside it, against the element's own fill; an
 * inset outline and an inset box-shadow against the element's chain;
 * Material's `.mat-focus-indicator::before` against its own chain, found on
 * or inside the element or, for Material's native checkbox and radio inputs,
 * beside it in the box they share (`.mdc-checkbox`, `.mdc-radio`), where
 * Material draws their ring; an outer box-shadow against the parent's; a
 * form field's edge against the chain under it; and the outline
 * of the nearest ancestor drawn while it holds the focus (a11y.frame-ring's
 * frame) against the frame's own chain when it is inset, as the transaction
 * row's is, and its parent's when it is not. Each indicator is a row, passing
 * at 3:1, WCAG's bar for a non-text graphic. An outline on an element painted
 * at opacity 0 (Material's native checkbox and radio inputs) is shown to
 * nobody, and reads as information. The state layer Material paints for
 * focus on a menu item, a button toggle, a chip, a tab, a switch, a checkbox
 * or a radio is scored as the pixel it changes: its colour at its opacity
 * over the chain under it, against that chain alone. It reads as
 * information, since styles.scss leaves those controls Material's own focus
 * look, for the walk to judge. A box-shadow's row is information only, as in
 * P7, since an elevation paints one whatever has focus. An element that is
 * not focus-visible fails each row, and one that paints no indicator and no
 * drawn state layer fails in one row. A dialog still opening or closing is
 * refused, and running animations are finished first, as the helper does.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P8', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const add = (selector, reading, verdict) => rows.push({ probe: 'P8', route, selector, reading, verdict });

  document.getAnimations().forEach(a => { try { a.finish(); } catch {} });
  const ch = c => {
    const m = /^(rgba?|color)\((?:srgb\s+)?(.*)\)$/i.exec(c.trim());
    const n = m ? m[2].split(/[\s,\/]+/).filter(Boolean).map(Number) : [];
    if (n.length < 3 || n.some(Number.isNaN)) throw new Error(`cannot read ${c}`);
    const k = m[1].toLowerCase() === 'color' ? 255 : 1;
    return { rgb: n.slice(0, 3).map(v => v * k), a: n[3] ?? 1 };
  };
  const over = (t, b) => {
    const a = t.a + b.a * (1 - t.a);
    return { rgb: t.rgb.map((v, i) => a ? (v * t.a + b.rgb[i] * b.a * (1 - t.a)) / a : 0), a };
  };
  const painted = (el, top = { rgb: [0, 0, 0], a: 0 }) => {
    let p = top;
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      p = over(p, ch(s.backgroundColor));
      p = { rgb: p.rgb, a: p.a * Number(s.opacity) };
    }
    if (p.a < 1 - 1e-9) throw new Error('nothing opaque under it');
    return p.rgb.map(v => Math.min(255, Math.max(0, Math.round(v))));
  };
  const lum = rgb => rgb.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (el, colour = getComputedStyle(el).color) => {
    const [hi, lo] = [lum(painted(el, ch(colour))), lum(painted(el))].sort((x, y) => y - x);
    return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
  };
  const between = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return +((hi + 0.05) / (lo + 0.05)).toFixed(2);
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

  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) {
    add(el ? el.tagName.toLowerCase() : 'none', 'focus is on the page itself', 'fail');
    return rows;
  }
  const at = sel(el);
  const focusVisible = el.matches(':focus-visible');
  const score = (kind, colour, against, extra = {}) => {
    try {
      const value = ratio(against, colour);
      const shadow = kind.endsWith('box-shadow');
      add(at, { kind, colour, against: against === el ? 'itself' : sel(against), ratio: value, focusVisible, ...extra },
        shadow ? 'info' : focusVisible && value >= 3 ? 'pass' : 'fail');
    } catch (error) {
      add(at, { kind, colour, against: against === el ? 'itself' : sel(against), error: error.message, focusVisible }, 'error');
    }
  };

  const cs = getComputedStyle(el);
  const parent = el.parentElement ?? el;
  const seen = el.checkVisibility({ opacityProperty: true });
  if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) {
    if (!seen) {
      add(at, { kind: 'outline', colour: cs.outlineColor, width: cs.outlineWidth, invisible: true, note: 'painted at opacity 0', focusVisible }, 'info');
    } else {
      const outside = parseFloat(cs.outlineOffset) >= 0;
      let ownFill = null;
      if (outside) {
        try { ownFill = ratio(el, cs.outlineColor); } catch (error) { ownFill = error.message; }
      }
      score(outside ? 'outline' : 'inset outline', cs.outlineColor, outside ? parent : el,
        outside ? { width: cs.outlineWidth, offset: cs.outlineOffset, againstItsOwnFill: ownFill } : { width: cs.outlineWidth, offset: cs.outlineOffset });
    }
  }
  const host = el.classList.contains('mat-focus-indicator') ? el
    : el.querySelector(':scope > .mat-focus-indicator') ?? el.querySelector('.mat-focus-indicator')
      ?? (el.matches('.mdc-checkbox__native-control, .mdc-radio__native-control')
        ? el.parentElement?.querySelector(':scope > .mat-focus-indicator') ?? null : null);
  if (host) {
    const b = getComputedStyle(host, '::before');
    if (b.display !== 'none' && b.content !== 'none' && b.borderTopStyle !== 'none' && parseFloat(b.borderTopWidth) > 0) {
      score('mat-focus-indicator', b.borderTopColor, host, { width: b.borderTopWidth });
    }
  }
  if (cs.boxShadow && cs.boxShadow !== 'none') {
    const colour = /(rgba?\([^)]*\)|color\([^)]*\))/.exec(cs.boxShadow)?.[1];
    if (colour) score(/\binset\b/.test(cs.boxShadow) ? 'inset box-shadow' : 'box-shadow', colour, /\binset\b/.test(cs.boxShadow) ? el : parent, { value: cs.boxShadow });
  }
  const field = el.closest('.mat-mdc-form-field');
  const edge = field?.querySelector('.mdc-notched-outline__leading, .mdc-line-ripple');
  if (edge && field.classList.contains('mat-focused')) {
    const ripple = edge.classList.contains('mdc-line-ripple');
    const colour = ripple ? getComputedStyle(edge, '::after').borderBottomColor : getComputedStyle(edge).borderTopColor;
    score(ripple ? 'field underline' : 'field outline', colour, edge);
  }
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (a.matches(':has(:focus-visible)') && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) {
      const inset = parseFloat(s.outlineOffset) < 0;
      score('frame outline', s.outlineColor, inset ? a : a.parentElement ?? a, { on: sel(a), width: s.outlineWidth, offset: s.outlineOffset });
      break;
    }
  }
  const found = LAYERS.find(([match]) => el.matches(match));
  const node = found?.[1](el);
  if (node) {
    const pseudo = found[2];
    const on = `${node === el ? 'itself' : sel(node)}${pseudo ?? ''}`;
    const s = getComputedStyle(node, pseudo);
    try {
      const c = ch(s.backgroundColor);
      const layer = { rgb: c.rgb, a: c.a * Number(s.opacity) };
      const focused = pseudo ? painted(node, layer) : painted(node);
      const unfocused = pseudo ? painted(node) : painted(node.parentElement);
      add(at, {
        kind: 'state layer', on, colour: s.backgroundColor, opacity: s.opacity, drawn: s.display !== 'none' && layer.a > 0,
        focused: `rgb(${focused.join(', ')})`, unfocused: `rgb(${unfocused.join(', ')})`,
        ratio: between(focused, unfocused), focusVisible, note: 'own focus look: state layer',
      }, focusVisible ? 'info' : 'fail');
    } catch (error) {
      add(at, { kind: 'state layer', on, colour: s.backgroundColor, opacity: s.opacity, error: error.message, focusVisible }, 'error');
    }
  }

  const INDICATORS = ['outline', 'inset outline', 'mat-focus-indicator', 'field underline', 'field outline', 'frame outline', 'state layer'];
  if (!rows.some((r) => INDICATORS.includes(r.reading.kind) && !r.reading.invisible && r.reading.drawn !== false)) {
    add(at, { focusVisible, indicator: 'none found' }, 'fail');
  }
  return rows;
})()
