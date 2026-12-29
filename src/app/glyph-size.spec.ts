import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { expectGlyphSquare, expectIconCentred, iconBox, provideNoMotion } from './core/services/testing';
import { withAppCascade } from './core/services/testing/app-cascade';

/**
 * A glyph that no rule sizes takes the icon font's base, `1.5rem`, and so
 * follows Settings' text size as words do: 24px at the default and 31.2px at
 * *Extra large*, where the root is 20.8px. The host below holds one bare,
 * one in an icon button at Material's 40px and one where a holder sets the
 * button to 48px, a drawn `svg` in an icon button (a date picker's toggle is
 * one), one in a menu item and one as a form field's suffix. A second menu
 * item holds a long name, and a second field fills a 288px row, the row a
 * 320px phone leaves a page with 16px of padding a side. Material sizes
 * the button's glyph and the menu item's box from tokens of their own, which
 * `html` sets to the same `1.5rem`. Every reading runs under the app's sheet
 * order, where a tie between styles.scss and a Material rule goes to
 * Material.
 */
@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule],
  template: `
    <div class="row">
      <mat-icon class="bare">home</mat-icon>
      <button mat-icon-button class="button" aria-label="Delete"><mat-icon>delete</mat-icon></button>
      <span class="large"><button mat-icon-button class="large-button" aria-label="Edit"><mat-icon>edit</mat-icon></button></span>
      <button mat-icon-button class="drawn" aria-label="Open">
        <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="M4 4h16v16H4z" /></svg>
      </button>
      <button mat-icon-button class="trigger" [matMenuTriggerFor]="menu" aria-label="More"><mat-icon>more_vert</mat-icon></button>
      <mat-menu #menu="matMenu">
        <button mat-menu-item class="item"><mat-icon>settings</mat-icon><span>Settings</span></button>
        <button mat-menu-item class="long-item"><mat-icon>group_remove</mat-icon><span>Stop sharing with the household</span></button>
      </mat-menu>
      <mat-form-field class="field" appearance="outline">
        <mat-label>Amount</mat-label>
        <input matInput />
        <mat-icon matSuffix>search</mat-icon>
      </mat-form-field>
    </div>
    <div class="phone-row">
      <mat-form-field class="phone-field" appearance="outline">
        <mat-label>Search transactions</mat-label>
        <input matInput />
        <mat-icon matSuffix>search</mat-icon>
      </mat-form-field>
    </div>
  `,
  styles: [
    `
      .row {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 16px;
      }
      .large {
        --mat-icon-button-state-layer-size: 48px;
      }
      .phone-row {
        inline-size: 288px;
      }
      .phone-field {
        inline-size: 100%;
      }
    `,
  ],
})
class GlyphSizeHostComponent {}

const SCALES = [
  { name: 'the default text size', scale: '1', size: 24 },
  { name: 'Large', scale: '1.15', size: 27.6 },
  { name: 'Extra large', scale: '1.3', size: 31.2 },
] as const;

describe('a glyph no rule sizes', () => {
  let fixture: ComponentFixture<GlyphSizeHostComponent>;
  let root: HTMLElement;

  const el = (selector: string): HTMLElement => {
    const node = root.querySelector<HTMLElement>(selector);
    if (!node) throw new Error(`no ${selector}`);
    return node;
  };
  const inOverlay = (selector: string): HTMLElement => {
    const node = document.querySelector<HTMLElement>(`.cdk-overlay-container ${selector}`);
    if (!node) throw new Error(`no ${selector} in the overlay`);
    return node;
  };
  const atEachScale = (read: (name: string, size: number) => void): void => {
    withAppCascade(() => {
      for (const { name, scale, size } of SCALES) {
        document.documentElement.style.setProperty('--app-font-scale', scale);
        expect(parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.5)
          .withContext(`${name}: one and a half of the root, px`)
          .toBeCloseTo(size, 1);
        read(name, size);
      }
    });
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GlyphSizeHostComponent],
      providers: [provideNoMotion()],
    }).compileComponents();
    fixture = TestBed.createComponent(GlyphSizeHostComponent);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-scale');
  });

  it('standing alone is one and a half of the root: 24px, 27.6px at Large and 31.2px at Extra large', () => {
    atEachScale((name, size) => expectGlyphSquare(el('.bare'), size, `a bare glyph at ${name}`));
  });

  it('in an icon button grows in a box that stays 40px, and stays in its middle', () => {
    atEachScale((name, size) => {
      const button = el('.button');
      const glyph = el('.button mat-icon');
      expectGlyphSquare(glyph, size, `an icon button's glyph at ${name}`);
      expect(iconBox(button).width).withContext(`${name}: the button's width, px`).toBeCloseTo(40, 1);
      expect(iconBox(button).height).withContext(`${name}: the button's height, px`).toBeCloseTo(40, 1);
      expectIconCentred(button, glyph, `an icon button's glyph at ${name}`);
      expect(parseFloat(getComputedStyle(button).paddingTop))
        .withContext(`${name}: the button's padding, half of what the glyph leaves of 40px`)
        .toBeCloseTo((40 - size) / 2, 1);
    });
  });

  it('in an icon button a holder sets to 48px grows in a box that stays 48px, and stays in its middle', () => {
    atEachScale((name, size) => {
      const button = el('.large-button');
      const glyph = el('.large-button mat-icon');
      expectGlyphSquare(glyph, size, `a 48px icon button's glyph at ${name}`);
      expect(iconBox(button).width).withContext(`${name}: the button's width, px`).toBeCloseTo(48, 1);
      expect(iconBox(button).height).withContext(`${name}: the button's height, px`).toBeCloseTo(48, 1);
      expectIconCentred(button, glyph, `a 48px icon button's glyph at ${name}`);
      expect(parseFloat(getComputedStyle(button).paddingTop))
        .withContext(`${name}: the button's padding, half of what the glyph leaves of 48px`)
        .toBeCloseTo((48 - size) / 2, 1);
    });
  });

  it("drawn as an svg in an icon button, as a date picker's toggle is, grows with it in the same 40px", () => {
    atEachScale((name, size) => {
      const button = el('.drawn');
      const drawing = el('.drawn svg');
      expect(iconBox(drawing).width).withContext(`${name}: the drawing's width, px`).toBeCloseTo(size, 1);
      expect(iconBox(drawing).height).withContext(`${name}: the drawing's height, px`).toBeCloseTo(size, 1);
      expect(iconBox(button).width).withContext(`${name}: the button's width, px`).toBeCloseTo(40, 1);
      expectIconCentred(button, drawing, `an icon button's drawing at ${name}`);
    });
  });

  it('in a menu item grows with a box at least its own size, so the item cuts none of it', () => {
    el('.trigger').click();
    fixture.detectChanges();
    atEachScale((name, size) => {
      const glyph = inOverlay('.item mat-icon');
      const box = iconBox(glyph);
      expect(box.fontSize).withContext(`${name}: the menu item's glyph, px`).toBeCloseTo(size, 1);
      expect(box.width).withContext(`${name}: its box's width, px`).toBeCloseTo(size, 1);
      expect(box.height).withContext(`${name}: its box's height, px`).toBeCloseTo(size, 1);
      expect(box.width).withContext(`${name}: the box is as wide as the glyph, to a twentieth of a pixel`).toBeGreaterThanOrEqual(box.fontSize - 0.05);
      expect(box.height).withContext(`${name}: the box is as tall as the glyph, to a twentieth of a pixel`).toBeGreaterThanOrEqual(box.fontSize - 0.05);
      const item = inOverlay('.item').getBoundingClientRect();
      const drawn = glyph.getBoundingClientRect();
      expect(drawn.top).withContext(`${name}: the glyph's top inside its item`).toBeGreaterThanOrEqual(item.top);
      expect(drawn.bottom).withContext(`${name}: the glyph's foot inside its item`).toBeLessThanOrEqual(item.bottom);
    });
  });

  it("as a form field's suffix grows inside Material's 12px of padding a side", () => {
    atEachScale((name, size) => {
      const glyph = el('.field mat-icon');
      expectGlyphSquare(glyph, size, `a field's suffix glyph at ${name}`);
      expect(iconBox(glyph).width).withContext(`${name}: the suffix's whole width, px`).toBeCloseTo(size + 24, 1);
    });
  });
  describe('on a 320px phone at Extra large, where a menu item and a field with a suffix are each 7.2px wider than at the default', () => {
    const PHONE = 320;
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    const atExtraLargeScale = (read: () => void): void => {
      withAppCascade(() => {
        document.documentElement.style.setProperty('--app-font-scale', '1.3');
        expect(parseFloat(getComputedStyle(document.documentElement).fontSize)).withContext('the root at Extra large, px').toBeCloseTo(20.8, 1);
        read();
      });
    };

    it('holds a menu inside the window with 20px or more a side, its long item wrapped whole and its glyph inside the item', () => {
      el('.trigger').click();
      fixture.detectChanges();
      atExtraLargeScale(() => {
        const panel = inOverlay('.mat-mdc-menu-panel');
        panel.style.fontFamily = FACE;
        const item = inOverlay('.long-item');
        const text = item.querySelector<HTMLElement>('.mat-mdc-menu-item-text')!;
        const glyph = item.querySelector<HTMLElement>('mat-icon')!;
        const box = item.getBoundingClientRect();

        expect(panel.getBoundingClientRect().width)
          .withContext("the panel, held by Material's 280px cap")
          .toBeLessThanOrEqual(280);
        expect(PHONE - panel.getBoundingClientRect().width).withContext('what a 320px window has left beside the panel, px').toBeGreaterThanOrEqual(40);
        expect(glyph.getBoundingClientRect().width).withContext("the item's glyph, 31.2px").toBeCloseTo(31.2, 1);
        expect(glyph.getBoundingClientRect().left).withContext("the glyph's start inside its item").toBeGreaterThanOrEqual(box.left);
        expect(text.getBoundingClientRect().left)
          .withContext("the item's words start past its glyph")
          .toBeGreaterThanOrEqual(glyph.getBoundingClientRect().right);
        expect(text.getBoundingClientRect().right).withContext("the item's words end inside it").toBeLessThanOrEqual(box.right + 0.5);
        expect(text.scrollWidth).withContext('the words are cut nowhere across').toBeLessThanOrEqual(text.clientWidth + 1);
        expect(item.scrollWidth).withContext('the item scrolls nowhere across').toBeLessThanOrEqual(item.clientWidth + 1);
        expect(text.getBoundingClientRect().top).withContext("the words' top inside the item").toBeGreaterThanOrEqual(box.top);
        expect(text.getBoundingClientRect().bottom).withContext("the words' foot inside the item").toBeLessThanOrEqual(box.bottom + 0.5);
        expect(box.height).withContext('the item, tall enough for a 48px target').toBeGreaterThanOrEqual(48);
      });
    });

    it('holds a field with a suffix to its 288px row, the suffix inside the field and the input still wider than the suffix takes', () => {
      atExtraLargeScale(() => {
        const row = el('.phone-row');
        row.style.fontFamily = FACE;
        const field = el('.phone-field');
        const glyph = el('.phone-field mat-icon');
        const input = el('.phone-field input');
        const fieldBox = field.getBoundingClientRect();
        const suffix = iconBox(glyph);

        expect(row.getBoundingClientRect().width).withContext('the row a 320px phone leaves, 16px of padding a side').toBe(PHONE - 32);
        expect(fieldBox.width).withContext('the field against its row').toBeLessThanOrEqual(row.getBoundingClientRect().width + 0.5);
        expect(row.scrollWidth).withContext('the row scrolls nowhere across').toBeLessThanOrEqual(row.clientWidth);
        expect(suffix.width).withContext("the suffix's whole width at Extra large, 31.2px and 12px a side").toBeCloseTo(55.2, 1);
        expect(glyph.getBoundingClientRect().left).withContext('the suffix starts inside the field').toBeGreaterThanOrEqual(fieldBox.left);
        expect(glyph.getBoundingClientRect().right).withContext('the suffix ends inside the field').toBeLessThanOrEqual(fieldBox.right + 0.5);
        expect(input.getBoundingClientRect().right)
          .withContext('the input ends before the suffix starts')
          .toBeLessThanOrEqual(glyph.getBoundingClientRect().left + 0.5);
        expect(input.getBoundingClientRect().width)
          .withContext('the input keeps 200px or more of the row: 288px less 16px at the start and the 55.2px suffix leaves 216.8px')
          .toBeGreaterThanOrEqual(200);
      });
    });
  });
});
