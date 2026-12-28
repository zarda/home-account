import { keepThePageWhereFound } from './page-scroll';
import {
  PageChange,
  leftBehindFailure,
  pageChanges,
  pageSnapshot,
  putPageBack,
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
