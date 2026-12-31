import { TestBed, getTestBed } from '@angular/core/testing';

import { keepThePageWhereFound } from './page-scroll';
import {
  PageChange,
  StorageWatch,
  keepsItsModule,
  leftBehindFailure,
  leftBehindNotice,
  pageChanges,
  pageSnapshot,
  putPageBack,
  putWholePageBack,
  refusingFetch,
  runsOnEmulators,
  seedReporter,
  settlePage,
  stampHostScheme,
} from './page-state';

describe('page state', () => {
  keepThePageWhereFound();

  const root = document.documentElement;
  const page = document.scrollingElement ?? root;

  /**
   * Runs `fn` with `name` off `<html>`, then puts the class back as it was
   * found.
   */
  function withoutClass(name: string, fn: () => void): void {
    const had = root.classList.contains(name);
    root.classList.remove(name);
    try {
      fn();
    } finally {
      root.classList.toggle(name, had);
    }
  }

  /**
   * Runs `fn` beside a 4000px filler, so the page can scroll, then takes the
   * filler away and puts back the theme classes and the font scale `<html>`
   * had; keepThePageWhereFound puts the scroll back.
   */
  function withThePageKept(fn: () => void): void {
    const filler = document.body.appendChild(document.createElement('div'));
    filler.style.height = '4000px';
    const hadLight = root.classList.contains('light-theme');
    const hadDark = root.classList.contains('dark-theme');
    const foundScale = root.style.getPropertyValue('--app-font-scale');
    try {
      fn();
    } finally {
      filler.remove();
      root.classList.toggle('light-theme', hadLight);
      root.classList.toggle('dark-theme', hadDark);
      if (foundScale) root.style.setProperty('--app-font-scale', foundScale);
      else root.style.removeProperty('--app-font-scale');
    }
  }

  /**
   * Dresses the page dark, scaled to 1.3 and scrolled 120px down, or light,
   * at the default scale and at its top: two pages that differ in each way
   * the guard reads, neither of them a page with nothing set.
   */
  function dress(look: 'dark' | 'light'): void {
    const dark = look === 'dark';
    root.classList.toggle('dark-theme', dark);
    root.classList.toggle('light-theme', !dark);
    if (dark) root.style.setProperty('--app-font-scale', '1.3');
    else root.style.removeProperty('--app-font-scale');
    page.scrollTo({ top: dark ? 120 : 0, left: 0, behavior: 'instant' });
  }

  it('names a scroll the case left', () => {
    const filler = document.body.appendChild(document.createElement('div'));
    filler.style.height = '4000px';
    try {
      page.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      const before = pageSnapshot();
      page.scrollTo({ top: 120, left: 0, behavior: 'instant' });
      expect(page.scrollTop).withContext('the page scrolled').toBe(120);
      expect(pageChanges(before, pageSnapshot())).toEqual([
        { kind: 'scroll', text: 'scrolled to (0, 120) from (0, 0)' },
      ]);
    } finally {
      filler.remove();
    }
  });

  it('names a theme class left on <html>', () => {
    withoutClass('dark-theme', () => {
      const before = pageSnapshot();
      root.classList.add('dark-theme');
      expect(pageChanges(before, pageSnapshot())).toEqual([{ kind: 'class', text: 'dark-theme put on <html>' }]);
    });
  });

  it('names a font scale left on <html>', () => {
    const found = root.style.getPropertyValue('--app-font-scale');
    root.style.removeProperty('--app-font-scale');
    try {
      const before = pageSnapshot();
      root.style.setProperty('--app-font-scale', '1.3');
      expect(pageChanges(before, pageSnapshot())).toEqual([{ kind: 'scale', text: '--app-font-scale 1.3, was unset' }]);
    } finally {
      if (found) root.style.setProperty('--app-font-scale', found);
      else root.style.removeProperty('--app-font-scale');
    }
  });

  it('names a language left on <html>, and puts it back as found, unset included', () => {
    const found = root.getAttribute('lang');
    root.removeAttribute('lang');
    try {
      const unset = pageSnapshot();
      root.lang = 'ja';
      expect(pageChanges(unset, pageSnapshot())).toEqual([{ kind: 'lang', text: '<html lang> ja, was unset' }]);

      putPageBack(unset);
      expect(root.hasAttribute('lang')).withContext('a language the snapshot lacks is taken off').toBeFalse();

      root.lang = 'zh-Hant';
      const tagged = pageSnapshot();
      root.lang = 'en';
      putPageBack(tagged);
      expect(root.lang).withContext('a language the snapshot holds is put back').toBe('zh-Hant');
    } finally {
      if (found === null) root.removeAttribute('lang');
      else root.setAttribute('lang', found);
    }
  });

  it('puts the page back as a snapshot holds it', () => {
    withThePageKept(() => {
      dress('dark');
      const before = pageSnapshot();
      expect([before.top, before.classes.includes('dark-theme'), before.fontScale])
        .withContext('the page the snapshot holds: scrolled, dark and scaled')
        .toEqual([120, true, '1.3']);
      dress('light');

      putPageBack(before);

      expect(pageSnapshot()).toEqual(before);
    });
  });

  it('puts the page back as the spec before started it, and names that spec', () => {
    withThePageKept(() => {
      dress('dark');
      const started = pageSnapshot();
      expect(settlePage(started, 'a case that left nothing'))
        .withContext('a page as the spec before started it')
        .toBeUndefined();
      dress('light');

      const leak = settlePage(started, 'a case that went light');

      expect(pageSnapshot()).withContext('the page once settled').toEqual(started);
      expect(leak).toEqual({
        spec: 'a case that went light',
        changes: [
          { kind: 'scroll', text: 'scrolled to (0, 0) from (0, 120)' },
          { kind: 'class', text: 'light-theme put on <html>' },
          { kind: 'class', text: 'dark-theme taken off <html>' },
          { kind: 'scale', text: '--app-font-scale unset, was 1.3' },
        ],
      });
    });
  });

  it('takes off the font scale and the app classes a snapshot lacks, and leaves the classes it does not read', () => {
    withThePageKept(() =>
      withoutClass('high-contrast', () =>
        withoutClass('cdk-global-scrollblock', () => {
          dress('light');
          const before = pageSnapshot();
          expect([before.classes.includes('high-contrast'), before.fontScale])
            .withContext('the page the snapshot holds: no high contrast, no font scale')
            .toEqual([false, '']);
          root.classList.add('dark-theme', 'high-contrast', 'cdk-global-scrollblock');
          root.style.setProperty('--app-font-scale', '1.3');

          putPageBack(before);

          expect(pageChanges(before, pageSnapshot())).withContext('the page once put back').toEqual([]);
          expect(root.classList.contains('cdk-global-scrollblock'))
            .withContext('a class the guard does not read stays on <html>')
            .toBeTrue();
        })
      )
    );
  });

  it('reads cdk-global-scrollblock as no change', () => {
    page.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    withoutClass('cdk-global-scrollblock', () => {
      const before = pageSnapshot();
      root.classList.add('cdk-global-scrollblock');
      expect(root.classList.contains('cdk-global-scrollblock')).withContext('the scroll block is on <html>').toBeTrue();
      expect(pageChanges(before, pageSnapshot())).toEqual([]);
    });
  });

  it("stamps the host scheme's theme class on a page that carries neither", () => {
    for (const [dark, name] of [[true, 'dark-theme'], [false, 'light-theme']] as const) {
      const page = document.implementation.createHTMLDocument('a page of its own');
      expect(stampHostScheme(page, dark)).withContext(`the class stamped, host dark ${dark}`).toBe(name);
      expect(pageSnapshot(page).classes).withContext(`the page's app classes, host dark ${dark}`).toEqual([name]);
    }
  });

  it('leaves a page the theme class it already carries, whatever the host scheme', () => {
    const page = document.implementation.createHTMLDocument('a page of its own');
    page.documentElement.classList.add('light-theme');
    expect(stampHostScheme(page, true)).withContext('the class the page keeps').toBe('light-theme');
    expect(pageSnapshot(page).classes).toEqual(['light-theme']);
  });

  it('fails through fail(), never expect', () => {
    const scrolled: PageChange = { kind: 'scroll', text: 'scrolled to (0, 120) from (0, 0)' };
    const darkOn: PageChange = { kind: 'class', text: 'dark-theme put on <html>' };
    const scaled: PageChange = { kind: 'scale', text: '--app-font-scale 1.3, was unset' };
    const relabelled: PageChange = { kind: 'lang', text: '<html lang> ja, was en' };
    const failed = jasmine.createSpy('fail');
    const expectCalls = spyOn(globalThis as unknown as { expect: typeof expect }, 'expect').and.callThrough();

    leftBehindFailure([], failed);
    leftBehindFailure([{ spec: 'a case that scrolled', changes: [scrolled] }], failed);
    leftBehindFailure([{ spec: 'a case that set a language', changes: [scrolled, relabelled] }], failed);
    const failsWithNothingLeft = failed.calls.count();
    leftBehindFailure(
      [
        { spec: 'a case that scrolled', changes: [scrolled] },
        { spec: 'a case that went dark', changes: [scrolled, darkOn] },
        { spec: 'a case that scaled', changes: [scaled] },
      ],
      failed
    );
    const expectsInTheCheck = expectCalls.calls.count();

    expect(expectsInTheCheck).withContext('expect() calls the check made').toBe(0);
    expect(failsWithNothingLeft)
      .withContext('fail() calls for no change, for a scroll alone and for a scroll and a language')
      .toBe(0);
    expect(failed).withContext('fail() calls for two specs that left a class or the scale').toHaveBeenCalledTimes(1);
    const message = String(failed.calls.mostRecent().args[0]);
    expect(message).withContext('how many specs the one call names').toContain('2 specs left');
    expect(message).withContext('the spec that left a class, and the class').toContain(
      'a case that went dark: dark-theme put on <html>'
    );
    expect(message).withContext('the spec that left the font scale, and the scale').toContain(
      'a case that scaled: --app-font-scale 1.3, was unset'
    );
    expect(message).withContext('a scroll is put back quietly').not.toContain('scrolled');
  });

  describe('what a spec leaves beside <html>\'s classes: put back and named, and no failure', () => {
    /** A page of its own, so a case leaves the run's page as it found it. */
    const aPage = (): Document => document.implementation.createHTMLDocument('a page of its own');

    it('names each node left on <body>, and takes it off', () => {
      const doc = aPage();
      const stays = doc.body.appendChild(doc.createElement('main'));
      const before = pageSnapshot(doc);
      const host = doc.body.appendChild(doc.createElement('div'));
      host.id = 'host';
      host.className = 'probe wide tall';
      doc.body.appendChild(doc.createTextNode('  loose words  '));
      doc.body.appendChild(doc.createElement('app-row'));
      doc.body.appendChild(doc.createElement('span'));

      expect(pageChanges(before, pageSnapshot(doc))).toEqual([
        { kind: 'nodes', text: '4 nodes left on <body>: <div#host.probe.wide>, text "loose words", <app-row> and 1 more' },
      ]);

      putWholePageBack(before, doc);

      expect(Array.from(doc.body.childNodes)).withContext('<body> once put back').toEqual([stays]);
      expect(pageChanges(before, pageSnapshot(doc))).toEqual([]);
    });

    it('leaves a node the snapshot lacks where it is when only the classes, the scale, the language and the scroll are put back', () => {
      const doc = aPage();
      const before = pageSnapshot(doc);
      const host = doc.body.appendChild(doc.createElement('div'));
      doc.documentElement.dir = 'rtl';

      putPageBack(before, doc);

      expect([host.isConnected, doc.documentElement.dir]).withContext('the node and the direction a describe\'s own put-back leaves').toEqual([true, 'rtl']);
    });

    it('reads a node taken off <body> as no change', () => {
      const doc = aPage();
      const goes = doc.body.appendChild(doc.createElement('main'));
      const before = pageSnapshot(doc);
      goes.remove();

      expect(pageChanges(before, pageSnapshot(doc))).toEqual([]);
    });

    it('names an overlay left open in a container that was there, and takes it off', () => {
      const doc = aPage();
      const container = doc.body.appendChild(doc.createElement('div'));
      container.className = 'cdk-overlay-container';
      const open = container.appendChild(doc.createElement('div'));
      open.className = 'cdk-global-overlay-wrapper';
      const before = pageSnapshot(doc);
      const backdrop = container.appendChild(doc.createElement('div'));
      backdrop.className = 'cdk-overlay-backdrop';
      const wrapper = container.appendChild(doc.createElement('div'));
      wrapper.className = 'cdk-global-overlay-wrapper';

      expect(pageChanges(before, pageSnapshot(doc))).toEqual([
        { kind: 'overlay', text: '2 overlay nodes left open: <div.cdk-overlay-backdrop>, <div.cdk-global-overlay-wrapper>' },
      ]);

      putWholePageBack(before, doc);

      expect(Array.from(container.children)).withContext('the container once put back: the overlay open before, alone').toEqual([open]);
    });

    it('names focus left on a node, and takes it off', () => {
      const button = document.body.appendChild(document.createElement('button'));
      button.className = 'left-focused';
      try {
        const before = pageSnapshot();
        button.focus({ preventScroll: true });
        expect(document.activeElement).withContext('focus, on the button').toBe(button);

        expect(pageChanges(before, pageSnapshot())).toEqual([{ kind: 'focus', text: 'focus left on <button.left-focused>' }]);

        putWholePageBack(before);

        expect(document.activeElement).withContext('focus once put back').toBe(document.body);
        expect(pageChanges(before, pageSnapshot())).toEqual([]);
      } finally {
        button.remove();
      }
    });

    it('reads focus gone back to <body> as no change', () => {
      const button = document.body.appendChild(document.createElement('button'));
      try {
        button.focus({ preventScroll: true });
        const before = pageSnapshot();
        button.blur();

        expect(pageChanges(before, pageSnapshot())).toEqual([]);
      } finally {
        button.remove();
      }
    });

    it('names a direction left on <html>, and puts it back as found, unset included', () => {
      const doc = aPage();
      const unset = pageSnapshot(doc);
      doc.documentElement.dir = 'rtl';
      expect(pageChanges(unset, pageSnapshot(doc))).toEqual([{ kind: 'dir', text: '<html dir> rtl, was unset' }]);

      putWholePageBack(unset, doc);
      expect(doc.documentElement.hasAttribute('dir')).withContext('a direction the snapshot lacks is taken off').toBeFalse();

      doc.documentElement.dir = 'ltr';
      const set = pageSnapshot(doc);
      doc.documentElement.dir = 'rtl';
      putWholePageBack(set, doc);
      expect(doc.documentElement.dir).withContext('a direction the snapshot holds is put back').toBe('ltr');
    });

    it('names a title left on the document, and puts it back', () => {
      const doc = aPage();
      const before = pageSnapshot(doc);
      doc.title = 'Budgets · Home Account';

      expect(pageChanges(before, pageSnapshot(doc))).toEqual([
        { kind: 'title', text: 'title "Budgets · Home Account", was "a page of its own"' },
      ]);

      putWholePageBack(before, doc);

      expect(doc.title).toBe('a page of its own');
    });

    it('names a theme-color meta rewritten, added or taken away, and puts each back', () => {
      const doc = aPage();
      const meta = doc.head.appendChild(doc.createElement('meta'));
      meta.name = 'theme-color';
      meta.content = '#ffffff';
      const before = pageSnapshot(doc);

      meta.content = '#101010';
      expect(pageChanges(before, pageSnapshot(doc))).withContext('rewritten').toEqual([
        { kind: 'theme-color', text: 'theme-color #101010, was #ffffff' },
      ]);
      putWholePageBack(before, doc);
      expect(meta.content).withContext('the content once put back').toBe('#ffffff');

      const second = doc.head.appendChild(doc.createElement('meta'));
      second.name = 'theme-color';
      second.content = '#202020';
      expect(pageChanges(before, pageSnapshot(doc))).withContext('added').toEqual([
        { kind: 'theme-color', text: 'theme-color #ffffff, #202020, was #ffffff' },
      ]);
      putWholePageBack(before, doc);
      expect(second.isConnected).withContext('the meta the spec added, still in the page').toBeFalse();

      meta.remove();
      expect(pageChanges(before, pageSnapshot(doc))).withContext('taken away').toEqual([
        { kind: 'theme-color', text: 'theme-color unset, was #ffffff' },
      ]);
      putWholePageBack(before, doc);
      expect(meta.parentNode).withContext('the meta once put back').toBe(doc.head);
      expect(pageChanges(before, pageSnapshot(doc))).toEqual([]);
    });

    it('names a class left on <body>, and takes it off; reads one taken off as no change', () => {
      const doc = aPage();
      doc.body.className = 'stays goes';
      const before = pageSnapshot(doc);
      doc.body.classList.remove('goes');
      doc.body.classList.add('action-notice-shown', 'bottom-nav-shown');

      expect(pageChanges(before, pageSnapshot(doc))).toEqual([
        { kind: 'body-class', text: 'action-notice-shown and bottom-nav-shown left on <body>' },
      ]);

      putPageBack(before, doc);
      expect(doc.body.classList.contains('bottom-nav-shown')).withContext("a class a describe's own put-back leaves").toBeTrue();

      putWholePageBack(before, doc);
      expect(Array.from(doc.body.classList)).withContext('<body> once put back').toEqual(['stays']);
      expect(pageChanges(before, pageSnapshot(doc))).toEqual([]);
    });

    it("reads the CDK's scroll block on <html> as no class of <body>", () => {
      const doc = aPage();
      const before = pageSnapshot(doc);
      doc.documentElement.classList.add('cdk-global-scrollblock');

      expect(pageChanges(before, pageSnapshot(doc))).toEqual([]);
    });

    describe('the keys left in the storages', () => {
      const KEYS = ['a', 'b', 'c'].map(end => `page-state-probe-${end}`);
      const there = (): boolean[] => KEYS.map(key => localStorage.getItem(key) !== null || sessionStorage.getItem(key) !== null);

      afterEach(() => {
        for (const key of KEYS) {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        }
      });

      it('names each and never what it holds, and takes it out as the spec ends', () => {
        const watch = new StorageWatch();
        watch.begin();
        localStorage.setItem(KEYS[1], 'a secret');
        localStorage.setItem(KEYS[0], 'a secret');
        sessionStorage.setItem(KEYS[2], 'a secret');
        watch.end(false);

        expect(there()).withContext('the three keys once the spec ended').toEqual([false, false, false]);
        expect(watch.taken()).toEqual({
          kind: 'storage',
          text: '2 keys left in localStorage: page-state-probe-a, page-state-probe-b; 1 key left in sessionStorage: page-state-probe-c',
        });
        expect(watch.taken()).withContext('named once').toBeUndefined();
      });

      it("takes a key written after the spec's end for its own, up to the next thing reported, and leaves what a beforeAll stores", () => {
        const watch = new StorageWatch();
        watch.begin();
        watch.end(false);
        localStorage.setItem(KEYS[0], 'late');
        watch.close();
        localStorage.setItem(KEYS[1], "a beforeAll's");
        watch.close();

        expect(there()).withContext('the late key gone, the one stored for the next cases there').toEqual([false, true, false]);
        expect(watch.taken()?.text).toBe('1 key left in localStorage: page-state-probe-a');

        watch.begin();
        localStorage.removeItem(KEYS[1]);
        watch.end(false);
        watch.close();
        expect(watch.taken()).withContext('a key the spec took out').toBeUndefined();
      });

      it('leaves what a kept module stored, unnamed, and a key that was there as the spec wrote it', () => {
        const watch = new StorageWatch();
        localStorage.setItem(KEYS[1], 'found');
        watch.begin();
        localStorage.setItem(KEYS[0], 'kept');
        watch.end(true);
        watch.close();
        watch.begin();
        localStorage.setItem(KEYS[1], 'written again');
        watch.end(false);
        watch.close();

        expect([localStorage.getItem(KEYS[0]), localStorage.getItem(KEYS[1])]).toEqual(['kept', 'written again']);
        expect(watch.taken()).toBeUndefined();
      });

      it('reads nothing for a spec that never started, or a page with no window', () => {
        const watch = new StorageWatch();
        localStorage.setItem(KEYS[0], 'found');
        watch.end(false);
        watch.close();
        const windowless = new StorageWatch(aPage());
        windowless.begin();
        windowless.end(false);

        expect(there()[0]).toBeTrue();
        expect([watch.taken(), windowless.taken()]).toEqual([undefined, undefined]);
      });
    });

    it('leaves what a module kept between cases left, unnamed and where it is, and still puts a class back', () => {
      const doc = aPage();
      const started = pageSnapshot(doc);
      const host = doc.body.appendChild(doc.createElement('div'));
      const container = doc.body.appendChild(doc.createElement('div'));
      container.className = 'cdk-overlay-container';
      container.appendChild(doc.createElement('div'));
      doc.documentElement.dir = 'rtl';
      doc.body.classList.add('bottom-nav-shown');
      doc.title = 'Budgets';
      const meta = doc.head.appendChild(doc.createElement('meta'));
      meta.name = 'theme-color';
      meta.content = '#101010';

      expect(settlePage(started, 'a case that kept its module', doc, true))
        .withContext('nothing the guard names for a kept module')
        .toBeUndefined();
      doc.documentElement.classList.add('dark-theme');
      const leak = settlePage(started, 'a case that kept its module and went dark', doc, true);

      expect(leak).toEqual({
        spec: 'a case that kept its module and went dark',
        changes: [{ kind: 'class', text: 'dark-theme put on <html>' }],
      });
      expect(doc.documentElement.classList.contains('dark-theme')).withContext('the class, put back').toBeFalse();
      expect([host.isConnected, container.isConnected, container.children.length, doc.documentElement.dir, doc.body.className, doc.title, meta.isConnected])
        .withContext("the host, the container, its overlay, the direction, <body>'s class, the title and the meta, all as the kept module left them")
        .toEqual([true, true, 1, 'rtl', 'bottom-nav-shown', 'Budgets', true]);
    });

    it('settles a module torn down: each is named against the spec, and put back', () => {
      const doc = aPage();
      const started = pageSnapshot(doc);
      doc.body.appendChild(doc.createElement('div'));
      doc.documentElement.dir = 'rtl';
      doc.title = 'Budgets';

      const leak = settlePage(started, 'a case that left three things', doc);

      expect(leak).toEqual({
        spec: 'a case that left three things',
        changes: [
          { kind: 'nodes', text: '1 node left on <body>: <div>' },
          { kind: 'dir', text: '<html dir> rtl, was unset' },
          { kind: 'title', text: 'title "Budgets", was "a page of its own"' },
        ],
      });
      expect(pageChanges(started, pageSnapshot(doc))).withContext('the page once settled').toEqual([]);
    });

    it('asks TestBed whether the running spec keeps its module', () => {
      expect(typeof (getTestBed() as unknown as { shouldTearDownTestingModule?: unknown }).shouldTearDownTestingModule)
        .withContext('the question TestBed\'s own hooks ask, still there to ask')
        .toBe('function');
      expect(keepsItsModule(getTestBed())).withContext('a module torn down after its spec, as every module is unless it says otherwise').toBeFalse();
      TestBed.configureTestingModule({ teardown: { destroyAfterEach: false } });
      try {
        expect(keepsItsModule(getTestBed())).withContext('a module that says it is kept').toBeTrue();
      } finally {
        TestBed.resetTestingModule();
      }
      expect(keepsItsModule({})).withContext('a TestBed that no longer answers: read as torn down').toBeFalse();
    });

    it('prints the specs once, through the log it is given, and fails nothing', () => {
      const scrolled: PageChange = { kind: 'scroll', text: 'scrolled to (0, 120) from (0, 0)' };
      const relabelled: PageChange = { kind: 'lang', text: '<html lang> ja, was en' };
      const darkOn: PageChange = { kind: 'class', text: 'dark-theme put on <html>' };
      const node: PageChange = { kind: 'nodes', text: '1 node left on <body>: <div>' };
      const overlay: PageChange = { kind: 'overlay', text: '1 overlay node left open: <div>' };
      const focus: PageChange = { kind: 'focus', text: 'focus left on <button>' };
      const dir: PageChange = { kind: 'dir', text: '<html dir> rtl, was unset' };
      const title: PageChange = { kind: 'title', text: 'title "Budgets", was ""' };
      const colour: PageChange = { kind: 'theme-color', text: 'theme-color #101010, was unset' };
      const bodyClass: PageChange = { kind: 'body-class', text: 'action-notice-shown left on <body>' };
      const storage: PageChange = { kind: 'storage', text: '1 key left in localStorage: a-key' };
      const log = jasmine.createSpy('log');
      const failed = jasmine.createSpy('fail');
      const expectCalls = spyOn(globalThis as unknown as { expect: typeof expect }, 'expect').and.callThrough();

      leftBehindNotice([], log);
      leftBehindNotice([{ spec: 'a case that scrolled', changes: [scrolled, relabelled] }], log);
      leftBehindNotice([{ spec: 'a case that went dark', changes: [darkOn] }], log);
      const linesWithNothingToName = log.calls.count();
      const left = [
        { spec: 'a case that scrolled', changes: [scrolled] },
        { spec: 'a case that left a host', changes: [scrolled, node, focus, bodyClass, storage] },
        { spec: 'a case that left the rest', changes: [overlay, dir, title, colour, darkOn] },
      ];
      leftBehindNotice(left, log);
      leftBehindFailure(left.slice(0, 2), failed);
      const expectsInTheCheck = expectCalls.calls.count();

      expect(expectsInTheCheck).withContext('expect() calls the notice made').toBe(0);
      expect(linesWithNothingToName).withContext('lines for no change, for a scroll and a language, and for a class the failure names').toBe(0);
      expect(failed).withContext('fail() calls for a node, focus, a class of <body> and a key left behind').not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.calls.mostRecent().args[0])).toBe(
        '[page guard] 2 specs left the page changed beside what fails a run. Each was put back before the next spec; fix each at its cause:\n' +
          '  a case that left a host: 1 node left on <body>: <div>; focus left on <button>; action-notice-shown left on <body>; 1 key left in localStorage: a-key\n' +
          '  a case that left the rest: 1 overlay node left open: <div>; <html dir> rtl, was unset; title "Budgets", was ""; theme-color #101010, was unset'
      );
    });
  });

  describe('its refusal of the network', () => {
    const answer = new Response('kept');

    it('rejects a request to another host with its address, given as text, a URL or a Request, and never sends it', async () => {
      const send = jasmine.createSpy('fetch').and.resolveTo(answer);
      const guarded = refusingFetch(send);
      const address = 'https://rates.example/v6/latest/USD';

      for (const input of [address, new URL(address), new Request(address)]) {
        await expectAsync(guarded(input)).toBeRejectedWithError(`[page guard] a unit spec asked the network for ${address}`);
      }
      expect(send).not.toHaveBeenCalled();
    });

    it("sends a request to this machine, to the page's own host or for what the page holds, with its options", async () => {
      const send = jasmine.createSpy('fetch').and.resolveTo(answer);
      const guarded = refusingFetch(send);
      const options = { method: 'POST' };

      for (const input of ['/assets/a.json', 'http://localhost:1/a', 'http://127.0.0.1:1/a', 'data:text/plain,a', 'blob:http://localhost/a']) {
        expect(await guarded(input, options)).withContext(input).toBe(answer);
        expect(send.calls.mostRecent().args).withContext(input).toEqual([input, options]);
      }
    });

    it('knows an emulator run by a smoke file among the files Karma serves', () => {
      expect(runsOnEmulators(['/base/spec-app-a.service.spec.js', '/base/spec-app-a.service.smoke.spec.js'])).toBeTrue();
      expect(runsOnEmulators(['/base/spec-app-a.service.spec.js', '/base/spec-app-smoke-line.spec.js'])).toBeFalse();
    });

    it('stands on the page a unit spec runs in', async () => {
      await expectAsync(window.fetch('https://rates.invalid/')).toBeRejectedWithError(/^\[page guard\] a unit spec asked the network for/);
    });
  });

  describe('its seed reporter', () => {
    const started = { totalSpecsDefined: 3, order: { random: true, seed: '40213' } } as jasmine.JasmineStartedInfo;
    const spec = (status: string) => ({ status }) as jasmine.SpecResult;
    const suite = (status: string) => ({ status }) as jasmine.SuiteResult;
    const done = (overallStatus: string) => ({ overallStatus }) as jasmine.JasmineDoneInfo;

    it('prints the seed once, at the first failure', () => {
      const log = jasmine.createSpy('log');
      const reporter = seedReporter(log);

      reporter.jasmineStarted?.(started);
      reporter.specDone?.(spec('passed'));
      const beforeTheFailure = log.calls.count();
      reporter.specDone?.(spec('failed'));
      const atTheFailure = log.calls.count();
      reporter.specDone?.(spec('failed'));
      reporter.suiteDone?.(suite('failed'));
      reporter.jasmineDone?.(done('failed'));

      expect([beforeTheFailure, atTheFailure])
        .withContext('lines printed before the first failed spec, and once it is reported')
        .toEqual([0, 1]);
      expect(log.calls.allArgs()).toEqual([
        [
          "[jasmine] seed 40213: to run this order again, add seed: '40213' to jasmine.getEnv().configure(...) in src/test-main.ts and run the same command",
        ],
      ]);
    });

    it('prints the seed when only an afterAll at the top fails the run', () => {
      const log = jasmine.createSpy('log');
      const reporter = seedReporter(log);

      reporter.jasmineStarted?.(started);
      reporter.specDone?.(spec('passed'));
      reporter.suiteDone?.(suite('passed'));
      reporter.jasmineDone?.(done('failed'));

      expect(log).toHaveBeenCalledOnceWith(jasmine.stringContaining("seed: '40213'"));
    });

    it('prints nothing on a run that passes', () => {
      const log = jasmine.createSpy('log');
      const reporter = seedReporter(log);

      reporter.jasmineStarted?.(started);
      for (const status of ['passed', 'pending', 'excluded']) reporter.specDone?.(spec(status));
      reporter.suiteDone?.(suite('passed'));
      reporter.jasmineDone?.(done('passed'));
      reporter.jasmineDone?.(done('incomplete'));

      expect(log).not.toHaveBeenCalled();
    });
  });
});
