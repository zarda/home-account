import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LoadFailedComponent } from './load-failed.component';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { PAGE_RELOAD } from '../../../core/services/page-reload';
import { type SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  AUDIT_SCHEMES,
  catalogTranslationStub,
  provideNoMotion,
  runAxe,
  standOnThePage,
  summarizeViolations,
  withScheme,
} from '../../../core/services/testing';

describe('LoadFailedComponent', () => {
  const SENTENCE = "Couldn't load your budgets";
  const made: ComponentFixture<LoadFailedComponent>[] = [];

  /**
   * One instance saying `message`, attached to the page so it is laid out.
   * TestBed takes the earlier fixtures' roots off the page as it makes a new
   * one, so every instance made in the case is put back.
   */
  function create(message = SENTENCE): ComponentFixture<LoadFailedComponent> {
    const fixture = TestBed.createComponent(LoadFailedComponent);
    fixture.componentRef.setInput('message', message);
    made.push(fixture);
    for (const each of made) document.body.appendChild(each.nativeElement);
    fixture.detectChanges();
    return fixture;
  }

  let reload: jasmine.Spy;

  /**
   * The component in `locale`'s words over a double of the page reload, since
   * a real one aborts the Karma run; `device` stands for the native app,
   * where there is no reload at all.
   */
  function configure(locale: SupportedLocale = 'en', device = false): void {
    reload = jasmine.createSpy('reload');
    TestBed.configureTestingModule({
      imports: [LoadFailedComponent],
      providers: [
        provideNoMotion(),
        { provide: TranslationService, useValue: catalogTranslationStub(locale) },
        { provide: PAGE_RELOAD, useValue: device ? null : reload },
      ],
    });
  }

  /** The client shuts down, as FirestoreService records it. */
  function clientGoes(...shown: ComponentFixture<LoadFailedComponent>[]): void {
    TestBed.inject(ClientGoneService).mark();
    for (const fixture of shown) fixture.detectChanges();
  }

  /** The button's words without its icon's name. */
  function wordsOf(button: HTMLElement): string | undefined {
    const label = button.cloneNode(true) as HTMLElement;
    label.querySelector('mat-icon')?.remove();
    return label.textContent?.trim();
  }

  const host = (fixture: ComponentFixture<LoadFailedComponent>): HTMLElement => fixture.nativeElement;
  const alertOf = (fixture: ComponentFixture<LoadFailedComponent>): HTMLElement =>
    host(fixture).querySelector('[role="alert"]') as HTMLElement;
  const buttonOf = (fixture: ComponentFixture<LoadFailedComponent>): HTMLButtonElement | null =>
    host(fixture).querySelector('button.load-failed-retry');

  afterEach(() => {
    for (const fixture of made.splice(0)) host(fixture).remove();
  });

  it('says the sentence in an alert, on a host classed load-failed', () => {
    configure();
    const fixture = create();

    expect(alertOf(fixture).textContent?.trim()).toBe(SENTENCE);
    expect(host(fixture).classList).toContain('load-failed');
  });

  it('describes its button by the sentence, each instance with an id of its own', () => {
    configure();
    const first = create();
    const second = create('Another read failed');

    for (const fixture of [first, second]) {
      const id = alertOf(fixture).id;
      expect(id).withContext('the sentence has an id').not.toBe('');
      expect(buttonOf(fixture)?.getAttribute('aria-describedby')).withContext('the button is described by it').toBe(id);
      expect(document.querySelectorAll(`#${id}`).length).withContext(`elements with id ${id}`).toBe(1);
    }
    expect(alertOf(first).id).withContext('two instances, two ids').not.toBe(alertOf(second).id);
  });

  it('emits retry when its button is clicked', () => {
    configure();
    const fixture = create();
    const retry = jasmine.createSpy('retry');
    fixture.componentInstance.retry.subscribe(retry);

    buttonOf(fixture)!.click();

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows no button when showAction is false, and still says the sentence', () => {
    configure();
    const fixture = create();
    fixture.componentRef.setInput('showAction', false);
    fixture.detectChanges();

    expect(host(fixture).querySelector('button')).toBeNull();
    expect(alertOf(fixture).textContent?.trim()).toBe(SENTENCE);
  });

  for (const [locale, word] of [['en', 'Retry'], ['ja', '再試行'], ['tc', '重試']] as const) {
    it(`names its button with the catalog's word for retry, under the refresh icon: ${locale}`, () => {
      configure(locale);
      const fixture = create();
      const button = buttonOf(fixture)!;
      const icon = button.querySelector('mat-icon') as HTMLElement;
      const label = button.cloneNode(true) as HTMLElement;
      label.querySelector('mat-icon')?.remove();
      const words = label.textContent?.trim();

      expect(icon.textContent?.trim()).withContext('the icon').toBe('refresh');
      expect(words).withContext('the label').toBe(word);
    });
  }

  it('takes another label and icon, and no icon at all for null or an empty one', () => {
    configure();
    const fixture = create();
    fixture.componentRef.setInput('actionLabel', 'Reload');
    fixture.componentRef.setInput('actionIcon', 'sync');
    fixture.detectChanges();

    expect(buttonOf(fixture)!.textContent).toContain('Reload');
    expect(buttonOf(fixture)!.textContent).not.toContain('Retry');
    expect(buttonOf(fixture)!.querySelector('mat-icon')?.textContent?.trim()).toBe('sync');

    for (const none of [null, '']) {
      fixture.componentRef.setInput('actionIcon', none);
      fixture.detectChanges();
      expect(buttonOf(fixture)!.querySelector('mat-icon')).withContext(`icon for ${JSON.stringify(none)}`).toBeNull();
    }
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`lays out inside a 280px host with nothing to scroll sideways, the sentence wrapping: ${locale}`, () => {
      configure(locale);
      const long = {
        en: "Couldn't load your recurring transactions and scheduled items. Check your connection and try again.",
        ja: '定期的な取引と予定されている項目を読み込めませんでした。接続を確認して、もう一度お試しください。',
        tc: '無法載入你的定期交易與已排程的項目。請檢查你的網路連線,然後再試一次。',
      }[locale];
      const frame = document.createElement('div');
      frame.style.width = '280px';
      document.body.appendChild(frame);
      const fixture = create(long);
      frame.appendChild(host(fixture));

      try {
        const bounds = frame.getBoundingClientRect();
        expect(host(fixture).scrollWidth).withContext('the host scrolls sideways').toBeLessThanOrEqual(host(fixture).clientWidth);
        expect(frame.scrollWidth).withContext('the frame scrolls sideways').toBeLessThanOrEqual(frame.clientWidth);
        for (const part of [alertOf(fixture), buttonOf(fixture)!]) {
          const box = part.getBoundingClientRect();
          expect(box.left).withContext(`${part.tagName} starts inside`).toBeGreaterThanOrEqual(bounds.left - 0.5);
          expect(box.right).withContext(`${part.tagName} ends inside`).toBeLessThanOrEqual(bounds.right + 0.5);
        }
        expect(buttonOf(fixture)!.getBoundingClientRect().top)
          .withContext('the button sits below the sentence')
          .toBeGreaterThanOrEqual(alertOf(fixture).getBoundingClientRect().bottom);
      } finally {
        document.body.appendChild(host(fixture));
        frame.remove();
      }
    });
  }

  describe('once the client has shut down', () => {
    const RELOAD: Record<SupportedLocale, string> = { en: 'Reload page', ja: 'ページを再読み込み', tc: '重新載入頁面' };
    const REOPEN: Record<SupportedLocale, string> = {
      en: 'Close the app and open it again.',
      ja: 'アプリを閉じて、もう一度開いてください。',
      tc: '請關閉應用程式後再重新開啟。',
    };
    const STOP: Record<SupportedLocale, string> = { en: '. ', ja: '。', tc: '。' };
    const LONG: Record<SupportedLocale, string> = {
      en: "Couldn't load your recurring transactions and scheduled items. Check your connection and try again.",
      ja: '定期的な取引と予定されている項目を読み込めませんでした。接続を確認して、もう一度お試しください。',
      tc: '無法載入你的定期交易與已排程的項目。請檢查你的網路連線,然後再試一次。',
    };
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    const landingOf = (fixture: ComponentFixture<LoadFailedComponent>): HTMLElement | null =>
      host(fixture).querySelector('.load-failed-landing');
    const reopenOf = (fixture: ComponentFixture<LoadFailedComponent>): HTMLElement | null =>
      host(fixture).querySelector('.load-failed-reopen');

    afterEach(() => {
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    it('is the landing place while the client runs: the button, and the sentence takes no focus', () => {
      configure();
      const fixture = create();

      expect(landingOf(fixture)).toBe(buttonOf(fixture));
      expect(alertOf(fixture).hasAttribute('tabindex')).withContext('the sentence, in the tab order or focusable').toBeFalse();
      expect(reopenOf(fixture)).toBeNull();
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names its button Reload page, under the same icon and described by the same sentence: ${locale}`, () => {
        configure(locale);
        const fixture = create();
        clientGoes(fixture);
        const button = buttonOf(fixture)!;

        expect(wordsOf(button)).toBe(RELOAD[locale]);
        expect(button.querySelector('mat-icon')?.textContent?.trim()).toBe('refresh');
        expect(button.getAttribute('aria-describedby')).toBe(alertOf(fixture).id);
        expect(alertOf(fixture).textContent?.trim()).withContext('the sentence, the page\'s own').toBe(SENTENCE);
        expect(landingOf(fixture)).withContext('the landing place').toBe(button);
      });
    }

    it('reloads the page when the button is clicked, and emits no retry', () => {
      configure();
      const fixture = create();
      const retry = jasmine.createSpy('retry');
      fixture.componentInstance.retry.subscribe(retry);
      clientGoes(fixture);

      buttonOf(fixture)!.click();

      expect(reload).toHaveBeenCalledTimes(1);
      expect(retry).not.toHaveBeenCalled();
    });

    it('says Reload page over a label the page gave for its retry', () => {
      configure();
      const fixture = create();
      fixture.componentRef.setInput('actionLabel', 'Try again');
      fixture.detectChanges();
      expect(wordsOf(buttonOf(fixture)!)).toBe('Try again');

      clientGoes(fixture);

      expect(wordsOf(buttonOf(fixture)!)).toBe('Reload page');
    });

    it('swaps the retry for the reload in place when the client goes while the state is up', () => {
      configure();
      const fixture = create();
      const alert = alertOf(fixture);
      const button = buttonOf(fixture)!;
      const retry = jasmine.createSpy('retry');
      fixture.componentInstance.retry.subscribe(retry);
      button.focus();

      clientGoes(fixture);

      expect(alertOf(fixture)).withContext('the alert is the one that was there').toBe(alert);
      expect(buttonOf(fixture)).withContext('the button is the one that was there').toBe(button);
      expect(document.activeElement).withContext('focus stays on it').toBe(button);
      expect(wordsOf(button)).toBe('Reload page');
      button.click();
      expect(reload).toHaveBeenCalledTimes(1);
      expect(retry).not.toHaveBeenCalled();
    });

    it('leaves a state with no action the sentence alone: no landing place on the web, and the landing place itself on a device', () => {
      for (const device of [false, true]) {
        TestBed.resetTestingModule();
        configure('en', device);
        const fixture = create();
        fixture.componentRef.setInput('showAction', false);
        clientGoes(fixture);

        expect(host(fixture).querySelector('button')).withContext(`a button, device ${device}`).toBeNull();
        expect(alertOf(fixture).textContent?.trim()).withContext(`the sentence, device ${device}`).toBe(SENTENCE);
        expect(landingOf(fixture)).withContext(`the landing place, device ${device}`).toBe(device ? alertOf(fixture) : null);
        expect(alertOf(fixture).getAttribute('tabindex')).withContext(`tabindex, device ${device}`).toBe(device ? '-1' : null);
      }
    });

    it('tells the shell the way out is offered here while its action stands, on the web and on a device, and leaves a sentence given no action to the page that wrote it', () => {
      for (const device of [false, true]) {
        configure('en', device);
        const fixture = create();
        const client = TestBed.inject(ClientGoneService);
        TestBed.tick();
        expect(client.wayOutOffered()).withContext('with its action').toBeTrue();

        fixture.componentRef.setInput('showAction', false);
        fixture.detectChanges();
        TestBed.tick();
        expect(client.wayOutOffered()).withContext('its sentence alone').toBeFalse();

        fixture.componentRef.setInput('showAction', true);
        fixture.detectChanges();
        TestBed.tick();
        expect(client.wayOutOffered()).withContext('its action back').toBeTrue();

        fixture.destroy();
        TestBed.tick();
        expect(client.wayOutOffered()).withContext('gone from the page').toBeFalse();
        for (const each of made.splice(0)) host(each).remove();
        TestBed.resetTestingModule();
      }
    });

    describe('on a device, where the app has no page to reload', () => {
      it('still offers Retry while the client runs', () => {
        configure('en', true);
        const fixture = create();
        const retry = jasmine.createSpy('retry');
        fixture.componentInstance.retry.subscribe(retry);

        expect(wordsOf(buttonOf(fixture)!)).toBe('Retry');
        buttonOf(fixture)!.click();

        expect(retry).toHaveBeenCalledTimes(1);
        expect(reopenOf(fixture)).toBeNull();
      });

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`draws no button and says, inside the alert, to open the app again: ${locale}`, () => {
          configure(locale, true);
          const fixture = create();
          clientGoes(fixture);
          const alert = alertOf(fixture);

          expect(host(fixture).querySelector('button')).toBeNull();
          expect(reopenOf(fixture)?.textContent?.trim()).toBe(REOPEN[locale]);
          expect(alert.contains(reopenOf(fixture))).withContext('the reopen sentence is inside the alert').toBeTrue();
          expect(alert.textContent?.replace(/\s+/g, ' ').trim())
            .withContext('the two sentences, a stop between them')
            .toBe(`${SENTENCE}${STOP[locale]}${REOPEN[locale]}`);
          expect(reopenOf(fixture)!.getBoundingClientRect().top)
            .withContext('the reopen sentence starts a line of its own')
            .toBeGreaterThanOrEqual(alert.getBoundingClientRect().top + 1);
        });
      }

      it('adds no second stop to a sentence that ends with its own', () => {
        configure('en', true);
        const fixture = create(LONG.en);
        clientGoes(fixture);

        expect(alertOf(fixture).textContent?.replace(/\s+/g, ' ').trim()).toBe(`${LONG.en} ${REOPEN.en}`);
      });

      it('says its sentence alone, with no stop added, where the page offered no action', () => {
        configure('en', true);
        const fixture = create();
        fixture.componentRef.setInput('showAction', false);
        clientGoes(fixture);

        expect(alertOf(fixture).textContent?.trim()).toBe(SENTENCE);
      });

      it('makes the sentence the landing place: focusable from code, and out of the tab order', () => {
        configure('en', true);
        const fixture = create();
        clientGoes(fixture);
        const alert = alertOf(fixture);

        expect(landingOf(fixture)).toBe(alert);
        expect(alert.getAttribute('tabindex')).toBe('-1');
        alert.focus();
        expect(document.activeElement).toBe(alert);
      });

      it('takes the button away in place when the client goes while the state is up', () => {
        configure('en', true);
        const fixture = create();
        const alert = alertOf(fixture);
        const retry = jasmine.createSpy('retry');
        fixture.componentInstance.retry.subscribe(retry);

        clientGoes(fixture);

        expect(alertOf(fixture)).withContext('the alert is the one that was there').toBe(alert);
        expect(host(fixture).querySelector('button')).toBeNull();
        expect(reopenOf(fixture)?.textContent?.trim()).toBe(REOPEN.en);
        expect(retry).not.toHaveBeenCalled();
      });
    });

    describe('on a device, under focus', () => {
      /** The state over a client that runs, its button focused. */
      function createFocused(): ComponentFixture<LoadFailedComponent> {
        configure('en', true);
        const fixture = create();
        buttonOf(fixture)!.focus();
        expect(document.activeElement).withContext('focus, on Retry').toBe(buttonOf(fixture));
        return fixture;
      }

      it('hands focus from the button that leaves to the sentence', () => {
        const fixture = createFocused();

        clientGoes(fixture);
        TestBed.tick();

        expect(buttonOf(fixture)).toBeNull();
        expect(document.activeElement).withContext('focus, on the sentence').toBe(alertOf(fixture));
      });

      it('hands it to the sentence as well where the page takes its action away in the same turn', () => {
        const fixture = createFocused();

        fixture.componentRef.setInput('showAction', false);
        clientGoes(fixture);
        TestBed.tick();

        expect(buttonOf(fixture)).toBeNull();
        expect(reopenOf(fixture)).withContext("the component's own reopen words").toBeNull();
        expect(document.activeElement).withContext('focus, on the sentence').toBe(alertOf(fixture));
      });

      it('hands it on within the state whose button held it, and leaves another one on the page alone', () => {
        const fixture = createFocused();
        const other = create('Another read failed');
        buttonOf(fixture)!.focus();

        clientGoes(other, fixture);
        TestBed.tick();

        expect(document.activeElement).toBe(alertOf(fixture));
      });

      it('leaves focus put elsewhere where it is', () => {
        configure('en', true);
        const fixture = create();
        const elsewhere = document.body.appendChild(document.createElement('button'));
        try {
          elsewhere.focus();

          clientGoes(fixture);
          TestBed.tick();

          expect(document.activeElement).toBe(elsewhere);
        } finally {
          elsewhere.remove();
        }
      });

      it('moves no focus where it stood nowhere', () => {
        configure('en', true);
        const fixture = create();
        expect(document.activeElement).withContext('focus before').toBe(document.body);

        clientGoes(fixture);
        TestBed.tick();

        expect(document.activeElement).withContext('focus after').toBe(document.body);
      });
    });

    for (const device of [false, true]) {
      const where = device ? 'on a device' : 'on the web';
      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`lays out inside a 240px host at text size 1.3 with nothing to scroll sideways, ${where}: ${locale}`, () => {
          document.documentElement.style.setProperty('--app-font-scale', '1.3');
          configure(locale, device);
          const frame = document.createElement('div');
          frame.style.width = '240px';
          document.body.appendChild(frame);
          const fixture = create(LONG[locale]);
          host(fixture).style.fontFamily = FACE;
          for (const token of ['--mat-sys-label-large-font', '--mat-sys-body-medium-font']) {
            host(fixture).style.setProperty(token, FACE);
          }
          frame.appendChild(host(fixture));
          clientGoes(fixture);

          try {
            const bounds = frame.getBoundingClientRect();
            const parts = device ? [alertOf(fixture), reopenOf(fixture)!] : [alertOf(fixture), buttonOf(fixture)!];
            expect(host(fixture).scrollWidth).withContext('the host scrolls sideways').toBeLessThanOrEqual(host(fixture).clientWidth);
            expect(frame.scrollWidth).withContext('the frame scrolls sideways').toBeLessThanOrEqual(frame.clientWidth);
            for (const part of parts) {
              const box = part.getBoundingClientRect();
              expect(box.width).withContext(`${part.className} is laid out`).toBeGreaterThan(0);
              expect(box.left).withContext(`${part.className} starts inside`).toBeGreaterThanOrEqual(bounds.left - 0.5);
              expect(box.right).withContext(`${part.className} ends inside`).toBeLessThanOrEqual(bounds.right + 0.5);
              expect(part.scrollWidth).withContext(`${part.className} scrolls sideways`).toBeLessThanOrEqual(part.clientWidth + 1);
            }
            if (!device) {
              expect(buttonOf(fixture)!.getBoundingClientRect().top)
                .withContext('the button sits below the sentence')
                .toBeGreaterThanOrEqual(alertOf(fixture).getBoundingClientRect().bottom);
            }
          } finally {
            document.body.appendChild(host(fixture));
            frame.remove();
          }
        });
      }

      for (const scheme of AUDIT_SCHEMES) {
        it(`passes axe in ${scheme}, ${where}`, async () => {
          configure('en', device);
          const fixture = create();
          standOnThePage(host(fixture));
          clientGoes(fixture);

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            fixture.detectChanges();
            expect(summarizeViolations(await runAxe(host(fixture)))).toEqual([]);
          });
        }, 20000);
      }
    }
  });
});
