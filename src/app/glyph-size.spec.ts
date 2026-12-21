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
 * one), one in a menu item and one as a form field's suffix. Material sizes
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
      </mat-menu>
      <mat-form-field class="field" appearance="outline">
        <mat-label>Amount</mat-label>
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
});
