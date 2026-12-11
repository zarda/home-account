import { Component, Type, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatTabsModule } from '@angular/material/tabs';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { provideAppDialogs } from './core/config/dialog.config';
import { QuickAddService } from './core/services/quick-add.service';
import { SupportedLocale, TranslationService } from './core/services/translation.service';
import { atExtraLarge, catalogTranslationStub, catalogTranslator, provideNoMotion } from './core/services/testing';
import { DialogHeaderComponent } from './shared/components/dialog-header/dialog-header.component';
import { PageHeaderComponent } from './shared/components/page-header/page-header.component';
import { BottomNavComponent } from './shared/layout/bottom-nav/bottom-nav.component';

/** Karma serves no fonts, so the cases pin the runner's face (docs/testing.md); the kana fall back to the system's Japanese face. */
const RUNNER_FACE = "Verdana, 'DejaVu Sans', sans-serif";

/** How far each step narrows the surface, in px. */
const STEP_PX = 4;

/** The narrowest text box a case reads, in characters of its own font size. */
const FLOOR_CHARACTERS = 4;

/** `<html lang>` as `setLocale` writes it for each catalog. */
const LANG: Record<SupportedLocale, string> = { en: 'en', ja: 'ja', tc: 'zh-Hant' };

/** One rendered line: its characters, in order, and each character's box. */
interface RenderedLine {
  text: string;
  boxes: DOMRect[];
}

/**
 * The lines `element`'s own text is laid out on, read character by
 * character, so a line's text is what a reader sees on it. Text inside a
 * `mat-icon` is a ligature and is left out, as `textLines` leaves it out.
 */
function renderedLines(element: Element): RenderedLine[] {
  const lines: { top: number; line: RenderedLine }[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('mat-icon')) continue;
    const text = node.textContent ?? '';
    for (let i = 0; i < text.length; i++) {
      if (!text[i].trim()) continue;
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const box = Array.from(range.getClientRects()).find(rect => rect.width > 0);
      if (!box) continue;
      let found = lines.find(({ top }) => Math.abs(top - box.top) < box.height / 2);
      if (!found) {
        found = { top: box.top, line: { text: '', boxes: [] } };
        lines.push(found);
      }
      found.line.text += text[i];
      found.line.boxes.push(box);
    }
  }
  return lines.sort((a, b) => a.top - b.top).map(({ line }) => line);
}

/** A box the text must stay inside, by the name a failure gives it. */
type Bound = [name: string, left: number, right: number];

/** What one surface lays out at one width. */
interface Surface {
  /** The element whose text is read. */
  text: HTMLElement;
  /** The boxes every character must stay inside. */
  bounds: Bound[];
}

/**
 * Narrows a surface `STEP_PX` at a time from `widest`, where its text takes
 * one line, until its text box is under `FLOOR_CHARACTERS` characters of its
 * own font size, and at every step holds what #580 asks: no line of one
 * character, and no character outside its box. `at` lays the surface out at
 * a width and returns it. Nothing is asserted at a pixel width: the steps
 * follow the face the runner lays the words in.
 */
function holdEveryStep(name: string, widest: number, at: (width: number) => Surface): void {
  const first = at(widest);
  expect(renderedLines(first.text).length).withContext(`${name} at ${widest}px, the widest step: one line`).toBe(1);
  const size = parseFloat(getComputedStyle(first.text).fontSize);
  let wrapped = false;
  for (let width = widest; width > 0; width -= STEP_PX) {
    const { text, bounds } = at(width);
    const lines = renderedLines(text);
    const shape = lines.map(line => line.text).join(' / ');
    const where = `${name} at ${width}px (${shape})`;
    if (lines.length > 1) {
      wrapped = true;
      expect(lines.filter(line => line.text.length === 1).map(line => line.text))
        .withContext(`${where}: lines of one character`)
        .toEqual([]);
    }
    for (const [boundName, left, right] of bounds) {
      const outside = lines.flatMap(line => line.boxes).filter(box => box.left < left - 0.5 || box.right > right + 0.5);
      expect(outside.length).withContext(`${where}: characters outside ${boundName}`).toBe(0);
    }
    if (text.getBoundingClientRect().width < FLOOR_CHARACTERS * size) break;
  }
  expect(wrapped).withContext(`${name} took more than one line before its floor`).toBeTrue();
}

/** The bounds of `element`'s box, named. */
function boxOf(name: string, element: Element): Bound {
  const rect = element.getBoundingClientRect();
  return [name, rect.left, rect.right];
}

@Component({ standalone: true, template: '' })
class StubPage {}

@Component({
  standalone: true,
  imports: [PageHeaderComponent],
  template: `<div class="probe-width"><app-page-header titleKey="import.history" /></div>`,
})
class PageHeaderHost {}

@Component({
  selector: 'app-phrase-break-dialog',
  imports: [DialogHeaderComponent, MatDialogModule],
  template: `<app-dialog-header [titleKey]="data.titleKey" /><mat-dialog-content></mat-dialog-content>`,
})
class HeaderedDialog {
  readonly data = inject<{ titleKey: string }>(MAT_DIALOG_DATA);
}

@Component({
  standalone: true,
  imports: [BottomNavComponent],
  template: `<div style="width: 375px"><app-bottom-nav /></div>`,
})
class BottomNavHost {}

/**
 * Two labels held on one line by a `white-space: nowrap` the rule's selector
 * does not set: a raised button whose own rule says `nowrap`, as About's
 * welcome, feedback and donate buttons do, and a Material tab, whose
 * `.mdc-tab` says it in Material's own stylesheet.
 */
@Component({
  standalone: true,
  imports: [MatButtonModule, MatTabsModule],
  styles: '.kept-on-one-line { white-space: nowrap; }',
  template: `
    <div class="probe-width">
      <button mat-raised-button class="kept-on-one-line">{{ label }}</button>
      <mat-tab-group><mat-tab [label]="label"></mat-tab></mat-tab-group>
    </div>
  `,
})
class NowrapLabelsHost {
  readonly label = inject(TranslationService).t('about.feedback.openButton');
}

/** The three surfaces #580 names, each built as the app builds it, in `locale` at text size 1.3. */
function onTheThreeSurfaces(locale: SupportedLocale): {
  pageHeader: () => { fixture: ComponentFixture<PageHeaderHost>; title: HTMLElement; span: HTMLElement };
  dialog: () => Promise<{ ref: MatDialogRef<HeaderedDialog>; container: HTMLElement }>;
  addMenu: () => Promise<{ panel: HTMLElement; item: HTMLElement; label: HTMLElement }>;
  nowrapLabels: () => { button: HTMLElement; buttonLabel: HTMLElement; tab: HTMLElement; tabLabel: HTMLElement };
  lineHolderStyles: () => Promise<Record<string, [string, string, string]>>;
} {
  const attached: HTMLElement[] = [];
  let opened: MatDialogRef<HeaderedDialog> | undefined;

  beforeEach(async () => {
    document.documentElement.lang = LANG[locale];
    await TestBed.configureTestingModule({
      imports: [PageHeaderHost, HeaderedDialog, BottomNavHost, NowrapLabelsHost],
      providers: [
        provideAppDialogs(),
        provideNoMotion(),
        provideRouter([{ path: '**', component: StubPage }]),
        {
          provide: QuickAddService,
          useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction', 'openScanReceipt', 'openImportPhotos']),
        },
        { provide: TranslationService, useValue: catalogTranslationStub(locale) },
      ],
    }).compileComponents();
  });

  afterEach(async () => {
    for (const host of attached.splice(0)) host.remove();
    const ref = opened;
    opened = undefined;
    if (!ref) return;
    const closed = firstValueFrom(ref.afterClosed());
    ref.close();
    TestBed.tick();
    await closed;
  });

  function attach<T>(type: Type<T>): ComponentFixture<T> {
    const fixture = TestBed.createComponent(type);
    const host = fixture.nativeElement as HTMLElement;
    host.style.fontFamily = RUNNER_FACE;
    document.body.appendChild(host);
    attached.push(host);
    atExtraLarge(fixture);
    fixture.detectChanges();
    return fixture;
  }

  /**
   * `text-wrap-mode`, `text-wrap-style` and `word-break` as each of the three
   * computes them on the element that holds its lines, read as each is built:
   * TestBed takes the last fixture's root off the page when it creates the next.
   */
  async function lineHolderStyles(): Promise<Record<string, [string, string, string]>> {
    const read = (element: Element): [string, string, string] => {
      const style = getComputedStyle(element);
      return [style.textWrapMode, style.textWrapStyle, style.wordBreak];
    };
    const page = read(surfaces.pageHeader().span);
    const dialog = read((await surfaces.dialog()).container.querySelector('.dialog-header-text')!);
    const menu = read((await surfaces.addMenu()).label);
    return { 'the page title': page, 'the dialog title': dialog, 'the menu entry': menu };
  }

  const surfaces = {
    pageHeader: () => {
      const fixture = attach(PageHeaderHost);
      const title = fixture.nativeElement.querySelector('h1.page-title') as HTMLElement;
      return { fixture, title, span: title.querySelector('span') as HTMLElement };
    },
    dialog: async () => {
      atExtraLarge(TestBed.createComponent(StubPage));
      const ref = TestBed.inject(MatDialog).open(HeaderedDialog, {
        data: { titleKey: 'about.feedback.dialogTitle' },
        width: '480px',
      });
      opened = ref;
      TestBed.tick();
      await firstValueFrom(ref.afterOpened());
      TestBed.tick();
      const container = document.getElementById(ref.id);
      if (!container) throw new Error('The dialog did not open');
      container.style.fontFamily = RUNNER_FACE;
      container.style.setProperty('--mat-sys-headline-small-font', RUNNER_FACE);
      return { ref, container };
    },
    addMenu: async () => {
      const fixture = attach(BottomNavHost);
      const trigger = fixture.nativeElement.querySelector('.action-button') as HTMLElement;
      trigger.click();
      fixture.detectChanges();
      TestBed.tick();
      await new Promise(resolve => setTimeout(resolve));
      const panel = document.querySelector<HTMLElement>('.mat-mdc-menu-panel');
      if (!panel) throw new Error('The Add menu did not open');
      panel.style.fontFamily = RUNNER_FACE;
      const scan = catalogTranslator(locale, { strict: true })('ai.scanReceipt');
      const item = Array.from(panel.querySelectorAll<HTMLElement>('.mat-mdc-menu-item')).find(
        entry => entry.textContent?.includes(scan)
      );
      if (!item) throw new Error('The Add menu has no Scan receipt entry');
      item.style.fontFamily = RUNNER_FACE;
      return { panel, item, label: item.querySelector('.mat-mdc-menu-item-text') as HTMLElement };
    },
    nowrapLabels: () => {
      const root = attach(NowrapLabelsHost).nativeElement as HTMLElement;
      const button = root.querySelector('button.kept-on-one-line') as HTMLElement;
      const tab = root.querySelector('.mdc-tab') as HTMLElement;
      return {
        button,
        buttonLabel: button.querySelector('.mdc-button__label') as HTMLElement,
        tab,
        tabLabel: tab.querySelector('.mdc-tab__text-label') as HTMLElement,
      };
    },
  };
  return { ...surfaces, lineHolderStyles };
}

describe('phrase breaks: a Japanese heading or label at text size 1.3 (#580)', () => {
  const surfaces = onTheThreeSurfaces('ja');

  it('leaves no character alone on a line of the page title インポート履歴, and keeps it inside its h1 and its page, narrowed step by step', () => {
    const { title, span } = surfaces.pageHeader();
    const page = title.closest('.probe-width') as HTMLElement;
    holdEveryStep('the page title', 400, width => {
      page.style.width = `${width}px`;
      return { text: span, bounds: [boxOf('the h1', title), boxOf('the page', page)] };
    });
  });

  it('leaves no character alone on a line of the dialog title フィードバックを送る, and keeps it inside the dialog and clear of the close button, narrowed step by step', async () => {
    const { ref, container } = await surfaces.dialog();
    const pane = container.closest<HTMLElement>('.cdk-overlay-pane')!;
    pane.style.setProperty('--mat-dialog-container-min-width', '0px');
    const title = container.querySelector<HTMLElement>('.dialog-header-title')!;
    const text = container.querySelector<HTMLElement>('.dialog-header-text')!;
    const close = container.querySelector<HTMLElement>('.dialog-header-close')!;
    holdEveryStep('the dialog title', 480, width => {
      ref.updateSize(`${width}px`);
      const dialog = container.getBoundingClientRect();
      const closeLeft = close.getBoundingClientRect().left;
      expect(title.getBoundingClientRect().right)
        .withContext(`the title's right edge against the close button at ${width}px`)
        .toBeLessThanOrEqual(closeLeft + 0.5);
      expect(close.getBoundingClientRect().right)
        .withContext(`the close button inside the dialog at ${width}px`)
        .toBeLessThanOrEqual(dialog.right + 0.5);
      return {
        text,
        bounds: [boxOf('the title', title), ['the room before the close button', dialog.left, closeLeft], boxOf('the dialog', container)],
      };
    });
  });

  it('leaves no character alone on a line of the Add menu entry レシートをスキャン, and keeps it inside its entry and the menu, narrowed step by step', async () => {
    const { panel, item, label } = await surfaces.addMenu();
    holdEveryStep('the Scan receipt entry', 320, width => {
      panel.style.width = panel.style.minWidth = panel.style.maxWidth = `${width}px`;
      return { text: label, bounds: [boxOf('the entry', item), boxOf('the menu', panel)] };
    });
  });

  it("leaves a label's own white-space: nowrap standing, so a raised button's label and a tab label keep one line as they narrow", () => {
    const { button, buttonLabel, tab, tabLabel } = surfaces.nowrapLabels();
    const labels: [string, HTMLElement, HTMLElement][] = [
      ['the nowrap button', button, buttonLabel],
      ['the tab', tab, tabLabel],
    ];
    for (const [name, box, label] of labels) {
      const style = getComputedStyle(label);
      expect([style.textWrapMode, style.textWrapStyle])
        .withContext(`${name}'s label: text-wrap-mode and text-wrap-style`)
        .toEqual(['nowrap', 'balance']);
      expect(style.whiteSpace).withContext(`${name}'s label: white-space`).toBe('nowrap');
      const size = parseFloat(style.fontSize);
      const widest = Math.ceil(box.getBoundingClientRect().width);
      box.style.flex = '0 0 auto';
      box.style.minWidth = '0';
      for (let width = widest; width >= FLOOR_CHARACTERS * size; width -= STEP_PX) {
        box.style.width = `${width}px`;
        const shape = renderedLines(label).map(line => line.text);
        expect(shape.length).withContext(`${name} at ${width}px (${shape.join(' / ')}): one line`).toBe(1);
      }
    }
  });

  it('evens the lines of each of the three, and leaves the wrap mode and word-break as they were', async () => {
    for (const [name, style] of Object.entries(await surfaces.lineHolderStyles())) {
      expect(style).withContext(`${name}: text-wrap-mode, text-wrap-style and word-break`).toEqual(['wrap', 'balance', 'normal']);
    }
  });
});

for (const locale of ['en', 'tc'] as const) {
  describe(`phrase breaks: the rule stays out of ${LANG[locale]}`, () => {
    const surfaces = onTheThreeSurfaces(locale);

    it('leaves the default text-wrap-mode, text-wrap-style and word-break on the page title, the dialog title and the Add menu entry', async () => {
      expect(document.documentElement.lang).withContext('<html lang>').toBe(LANG[locale]);
      for (const [name, style] of Object.entries(await surfaces.lineHolderStyles())) {
        expect(style).withContext(`${name}: text-wrap-mode, text-wrap-style and word-break`).toEqual(['wrap', 'auto', 'normal']);
      }
    });
  });
}
