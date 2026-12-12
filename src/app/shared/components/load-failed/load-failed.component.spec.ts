import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LoadFailedComponent } from './load-failed.component';
import { type SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { catalogTranslationStub, provideNoMotion } from '../../../core/services/testing';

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

  function configure(locale: SupportedLocale = 'en'): void {
    TestBed.configureTestingModule({
      imports: [LoadFailedComponent],
      providers: [provideNoMotion(), { provide: TranslationService, useValue: catalogTranslationStub(locale) }],
    });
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
});
