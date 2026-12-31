import { ChangeDetectionStrategy, Component, EnvironmentInjector, createComponent, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { StaleLineComponent } from './stale-line.component';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { PAGE_RELOAD } from '../../../core/services/page-reload';
import { PwaService } from '../../../core/services/pwa.service';
import { HeldAnswer, REFRESH_BOUND_MS, StaleReadsService } from '../../../core/services/stale-reads.service';
import { ThemeService } from '../../../core/services/theme.service';
import { type SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import {
  AUDIT_SCHEMES,
  PALETTES,
  catalogTranslationStub,
  channels,
  expectEdgeFirmInHighContrast,
  inPalette,
  paintedBackground,
  ratio,
  provideNoMotion,
  runAxe,
  standOnThePage,
  summarizeViolations,
  withScheme,
} from '../../../core/services/testing';
import { consoleLines, quietConsole } from '../../../core/services/testing/console-quiet';

@Component({ standalone: true, template: 'failed', changeDetection: ChangeDetectionStrategy.OnPush })
class FailedStateComponent {
  shown: () => boolean = () => false;

  constructor() {
    inject(ClientGoneService).offersWayOut(() => this.shown());
  }
}

describe('StaleLineComponent', () => {
  const WORDS: Record<SupportedLocale, { stale: string; still: string; refresh: string; reload: string; reopen: string }> = {
    en: {
      stale: "Some of what's shown may be out of date.",
      still: "Couldn't refresh. Some of what's shown may still be out of date.",
      refresh: 'Refresh',
      reload: 'Reload page',
      reopen: 'Close the app and open it again.',
    },
    ja: {
      stale: '表示内容の一部が最新でない可能性があります。',
      still: '更新できませんでした。表示内容の一部がまだ最新でない可能性があります。',
      refresh: '更新',
      reload: 'ページを再読み込み',
      reopen: 'アプリを閉じて、もう一度開いてください。',
    },
    tc: {
      stale: '部分顯示的內容可能不是最新的。',
      still: '無法重新整理。部分顯示的內容可能仍不是最新的。',
      refresh: '重新整理',
      reload: '重新載入頁面',
      reopen: '請關閉應用程式後再重新開啟。',
    },
  };
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";
  const ICON = 'sync_problem';

  let fixture: ComponentFixture<StaleLineComponent>;
  let isOnline: ReturnType<typeof signal<boolean>>;
  let stale: ReturnType<typeof signal<boolean>>;
  let refreshing: ReturnType<typeof signal<boolean>>;
  let refreshFailed: ReturnType<typeof signal<boolean>>;
  let reopenStopped: jasmine.Spy;
  let reload: jasmine.Spy;
  let frame: HTMLElement | undefined;
  let heading: HTMLElement | undefined;
  let elsewhere: HTMLElement | undefined;
  let failedState: HTMLElement | undefined;

  const host = (): HTMLElement => fixture.nativeElement;
  const box = (): HTMLElement => host().querySelector('.stale-line-box') as HTMLElement;
  const line = (): HTMLElement => host().querySelector('p.stale-line[role="status"]') as HTMLElement;
  const button = (): HTMLButtonElement | null => host().querySelector('button.stale-line-action');
  const words = (): string | undefined => line().textContent?.replace(ICON, '').trim();
  const reopenWords = (): HTMLElement => line().querySelector('.stale-line-reopen') as HTMLElement;
  const label = (): string | undefined => button()?.querySelector('.mdc-button__label')?.textContent?.trim();
  const cue = (): HTMLElement => button()!.querySelector('.stale-line-cue') as HTMLElement;

  /**
   * The line in `locale`'s words over doubles of the held reads, the
   * connection and the page reload, since a real reload aborts the Karma
   * run; `device` stands for the native app, where there is no reload at
   * all; `real` leaves the held reads to the service itself. It is attached
   * to the page so it is laid out, inside a frame `width` wide when one is
   * given.
   */
  function create(
    locale: SupportedLocale = 'en',
    { width, device = false, real = false }: { width?: number; device?: boolean; real?: boolean } = {}
  ): void {
    isOnline = signal(true);
    stale = signal(false);
    refreshing = signal(false);
    refreshFailed = signal(false);
    reopenStopped = jasmine.createSpy('reopenStopped');
    reload = jasmine.createSpy('reload');
    TestBed.configureTestingModule({
      imports: [StaleLineComponent],
      providers: [
        provideNoMotion(),
        { provide: PwaService, useValue: { isOnline } },
        ...(real ? [] : [{ provide: StaleReadsService, useValue: { stale, refreshing, refreshFailed, reopenStopped } }]),
        { provide: TranslationService, useValue: catalogTranslationStub(locale) },
        { provide: PAGE_RELOAD, useValue: device ? null : reload },
      ],
    });
    fixture = TestBed.createComponent(StaleLineComponent);
    host().style.fontFamily = FACE;
    if (width) {
      frame = document.createElement('div');
      frame.style.width = `${width}px`;
      document.body.appendChild(frame);
      frame.appendChild(host());
    } else {
      document.body.appendChild(host());
    }
    fixture.detectChanges();
  }

  /** Renders what the signals now say, and lets a focus hand-off armed for that render run. */
  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  function mark(on = true): void {
    stale.set(on);
    render();
  }

  /** The client shuts down, as FirestoreService records it. */
  function clientGoes(): void {
    TestBed.inject(ClientGoneService).mark();
    render();
  }

  /** A failed state on the page that carries the way out of a shutdown while `shown` answers true. */
  function standFailedState(shown: () => boolean): void {
    failedState = document.createElement('div');
    document.body.appendChild(failedState);
    createComponent(FailedStateComponent, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
      hostElement: failedState,
    }).instance.shown = shown;
    TestBed.tick();
  }

  /** A page heading under the line, as `app-page-header` draws it unless `focusable` is false, and a control of the page's own. */
  function standPage(focusable = true): void {
    heading = document.createElement('h1');
    heading.textContent = 'Budgets';
    if (focusable) {
      heading.className = 'page-title';
      heading.tabIndex = -1;
    }
    elsewhere = document.createElement('button');
    elsewhere.textContent = 'Add budget';
    document.body.append(heading, elsewhere);
  }

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-scale');
    host().remove();
    frame?.remove();
    heading?.remove();
    elsewhere?.remove();
    failedState?.remove();
    frame = heading = elsewhere = failedState = undefined;
  });

  it('keeps an empty status region and no button in the page while nothing is marked, taking no room', () => {
    create();

    expect(line()).withContext('the status paragraph').not.toBeNull();
    expect(line().textContent).toBe('');
    expect(line().childElementCount).toBe(0);
    expect(button()).toBeNull();
    expect(line().getBoundingClientRect().height).withContext("the paragraph's height").toBe(0);
    expect(box().getBoundingClientRect().height).withContext("the box's height").toBe(0);
    expect(host().getBoundingClientRect().height).withContext("the host's height").toBe(0);
    expect(host().classList).not.toContain('stale-line-shown');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`fills that same region with the catalog's words and offers Refresh on a mark, and empties when the mark clears: ${locale}`, () => {
      create(locale);
      const region = line();

      mark();

      expect(line()).withContext('the region is the one that was there').toBe(region);
      expect(words()).toBe(WORDS[locale].stale);
      expect(label()).toBe(WORDS[locale].refresh);
      expect(region.getBoundingClientRect().height).toBeGreaterThan(0);
      expect(host().classList).toContain('stale-line-shown');

      mark(false);

      expect(line()).toBe(region);
      expect(region.textContent).toBe('');
      expect(button()).toBeNull();
      expect(host().getBoundingClientRect().height).toBe(0);
      expect(host().classList).not.toContain('stale-line-shown');
    });

    it(`says the refresh failed once one has come back failed, in the catalog's words: ${locale}`, () => {
      create(locale);
      mark();

      refreshFailed.set(true);
      render();

      expect(words()).toBe(WORDS[locale].still);
      expect(label()).toBe(WORDS[locale].refresh);
    });

    it(`offers Reload page on a client that has shut down, and on a device says to open the app again: ${locale}`, () => {
      create(locale);
      mark();
      clientGoes();

      expect(words()).toBe(WORDS[locale].stale);
      expect(label()).toBe(WORDS[locale].reload);

      host().remove();
      TestBed.resetTestingModule();
      create(locale, { device: true });
      mark();
      clientGoes();

      expect(words()).toBe(`${WORDS[locale].stale}${WORDS[locale].reopen}`);
      expect(reopenWords().textContent).toBe(WORDS[locale].reopen);
      expect(getComputedStyle(reopenWords()).display).withContext('the reopen words, on a line of their own').toBe('block');
      expect(button()).toBeNull();
    });
  }

  it("draws an edge round its box in the colour of its words, which holds 3:1 against the box's fill and the page under it in both high-contrast palettes", () => {
    create();
    mark();
    const edged = box();
    const style = getComputedStyle(edged);

    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(style.getPropertyValue(`border-${side}-width`)).withContext(`${side}, its width`).toBe('1px');
      expect(style.getPropertyValue(`border-${side}-style`)).withContext(`${side}, its style`).toBe('solid');
    }
    expect([style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft])
      .withContext('the padding, a pixel less each way so the box is the size it was')
      .toEqual(['11px', '15px', '11px', '15px']);
    expectEdgeFirmInHighContrast(edged, 'border-top-color', "the box's edge", '--color-warning-text');
    for (const { name, classes } of PALETTES) {
      inPalette(classes, () => {
        expect(ratio(channels(getComputedStyle(edged).borderTopColor).rgb, paintedBackground(host().parentElement!)))
          .withContext(`${name}: the edge against the page under the box`)
          .toBeGreaterThanOrEqual(3);
      });
    }
  });

  it('marks the line with an icon hidden from a screen reader', () => {
    create();
    mark();
    const icon = line().querySelector('mat-icon') as HTMLElement;

    expect(icon.textContent?.trim()).toBe(ICON);
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the button outside the status region, described by its sentence', () => {
    create();
    mark();

    expect(line().contains(button())).withContext('the button inside the region').toBeFalse();
    expect(button()!.parentElement).toBe(box());
    expect(line().id).not.toBe('');
    expect(button()!.getAttribute('aria-describedby')).toBe(line().id);
    expect(button()!.type).toBe('button');
  });

  it('asks for every stopped read again on a press of Refresh, the failed ones with the marked', () => {
    create();
    mark();

    button()!.click();

    expect(reopenStopped).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('is busy while a refresh is out: still the same focusable button, saying the first sentence, and a press asks for nothing', () => {
    create();
    mark();
    const pressed = button()!;
    pressed.focus();
    expect(pressed.getAttribute('aria-busy')).withContext('at rest').toBeNull();
    expect(pressed.getAttribute('aria-disabled')).withContext('at rest').toBeNull();

    refreshing.set(true);
    refreshFailed.set(true);
    render();

    expect(button()).toBe(pressed);
    expect(pressed.getAttribute('aria-busy')).toBe('true');
    expect(pressed.getAttribute('aria-disabled')).toBe('true');
    expect(pressed.disabled).withContext('natively disabled, which would drop focus').toBeFalse();
    expect(document.activeElement).toBe(pressed);
    expect(words()).withContext('busy wins over a failure of the refresh before').toBe(WORDS.en.stale);

    pressed.click();
    expect(reopenStopped).not.toHaveBeenCalled();

    refreshing.set(false);
    render();

    expect(pressed.getAttribute('aria-busy')).toBeNull();
    expect(pressed.getAttribute('aria-disabled')).toBeNull();
    expect(words()).toBe(WORDS.en.still);
    pressed.click();
    expect(reopenStopped).toHaveBeenCalledTimes(1);
  });

  it('shows a refresh is out by a spinner where the button\'s icon stands, the button no wider or taller and named the same', () => {
    create();
    mark();
    const pressed = button()!;
    const atRest = pressed.getBoundingClientRect();
    const slot = cue().getBoundingClientRect();
    expect(cue().querySelector('mat-icon')?.textContent?.trim()).withContext('the icon at rest').toBe('refresh');
    expect(cue().querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(cue().querySelector('mat-spinner')).withContext('a spinner at rest').toBeNull();

    refreshing.set(true);
    render();

    const spinner = cue().querySelector('mat-spinner') as HTMLElement;
    expect(spinner).withContext('the spinner while busy').not.toBeNull();
    expect(spinner.getAttribute('aria-hidden')).toBe('true');
    expect(spinner.hasAttribute('tabindex')).withContext('the spinner can take focus inside the button').toBeFalse();
    expect(spinner.getBoundingClientRect().width).withContext('the spinner is drawn').toBeGreaterThan(0);
    expect(spinner.getBoundingClientRect().width).withContext('the spinner fits its slot').toBeLessThanOrEqual(slot.width);
    expect(cue().querySelector('mat-icon')).withContext('the icon while busy').toBeNull();
    expect(label()).toBe(WORDS.en.refresh);
    expect(cue().getBoundingClientRect().width).withContext("the slot's width while busy").toBe(slot.width);
    expect(pressed.getBoundingClientRect().width).withContext("the button's width while busy").toBe(atRest.width);
    expect(pressed.getBoundingClientRect().height).withContext("the button's height while busy").toBe(atRest.height);

    refreshing.set(false);
    render();

    expect(cue().querySelector('mat-spinner')).withContext('the spinner after').toBeNull();
    expect(cue().querySelector('mat-icon')?.textContent?.trim()).withContext('the icon after').toBe('refresh');
    expect(pressed.getBoundingClientRect().width).withContext("the button's width after").toBe(atRest.width);
  });

  it('gives up on a refresh that is never answered: over the held reads themselves, the bound brings the failed sentence and a button that can be pressed', () => {
    const warnings = quietConsole('warn', ['[Shelf]']);
    create('en', { real: true });
    const listeners: Subject<HeldAnswer<string>>[] = [];
    const subscription = TestBed.inject(StaleReadsService)
      .hold<string>('Shelf', 'books', () => {
        const listener = new Subject<HeldAnswer<string>>();
        listeners.push(listener);
        return listener;
      })
      .subscribe();
    listeners[0].next({ value: 'first', fromServer: true });
    listeners[0].error(Object.assign(new Error('Firestore unavailable'), { code: 'unavailable' }));
    render();
    expect(consoleLines(warnings, '[Shelf] The books read stopped').length).withContext('the stop, warned of').toBe(1);
    expect(words()).toBe(WORDS.en.stale);
    const pressed = button()!;

    jasmine.clock().install();
    try {
      pressed.click();
      render();
      expect(listeners.length).withContext('listeners opened by the press').toBe(2);
      expect(pressed.getAttribute('aria-busy')).withContext('busy while the refresh is out').toBe('true');

      jasmine.clock().tick(REFRESH_BOUND_MS - 1);
      render();
      expect(pressed.getAttribute('aria-busy')).withContext('busy just short of the bound').toBe('true');
      expect(words()).toBe(WORDS.en.stale);

      jasmine.clock().tick(1);
      render();
      expect(words()).toBe(WORDS.en.still);
      expect(button()).toBe(pressed);
      expect(pressed.getAttribute('aria-busy')).withContext('busy past the bound').toBeNull();
      expect(pressed.getAttribute('aria-disabled')).withContext('disabled past the bound').toBeNull();
      expect(listeners[1].observed).withContext('the listener that never answered, still open').toBeFalse();

      pressed.click();
      render();
      expect(listeners.length).withContext('listeners opened by a second press').toBe(3);
      listeners[2].next({ value: 'first', fromServer: false });
      render();
      expect(words()).withContext('after an answer from the cache alone').toBe(WORDS.en.stale);
      expect(pressed.getAttribute('aria-busy')).withContext('busy while the server has not answered').toBe('true');

      jasmine.clock().tick(REFRESH_BOUND_MS);
      render();
      expect(words()).withContext('the bound, over a server that never answered').toBe(WORDS.en.still);
      expect(pressed.getAttribute('aria-busy')).withContext('busy past the second bound').toBeNull();

      pressed.click();
      render();
      listeners[3].next({ value: 'newer', fromServer: true });
      render();
      expect(words()).withContext('once the server answers').toBe('');
    } finally {
      subscription.unsubscribe();
      jasmine.clock().uninstall();
    }
  });

  it('is empty while offline, where the offline line speaks, and back once online if the mark still stands', () => {
    create();
    mark();
    const region = line();

    isOnline.set(false);
    render();

    expect(line()).toBe(region);
    expect(region.textContent).toBe('');
    expect(button()).toBeNull();
    expect(host().getBoundingClientRect().height).toBe(0);
    expect(host().classList).not.toContain('stale-line-shown');

    isOnline.set(true);
    render();

    expect(words()).toBe(WORDS.en.stale);
    expect(button()).not.toBeNull();
    expect(host().classList).toContain('stale-line-shown');
  });

  it('stays empty when a mark arrives offline', () => {
    create();
    isOnline.set(false);
    render();

    mark();

    expect(line().textContent).toBe('');
    expect(button()).toBeNull();
  });

  for (const device of [false, true]) {
    const where = device ? 'on a device' : 'on the web';

    it(`speaks for a client that has shut down with no read marked, ${where}`, () => {
      create('en', { device });

      clientGoes();

      expect(host().classList).toContain('stale-line-shown');
      expect(words()).toBe(device ? `${WORDS.en.stale}${WORDS.en.reopen}` : WORDS.en.stale);
      expect(label()).toBe(device ? undefined : WORDS.en.reload);
      if (!device) {
        button()!.click();
        expect(reload).toHaveBeenCalledOnceWith();
        expect(reopenStopped).not.toHaveBeenCalled();
      }
    });

    it(`stays out of a page whose failed state already holds the way out of a shutdown, a read marked or not, and speaks once that state has gone, ${where}`, () => {
      create('en', { device });
      const failed = signal(true);
      standFailedState(failed);

      clientGoes();
      expect(words()).withContext('gone').toBe('');
      expect(button()).withContext('gone').toBeNull();

      mark();
      expect(words()).withContext('gone, with a read marked').toBe('');

      failed.set(false);
      TestBed.tick();
      render();
      expect(host().classList).withContext('the failed state gone').toContain('stale-line-shown');
    });
  }

  it('still speaks for a marked read beside a failed state while the client runs, whose Retry opens the marked read too', () => {
    create();
    standFailedState(() => true);

    mark();

    expect(words()).toBe(WORDS.en.stale);
    expect(label()).toBe(WORDS.en.refresh);
  });

  it('is empty offline on a client that has shut down, and speaks once online', () => {
    create();
    clientGoes();

    isOnline.set(false);
    render();
    expect(words()).toBe('');

    isOnline.set(true);
    render();
    expect(words()).toBe(WORDS.en.stale);
  });

  it('reloads the page from the same button once the client has shut down, a refresh out or not', () => {
    create();
    mark();
    const pressed = button()!;
    refreshing.set(true);
    clientGoes();

    expect(button()).toBe(pressed);
    expect(pressed.getAttribute('aria-busy')).toBeNull();
    expect(pressed.getAttribute('aria-disabled')).toBeNull();

    pressed.click();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(reopenStopped).not.toHaveBeenCalled();
  });

  it('says the refresh failed and to open the app again on a device whose client has shut down', () => {
    create('en', { device: true });
    mark();
    refreshFailed.set(true);
    clientGoes();

    expect(words()).toBe(`${WORDS.en.still}${WORDS.en.reopen}`);
    expect(button()).toBeNull();
  });

  it("hands focus to the page's heading when the line leaves under a focused button", () => {
    create();
    standPage();
    mark();
    button()!.focus();

    mark(false);

    expect(document.activeElement).toBe(heading!);
  });

  it('lands on the heading without scrolling the page to it', () => {
    create();
    standPage();
    const focused = spyOn(heading!, 'focus').and.callThrough();
    mark();
    button()!.focus();

    mark(false);

    expect(focused).toHaveBeenCalledOnceWith({ preventScroll: true });
    expect(document.activeElement).toBe(heading!);
  });

  it('makes a heading that cannot take focus able to, and lands on it', () => {
    create();
    standPage(false);
    mark();
    button()!.focus();

    mark(false);

    expect(heading!.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading!);
  });

  it("hands focus to the heading when the button leaves as the connection goes", () => {
    create();
    standPage();
    mark();
    button()!.focus();

    isOnline.set(false);
    render();

    expect(document.activeElement).toBe(heading!);
  });

  it('leaves focus where the reader put it when the line leaves', () => {
    create();
    standPage();
    mark();
    button()!.focus();
    elsewhere!.focus();

    mark(false);

    expect(document.activeElement).toBe(elsewhere!);
  });

  it('moves no focus when the line leaves and focus was never on its button', () => {
    create();
    standPage();
    mark();
    (document.activeElement as HTMLElement | null)?.blur();

    mark(false);

    expect(document.activeElement).toBe(document.body);
  });

  it('keeps focus on the button when a refresh fails again and the line stays', () => {
    create();
    standPage();
    mark();
    const pressed = button()!;
    pressed.focus();

    refreshing.set(true);
    render();
    refreshing.set(false);
    refreshFailed.set(true);
    render();

    expect(button()).toBe(pressed);
    expect(document.activeElement).toBe(pressed);
  });

  for (const [where, device, gone] of [
    ['in the browser', false, false],
    ['in the browser on a client that has shut down, under Reload page', false, true],
    ['on a device whose client has shut down', true, true],
  ] as const) {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`wraps inside a 280px host at text size 1.3 with nothing to scroll sideways, ${where}: ${locale}`, () => {
        document.documentElement.style.setProperty('--app-font-scale', '1.3');
        create(locale, { width: 280, device });
        mark();
        refreshFailed.set(true);
        if (gone) clientGoes();
        else render();
        if (!device) expect(label()).toBe(gone ? WORDS[locale].reload : WORDS[locale].refresh);

        const bounds = frame!.getBoundingClientRect();
        const sentence = line().querySelector('span') as HTMLElement;
        const parts = [box(), line(), sentence, line().querySelector('mat-icon') as HTMLElement];
        if (!device) parts.push(button()!);
        expect(frame!.scrollWidth).withContext('the frame scrolls sideways').toBeLessThanOrEqual(frame!.clientWidth);
        expect(host().scrollWidth).withContext('the host scrolls sideways').toBeLessThanOrEqual(host().clientWidth);
        expect(line().scrollWidth).withContext('the paragraph scrolls sideways').toBeLessThanOrEqual(line().clientWidth);
        for (const part of parts) {
          const rect = part.getBoundingClientRect();
          expect(rect.width).withContext(`${part.tagName} is laid out`).toBeGreaterThan(0);
          expect(rect.left).withContext(`${part.tagName} starts inside`).toBeGreaterThanOrEqual(bounds.left - 0.5);
          expect(rect.right).withContext(`${part.tagName} ends inside`).toBeLessThanOrEqual(bounds.right + 0.5);
        }
        const lineHeight = parseFloat(getComputedStyle(sentence).lineHeight);
        expect(sentence.getBoundingClientRect().height)
          .withContext('the words run over more than one line')
          .toBeGreaterThan(lineHeight * 1.5);
        if (!device) {
          expect(button()!.scrollWidth).withContext('the button scrolls sideways').toBeLessThanOrEqual(button()!.clientWidth + 1);
          expect(button()!.getBoundingClientRect().top)
            .withContext('the button sits below the sentence')
            .toBeGreaterThanOrEqual(line().getBoundingClientRect().bottom);
        }
      });
    }
  }

  for (const [state, arrange] of [
    ['marked', () => undefined],
    ['busy', () => refreshing.set(true)],
    ['after a refresh that failed', () => refreshFailed.set(true)],
    ['on a client that has shut down', () => TestBed.inject(ClientGoneService).mark()],
  ] as const) {
    for (const scheme of AUDIT_SCHEMES) {
      it(`passes axe in ${scheme}, ${state}`, async () => {
        create();
        standOnThePage(host());
        mark();
        arrange();

        await withScheme(TestBed.inject(ThemeService), scheme, async () => {
          fixture.detectChanges();
          expect(summarizeViolations(await runAxe(host()))).toEqual([]);
        });
      }, 20000);
    }
  }
});
