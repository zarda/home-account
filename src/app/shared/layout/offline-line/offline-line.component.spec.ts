import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OfflineLineComponent } from './offline-line.component';
import { PwaService } from '../../../core/services/pwa.service';
import { type SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { catalogTranslationStub, provideNoMotion } from '../../../core/services/testing';

describe('OfflineLineComponent', () => {
  const WORDS: Record<SupportedLocale, string> = {
    en: "You're offline. What's shown may be out of date, and changes are saved when the connection returns.",
    ja: 'オフラインです。表示内容が最新でない可能性があります。変更は接続が戻ると保存されます。',
    tc: '你目前離線。顯示的內容可能不是最新的，變更會在連線恢復後儲存。',
  };
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";

  let fixture: ComponentFixture<OfflineLineComponent>;
  let isOnline: ReturnType<typeof signal<boolean>>;
  let frame: HTMLElement | undefined;

  const host = (): HTMLElement => fixture.nativeElement;
  const line = (): HTMLElement => host().querySelector('p.offline-line[role="status"]') as HTMLElement;

  /** The line in `locale`'s words, attached to the page so it is laid out, inside a frame `width` wide when one is given. */
  function create(locale: SupportedLocale = 'en', width?: number): void {
    isOnline = signal(true);
    TestBed.configureTestingModule({
      imports: [OfflineLineComponent],
      providers: [
        provideNoMotion(),
        { provide: PwaService, useValue: { isOnline } },
        { provide: TranslationService, useValue: catalogTranslationStub(locale) },
      ],
    });
    fixture = TestBed.createComponent(OfflineLineComponent);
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

  function go(online: boolean): void {
    isOnline.set(online);
    fixture.detectChanges();
  }

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-scale');
    host().remove();
    frame?.remove();
    frame = undefined;
  });

  it('keeps an empty status region in the page while online, taking no room', () => {
    create();

    expect(line()).withContext('the status paragraph').not.toBeNull();
    expect(line().textContent).toBe('');
    expect(line().childElementCount).toBe(0);
    expect(line().getBoundingClientRect().height).withContext("the paragraph's height").toBe(0);
    expect(host().getBoundingClientRect().height).withContext("the host's height").toBe(0);
    expect(host().classList).not.toContain('offline-line-shown');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`fills that same region with the catalog's words once offline, and empties it when the connection returns: ${locale}`, () => {
      create(locale);
      const region = line();

      go(false);

      expect(line()).withContext('the region is the one that was there').toBe(region);
      expect(region.textContent?.replace('cloud_off', '').trim()).toBe(WORDS[locale]);
      expect(region.getBoundingClientRect().height).toBeGreaterThan(0);
      expect(host().classList).toContain('offline-line-shown');

      go(true);

      expect(line()).toBe(region);
      expect(region.textContent).toBe('');
      expect(region.getBoundingClientRect().height).toBe(0);
      expect(host().getBoundingClientRect().height).toBe(0);
      expect(host().classList).not.toContain('offline-line-shown');
    });
  }

  it('marks the line with the cloud_off icon, hidden from a screen reader', () => {
    create();
    go(false);
    const icon = line().querySelector('mat-icon') as HTMLElement;

    expect(icon.textContent?.trim()).toBe('cloud_off');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`wraps inside a 280px host at text size 1.3 with nothing to scroll sideways: ${locale}`, () => {
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      create(locale, 280);
      go(false);

      const bounds = frame!.getBoundingClientRect();
      const words = line().querySelector('span') as HTMLElement;
      expect(frame!.scrollWidth).withContext('the frame scrolls sideways').toBeLessThanOrEqual(frame!.clientWidth);
      expect(host().scrollWidth).withContext('the host scrolls sideways').toBeLessThanOrEqual(host().clientWidth);
      expect(line().scrollWidth).withContext('the paragraph scrolls sideways').toBeLessThanOrEqual(line().clientWidth);
      for (const part of [line(), words, line().querySelector('mat-icon') as HTMLElement]) {
        const box = part.getBoundingClientRect();
        expect(box.left).withContext(`${part.tagName} starts inside`).toBeGreaterThanOrEqual(bounds.left - 0.5);
        expect(box.right).withContext(`${part.tagName} ends inside`).toBeLessThanOrEqual(bounds.right + 0.5);
      }
      const lineHeight = parseFloat(getComputedStyle(words).lineHeight);
      expect(words.getBoundingClientRect().height)
        .withContext('the words run over more than one line')
        .toBeGreaterThan(lineHeight * 1.5);
    });
  }
});
