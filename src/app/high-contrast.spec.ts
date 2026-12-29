import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import {
  PALETTES,
  channels,
  computedAs,
  inPalette,
  paintedBackground,
  provideNoMotion,
  ratio,
  styleRules,
  tokenValue,
} from './core/services/testing';
import { withAppCascade } from './core/services/testing/app-cascade';

/**
 * High contrast moves Material's own roles as well as the app's tokens: an
 * elevated card's transparent `::after` edge, a progress bar's transparent
 * outline, every hairline drawn in `--mat-sys-outline-variant`, a disabled
 * button's words, a stroked button's outline and a focused outlined field's
 * outline. Every reading runs
 * under the app's sheet order, where a tie between styles.scss and a Material
 * rule goes to Material, in the four palettes, with the classes on <html> as
 * AccessibilityService and ThemeService set them.
 */
@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  template: `
    <div class="page">
      <mat-card class="elevated">
        <mat-card-content>
          <p>Groceries</p>
          <mat-progress-bar class="card-bar" mode="determinate" [value]="40" />
        </mat-card-content>
      </mat-card>
      <mat-card class="outlined" appearance="outlined">
        <mat-card-content>Outlined</mat-card-content>
      </mat-card>
      <mat-card class="own-border">
        <mat-card-content>
          Own border
          <mat-card class="nested">
            <mat-card-content>Nested</mat-card-content>
          </mat-card>
        </mat-card-content>
      </mat-card>
      <mat-progress-bar class="page-bar" mode="determinate" [value]="40" />
      <div class="buttons">
        <button mat-button class="text" disabled>Text</button>
        <button mat-flat-button class="filled" disabled>Filled</button>
        <button mat-stroked-button class="stroked" disabled>Stroked</button>
        <button mat-stroked-button class="stroked-on">Stroked</button>
        <button mat-raised-button class="raised" disabled>Raised</button>
        <button mat-icon-button class="icon" disabled aria-label="Delete"><mat-icon>delete</mat-icon></button>
      </div>
      <mat-form-field appearance="outline" class="field">
        <mat-label>Name</mat-label>
        <input matInput />
      </mat-form-field>
    </div>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 16px;
        inline-size: 360px;
      }

      .own-border {
        border: 1px solid var(--border-primary);
        --high-contrast-card-edge: transparent;
      }
    `,
  ],
})
class HighContrastHostComponent {}

const MATERIAL_DISABLED = 'color-mix(in srgb, var(--mat-sys-on-surface) 38%, transparent)';
const MATERIAL_DISABLED_OUTLINE = 'color-mix(in srgb, var(--mat-sys-on-surface) 12%, transparent)';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const HIGH_CONTRAST = PALETTES.filter(({ classes }) => classes.includes('high-contrast'));
const PLAIN = PALETTES.filter(({ classes }) => !classes.includes('high-contrast'));

/** The rules of one kind in the global stylesheet, top level only. */
function styleRulesOfKind<T extends CSSRule>(kind: abstract new (...args: never[]) => T): T[] {
  const link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .find(node => new URL(node.href).pathname.endsWith('/styles.css'));
  return Array.from(link?.sheet?.cssRules ?? []).filter((rule): rule is T => rule instanceof kind);
}

describe('high contrast, over Material', () => {
  let fixture: ComponentFixture<HighContrastHostComponent>;
  let root: HTMLElement;

  const el = (selector: string): HTMLElement => {
    const found = root.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`high-contrast: no ${selector} in the host`);
    return found;
  };

  const page = () => el('.page');
  const after = (node: HTMLElement) => getComputedStyle(node, '::after');

  function expectFirm(colour: string, label: string, paletteName: string): void {
    expect(channels(colour).alpha).withContext(`${paletteName}: ${label} is opaque, ${colour}`).toBe(1);
    for (const [surface, node] of [
      ["the card's fill", el('.elevated')],
      ['the page', page()],
    ] as const) {
      expect(ratio(channels(colour).rgb, paintedBackground(node)))
        .withContext(`${paletteName}: ${label} against ${surface}`)
        .toBeGreaterThanOrEqual(3);
    }
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HighContrastHostComponent],
      providers: [provideNoMotion()],
    }).compileComponents();
    fixture = TestBed.createComponent(HighContrastHostComponent);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  it("firms an elevated card's edge and leaves an own-border card's off", () => {
    withAppCascade(() => {
      for (const { name, classes } of HIGH_CONTRAST) {
        inPalette(classes, () => {
          const edge = after(el('.elevated'));
          expect(edge.borderTopStyle).withContext(`${name}: the edge's style`).toBe('solid');
          expect(edge.borderTopWidth).withContext(`${name}: the edge's width`).toBe('1px');
          expectFirm(edge.borderTopColor, "the elevated card's edge", name);
          expect(edge.borderTopLeftRadius)
            .withContext(`${name}: the edge follows the card's corner`)
            .toBe(getComputedStyle(el('.elevated')).borderTopLeftRadius);
          expect(after(el('.own-border')).borderTopColor)
            .withContext(`${name}: the own-border card draws one edge, its own`)
            .toBe(TRANSPARENT);
          expectFirm(getComputedStyle(el('.own-border')).borderTopColor, "the own-border card's border", name);
        });
      }
      for (const { name, classes } of PLAIN) {
        inPalette(classes, () => {
          expect(after(el('.elevated')).borderTopColor)
            .withContext(`${name}: the elevated card's edge, transparent as Material ships it`)
            .toBe(TRANSPARENT);
        });
      }
    });
  });

  it('keeps the edge of a card nested in one that opts out, since the opt-out is its own card\'s and is not inherited', () => {
    withAppCascade(() => {
      for (const { name, classes } of HIGH_CONTRAST) {
        inPalette(classes, () => {
          expect(after(el('.own-border')).borderTopColor)
            .withContext(`${name}: the card that opts out`)
            .toBe(TRANSPARENT);
          const edge = after(el('.nested'));
          expect(edge.borderTopStyle).withContext(`${name}: the nested card's edge, its style`).toBe('solid');
          expectFirm(edge.borderTopColor, "the nested card's edge", name);
          expect(edge.borderTopColor)
            .withContext(`${name}: the nested card's edge, the elevated card's`)
            .toBe(after(el('.elevated')).borderTopColor);
          expect(getComputedStyle(el('.nested')).getPropertyValue('--high-contrast-card-edge'))
            .withContext(`${name}: the opt-out, as the nested card reads it`)
            .toBe('');
        });
      }
    });
  });

  it('registers the opt-out as a property that does not inherit and has no value of its own, so the edge falls back to --border-primary', () => {
    const registered = styleRulesOfKind(CSSPropertyRule).filter(rule => rule.name === '--high-contrast-card-edge');
    expect(registered.length).withContext('one @property rule for it in the global sheet').toBe(1);
    expect(registered[0]?.inherits).withContext('inherits').toBeFalse();
    expect(registered[0]?.syntax).withContext('any value, so none is its initial one').toBe('*');
    expect(registered[0]?.initialValue ?? null).withContext('no initial value').toBeNull();
  });

  it("firms an outlined card's border, Material's outline-variant hairline", () => {
    withAppCascade(() => {
      for (const { name, classes } of HIGH_CONTRAST) {
        inPalette(classes, () => {
          expectFirm(getComputedStyle(el('.outlined')).borderTopColor, "the outlined card's border", name);
        });
      }
      for (const { name, classes } of PLAIN) {
        inPalette(classes, () => {
          expect(getComputedStyle(el('.outlined')).borderTopColor)
            .withContext(`${name}: the outlined card's border, Material's own`)
            .toBe(computedAs('var(--mat-sys-outline-variant)', 'border-top-color'));
        });
      }
    });
  });

  it("outlines a progress bar's track under high contrast, on a card and on the page, unclipped", () => {
    withAppCascade(() => {
      for (const selector of ['.card-bar', '.page-bar']) {
        const bar = el(selector);
        for (const { name, classes } of HIGH_CONTRAST) {
          inPalette(classes, () => {
            const style = getComputedStyle(bar);
            expect(style.outlineStyle).withContext(`${name}: ${selector}'s outline style`).toBe('solid');
            expect(style.outlineWidth).withContext(`${name}: ${selector}'s outline width`).toBe('1px');
            expectFirm(style.outlineColor, `${selector}'s outline`, name);
          });
        }
        for (const { name, classes } of PLAIN) {
          inPalette(classes, () => {
            expect(getComputedStyle(bar).outlineColor)
              .withContext(`${name}: ${selector}'s outline, transparent as Material ships it`)
              .toBe(TRANSPARENT);
          });
        }
        const box = bar.getBoundingClientRect();
        for (let node = bar.parentElement; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
          const clip = node.getBoundingClientRect();
          expect(clip.left <= box.left - 1 && clip.right >= box.right + 1 && clip.top <= box.top - 1 && clip.bottom >= box.bottom + 1)
            .withContext(`${selector}'s outline lies inside ${node.tagName.toLowerCase()}.${node.className}, which clips`)
            .toBeTrue();
        }
      }
    });
  });

  it("paints a disabled button's words in --text-disabled under high contrast and in Material's colour outside it", () => {
    withAppCascade(() => {
      for (const selector of ['.text', '.filled', '.stroked', '.raised', '.icon']) {
        for (const { name, classes } of PALETTES) {
          inPalette(classes, () => {
            const want = classes.includes('high-contrast')
              ? tokenValue('--text-disabled')
              : computedAs(MATERIAL_DISABLED);
            expect(getComputedStyle(el(selector)).color)
              .withContext(`${name}: the disabled ${selector} button's words`)
              .toBe(want);
          });
        }
      }
    });
  });

  it("draws a disabled stroked button's outline as an enabled one's under high contrast, firm and no heavier, and in Material's outside it", () => {
    withAppCascade(() => {
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          const outline = getComputedStyle(el('.stroked')).borderTopColor;
          if (classes.includes('high-contrast')) {
            const enabled = getComputedStyle(el('.stroked-on')).borderTopColor;
            expect(outline).withContext(`${name}: the outline, an enabled button's`).toBe(enabled);
            expect(outline).withContext(`${name}: the outline in --border-primary`).toBe(tokenValue('--border-primary', 'border-top-color'));
            expectFirm(outline, "the disabled stroked button's outline", name);
            for (const [surface, node] of [
              ["the card's fill", el('.elevated')],
              ['the page', page()],
            ] as const) {
              expect(ratio(channels(outline).rgb, paintedBackground(node)))
                .withContext(`${name}: the disabled outline is no heavier than the enabled against ${surface}`)
                .toBeLessThanOrEqual(ratio(channels(enabled).rgb, paintedBackground(node)));
            }
            expect(getComputedStyle(el('.stroked')).color)
              .withContext(`${name}: the words tell a disabled button`)
              .toBe(tokenValue('--text-disabled', 'color'));
          } else {
            expect(outline)
              .withContext(`${name}: the outline, Material's own`)
              .toBe(computedAs(MATERIAL_DISABLED_OUTLINE, 'border-top-color'));
          }
        });
      }
    });
  });

  it("draws an enabled stroked button's outline in the border's colour under high contrast, at 3:1 on a card and the page, and in Material's outside it", () => {
    withAppCascade(() => {
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          const outline = getComputedStyle(el('.stroked-on')).borderTopColor;
          if (classes.includes('high-contrast')) {
            expect(outline).withContext(`${name}: the outline in --border-primary`).toBe(tokenValue('--border-primary', 'border-top-color'));
            expectFirm(outline, "the enabled stroked button's outline", name);
          } else {
            expect(outline)
              .withContext(`${name}: the outline, Material's own`)
              .toBe(computedAs('var(--mat-sys-outline)', 'border-top-color'));
          }
        });
      }
    });
  });

  it("draws a focused outlined field's outline 3px under high contrast and 2px outside it", () => {
    el('.field input').focus();
    fixture.detectChanges();
    withAppCascade(() => {
      const pieces = [el('.field .mdc-notched-outline__leading'), el('.field .mdc-notched-outline__trailing')];
      expect(el('.field .mdc-text-field').classList).withContext('the field is focused').toContain('mdc-text-field--focused');
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          const want = classes.includes('high-contrast') ? '3px' : '2px';
          for (const piece of pieces) {
            expect(getComputedStyle(piece).borderTopWidth)
              .withContext(`${name}: the focused outline's ${piece.className}`)
              .toBe(want);
          }
        });
      }
    });
  });

  it('moves no box between a palette and its high-contrast twin', () => {
    el('.field input').focus();
    fixture.detectChanges();
    const controls = ['.elevated', '.outlined', '.own-border', '.card-bar', '.page-bar', '.text', '.filled', '.stroked', '.stroked-on', '.raised', '.icon', '.field'];
    const boxes = () =>
      controls.map(selector => {
        const { x, y, width, height } = el(selector).getBoundingClientRect();
        return { selector, x, y, width, height };
      });
    withAppCascade(() => {
      for (const theme of ['light-theme', 'dark-theme']) {
        const plain = inPalette([theme], boxes);
        const firm = inPalette([theme, 'high-contrast'], boxes);
        expect(firm).withContext(`${theme} and its high-contrast twin`).toEqual(plain);
      }
    });
  });
});

describe('the stylesheet, over Material under high contrast', () => {
  const selectors = () => styleRules().map(({ rule }) => rule.selectorText);

  it('holds each new rule once', () => {
    const found = selectors();
    for (const selector of [
      '.high-contrast .mdc-linear-progress',
      '.high-contrast .mat-mdc-card:not(.mat-mdc-card-outlined)::after',
      'mat-tab-group[apptabstripscroll]',
    ]) {
      expect(found.filter(text => text === selector).length).withContext(selector).toBe(1);
    }
  });

  it("moves Material's tokens in the one high-contrast block", () => {
    const blocks = styleRules()
      .map(({ rule }) => rule)
      .filter(rule => rule.selectorText === '.high-contrast');
    expect(blocks.length).withContext('one .high-contrast block').toBe(1);
    const block = blocks[0];
    expect(block.style.getPropertyValue('--mat-sys-outline-variant').trim()).toBe('var(--border-primary)');
    for (const token of [
      '--mat-button-text-disabled-label-text-color',
      '--mat-button-filled-disabled-label-text-color',
      '--mat-button-outlined-disabled-label-text-color',
      '--mat-button-tonal-disabled-label-text-color',
      '--mat-button-protected-disabled-label-text-color',
      '--mat-icon-button-disabled-icon-color',
    ]) {
      expect(block.style.getPropertyValue(token).trim()).withContext(token).toBe('var(--text-disabled)');
    }
    expect(block.style.getPropertyValue('--mat-form-field-outlined-focus-outline-width').trim()).toBe('3px');
  });
});
