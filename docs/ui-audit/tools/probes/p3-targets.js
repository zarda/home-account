/**
 * P3, targets under 40px and under 24px. For every shown control: its box,
 * Material's touch-target span (a `*touch-target*` element inside it, or
 * beside a native input), an absolutely placed `::after` that reaches past
 * it (its insets and its margins: a negative margin grows it, a positive one
 * shrinks it), and, for a text field, a text area or a select inside a form field, the
 * field's `.mat-mdc-text-field-wrapper`, whose press Material hands to the
 * control, all joined into the area a press can land in. A transaction row's
 * button (`.row-activate`) is read the same way through its
 * `.transaction-row`, whose host opens the row for a press anywhere on it:
 * the row is its area, the row's other controls are counted apart as in the
 * row, and a button whose own box is under the floor reads as information
 * with the note that its row takes the press. A table's sort header is read
 * so too: Material puts the button on a box inside the header cell and
 * answers a press anywhere on the cell, so the cell (`.mat-sort-header`) is
 * the area of its `.mat-sort-header-container`. A span and an
 * `::after` are first cut to every ancestor whose overflow clips them, since
 * a press outside that clip never reaches them. An ancestor clips a box only
 * where it contains it: a `position: fixed` box is cut by no ancestor but
 * one whose transform, perspective, filter, `contain` or `will-change` makes
 * it the containing block, and a `position: absolute` box by none inside its
 * containing block. A control whose joined area
 * is under 40px on a side fails the house floor, and under 24px WCAG 2.5.8's
 * as well; one whose own box is under 40px but whose span or `::after` holds
 * the area to it reads as information, with both sizes. The area is then cut
 * to every ancestor whose overflow clips the control, a strip that scrolls
 * or a dialog's body, and the part left is what the page shows of it
 * (`shown`): the floor is read from the whole area, the points from that
 * part. Where the ancestor that cuts it does not scroll on that axis
 * (`overflow: hidden` or `clip`, or an `auto` or `scroll` that holds no
 * more than it shows), by more than 1px, no scroll brings the rest back:
 * the control is cut off, is always listed with `cutOff`, and fails,
 * whatever its size and whether part of it or none is shown. Five points of it (its centre and 1px inside each edge's middle) are
 * asked `elementFromPoint`: a point that lands on another control of the same
 * layer is a press the control does not get, and fails it whatever its size;
 * a point that lands on another layer (an overlay pane or its backdrop over
 * the page, or the page under a pane) is counted as under an overlay, a point
 * on a fixed bar the control is no part of as under a bar, a point on
 * another control inside the same form field as in the field, and a point
 * outside the window as unseen. `elementFromPoint` answers what is painted
 * on top, so a point of a bar's control that lands on a control of the page
 * is the page painted over the bar: a press the bar's control does not get,
 * and it fails as any covered control does. A fixed bar is a
 * `position: fixed` box that spans the window one way and takes under half
 * of it the other: the header and the bottom bar. A control with no part
 * shown is asked no point, all five read as unseen, and is counted as
 * scrolled out where a scroller holds it, and as cut off where a clip that
 * does not scroll does. A link inside a line of text is WCAG's inline
 * exception and reads as information, counted apart from the floor's. A dialog still opening or closing is
 * refused, and running animations are finished first. Rows { probe, route,
 * selector, reading, verdict }, the last one the summary.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P3', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const add = (selector, reading, verdict) => rows.push({ probe: 'P3', route, selector, reading, verdict });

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
  const size = (b) => (b ? `${Math.round(b.right - b.left)}×${Math.round(b.bottom - b.top)}` : null);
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
  const pane = (n) => n.closest('.cdk-overlay-pane, .cdk-overlay-backdrop');
  const layer = (n) => pane(n) ?? bar(n) ?? document.body;
  const reaches = (el, hit, wrapper) => {
    if (!hit) return false;
    if (el === hit || el.contains(hit) || [...(el.labels ?? [])].some((label) => label.contains(hit))) return true;
    if (!wrapper?.contains(hit)) return false;
    const control = hit.closest(CONTROLS);
    return !control || !wrapper.contains(control);
  };
  const inline = (el) => el.matches('a') && getComputedStyle(el).display === 'inline'
    && [...(el.parentElement?.childNodes ?? [])].some((n) => n !== el && n.nodeType === 3 && n.textContent.trim());

  let targets = 0;
  let under40 = 0;
  let under24 = 0;
  let covered = 0;
  let heldBySpan = 0;
  let heldByRow = 0;
  let heldByCell = 0;
  let underOverlay = 0;
  let underBar = 0;
  let scrolledOut = 0;
  let cutOff = 0;
  let inlineLinks = 0;
  for (const el of document.querySelectorAll(CONTROLS)) {
    if (el.closest('[aria-hidden="true"], [inert]')) continue;
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    targets++;
    const span = touchSpans(el);
    const after = afterBox(el, r);
    const fieldOf = fieldWrapper(el);
    const row = fieldOf ? null : rowOf(el);
    const cell = fieldOf || row ? null : cellOf(el);
    const wrapper = fieldOf ?? row ?? cell;
    const field = fieldOf ? box(fieldOf.getBoundingClientRect()) : null;
    const rowBox = row ? box(row.getBoundingClientRect()) : null;
    const cellBox = cell ? box(cell.getBoundingClientRect()) : null;
    const area = join(join(join(join(join(box(r), span), after), field), rowBox), cellBox);
    const w = area.right - area.left;
    const h = area.bottom - area.top;
    const cut = {};
    const shown = clipped(area, (wrapper ?? el).parentElement, getComputedStyle(wrapper ?? el).position, cut);
    const lost = !!cut.off;
    const cx = shown ? (shown.left + shown.right) / 2 : 0;
    const cy = shown ? (shown.top + shown.bottom) / 2 : 0;
    const points = shown
      ? [[cx, cy], [shown.left + 1, cy], [shown.right - 1, cy], [cx, shown.top + 1], [cx, shown.bottom - 1]]
      : [];
    let hits = 0;
    let unseen = shown ? 0 : 5;
    let overlaid = 0;
    let barred = 0;
    let inField = 0;
    let inRow = 0;
    const others = [];
    for (const [x, y] of points) {
      if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) { unseen++; continue; }
      const hit = document.elementFromPoint(x, y);
      if (reaches(el, hit, wrapper)) { hits++; continue; }
      if (hit && layer(hit) !== layer(el)) {
        if (pane(hit) || pane(el)) { overlaid++; continue; }
        const over = bar(hit);
        if (over && over !== bar(el)) { barred++; continue; }
      }
      const control = hit?.closest(CONTROLS);
      if (!control || control === el) continue;
      if (fieldOf?.contains(control)) { inField++; continue; }
      if (row?.contains(control)) { inRow++; continue; }
      others.push(sel(control));
    }
    if (overlaid) underOverlay++;
    if (barred) underBar++;
    if (lost) cutOff++;
    if (!shown && !lost) scrolledOut++;
    const small = Math.min(w, h);
    const floor = small < 24 ? 24 : small < 40 ? 40 : null;
    const held = !floor && !wrapper && Math.min(r.width, r.height) < 40;
    const byRow = !floor && !!row && Math.min(r.width, r.height) < 40;
    const byCell = !floor && !!cell && Math.min(r.width, r.height) < 40;
    if (!floor && !others.length && !held && !byRow && !byCell && !lost) continue;
    const exempt = inline(el) && !others.length;
    if (floor === 24 && !exempt) under24++;
    if (floor && !exempt) under40++;
    if (floor && exempt) inlineLinks++;
    if (others.length) covered++;
    if (held) heldBySpan++;
    if (byRow) heldByRow++;
    if (byCell) heldByCell++;
    add(sel(el), {
      name: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
      box: size(box(r)), span: size(span), after: size(after), field: size(field), row: size(rowBox), cell: size(cellBox), area: size(area), shown: size(shown),
      under: floor,
      ...(lost ? { cutOff: true } : {}),
      ...(held ? { note: 'box under the floor; its span or ::after holds the area' } : {}),
      ...(byRow ? { note: 'box under the floor; its row takes the press' } : {}),
      ...(byCell ? { note: 'box under the floor; its header cell takes the press' } : {}),
      hits: `${hits}/${shown ? points.length - unseen : 0}`, unseen, underOverlay: overlaid, underBar: barred, inField, inRow, takenBy: [...new Set(others)],
      disabled: el.matches(':disabled, [aria-disabled="true"]'),
    }, lost || ((floor || others.length) && !exempt) ? 'fail' : 'info');
  }

  add('(summary)', { targets, under40, under24, covered, heldBySpan, heldByRow, heldByCell, inlineLinks, underOverlay, underBar, scrolledOut, cutOff, width: window.innerWidth }, under40 || covered || cutOff ? 'fail' : 'pass');
  return rows;
})()
