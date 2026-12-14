import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PageHeaderComponent } from './page-header.component';
import { TranslationService } from '../../../core/services/translation.service';
import { brokenWords, createTranslationStub, pinToggleFace, textLines } from '../../../core/services/testing';

@Component({
  standalone: true,
  imports: [PageHeaderComponent],
  template: `
    <app-page-header titleKey="reports.title" subtitleKey="reports.subtitle">
      <span header-title-suffix class="count">(42)</span>
      <button header-actions class="action">Export</button>
    </app-page-header>
  `,
})
class HostComponent {}

describe('PageHeaderComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => `t:${key}`);

    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: TranslationService, useValue: translation }],
    }).compileComponents();

    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('renders the translated title as the page h1', () => {
    const h1: HTMLElement = fixture.nativeElement.querySelector('h1.page-title');
    expect(h1.textContent).toContain('t:reports.title');
  });

  it('makes the h1 focusable by the page arrival and keeps it out of the Tab order', () => {
    const h1: HTMLElement = fixture.nativeElement.querySelector('h1.page-title');
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(h1.tabIndex).toBe(-1);

    h1.focus();

    expect(document.activeElement).toBe(h1);
  });

  it('renders the translated subtitle when a key is given', () => {
    const subtitle: HTMLElement = fixture.nativeElement.querySelector('.page-subtitle');
    expect(subtitle.textContent).toContain('t:reports.subtitle');
  });

  it('projects the title suffix inline with the title', () => {
    const h1: HTMLElement = fixture.nativeElement.querySelector('h1.page-title');
    expect(h1.querySelector('.count')?.textContent).toBe('(42)');
  });

  it('projects actions into the actions slot', () => {
    const actions: HTMLElement = fixture.nativeElement.querySelector('.page-header-actions');
    expect(actions.querySelector('button.action')).not.toBeNull();
  });

  it('omits the subtitle element without a subtitle key', async () => {
    @Component({
      standalone: true,
      imports: [PageHeaderComponent],
      template: `<app-page-header titleKey="budget.title" />`,
    })
    class BareHostComponent {}

    const bare = TestBed.createComponent(BareHostComponent);
    bare.detectChanges();
    expect(bare.nativeElement.querySelector('.page-subtitle')).toBeNull();
  });
});

/**
 * The words the row cases render: a title and a subtitle a phone's row holds
 * on one line, a title it wraps, and a title of one word it cannot hold.
 */
const WORDS: Record<string, string> = {
  'row.title': 'Reports',
  'row.subtitle': 'Your spending by month',
  'row.longTitle': 'Import history and every receipt photograph kept on this device',
  'row.wordTitle': 'W'.repeat(40),
};

/** What a row case turns on beside the title. */
interface RowParts {
  titleKey: string;
  subtitle: boolean;
  leading: boolean;
  greeting: boolean;
  field: boolean;
  actions: boolean;
}

/**
 * A page header in a row of a set width, for the row cases. The header's text
 * block takes the row's free width, so a block a page projects under the
 * title can be as wide as the column (#611), while the title, the subtitle
 * and a projected line keep the width of their own words, and the header's
 * height, its parts' places and the width its row breaks at are what they
 * were when the block was only as wide as its words. The greeting is the
 * dashboard's projected line, classes and all; the field stands in for the
 * household page's switcher, a block that asks for the text block's width up
 * to a cap of its own.
 */
@Component({
  standalone: true,
  imports: [PageHeaderComponent],
  template: `
    <div class="row" [style.width.px]="width()">
      <app-page-header [titleKey]="parts().titleKey" [subtitleKey]="parts().subtitle ? 'row.subtitle' : null">
        @if (parts().leading) {
          <button header-leading type="button" class="leading">Back</button>
        }
        @if (parts().greeting) {
          <p header-subtitle class="text-sm mt-1 mb-0 greeting">Welcome back</p>
        }
        @if (parts().field) {
          <div header-subtitle class="field"></div>
        }
        @if (parts().actions) {
          <button header-actions type="button" class="action">Export</button>
        }
      </app-page-header>
    </div>
  `,
  styles: `
    .leading {
      flex-shrink: 0;
      inline-size: 40px;
      block-size: 40px;
    }

    .action {
      inline-size: 96px;
      block-size: 40px;
    }

    .field {
      align-self: stretch;
      max-inline-size: 28rem;
      block-size: 56px;
      margin-block-start: 12px;
    }
  `,
})
class RowHostComponent {
  readonly width = signal(320);
  readonly parts = signal<RowParts>({
    titleKey: 'row.title',
    subtitle: false,
    leading: false,
    greeting: false,
    field: false,
    actions: false,
  });
}

describe('PageHeaderComponent, in its row', () => {
  const ROWS = [320, 688];
  let fixture: ComponentFixture<RowHostComponent>;

  const part = (selector: string): HTMLElement => {
    const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`No ${selector} in the header`);
    return found;
  };
  const box = (selector: string): DOMRect => part(selector).getBoundingClientRect();

  /** The box the words inside `selector` are drawn in, whatever box the element itself has. */
  const words = (selector: string): DOMRect => {
    const range = document.createRange();
    range.selectNodeContents(part(selector));
    return range.getBoundingClientRect();
  };

  const gaps = (selector: string): { column: number; row: number } => {
    const style = getComputedStyle(part(selector));
    return { column: parseFloat(style.columnGap), row: parseFloat(style.rowGap) };
  };

  /** Lays the header out in a row `width` px wide with `parts` turned on. */
  function lay(width: number, parts: Partial<RowParts> = {}): DOMRect {
    const host = fixture.componentInstance;
    host.width.set(width);
    host.parts.update(current => ({ ...current, ...parts }));
    fixture.detectChanges();
    const row = box('.page-header');
    expect(row.width).withContext('the row').toBeCloseTo(width, 0);
    return row;
  }

  /** Where `selector` starts under the header's top edge, and how tall it is, in px. */
  function placed(selector: string): [number, number] {
    const top = box('.page-header').top;
    const rect = box(selector);
    return [Math.round((rect.top - top) * 100) / 100, Math.round(rect.height * 100) / 100];
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RowHostComponent],
      providers: [
        { provide: TranslationService, useValue: createTranslationStub({ t: (key: string) => WORDS[key] ?? key }) },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RowHostComponent);
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    pinToggleFace(host);
    document.body.appendChild(host);
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  for (const width of ROWS) {
    it(`gives its text the whole of a ${width}px row, the title and the subtitle each as wide as their own words`, () => {
      const row = lay(width, { subtitle: true });

      expect(box('.page-header-main').width).withContext('the title row').toBeCloseTo(row.width, 0);
      expect(box('.page-header-text').width).withContext('the text block').toBeCloseTo(row.width, 0);
      for (const selector of ['h1.page-title', '.page-subtitle']) {
        expect(box(selector).left).withContext(`${selector} starts at the row's start`).toBeCloseTo(row.left, 0);
        expect(box(selector).width)
          .withContext(`${selector}, against the ${words(selector).width}px its words take`)
          .toBeCloseTo(words(selector).width, 0);
        expect(box(selector).width).withContext(`${selector}, against the row`).toBeLessThan(row.width);
      }
    });

    it(`gives its text a ${width}px row less the actions and the gap between them, and keeps the actions at the row's end`, () => {
      const row = lay(width, { subtitle: true, actions: true });
      const actions = box('.page-header-actions');
      const text = box('.page-header-text');
      const gap = gaps('.page-header').column;

      expect(gap).withContext('the gap between the text and the actions').toBe(16);
      expect(actions.width).withContext('the actions are as wide as what they hold').toBeCloseTo(96, 0);
      expect(actions.right).withContext("the actions end at the row's end").toBeCloseTo(row.right, 0);
      expect(actions.top).withContext('the actions stand beside the text, not under it').toBeLessThan(text.bottom);
      expect(text.left).withContext("the text starts at the row's start").toBeCloseTo(row.left, 0);
      expect(text.width).withContext('the text block').toBeCloseTo(row.width - actions.width - gap, 0);
      expect(box('h1.page-title').width)
        .withContext('the title, against its own words')
        .toBeCloseTo(words('h1.page-title').width, 0);
    });

    it(`gives its text what a leading control and the actions leave of a ${width}px row`, () => {
      const row = lay(width, { leading: true, actions: true });
      const leading = box('.leading');
      const actions = box('.page-header-actions');
      const text = box('.page-header-text');

      expect(leading.left).withContext("the leading control stands at the row's start").toBeCloseTo(row.left, 0);
      expect(leading.width).withContext('the leading control keeps its width').toBeCloseTo(40, 0);
      expect(text.left).withContext('the text starts after the leading control').toBeCloseTo(leading.right + gaps('.page-header-main').column, 0);
      expect(text.right).withContext('the text ends a gap before the actions').toBeCloseTo(actions.left - gaps('.page-header').column, 0);
      expect(actions.right).withContext("the actions end at the row's end").toBeCloseTo(row.right, 0);
    });

    it(`keeps a line a page projects under the title as wide as its own words in a ${width}px row`, () => {
      const row = lay(width, { greeting: true });

      expect(box('.greeting').left).withContext("the line starts at the row's start").toBeCloseTo(row.left, 0);
      expect(box('.greeting').width)
        .withContext(`the line, against the ${words('.greeting').width}px its words take`)
        .toBeCloseTo(words('.greeting').width, 0);
      expect(box('h1.page-title').width)
        .withContext('the title above it, against its own words')
        .toBeCloseTo(words('h1.page-title').width, 0);
    });

    it(`lets a projected block that asks for the text's width have it in a ${width}px row, up to the block's own 28rem`, () => {
      const row = lay(width, { subtitle: true, field: true });
      const cap = 28 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      const field = box('.field');

      expect(field.left).withContext("the block starts at the row's start").toBeCloseTo(row.left, 0);
      expect(field.width).withContext('the block, against the row or its cap').toBeCloseTo(Math.min(row.width, cap), 0);
    });

    it(`is as tall in a ${width}px row as it was, its title, its subtitle and what a page projects under them where they were`, () => {
      lay(width);
      expect(placed('.page-header')).withContext('a title alone: the header').toEqual([0, 36]);
      expect(placed('h1.page-title')).withContext('a title alone: the title').toEqual([0, 36]);

      lay(width, { subtitle: true });
      expect(placed('.page-header')).withContext('with a subtitle: the header').toEqual([0, 61]);
      expect(placed('h1.page-title')).withContext('with a subtitle: the title').toEqual([0, 36]);
      expect(placed('.page-subtitle')).withContext('with a subtitle: the subtitle, 4px under the title').toEqual([40, 21]);

      lay(width, { actions: true });
      expect(placed('.page-header')).withContext('with actions: the header').toEqual([0, 61]);
      expect(placed('.page-header-actions')).withContext('with actions: the actions, midway down the header').toEqual([10.5, 40]);

      lay(width, { actions: false, field: true });
      expect(placed('.page-header')).withContext('with a projected block: the header').toEqual([0, 129]);
      expect(placed('.field')).withContext('with a projected block: the block, 12px under the subtitle').toEqual([73, 56]);

      lay(width, { subtitle: false, field: false, greeting: true });
      expect(placed('.page-header')).withContext('with a projected line and no subtitle: the header').toEqual([0, 60]);
      expect(placed('.greeting')).withContext('with a projected line and no subtitle: the line, 4px under the title').toEqual([40, 20]);
    });
  }

  it('wraps a title too long for a 320px row inside the row, splits no word of it and scrolls nothing sideways, beside a leading control too', () => {
    for (const leading of [false, true]) {
      const row = lay(320, { titleKey: 'row.longTitle', leading });
      const where = leading ? 'beside a leading control' : 'alone';
      const title = part('h1.page-title');

      expect(textLines(title)).withContext(`${where}: the lines the title takes`).toBeGreaterThan(1);
      expect(brokenWords(title)).withContext(`${where}: words of the title split across lines`).toEqual([]);
      expect(title.getBoundingClientRect().right).withContext(`${where}: the title's box ends inside the row`).toBeLessThanOrEqual(row.right + 0.5);
      expect(words('h1.page-title').left).withContext(`${where}: the title's words start inside the row`).toBeGreaterThanOrEqual(row.left - 0.5);
      expect(words('h1.page-title').right).withContext(`${where}: the title's words end inside the row`).toBeLessThanOrEqual(row.right + 0.5);
      for (const selector of ['.row', '.page-header', '.page-header-main', '.page-header-text']) {
        expect(part(selector).scrollWidth)
          .withContext(`${where}: ${selector} scrolls nothing sideways`)
          .toBeLessThanOrEqual(part(selector).clientWidth);
      }
      if (leading) {
        expect(box('.leading').width).withContext('the leading control keeps its width').toBeCloseTo(40, 0);
        expect(title.getBoundingClientRect().left).withContext('the title starts after the leading control').toBeGreaterThanOrEqual(box('.leading').right);
      }
    }
  });

  it('stays as wide as a 320px row, and so does a block projected into it, under a title of one word the row cannot hold', () => {
    const row = lay(320, { titleKey: 'row.wordTitle', field: true });

    expect(words('h1.page-title').width).withContext('the word, against the row').toBeGreaterThan(row.width);
    expect(box('.page-header-main').width).withContext('the title row').toBeCloseTo(row.width, 0);
    expect(box('.page-header-text').width).withContext('the text block').toBeCloseTo(row.width, 0);
    expect(box('.field').width).withContext('the projected block').toBeCloseTo(row.width, 0);
  });

  it("breaks its row where it did: actions that fit beside the words by a pixel stay on the row, and in a row a pixel too short for both they go under the words, at the row's start", () => {
    lay(688, { subtitle: true, actions: true });
    const gap = gaps('.page-header');
    const needed =
      Math.max(words('h1.page-title').width, words('.page-subtitle').width) + gap.column + box('.page-header-actions').width;

    let row = lay(Math.ceil(needed) + 1);
    expect(box('.page-header-actions').top).withContext('a pixel to spare: the actions stand beside the text').toBeLessThan(box('.page-header-text').bottom);
    expect(box('.page-header-actions').right).withContext("a pixel to spare: the actions end at the row's end").toBeCloseTo(row.right, 0);
    expect(placed('.page-header')).withContext('a pixel to spare: the header is one line of parts tall').toEqual([0, 61]);

    row = lay(Math.floor(needed) - 1);
    expect(box('.page-header-actions').top)
      .withContext('a pixel short: the actions start a row gap under the text')
      .toBeCloseTo(box('.page-header-main').bottom + gap.row, 0);
    expect(box('.page-header-actions').left).withContext("a pixel short: the actions start at the row's start").toBeCloseTo(row.left, 0);
    expect(placed('.page-header')).withContext('a pixel short: the header holds the text, the gap and the actions').toEqual([0, 61 + 12 + 40]);
  });
});
