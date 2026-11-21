/**
 * P9, contrast, per surface. With axe-core loaded on the page, axe runs with
 * journey 77's options (wcag2a and wcag2aa, the eight whole-page rules off,
 * button-name without explicit-label) over each surface alone: every open
 * overlay pane, and the page behind them unless one of them is a dialog,
 * since an open dialog hides the page from assistive technology. Every
 * violation's node is a row, so the pass is journey 77's too, and
 * color-contrast's incomplete nodes are listed as information with axe's
 * reason. Then the painted helper of docs/e2e.md's "Reading a painted colour"
 * (ch, over, painted, lum and ratio, unchanged) scores every shown element
 * holding text of its own on those surfaces, against 4.5:1, or 3:1 for large
 * text (24px, or 18.66px bold) and for a glyph; one under its bar fails, a
 * disabled control's reads as information (text inside a disabled control,
 * and the label of a disabled form field, checkbox, radio or switch, which
 * Material marks on the host or beside the switch, WCAG 1.4.3's inactive
 * components), and a chain with nothing opaque under it is listed as
 * information. A dialog still opening or closing is refused, as a single
 * error row. Resolves to rows { probe, route, selector, reading, verdict },
 * the last one the summary.
 */
(async () => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P9', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const add = (selector, reading, verdict) => rows.push({ probe: 'P9', route, selector, reading, verdict });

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

  const panes = [...document.querySelectorAll('.cdk-overlay-container .cdk-overlay-pane')]
    .filter((pane) => pane.childElementCount && pane.checkVisibility());
  const dialog = panes.some((pane) => pane.querySelector('mat-dialog-container, .mat-mdc-dialog-container, [aria-modal="true"]'));
  const overlay = document.querySelector('.cdk-overlay-container');
  const surfaces = [
    ...(dialog ? [] : [{ label: 'page', context: overlay ? { include: [document.body], exclude: [overlay] } : document.body }]),
    ...panes.map((pane) => ({ label: sel(pane.firstElementChild), context: pane })),
  ];

  const options = {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
    rules: {
      ...Object.fromEntries(['html-has-lang', 'document-title', 'landmark-one-main', 'landmark-unique',
        'landmark-banner-is-top-level', 'page-has-heading-one', 'bypass', 'region'].map((id) => [id, { enabled: false }])),
      'button-name': { enabled: true, checks: { 'explicit-label': { enabled: false } } },
    },
    resultTypes: ['violations', 'incomplete'],
  };
  let violations = 0;
  let incomplete = 0;
  if (typeof axe === 'undefined' || typeof axe.run !== 'function') {
    add('(page)', 'axe-core is not loaded on this page, so the painted pass ran alone', 'error');
  } else {
    for (const surface of surfaces) {
      try {
        const result = await axe.run(surface.context, options);
        for (const v of result.violations) {
          for (const node of v.nodes) {
            violations++;
            const data = node.any[0]?.data ?? {};
            add(node.target.join(' '), {
              source: 'axe', rule: v.id, surface: surface.label,
              ...(v.id === 'color-contrast'
                ? { ratio: data.contrastRatio, expected: data.expectedContrastRatio, fg: data.fgColor, bg: data.bgColor, size: data.fontSize, weight: data.fontWeight }
                : { summary: node.failureSummary?.replace(/\s+/g, ' ').slice(0, 160) }),
            }, 'fail');
          }
        }
        for (const v of result.incomplete.filter((x) => x.id === 'color-contrast')) {
          for (const node of v.nodes) {
            incomplete++;
            const check = node.any[0];
            add(node.target.join(' '), {
              source: 'axe incomplete', rule: v.id, surface: surface.label,
              reason: check?.data?.messageKey ?? check?.message ?? null,
            }, 'info');
          }
        }
      } catch (error) {
        add(surface.label, `axe.run failed: ${error.message}`, 'error');
      }
    }
  }

  const roots = dialog ? panes : [document.body];
  const own = (el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
  const glyph = (el) => !!el.closest('mat-icon, .material-icons');
  const bar = (el) => {
    if (glyph(el)) return 3;
    const s = getComputedStyle(el);
    const px = parseFloat(s.fontSize);
    return px >= 24 || (Number(s.fontWeight) >= 700 && px >= 18.66) ? 3 : 4.5;
  };
  let scored = 0;
  let under = 0;
  const lowest = [];
  const visited = new Set();
  for (const root of roots) {
    for (const el of root.querySelectorAll('*')) {
      if (visited.has(el)) continue;
      visited.add(el);
      if (!own(el)) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      const text = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
      let value;
      try {
        value = ratio(el);
      } catch (error) {
        add(sel(el), { source: 'painted', error: error.message, text }, 'info');
        continue;
      }
      scored++;
      const needed = bar(el);
      lowest.push({ ratio: value, needed, at: sel(el), text });
      if (value >= needed) continue;
      under++;
      const s = getComputedStyle(el);
      const disabled = !!el.closest([
        ':disabled', '[aria-disabled="true"]', '.mat-mdc-button-disabled', '.mdc-button--disabled',
        '.mat-form-field-disabled', '.mat-mdc-checkbox-disabled', '.mat-mdc-radio-disabled', '.mdc-switch--disabled + label',
      ].join(', '));
      if (under <= 60) {
        add(sel(el), { source: 'painted', ratio: value, needed, colour: s.color, size: s.fontSize, weight: s.fontWeight, text, disabled }, disabled ? 'info' : 'fail');
      }
    }
  }

  lowest.sort((a, b) => a.ratio / a.needed - b.ratio / b.needed);
  add('(summary)', {
    surfaces: surfaces.map((s) => s.label), dialog, axeViolations: violations, contrastIncomplete: incomplete,
    paintedScored: scored, paintedUnderBar: under, lowest: lowest.slice(0, 3),
  }, violations || rows.some((r) => r.verdict === 'fail') ? 'fail' : 'pass');
  return rows;
})()
