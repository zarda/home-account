import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import { AccessibilityService } from './accessibility.service';
import { PageSnapshot, pageSnapshot, putPageBack } from './testing/page-state';
import { DEFAULT_FONT_SCALE, DEFAULT_USER_PREFERENCES, UserPreferences } from '../../models';

describe('AccessibilityService', () => {
  let service: AccessibilityService;
  let mockDocument: Document;
  let mockHtmlElement: HTMLElement;

  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  const setSystemReducedMotion = (value: boolean) =>
    (service as unknown as { _systemReducedMotion: { set(v: boolean): void } })
      ._systemReducedMotion.set(value);

  const applyFontScale = (scale: number) =>
    (service as unknown as { applyFontScale(scale: number): void }).applyFontScale(scale);

  const applyHighContrast = (enabled: boolean) =>
    (service as unknown as { applyHighContrast(enabled: boolean): void }).applyHighContrast(enabled);

  const applyReducedMotion = (enabled: boolean) =>
    (service as unknown as { applyReducedMotion(enabled: boolean): void }).applyReducedMotion(enabled);

  beforeEach(() => {
    mockHtmlElement = {
      classList: {
        add: jasmine.createSpy('add'),
        remove: jasmine.createSpy('remove'),
        contains: jasmine.createSpy('contains').and.returnValue(false),
        toggle: jasmine.createSpy('toggle')
      },
      style: {
        setProperty: jasmine.createSpy('setProperty'),
        removeProperty: jasmine.createSpy('removeProperty'),
        getPropertyValue: jasmine.createSpy('getPropertyValue').and.returnValue('')
      }
    } as unknown as HTMLElement;

    mockDocument = {
      documentElement: mockHtmlElement,
      // Nothing under test calls querySelectorAll, but TestBed teardown
      // queries the injected DOCUMENT regardless — an empty list keeps
      // that harmless (see theme.service.spec.ts for the same fallback).
      querySelectorAll: jasmine.createSpy('querySelectorAll').and.returnValue([])
    } as unknown as Document;

    TestBed.configureTestingModule({
      providers: [
        AccessibilityService,
        { provide: DOCUMENT, useValue: mockDocument }
      ]
    });

    service = TestBed.inject(AccessibilityService);
    // Neutralize whatever prefers-reduced-motion the CI machine's real
    // browser happens to report, so "stored OR system" assertions are
    // deterministic; tests that care about the system half set it back.
    setSystemReducedMotion(false);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('initial state', () => {
    it('defaults font scale to 1', () => {
      expect(service.fontScale()).toBe(DEFAULT_FONT_SCALE);
    });

    it('defaults high contrast to off', () => {
      expect(service.highContrast()).toBeFalse();
    });

    it('defaults reduced motion to off', () => {
      expect(service.reducedMotion()).toBeFalse();
    });

    it('defaults tab animation duration to 200ms', () => {
      expect(service.tabAnimationDuration()).toBe('200ms');
    });
  });

  describe('init', () => {
    it('resolves font scale, high contrast, and reduced motion through the user-model resolvers', () => {
      service.init(prefs({ fontScale: 1.3, highContrast: true, reducedMotion: true }));

      expect(service.fontScale()).toBe(1.3);
      expect(service.highContrast()).toBeTrue();
      expect(service.reducedMotion()).toBeTrue();
    });

    it('falls back to the default scale for an out-of-range value', () => {
      service.init(prefs({ fontScale: 2 }));

      expect(service.fontScale()).toBe(DEFAULT_FONT_SCALE);
    });

    it('resets every setting when a new account has none of the keys set (account switch)', () => {
      service.init(prefs({ fontScale: 1.3, highContrast: true, reducedMotion: true }));

      service.init(prefs({}));

      expect(service.fontScale()).toBe(DEFAULT_FONT_SCALE);
      expect(service.highContrast()).toBeFalse();
      expect(service.reducedMotion()).toBeFalse();
    });

    it('resets every setting when preferences are absent entirely', () => {
      service.init(prefs({ fontScale: 1.3, highContrast: true, reducedMotion: true }));

      service.init(undefined);

      expect(service.fontScale()).toBe(DEFAULT_FONT_SCALE);
      expect(service.highContrast()).toBeFalse();
      expect(service.reducedMotion()).toBeFalse();
    });
  });

  describe('reducedMotion', () => {
    it('is true when only the stored preference asks for it', () => {
      service.init(prefs({ reducedMotion: true }));

      expect(service.reducedMotion()).toBeTrue();
    });

    it('is true when only the system preference asks for it', () => {
      setSystemReducedMotion(true);

      expect(service.reducedMotion()).toBeTrue();
    });

    it('is false when neither the stored nor the system preference asks for it', () => {
      expect(service.reducedMotion()).toBeFalse();
    });
  });

  describe('tabAnimationDuration', () => {
    it('is 0ms when reduced motion is on', () => {
      service.init(prefs({ reducedMotion: true }));

      expect(service.tabAnimationDuration()).toBe('0ms');
    });

    it('is 200ms when reduced motion is off', () => {
      service.init(prefs({ reducedMotion: false }));

      expect(service.tabAnimationDuration()).toBe('200ms');
    });
  });

  /**
   * The three constructor effects are the only thing that writes any of this
   * to the document; the private-cast suites below assert what each write
   * does, but not that anything ever calls them. Deleting all three
   * `effect()` calls would leave those green while the feature stopped
   * working. These drive the public surface instead and flush, so the wiring
   * itself is what is under test.
   */
  describe('the constructor effects, which alone write the preferences to the document, driven from the public surface so the wiring is tested', () => {
    /** Drop the writes the first flush makes, so a test sees only its own. */
    const resetWrites = () => {
      (mockHtmlElement.classList.add as jasmine.Spy).calls.reset();
      (mockHtmlElement.classList.remove as jasmine.Spy).calls.reset();
      (mockHtmlElement.style.setProperty as jasmine.Spy).calls.reset();
      (mockHtmlElement.style.removeProperty as jasmine.Spy).calls.reset();
    };

    it('carries an initialized account down to the document root', () => {
      service.init(prefs({ fontScale: 1.3, highContrast: true, reducedMotion: true }));

      TestBed.tick();

      expect(mockHtmlElement.style.setProperty).toHaveBeenCalledWith('--app-font-scale', '1.3');
      expect(mockHtmlElement.classList.add).toHaveBeenCalledWith('high-contrast');
      expect(mockHtmlElement.classList.add).toHaveBeenCalledWith('reduced-motion');
    });

    it('lifts every class and variable when the next account carries none', () => {
      service.init(prefs({ fontScale: 1.3, highContrast: true, reducedMotion: true }));
      TestBed.tick();
      resetWrites();

      service.init(prefs({}));
      TestBed.tick();

      expect(mockHtmlElement.style.removeProperty).toHaveBeenCalledWith('--app-font-scale');
      expect(mockHtmlElement.classList.remove).toHaveBeenCalledWith('high-contrast');
      expect(mockHtmlElement.classList.remove).toHaveBeenCalledWith('reduced-motion');
    });

    it('re-applies on every later change, not only the first', () => {
      TestBed.tick();
      resetWrites();

      service.setFontScale(1.15);
      service.setHighContrast(true);
      TestBed.tick();

      expect(mockHtmlElement.style.setProperty).toHaveBeenCalledWith('--app-font-scale', '1.15');
      expect(mockHtmlElement.classList.add).toHaveBeenCalledWith('high-contrast');
    });

    // The reduced-motion effect reads the resolved computed, not the stored
    // half of it, so the OS asking on its own has to reach the document too.
    it('writes the reduced-motion class for the system preference alone', () => {
      TestBed.tick();
      resetWrites();

      setSystemReducedMotion(true);
      TestBed.tick();

      expect(mockHtmlElement.classList.add).toHaveBeenCalledWith('reduced-motion');
    });
  });

  describe('applyFontScale', () => {
    it('sets the --app-font-scale variable for a non-default scale', () => {
      applyFontScale(1.15);

      expect(mockHtmlElement.style.setProperty).toHaveBeenCalledWith('--app-font-scale', '1.15');
    });

    it('removes the --app-font-scale variable for the default scale', () => {
      applyFontScale(DEFAULT_FONT_SCALE);

      expect(mockHtmlElement.style.removeProperty).toHaveBeenCalledWith('--app-font-scale');
    });
  });

  describe('applyHighContrast', () => {
    it('adds the high-contrast class when enabled', () => {
      applyHighContrast(true);

      expect(mockHtmlElement.classList.add).toHaveBeenCalledWith('high-contrast');
    });

    it('removes the high-contrast class when disabled', () => {
      applyHighContrast(false);

      expect(mockHtmlElement.classList.remove).toHaveBeenCalledWith('high-contrast');
    });
  });

  describe('applyReducedMotion', () => {
    it('adds the reduced-motion class when enabled', () => {
      applyReducedMotion(true);

      expect(mockHtmlElement.classList.add).toHaveBeenCalledWith('reduced-motion');
    });

    it('removes the reduced-motion class when disabled', () => {
      applyReducedMotion(false);

      expect(mockHtmlElement.classList.remove).toHaveBeenCalledWith('reduced-motion');
    });
  });
});

describe('AccessibilityService on the real document', () => {
  interface Html {
    classes: string[];
    fontScale: string;
  }
  const FONT_SCALE = '--app-font-scale';
  const CLASSES = ['high-contrast', 'reduced-motion'];
  const root = document.documentElement;
  const NONE: Html = { classes: [], fontScale: 'unset' };

  /**
   * The service's two classes `<html>` carries, in `CLASSES` order, and its font scale: 'unset' when `<html>`'s
   * style holds no such property, since `getPropertyValue` reads '' for a variable left set to an empty value too,
   * which would stop styles.scss's `var(--app-font-scale, 1)` from falling back.
   */
  const html = (): Html => ({
    classes: CLASSES.filter(name => root.classList.contains(name)),
    fontScale: Array.from(root.style).includes(FONT_SCALE) ? root.style.getPropertyValue(FONT_SCALE) : 'unset',
  });
  const stamp = ({ classes, fontScale }: Html) => {
    for (const name of CLASSES) root.classList.toggle(name, classes.includes(name));
    if (fontScale === 'unset') root.style.removeProperty(FONT_SCALE);
    else root.style.setProperty(FONT_SCALE, fontScale);
  };

  /**
   * The system preference the service listens to, standing in for the
   * machine's: a launcher or a Mac with Reduce Motion on would otherwise put
   * reduced-motion on <html> in every case here.
   */
  let system: MediaQueryList;
  /** The page as the case found it, put back by hand: the service's own restore is what is under test. */
  let outside: PageSnapshot;

  beforeEach(() => {
    outside = pageSnapshot();
    system = Object.assign(new EventTarget(), {
      matches: false,
      media: '(prefers-reduced-motion: reduce)',
    }) as unknown as MediaQueryList;
    spyOn(window, 'matchMedia').and.returnValue(system);
  });

  afterEach(() => {
    try {
      TestBed.resetTestingModule();
    } finally {
      putPageBack(outside);
    }
  });

  it('puts back the classes and the font scale <html> had once its injector goes', () => {
    const WRITES: readonly { what: string; on: Html; set(service: AccessibilityService, on: boolean): void }[] = [
      { what: 'reduced-motion', on: { ...NONE, classes: ['reduced-motion'] }, set: (s, on) => s.setReducedMotion(on) },
      { what: 'high-contrast', on: { ...NONE, classes: ['high-contrast'] }, set: (s, on) => s.setHighContrast(on) },
      {
        what: FONT_SCALE,
        on: { classes: [], fontScale: '1.3' },
        set: (s, on) => s.setFontScale(on ? 1.3 : DEFAULT_FONT_SCALE),
      },
    ];
    for (const { what, on, set } of WRITES) {
      for (const found of [true, false]) {
        const when = found
          ? `${what} found on <html>, taken off by the service`
          : `${what} put on <html> by the service, found without it`;
        stamp(found ? on : NONE);
        TestBed.configureTestingModule({});
        set(TestBed.inject(AccessibilityService), !found);
        TestBed.tick();
        expect(html()).withContext(`while the service lives, ${when}`).toEqual(found ? NONE : on);

        TestBed.resetTestingModule();
        expect(html()).withContext(`once its injector went, ${when}`).toEqual(found ? on : NONE);
      }
    }
  });

  it('stops listening for the system preference once its injector goes', () => {
    const change = (matches: boolean) =>
      system.dispatchEvent(new MediaQueryListEvent('change', { matches, media: system.media }));
    stamp(NONE);
    TestBed.configureTestingModule({});
    const service = TestBed.inject(AccessibilityService);

    change(true);
    expect(service.reducedMotion()).withContext('while the service lives, the system asking').toBeTrue();
    change(false);

    TestBed.resetTestingModule();
    change(true);
    expect(service.reducedMotion()).withContext('once its injector went, the system asking again').toBeFalse();
    expect(html()).withContext('once its injector went, nothing stamped for the system asking').toEqual(NONE);
  });
});
