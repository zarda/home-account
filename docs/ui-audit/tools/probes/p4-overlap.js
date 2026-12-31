/**
 * P4, overlapping touch spans. P3's pressable area for every shown control
 * (box, Material's touch-target span and an `::after` that reaches past it,
 * each cut to the ancestors whose overflow clips it, and a form field's
 * wrapper for its text field, text area or select, and a transaction row
 * for its `.row-activate` button, and a header cell for the sort button
 * inside it), cut as P3 cuts it to every ancestor
 * whose overflow clips the control, so a control in a strip that scrolls is
 * read by the part the strip shows and one scrolled wholly out is left out
 * and counted; a control a clip that does not scroll cuts, in part or
 * wholly, is counted apart as cut off (P3 lists and fails it) and left out
 * only where no part shows; then every pair of
 * controls whose shown parts meet, neither inside the other nor one the other's
 * label. A pair in two layers (an overlay pane over the page, two panes, two
 * bars, or a fixed bar and what is under it, the bar being P3's)
 * is skipped, since the upper one takes every press there by design; a
 * control of the page and a bar's control are still paired where the page's
 * control takes the press at the overlap's centre, since it is then painted
 * over the bar. So
 * is a pair inside one form field (a field's own suffix button and its text
 * field), and a row's button with another control of its own row. Each pair left is a fail, read with the overlap's size and the
 * control `elementFromPoint` gives at the overlap's centre: the one a press
 * there reaches, the other being the one it misses, and with each control's
 * whole area and its
 * edges figure: how many of the four points 1px inside its shown part's edges, of
 * those inside the window, `elementFromPoint` gives to it, so an area read
 * larger than the browser gives the control shows as fewer than all. The
 * summary counts every control with such an edge. A dialog still opening or
 * closing is refused, and running animations are finished first. Rows
 * { probe, route, selector, reading, verdict }, the last one the summary.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P4', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const add = (selector, reading, verdict) => rows.push({ probe: 'P4', route, selector, reading, verdict });

  document.getAnimations().forEach(a => { try { a.finish(); } catch {} });

  const CONTROLS = [
    'a[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea', 'summary',
    '[role="button"]', '[role="link"]', '[role="tab"]', '[role="menuitem"]', '[role="menuitemcheckbox"]',
    '[role="menuitemradio"]', '[role="option"]', '[role="checkbox"]', '[role="radio"]', '[role="switch"]',
    '[role="slider"]', '[role="combobox"]', '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  const FIELD_CONTROLS = 'input:not([type="checkbox"], [type="radio"]), textarea, select, [role="combobox"]';
  const px = (v) => (/^-?[\d.]+px$/.test(v) ? parseFloat(v) : null);
  const box = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  const join = (a, b) => (b ? {
    left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom),
  } : a);
  const meet = (a, b) => {
    const m = {
      left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
    };
    return m.right > m.left && m.bottom > m.top ? m : null;
  };
  const clipped = (b, from, placed = 'static', cut = null) => {
    const scrolls = (v) => v === 'auto' || v === 'scroll';
    for (let a = from; a && b && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.display === 'inline' || s.display === 'contents') continue;
      const holds = s.transform !== 'none' || s.perspective !== 'none' || s.filter !== 'none'
        || /paint|layout|strict|content/.test(s.contain) || /transform|perspective|filter/.test(s.willChange);
      if (placed === 'fixed' && !holds) continue;
      if (placed === 'absolute' && !holds && s.position === 'static') continue;
      placed = s.position;
      const onX = s.overflowX !== 'visible';
      const onY = s.overflowY !== 'visible';
      if (!onX && !onY) continue;
      const r = a.getBoundingClientRect();
      const left = r.left + a.clientLeft;
      const top = r.top + a.clientTop;
      const right = left + a.clientWidth;
      const bottom = top + a.clientHeight;
      const lostX = onX && (b.left < left - 1 || b.right > right + 1);
      const lostY = onY && (b.top < top - 1 || b.bottom > bottom + 1);
      if (cut && lostX && !(scrolls(s.overflowX) && a.scrollWidth > a.clientWidth)) cut.off = true;
      if (cut && lostY && !(scrolls(s.overflowY) && a.scrollHeight > a.clientHeight)) cut.off = true;
      b = meet(b, {
        left: onX ? left : -Infinity, right: onX ? right : Infinity,
        top: onY ? top : -Infinity, bottom: onY ? bottom : Infinity,
      });
    }
    return b;
  };
  const size = (b) => `${Math.round(b.right - b.left)}×${Math.round(b.bottom - b.top)}`;
  const afterBox = (el, r) => {
    const host = getComputedStyle(el);
    const s = getComputedStyle(el, '::after');
    if (s.content === 'none' || s.content === 'normal' || s.display === 'none' || s.position !== 'absolute') return null;
    if (host.position === 'static') return null;
    const pad = {
      left: r.left + parseFloat(host.borderLeftWidth), right: r.right - parseFloat(host.borderRightWidth),
      top: r.top + parseFloat(host.borderTopWidth), bottom: r.bottom - parseFloat(host.borderBottomWidth),
    };
    const [l, t, ri, bo, w, h] = [s.left, s.top, s.right, s.bottom, s.width, s.height].map(px);
    const [ml, mt, mr, mb] = [s.marginLeft, s.marginTop, s.marginRight, s.marginBottom].map((v) => px(v) ?? 0);
    const left = l !== null ? pad.left + l + ml : (ri !== null && w !== null ? pad.right - ri - mr - w : null);
    const right = ri !== null ? pad.right - ri - mr : (left !== null && w !== null ? left + w : null);
    const top = t !== null ? pad.top + t + mt : (bo !== null && h !== null ? pad.bottom - bo - mb - h : null);
    const bottom = bo !== null ? pad.bottom - bo - mb : (top !== null && h !== null ? top + h : null);
    if ([left, right, top, bottom].some((v) => v === null) || right <= left || bottom <= top) return null;
    return clipped({ left, top, right, bottom }, el);
  };
  const touchSpans = (el) => {
    const spans = [...el.querySelectorAll('[class*="touch-target"]')];
    if (el.matches('input') && el.parentElement) spans.push(...el.parentElement.querySelectorAll(':scope > [class*="touch-target"]'));
    return spans
      .filter((s) => getComputedStyle(s).display !== 'none')
      .map((s) => clipped(box(s.getBoundingClientRect()), s.parentElement, getComputedStyle(s).position))
      .filter((b) => b && b.right > b.left && b.bottom > b.top)
      .reduce((all, b) => join(b, all), null);
  };
  const fieldWrapper = (el) => (el.matches(FIELD_CONTROLS)
    ? el.closest('.mat-mdc-form-field')?.querySelector('.mat-mdc-text-field-wrapper') ?? null
    : null);
  const rowOf = (el) => (el.matches('.row-activate') ? el.closest('.transaction-row') : null);
  const cellOf = (el) => (el.matches('.mat-sort-header-container') ? el.closest('.mat-sort-header') : null);
  const bar = (n) => {
    const root = document.documentElement;
    for (let a = n; a && a.nodeType === 1 && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).position !== 'fixed') continue;
      const r = a.getBoundingClientRect();
      const wide = r.width >= root.clientWidth - 1;
      const tall = r.height >= root.clientHeight - 1;
      if (wide && !tall && r.height * 2 < root.clientHeight) return a;
      if (tall && !wide && r.width * 2 < root.clientWidth) return a;
    }
    return null;
  };
  const layer = (n) => n.closest('.cdk-overlay-pane') ?? bar(n) ?? document.body;
  const field = (n) => n.closest('.mat-mdc-form-field');
  const labelled = (a, b) => [...(a.labels ?? [])].some((label) => label.contains(b))
    || [...(b.labels ?? [])].some((label) => label.contains(a));
  const reaches = (el, hit, wrapper) => {
    if (!hit) return false;
    if (el === hit || el.contains(hit) || [...(el.labels ?? [])].some((label) => label.contains(hit))) return true;
    if (!wrapper?.contains(hit)) return false;
    const control = hit.closest(CONTROLS);
    return !control || !wrapper.contains(control);
  };
  const edges = (el, area, wrapper) => {
    const cx = (area.left + area.right) / 2;
    const cy = (area.top + area.bottom) / 2;
    const points = [[area.left + 1, cy], [area.right - 1, cy], [cx, area.top + 1], [cx, area.bottom - 1]]
      .filter(([x, y]) => x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight);
    const reached = points.filter(([x, y]) => reaches(el, document.elementFromPoint(x, y), wrapper)).length;
    return { reached, asked: points.length };
  };

  const targets = [];
  let shortEdges = 0;
  let scrolledOut = 0;
  let cutOff = 0;
  for (const el of document.querySelectorAll(CONTROLS)) {
    if (el.closest('[aria-hidden="true"], [inert]')) continue;
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const row = fieldWrapper(el) ? null : rowOf(el);
    const wrapper = fieldWrapper(el) ?? row ?? cellOf(el);
    const area = join(join(join(box(r), touchSpans(el)), afterBox(el, r)), wrapper ? box(wrapper.getBoundingClientRect()) : null);
    const cut = {};
    const shown = clipped(area, (wrapper ?? el).parentElement, getComputedStyle(wrapper ?? el).position, cut);
    if (cut.off) cutOff++;
    if (!shown) { if (!cut.off) scrolledOut++; continue; }
    const edge = edges(el, shown, wrapper);
    if (edge.reached < edge.asked) shortEdges++;
    targets.push({ el, area, shown, edges: `${edge.reached}/${edge.asked}`, layer: layer(el), field: field(el), row });
  }

  let pairs = 0;
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i];
      const b = targets[j];
      if (a.el.contains(b.el) || b.el.contains(a.el) || labelled(a.el, b.el)) continue;
      const page = a.layer === b.layer ? null : a.layer === document.body ? a : b.layer === document.body ? b : null;
      const upper = page === a ? b : a;
      if (a.layer !== b.layer && (!page || upper.layer.matches('.cdk-overlay-pane'))) continue;
      if (a.field && a.field === b.field) continue;
      if (a.row?.contains(b.el) || b.row?.contains(a.el)) continue;
      const overlap = {
        left: Math.max(a.shown.left, b.shown.left), top: Math.max(a.shown.top, b.shown.top),
        right: Math.min(a.shown.right, b.shown.right), bottom: Math.min(a.shown.bottom, b.shown.bottom),
      };
      if (overlap.right - overlap.left < 1 || overlap.bottom - overlap.top < 1) continue;
      const x = (overlap.left + overlap.right) / 2;
      const y = (overlap.top + overlap.bottom) / 2;
      const inView = x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
      const hit = inView ? document.elementFromPoint(x, y) : null;
      if (page && !(hit && page.el.contains(hit))) continue;
      pairs++;
      const winner = !inView ? 'unseen'
        : hit && (a.el === hit || a.el.contains(hit)) ? 'first'
          : hit && (b.el === hit || b.el.contains(hit)) ? 'second'
            : hit ? sel(hit) : 'nothing';
      if (pairs <= 60) {
        add(`${sel(a.el)} | ${sel(b.el)}`, { overlap: size(overlap), first: size(a.area), second: size(b.area), firstEdges: a.edges, secondEdges: b.edges, centreGoesTo: winner }, 'fail');
      }
    }
  }

  add('(summary)', { targets: targets.length, overlapping: pairs, shortEdges, scrolledOut, cutOff, listed: Math.min(pairs, 60), width: window.innerWidth }, pairs ? 'fail' : 'pass');
  return rows;
})()
