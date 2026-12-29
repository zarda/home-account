/**
 * P2, clipped text. Every shown box that clips on an axis (`overflow` hidden
 * or clip, or a `-webkit-line-clamp`) and holds more than it shows on that
 * axis. A hard clip fails only where a line of its own text lies outside the
 * box's padding edge on that axis: a box that overflows by a touch-target
 * span, a shadow or a picture, with its words inside, is not one. Text that
 * is inside an inner box that clips or scrolls is that box's, glyphs are not
 * text, and text for a screen reader alone (`.cdk-visually-hidden`, or a box
 * of 1px or less) is never read as cut, and neither are the words of a row's
 * drawer of swipe actions (`.row-swipe-actions`), which stands past the
 * row's clip by design until a swipe brings it in; the summary counts the
 * drawers left out. An ellipsis, a line clamp or a tab
 * strip that pages is information, for the walk to judge whether the whole
 * text is reachable (its `title` and `aria-label` are read with it). Boxes of
 * 1px or less are skipped. A dialog still opening or closing is refused, and
 * running animations are finished first. Rows { probe, route, selector,
 * reading, verdict }, the last one the summary.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P2', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const add = (selector, reading, verdict) => rows.push({ probe: 'P2', route, selector, reading, verdict });

  document.getAnimations().forEach(a => { try { a.finish(); } catch {} });

  const clips = (v) => v === 'hidden' || v === 'clip';
  const tidy = (s) => s.replace(/\s+/g, ' ').trim();
  const words = (el) => {
    const out = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement?.closest('mat-icon, .material-icons, svg')) continue;
      out.push(n.textContent);
    }
    return tidy(out.join(' '));
  };
  const paged = (el) => el.matches('.mat-mdc-tab-label-container, .mat-mdc-tab-link-container');
  const boxed = (s) => s.display !== 'inline' && s.display !== 'contents';
  const innerClip = (from, el) => {
    for (let a = from; a && a !== el; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (boxed(s) && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) return true;
    }
    return false;
  };
  const leftOut = new Set();
  const cut = (el, onX, onY) => {
    const found = { x: false, y: false, text: [] };
    if (!onX && !onY) return found;
    const r = el.getBoundingClientRect();
    const left = r.left + el.clientLeft;
    const top = r.top + el.clientTop;
    const right = left + el.clientWidth;
    const bottom = top + el.clientHeight;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const parent = n.parentElement;
      if (!parent || parent.closest('mat-icon, .material-icons, svg, .cdk-visually-hidden')) continue;
      const drawer = parent.closest('.row-swipe-actions');
      if (drawer && el.contains(drawer)) { leftOut.add(drawer); continue; }
      const pr = parent.getBoundingClientRect();
      if (pr.width <= 1 || pr.height <= 1) continue;
      if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (innerClip(parent, el)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      let hit = false;
      for (const t of range.getClientRects()) {
        if (t.width <= 0 || t.height <= 0) continue;
        if (onX && (t.right > right + 1 || t.left < left - 1)) { found.x = true; hit = true; }
        if (onY && (t.bottom > bottom + 1 || t.top < top - 1)) { found.y = true; hit = true; }
      }
      if (hit) found.text.push(n.textContent);
    }
    return found;
  };

  let boxes = 0;
  let hard = 0;
  let soft = 0;
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('mat-icon, .material-icons, svg')) continue;
    const cs = getComputedStyle(el);
    const clampLines = cs.webkitLineClamp && cs.webkitLineClamp !== 'none' ? cs.webkitLineClamp : null;
    const clipX = clips(cs.overflowX);
    const clipY = clips(cs.overflowY) || !!clampLines;
    if (!clipX && !clipY) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const overX = clipX && el.scrollWidth > el.clientWidth + 1;
    const overY = clipY && el.scrollHeight > el.clientHeight + 1;
    if (!overX && !overY) continue;
    const text = words(el);
    if (!text) continue;
    const softX = overX && (paged(el) || cs.textOverflow === 'ellipsis');
    const softY = overY && !!clampLines;
    const lost = cut(el, overX && !softX, overY && !softY);
    const kind = lost.x ? 'clipped-x'
      : lost.y ? 'clipped-y'
        : softX ? (paged(el) ? 'paged-tabs' : 'ellipsis')
          : softY ? `line-clamp ${clampLines}` : null;
    if (!kind) continue;
    boxes++;
    const deliberate = kind !== 'clipped-x' && kind !== 'clipped-y';
    if (deliberate) soft++; else hard++;
    add(sel(el), {
      kind,
      scroll: `${el.scrollWidth}×${el.scrollHeight}`,
      client: `${el.clientWidth}×${el.clientHeight}`,
      text: (deliberate ? text : tidy(lost.text.join(' '))).slice(0, 60),
      title: el.getAttribute('title') ?? el.closest('[title]')?.getAttribute('title') ?? null,
      ariaLabel: el.closest('[aria-label]')?.getAttribute('aria-label') ?? null,
    }, deliberate ? 'info' : 'fail');
  }

  add('(summary)', { boxes, clipped: hard, truncatedOnPurpose: soft, drawersLeftOut: leftOut.size, width: window.innerWidth }, hard ? 'fail' : 'pass');
  return rows;
})()
