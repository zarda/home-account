/**
 * P1, sideways overflow, which capture-overflow.mjs evaluates in every page
 * it sweeps. A watch list first (content outside a clip that does not scroll,
 * a hidden overflow-x that holds more than it shows, a box that cut off its
 * own wrapped text, a box past the window's edge), a row's drawer of swipe
 * actions left out of what its row holds, since it stands past the row's clip
 * by design until a swipe brings it in: the row's width is read with each
 * `.row-swipe-actions`
 * directly inside it taken out of the layout, and the drawer is put back as
 * it was. Then whether the page or the shell's scroller
 * scrolls sideways and, when one does, the innermost elements that reach past
 * its right edge. Every other box that scrolls sideways round more than it
 * shows is listed as information, with its tabindex, role and label, for the
 * walk to judge whether a keyboard reaches it. A dialog still opening or
 * closing is refused, and running animations are finished first. Rows
 * { probe, route, selector, reading, verdict }, the last one the summary.
 */
(() => {
  const route = location.pathname + location.search;
  const opening = document.querySelector('mat-dialog-container:not(.mdc-dialog--open)');
  if (opening) {
    return [{ probe: 'P1', route, selector: 'mat-dialog-container', reading: 'a dialog is still opening or closing (no mdc-dialog--open): read again in a later evaluation', verdict: 'error' }];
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
  const add = (selector, reading, verdict) => rows.push({ probe: 'P1', route, selector, reading, verdict });

  document.getAnimations().forEach(a => { try { a.finish(); } catch {} });

  const watchList = [
    { query: '.row-actions button, .mobile-menu-btn', what: 'row overflow menu' },
    { query: '.row-amount', what: 'row amount column' },
    { query: '.amount', what: 'amount value' },
    { query: '.tag-overflow', what: '+N tag indicator' },
    { query: '.col-actions button', what: 'table row menu' },
    { query: '.col-amount', what: 'table amount cell' },
    { query: '.app-title', what: 'header wordmark' },
    { query: '.nav-label', what: 'bottom-nav label' },
    { query: '.stat-value', what: 'stat card value' },
  ];
  const scrolls = (v) => v === 'auto' || v === 'scroll';
  const clips = (v) => v === 'hidden' || v === 'clip';
  const clipper = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') return { el: p, cs };
    }
    return null;
  };
  const drawersOf = (el) => [...el.querySelectorAll(':scope > .row-swipe-actions')];
  const leftOut = new Set();
  const heldWidth = (el) => {
    const drawers = drawersOf(el);
    if (!drawers.length) return el.scrollWidth;
    const kept = drawers.map((d) => ({
      d, styled: d.hasAttribute('style'), value: d.style.getPropertyValue('display'), priority: d.style.getPropertyPriority('display'),
    }));
    for (const { d } of kept) d.style.setProperty('display', 'none', 'important');
    const width = el.scrollWidth;
    for (const { d, styled, value, priority } of kept) {
      if (value) d.style.setProperty('display', value, priority); else d.style.removeProperty('display');
      if (!styled && d.getAttribute('style') === '') d.removeAttribute('style');
      leftOut.add(d);
    }
    return width;
  };
  const seen = {};
  const find = (el, what, label, kind, detail) => add(sel(el), { what, label, kind, detail }, 'fail');

  for (const { query, what } of watchList) {
    let visible = 0;
    for (const el of [...document.querySelectorAll(query)].slice(0, 12)) {
      const shown = typeof el.checkVisibility === 'function'
        ? el.checkVisibility()
        : !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      if (!shown) continue;
      visible++;
      const r = el.getBoundingClientRect();
      const label = `${what} "${(el.textContent ?? '').trim().slice(0, 24)}"`;
      if (r.width < 1 || r.height < 1) {
        find(el, what, label, 'collapsed', `${Math.round(r.width)}x${Math.round(r.height)}`);
        continue;
      }
      const c = clipper(el);
      if (c) {
        const cr = c.el.getBoundingClientRect();
        const name = c.el.className || c.el.tagName;
        if (clips(c.cs.overflowX) && (r.right > cr.right + 1 || r.left < cr.left - 1)) {
          find(el, what, label, 'clipped-x', `${Math.round(r.left)}..${Math.round(r.right)} outside ${Math.round(cr.left)}..${Math.round(cr.right)} of ${name}`);
        }
        if (clips(c.cs.overflowY) && (r.bottom > cr.bottom + 1 || r.top < cr.top - 1)) {
          find(el, what, label, 'clipped-y', `${Math.round(r.top)}..${Math.round(r.bottom)} outside ${Math.round(cr.top)}..${Math.round(cr.bottom)} of ${name}`);
        }
        const held = clips(c.cs.overflowX) ? heldWidth(c.el) : 0;
        if (held > c.el.clientWidth + 1) {
          find(el, what, label, 'unscrollable-overflow', `${name} scrollWidth ${held} > clientWidth ${c.el.clientWidth}`);
        }
        if (scrolls(c.cs.overflowX) && c.cs.scrollbarWidth === 'none') {
          find(el, what, label, 'hidden-scrollbar', name);
        }
      }
      if (el.scrollHeight > el.clientHeight + 1 && clips(getComputedStyle(el).overflowY)) {
        find(el, what, label, 'clipped-wrap', `scrollHeight ${el.scrollHeight} > clientHeight ${el.clientHeight}`);
      }
      if (r.right > window.innerWidth + 1 || r.left < -1) {
        find(el, what, label, 'off-viewport', `${Math.round(r.left)}..${Math.round(r.right)} vs 0..${window.innerWidth}`);
      }
    }
    seen[what] = visible;
  }

  const scrollers = [
    { el: document.documentElement, kind: 'page-scrolls-x', edge: () => window.innerWidth },
    { el: document.querySelector('.main-container'), kind: 'shell-scrolls-x', edge: (el) => el.getBoundingClientRect().right },
  ].filter((s) => s.el);
  for (const scroller of scrollers) {
    const { el } = scroller;
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    add(el === document.documentElement ? 'html' : sel(el), { kind: scroller.kind, detail: `${el.scrollWidth} > ${el.clientWidth}` }, 'fail');
    const edge = scroller.edge(el);
    const past = [...el.querySelectorAll('*')].filter((child) => {
      if (!child.checkVisibility()) return false;
      const r = child.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.right <= edge + 1) return false;
      for (let p = child.parentElement; p && p !== el; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') return false;
      }
      return true;
    });
    const innermost = past.filter((child) => !past.some((other) => other !== child && child.contains(other)));
    for (const child of innermost.slice(0, 10)) {
      const r = child.getBoundingClientRect();
      add(sel(child), {
        kind: 'past-edge', detail: `${Math.round(r.left)}..${Math.round(r.right)} past ${Math.round(edge)}`,
        text: (child.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
      }, 'fail');
    }
    if (innermost.length > 10) add(sel(el), { kind: 'past-edge', detail: `${innermost.length - 10} more` }, 'fail');
  }

  const shell = document.querySelector('.main-container');
  const inner = [...document.body.querySelectorAll('*')].filter((n) => n !== shell
    && scrolls(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1
    && n.checkVisibility({ visibilityProperty: true }));
  for (const n of inner.slice(0, 20)) {
    add(sel(n), {
      kind: 'inner-scroller', detail: `scrollWidth ${n.scrollWidth} > clientWidth ${n.clientWidth}`,
      tabindex: n.getAttribute('tabindex'), role: n.getAttribute('role'), ariaLabel: n.getAttribute('aria-label'),
    }, 'info');
  }

  const findings = rows.filter((row) => row.verdict === 'fail').length;
  add('(summary)', {
    findings, width: window.innerWidth, innerScrollers: inner.length, drawersLeftOut: leftOut.size,
    watched: Object.entries(seen).filter(([, n]) => n > 0).map(([what, n]) => `${what} ${n}`),
  }, findings ? 'fail' : 'pass');
  return rows;
})()
