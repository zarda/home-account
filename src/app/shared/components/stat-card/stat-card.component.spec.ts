import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatCardModule } from '@angular/material/card';
import { StatCardComponent } from './stat-card.component';
import { TranslationService } from '../../../core/services/translation.service';
import { FitTextDirective } from '../../directives/fit-text.directive';
import { FitTextRegistry } from '../../directives/fit-text.registry';
import {
  PALETTES,
  atExtraLarge,
  catalogTranslationStub,
  expectGlyphSquare,
  expectIconHeld,
  expectPainted,
  inPalette,
  overflowOf,
  tokenValue,
} from '../../../core/services/testing';
import { withAppCascade } from '../../../core/services/testing/app-cascade';

@Component({
  standalone: true,
  imports: [StatCardComponent],
  template: `
    <app-stat-card
      [label]="'Total Income'"
      [labelSuffix]="'USD'"
      [value]="value()"
      [icon]="'trending_up'"
      [tone]="'income'"
      [delta]="delta()"
      [deltaCaption]="'vs previous period'"
      [invertDelta]="invert()"
      [detail]="detail()"
      [detailTone]="'positive'"
    />
  `,
})
class HostComponent {
  value = signal('$1,234.00');
  delta = signal<number | null>(null);
  invert = signal(false);
  detail = signal('');
}

describe('StatCardComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const el = <T extends HTMLElement>(selector: string): T | null =>
    fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders label, suffix, value, and a toned icon tile', () => {
    expect(el('.stat-label')!.textContent).toContain('Total Income');
    expect(el('.stat-label-suffix')!.textContent).toContain('USD');
    expect(el('.stat-value')!.textContent).toContain('$1,234.00');
    expect(el('.stat-icon')!.classList).toContain('tone-income');
    expect(el('.stat-value')!.classList).toContain('tone-income');
  });

  it('hides delta chip and detail line by default', () => {
    expect(el('.delta-chip')).toBeNull();
    expect(el('.stat-detail')).toBeNull();
  });

  it('shows a positive tinted chip for a rise on a normal metric', () => {
    host.delta.set(12.34);
    fixture.detectChanges();

    const chip = el('.delta-chip')!;
    expect(chip.classList).toContain('positive');
    expect(chip.textContent).toContain('12.3%');
    expect(chip.textContent).toContain('arrow_upward');
    expect(el('.delta-caption')!.textContent).toContain('vs previous period');
  });

  it('inverts chip colors for metrics where a rise is bad', () => {
    host.delta.set(5);
    host.invert.set(true);
    fixture.detectChanges();
    expect(el('.delta-chip')!.classList).toContain('negative');

    host.delta.set(-5);
    fixture.detectChanges();
    expect(el('.delta-chip')!.classList).toContain('positive');
  });

  it('pins a word joiner after a leading minus so the sign cannot wrap alone', () => {
    host.value.set('-$1,234.00');
    fixture.detectChanges();
    expect(el('.stat-value')!.textContent).toContain('-\u2060$1,234.00');

    host.value.set('$1,234.00');
    fixture.detectChanges();
    expect(el('.stat-value')!.textContent).not.toContain('\u2060');
  });

  it('renders the toned detail line when provided', () => {
    host.detail.set('+$120.00');
    fixture.detectChanges();

    const detail = el('.stat-detail')!;
    expect(detail.textContent).toContain('+$120.00');
    expect(detail.classList).toContain('detail-positive');
  });
});

/**
 * The dashboard's financial summary at the 1024px breakpoint (lg:grid-cols-3,
 * sidebar open) once handed the Net Balance card a value column narrow
 * enough — about 137px, well under "-NT$9,316" at the base font — that
 * `overflow-wrap: break-word` did exactly what its name says and broke the
 * figure between digits. appFitText is the house answer (docs/ui-overflow.md
 * G3): scale to the 12px floor before ever breaking a line.
 *
 * Real component styles, the probe attached to the document because only an
 * attached element has a layout box, and a fixed container width standing in
 * for the narrow grid column — same shape as truncation-guard.spec.ts.
 */
@Component({
  standalone: true,
  imports: [StatCardComponent],
  template: `
    <div class="narrow">
      <app-stat-card
        [label]="'Net Balance'"
        [value]="value()"
        [icon]="'account_balance_wallet'"
        [tone]="'neutral'"
      />
    </div>
  `,
  styles: ['.narrow { width: 180px; }'],
})
class NarrowHostComponent {
  value = signal('-NT$9,316');
}

describe('StatCardComponent delta chip', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  const el = <T extends HTMLElement>(selector: string): T | null =>
    fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows a fall as its size beside the arrow, with no second minus', () => {
    host.delta.set(-48.6);
    fixture.detectChanges();

    const visible = el('.delta-figure')!;
    expect(visible.textContent).toContain('48.6%');
    expect(visible.textContent).not.toContain('-');
    expect(el('.delta-chip')!.textContent).toContain('arrow_downward');
  });

  it('keeps the signed figure for a screen reader, and reads it only once', () => {
    host.delta.set(-48.6);
    fixture.detectChanges();

    expect(el('.delta-sr')!.textContent).toContain('-48.6%');
    expect(el('.delta-figure')!.getAttribute('aria-hidden')).toBe('true');
    expect(el('.delta-chip mat-icon')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('leaves a rise reading the same in both places', () => {
    host.delta.set(12.34);
    fixture.detectChanges();

    expect(el('.delta-figure')!.textContent).toContain('12.3%');
    expect(el('.delta-sr')!.textContent).toContain('12.3%');
  });

  for (const [locale, words] of [['en', 'No change'], ['ja', '変化なし'], ['tc', '沒有變化']] as const) {
    it(`says a figure that did not change has not, with no arrow, no figure and no verdict, in ${locale}`, () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [HostComponent],
        providers: [{ provide: TranslationService, useValue: catalogTranslationStub(locale) }],
      });
      fixture = TestBed.createComponent(HostComponent);
      host = fixture.componentInstance;

      for (const [invert, delta] of [[false, 0], [true, 0], [false, 0.04], [true, -0.04]] as const) {
        host.invert.set(invert);
        host.delta.set(delta);
        fixture.detectChanges();

        const where = `${delta}%, ${invert ? 'where a rise is bad' : 'where a rise is good'}`;
        const chip = el('.delta-chip')!;
        expect(chip.textContent?.trim()).withContext(`${where}: the chip, read and shown`).toBe(words);
        expect(chip.querySelector('mat-icon, [aria-hidden]')).withContext(`${where}: an arrow, or words hidden from a reader`).toBeNull();
        expect(chip.classList).withContext(where).not.toContain('positive');
        expect(chip.classList).withContext(where).not.toContain('negative');
        expect(el('.delta-caption')!.textContent).withContext(where).toContain('vs previous period');
      }
    });
  }

  it('still draws the smallest change it can state, a tenth of a percent, as the rise or the fall it is', () => {
    host.delta.set(0.1);
    fixture.detectChanges();
    expect(el('.delta-chip')!.textContent).toContain('arrow_upward');
    expect(el('.delta-figure')!.textContent).toContain('0.1%');

    host.delta.set(-0.1);
    fixture.detectChanges();
    expect(el('.delta-chip')!.textContent).toContain('arrow_downward');
    expect(el('.delta-chip')!.classList).toContain('negative');
  });

  it('paints no change in --text-secondary, at AA, in the four palettes', () => {
    host.delta.set(0);
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    try {
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => expectPainted(el('.delta-chip'), '--text-secondary', name));
      }
    } finally {
      fixture.nativeElement.remove();
    }
  });

  for (const [delta, arrow] of [
    [12.34, 'arrow_upward'],
    [-48.6, 'arrow_downward'],
  ] as const) {
    it(`draws the chip's ${arrow} in a 14px square at the default text size and of 18.2px, 1.3 times it, at Extra large`, () => {
      host.delta.set(delta);
      fixture.detectChanges();
      const glyph = el('.delta-chip mat-icon')!;
      expect(glyph.textContent?.trim()).toBe(arrow);
      expectGlyphSquare(glyph, 14, 'default text size');

      atExtraLarge(fixture);

      expectGlyphSquare(glyph, 18.2, 'Extra large');
    });
  }

  it('holds the arrow whole inside its chip before the figure, and the chip inside its card, at Extra large', () => {
    host.delta.set(-48.6);
    fixture.detectChanges();
    const chip = el('.delta-chip')!;
    const glyph = el('.delta-chip mat-icon')!;
    const atDefault = overflowOf(chip);

    atExtraLarge(fixture);

    expectIconHeld(chip, glyph, 'Extra large', atDefault);
    const drawn = glyph.getBoundingClientRect();
    const figure = el('.delta-figure')!.getBoundingClientRect();
    const box = chip.getBoundingClientRect();
    const card = el('.stat-card')!.getBoundingClientRect();
    expect(drawn.right).withContext("the arrow's right edge against the figure's left").toBeLessThanOrEqual(figure.left + 0.5);
    expect(figure.right).withContext("the figure's right edge against its chip's").toBeLessThanOrEqual(box.right + 0.5);
    expect(box.height).withContext("the chip's height against its arrow's, px").toBeGreaterThanOrEqual(drawn.height);
    expect(box.left).withContext("the chip's left edge against its card's").toBeGreaterThanOrEqual(card.left - 0.5);
    expect(box.right).withContext("the chip's right edge against its card's").toBeLessThanOrEqual(card.right + 0.5);
    expect(box.top).withContext("the chip's top against its card's").toBeGreaterThanOrEqual(card.top - 0.5);
    expect(box.bottom).withContext("the chip's foot against its card's").toBeLessThanOrEqual(card.bottom + 0.5);
  });
});

describe('StatCardComponent real layout: an amount narrower than its box', () => {
  let fixture: ComponentFixture<NarrowHostComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [NarrowHostComponent] }).compileComponents();
    fixture = TestBed.createComponent(NarrowHostComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();

    /**
     * Marked and flushed by hand: the directive's observers fire from browser
     * callbacks outside the zone that no plain spec waits for, the same fix
     * transaction-preview-table.overflow.spec.ts makes. Optional, since a
     * template without appFitText leaves nothing to mark and the
     * directive-presence case names that failure.
     */
    const directive = fixture.debugElement
      .query(By.directive(FitTextDirective))
      ?.injector.get(FitTextDirective);
    if (directive) {
      const registry = TestBed.inject(FitTextRegistry);
      registry.markDirty(directive);
      registry.flush();
    }
  });

  afterEach(() => host.remove());

  it('carries appFitText on the value, so a later refactor cannot silently drop it', () => {
    expect(fixture.debugElement.query(By.directive(FitTextDirective))).not.toBeNull();
  });

  it('scales the amount to fit on one line instead of breaking between digits', () => {
    const value = host.querySelector('.stat-value') as HTMLElement;

    const range = document.createRange();
    range.selectNodeContents(value);
    const lineTops = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top)));
    expect(lineTops.size).withContext('the whole value paints on one line').toBeLessThanOrEqual(1);

    expect(value.scrollWidth)
      .withContext("nothing hides past the value's own box")
      .toBeLessThanOrEqual(value.clientWidth + 1);

    expect(parseFloat(getComputedStyle(value).fontSize))
      .withContext('scaled no further than the 12px floor')
      .toBeGreaterThanOrEqual(12);

    expect(value.textContent).withContext('every digit is still there').toContain('-⁠NT$9,316');
  });
});

@Component({
  standalone: true,
  imports: [StatCardComponent, MatCardModule],
  template: `
    <app-stat-card [label]="'Total Income'" [value]="'$1,234.00'" [icon]="'trending_up'" [tone]="'income'" [delta]="3" />
    <mat-card class="twin"></mat-card>
  `,
})
class TwinHostComponent {}

describe('StatCardComponent as a card among the content cards', () => {
  let fixture: ComponentFixture<TwinHostComponent>;

  const root = (): HTMLElement => fixture.nativeElement.querySelector('.stat-card');
  const twin = (): HTMLElement => fixture.nativeElement.querySelector('.twin');

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TwinHostComponent] }).compileComponents();
    fixture = TestBed.createComponent(TwinHostComponent);
    fixture.detectChanges();
  });

  it('is a mat-card', () => {
    expect(root().tagName).toBe('MAT-CARD');
    expect(root().classList).toContain('mat-mdc-card');
    expect(root().classList).not.toContain('elevation-card');
  });

  const sheetOrders: readonly [string, (fn: () => void) => void][] = [
    ['read plainly', fn => fn()],
    ['read with the sheet where the build puts it', withAppCascade],
  ];

  for (const [order, run] of sheetOrders) {
    for (const palette of PALETTES) {
      it(`takes the content cards' fill, border and shadow and the 16px radius, in ${palette.name}, ${order}`, () => {
        run(() =>
          inPalette(palette.classes, () => {
            const card = getComputedStyle(root());
            const bare = getComputedStyle(twin());
            expect(card.backgroundColor).withContext('fill').toBe(bare.backgroundColor);
            expect(card.borderTopWidth).withContext('border width').toBe(bare.borderTopWidth);
            expect(card.boxShadow).withContext('shadow').toBe(bare.boxShadow);
            expect(card.borderTopLeftRadius).withContext('radius').toBe(tokenValue('--radius-card', 'border-top-left-radius'));
            expect(card.borderTopLeftRadius).withContext('radius, px').toBe('16px');
          })
        );
      });
    }
  }

  it('keeps its icon, label and value on a row, in that order', () => {
    const card = getComputedStyle(root());
    expect(card.flexDirection).toBe('row');
    const icon = root().querySelector('.stat-icon')!.getBoundingClientRect();
    const label = root().querySelector('.stat-label')!.getBoundingClientRect();
    const value = root().querySelector('.stat-value')!.getBoundingClientRect();
    expect(icon.right).withContext("the tile's right edge against the label's left").toBeLessThanOrEqual(label.left + 0.5);
    expect(label.bottom).withContext("the label's foot against the value's top").toBeLessThanOrEqual(value.top + 0.5);
    expect(Math.abs(label.left - value.left)).withContext('label and value share a left edge').toBeLessThan(1);
  });
});

@Component({
  standalone: true,
  imports: [StatCardComponent],
  template: `
    <app-stat-card
      class="raised-one"
      [label]="'Total Income'"
      [value]="'$1,234.00'"
      [icon]="'trending_up'"
      [tone]="'income'"
      [delta]="3"
    />
    <app-stat-card
      class="outlined-one"
      appearance="outlined"
      [label]="'Total Income'"
      [value]="'$1,234.00'"
      [icon]="'trending_up'"
      [tone]="'income'"
      [delta]="3"
    />
  `,
})
class AppearanceHostComponent {}

describe('StatCardComponent appearance', () => {
  let fixture: ComponentFixture<AppearanceHostComponent>;

  const root = (which: 'raised-one' | 'outlined-one'): HTMLElement =>
    fixture.nativeElement.querySelector(`.${which} .stat-card`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AppearanceHostComponent] }).compileComponents();
    fixture = TestBed.createComponent(AppearanceHostComponent);
    fixture.detectChanges();
  });

  it('is raised unless told otherwise, with no outlined class and no border', () => {
    expect(root('raised-one').classList).not.toContain('mat-mdc-card-outlined');
    expect(getComputedStyle(root('raised-one')).borderTopWidth).toBe('0px');
  });

  it('passes appearance="outlined" to its root card, which draws a 1px border and no shadow', () => {
    const card = getComputedStyle(root('outlined-one'));
    expect(root('outlined-one').classList).toContain('mat-mdc-card-outlined');
    expect(card.borderTopWidth).toBe('1px');
    expect(card.borderTopStyle).toBe('solid');
    expect(card.boxShadow.replace(/rgba?\([^)]*\)/g, '').match(/[\d.]+px/g)!.every(length => parseFloat(length) === 0))
      .withContext(`shadow: ${card.boxShadow}`)
      .toBeTrue();
  });

  it('keeps its radius, its row and its glyph sizes when outlined', () => {
    const raised = root('raised-one');
    const outlined = root('outlined-one');
    expect(getComputedStyle(outlined).borderTopLeftRadius).toBe('16px');
    expect(getComputedStyle(outlined).flexDirection).toBe('row');
    for (const part of ['.stat-icon', '.stat-icon mat-icon', '.delta-chip mat-icon']) {
      const was = raised.querySelector(part)!.getBoundingClientRect();
      const now = outlined.querySelector(part)!.getBoundingClientRect();
      expect(now.width).withContext(`${part} width`).toBe(was.width);
      expect(now.height).withContext(`${part} height`).toBe(was.height);
    }
  });
});
