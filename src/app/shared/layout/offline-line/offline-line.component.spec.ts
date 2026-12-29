import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, Routes, provideRouter } from '@angular/router';
import { OfflineLineComponent } from './offline-line.component';
import { PwaService } from '../../../core/services/pwa.service';
import { type SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import {
  PALETTES,
  catalogTranslationStub,
  channels,
  expectEdgeFirmInHighContrast,
  inPalette,
  paintedBackground,
  ratio,
  provideNoMotion,
} from '../../../core/services/testing';

describe('OfflineLineComponent', () => {
  const WORDS: Record<SupportedLocale, string> = {
    en: "You're offline. What's shown may be out of date, and changes are saved when the connection returns.",
    ja: 'オフラインです。表示内容が最新でない可能性があります。変更は接続が戻ると保存されます。',
    tc: '你目前離線。顯示的內容可能不是最新的，變更會在連線恢復後儲存。',
  };
  const NO_SAVE: Record<SupportedLocale, string> = {
    en: "You're offline. What's shown may be out of date.",
    ja: 'オフラインです。表示内容が最新でない可能性があります。',
    tc: '你目前離線。顯示的內容可能不是最新的。',
  };
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";

  @Component({ selector: 'app-offline-line-page', imports: [RouterOutlet], template: '<router-outlet />' })
  class PageComponent {}

  /** A page that saves nothing offline with a child that says nothing of its own, as `/household/:hid` is, and one that saves. */
  const ROUTES: Routes = [
    { path: 'household', component: PageComponent, data: { offlineWrites: false }, children: [{ path: ':hid', children: [] }] },
    { path: 'budgets', component: PageComponent },
  ];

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
        provideRouter(ROUTES),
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
    if (fixture) host().remove();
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

  describe('on a page that saves nothing while offline (#641)', () => {
    const words = (): string | undefined => line().querySelector('span')?.textContent?.trim();

    async function visit(url: string): Promise<void> {
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.detectChanges();
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`promises no save on a route marked offlineWrites false, and on its child: ${locale}`, async () => {
        create(locale);
        await visit('/household');
        go(false);

        expect(words()).withContext('on the route').toBe(NO_SAVE[locale]);
        expect(words()).withContext('a save promised').not.toBe(WORDS[locale]);

        await visit('/household/h1');

        expect(words()).withContext('on its child').toBe(NO_SAVE[locale]);
      });

      it(`says the full sentence on any other route: ${locale}`, async () => {
        create(locale);
        await visit('/budgets');
        go(false);

        expect(words()).toBe(WORDS[locale]);
      });
    }

    it('changes its words, in the same region, with a navigation made while offline', async () => {
      create();
      await visit('/budgets');
      go(false);
      const region = line();
      expect(words()).withContext('on a page that saves').toBe(WORDS.en);

      await visit('/household/h1');

      expect(line()).withContext('the region is the one that was there').toBe(region);
      expect(words()).withContext('on the page that does not').toBe(NO_SAVE.en);

      await visit('/budgets');

      expect(words()).withContext('back on a page that saves').toBe(WORDS.en);
    });

    it("marks the app's own household route, and no other, as one that saves nothing offline", async () => {
      const { routes } = await import('../../../app.routes');
      const marked = (list: Routes, at = ''): string[] =>
        list.flatMap(route => [
          ...(route.data?.['offlineWrites'] === false ? [`${at}/${route.path}`] : []),
          ...marked(route.children ?? [], route.path ? `${at}/${route.path}` : at),
        ]);

      expect(marked(routes)).toEqual(['/household']);
    });
  });

  it("draws an edge round its box in the colour of its words, which holds 3:1 against the box's fill and the page under it in both high-contrast palettes", () => {
    create();
    go(false);
    const edged = line();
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
