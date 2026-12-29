import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  let service: ThemeService;
  let mockDocument: Document;
  let mockHtmlElement: HTMLElement;
  let themeColorMetas: { setAttribute: jasmine.Spy }[];

  beforeEach(() => {
    mockHtmlElement = {
      classList: {
        add: jasmine.createSpy('add'),
        remove: jasmine.createSpy('remove'),
        contains: jasmine.createSpy('contains').and.returnValue(false),
        toggle: jasmine.createSpy('toggle')
      }
    } as unknown as HTMLElement;

    themeColorMetas = [
      { setAttribute: jasmine.createSpy('setAttribute') },
      { setAttribute: jasmine.createSpy('setAttribute') }
    ];

    mockDocument = {
      documentElement: mockHtmlElement,
      querySelectorAll: jasmine
        .createSpy('querySelectorAll')
        .and.callFake((selector: string) =>
          selector === 'meta[name="theme-color"]' ? themeColorMetas : []
        )
    } as unknown as Document;

    TestBed.configureTestingModule({
      providers: [
        ThemeService,
        { provide: DOCUMENT, useValue: mockDocument }
      ]
    });

    service = TestBed.inject(ThemeService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('initial state', () => {
    it('should default to system theme', () => {
      expect(service.theme()).toBe('system');
    });

    it('should have an effective theme', () => {
      const theme = service.effectiveTheme();
      expect(['light', 'dark']).toContain(theme);
    });
  });

  describe('setTheme', () => {
    it('should set theme to light', () => {
      service.setTheme('light');
      expect(service.theme()).toBe('light');
      expect(service.effectiveTheme()).toBe('light');
    });

    it('should set theme to dark', () => {
      service.setTheme('dark');
      expect(service.theme()).toBe('dark');
      expect(service.effectiveTheme()).toBe('dark');
    });

    it('should set theme to system', () => {
      service.setTheme('dark');
      service.setTheme('system');
      expect(service.theme()).toBe('system');
    });
  });

  describe('init', () => {
    it('should initialize with saved theme', () => {
      service.init('dark');
      expect(service.theme()).toBe('dark');
    });

    it('should keep default if no saved theme', () => {
      service.init(undefined);
      expect(service.theme()).toBe('system');
    });
  });

  describe('toggle', () => {
    it('should toggle from light to dark', () => {
      service.setTheme('light');
      service.toggle();
      expect(service.theme()).toBe('dark');
    });

    it('should toggle from dark to light', () => {
      service.setTheme('dark');
      service.toggle();
      expect(service.theme()).toBe('light');
    });
  });

  describe('isDark', () => {
    it('should return true when dark theme', () => {
      service.setTheme('dark');
      expect(service.isDark()).toBeTrue();
    });

    it('should return false when light theme', () => {
      service.setTheme('light');
      expect(service.isDark()).toBeFalse();
    });
  });

  describe('theme-color meta sync', () => {
    const applyTheme = (theme: 'light' | 'dark') =>
      (service as unknown as { applyTheme(t: 'light' | 'dark'): void }).applyTheme(theme);

    it('should pin every theme-color meta to the dark surface in dark mode', () => {
      applyTheme('dark');

      expect(mockDocument.querySelectorAll).toHaveBeenCalledWith('meta[name="theme-color"]');
      for (const meta of themeColorMetas) {
        expect(meta.setAttribute).toHaveBeenCalledWith('content', '#121212');
      }
    });

    it('should pin every theme-color meta to the brand color in light mode', () => {
      applyTheme('light');

      for (const meta of themeColorMetas) {
        expect(meta.setAttribute).toHaveBeenCalledWith('content', '#3F51B5');
      }
    });
  });

});

describe('ThemeService on the real document', () => {
  const root = document.documentElement;
  const THEME_CLASSES = ['light-theme', 'dark-theme'];
  const themeClasses = () => THEME_CLASSES.filter(name => root.classList.contains(name));
  const stamp = (classes: readonly string[]) => {
    for (const name of THEME_CLASSES) root.classList.toggle(name, classes.includes(name));
  };
  let outside: string[];

  beforeEach(() => {
    outside = themeClasses();
  });

  afterEach(() => {
    try {
      TestBed.resetTestingModule();
    } finally {
      stamp(outside);
    }
  });

  it('puts back the classes <html> had once its injector goes', () => {
    const FOUND: readonly (readonly string[])[] = [[], ['light-theme'], ['dark-theme'], ['light-theme', 'dark-theme']];
    for (const found of FOUND) {
      for (const scheme of ['light', 'dark'] as const) {
        const when = `${scheme} forced on <html> found with [${found.join(', ')}]`;
        stamp(found);
        TestBed.configureTestingModule({});
        TestBed.inject(ThemeService).setTheme(scheme);
        TestBed.tick();
        expect(themeClasses()).withContext(`while the service lives, ${when}`).toEqual([`${scheme}-theme`]);

        TestBed.resetTestingModule();
        expect(themeClasses()).withContext(`once its injector went, ${when}`).toEqual([...found]);
      }
    }
  });

  it('follows the system preference while it lives, and takes its listener off once its injector goes (#621)', () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const query = {
      matches: false,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
    } as unknown as MediaQueryList;
    spyOn(window, 'matchMedia').and.returnValue(query);
    TestBed.configureTestingModule({});
    const service = TestBed.inject(ThemeService);
    expect(window.matchMedia).toHaveBeenCalledOnceWith('(prefers-color-scheme: dark)');
    expect(listeners.size).withContext('listening while the service lives').toBe(1);

    for (const listener of listeners) listener({ matches: true } as MediaQueryListEvent);
    expect(service.effectiveTheme()).withContext('the system turned dark').toBe('dark');

    TestBed.resetTestingModule();

    expect(listeners.size).withContext('listeners left on the media query').toBe(0);
  });
});
