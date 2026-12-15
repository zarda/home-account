import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { CategoryFormDialogComponent } from './category-form-dialog.component';
import { TranslationService } from '../../../../core/services/translation.service';
import { ThemeService } from '../../../../core/services/theme.service';
import {
  AUDIT_SCHEMES,
  type ContrastPart,
  GLYPH_PROBE_COLOURS,
  atExtraLarge,
  channels,
  computedAs,
  expectEachContrastScored,
  expectGlyphSquare,
  expectIconCentred,
  expectIconHeld,
  expectPainted,
  hoverValue,
  paintedBackground,
  paintedColor,
  ratio,
  runAxe,
  settleAnimations,
  summarizeViolations,
  tokenValue,
  withScheme,
  withTheme,
  provideNoMotion,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
} from '../../../../core/services/testing';
import type { Rgb } from '../../../../core/utils/color-contrast.utils';
import {
  CATEGORY_FALLBACK_COLOR,
  CATEGORY_PALETTE,
  Category,
  DEFAULT_EXPENSE_GROUPS,
  DEFAULT_INCOME_GROUPS,
} from '../../../../models';
import en from '../../../../../assets/i18n/en.json';

describe('CategoryFormDialogComponent', () => {
  let fixture: ComponentFixture<CategoryFormDialogComponent>;
  let component: CategoryFormDialogComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<CategoryFormDialogComponent>>;

  const translations: Record<string, string> = {
    'settings.categoryName': 'name-label-t',
    'settings.categoryNamePlaceholder': 'name-placeholder-t',
    'settings.icon': 'icon-label-t',
    'settings.color': 'color-label-t',
    'settings.preview': 'preview-label-t',
    'settings.saveChanges': 'save-changes-t',
    'settings.createCategory': 'create-category-t',
    'settings.iconSelection': 'icon-group-t',
    'settings.colorSelection': 'color-group-t',
    'common.cancel': 'cancel-t',
  };

  async function setup(data: { category?: Category; type: 'expense' | 'income' }): Promise<void> {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    const translationService = jasmine.createSpyObj('TranslationService', ['t']);
    translationService.t.and.callFake((key: string) => translations[key] ?? key);

    await TestBed.configureTestingModule({
      imports: [CategoryFormDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: TranslationService, useValue: translationService },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CategoryFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  describe('translated rendering', () => {
    it('renders every label and section heading through the catalog', async () => {
      await setup({ type: 'expense' });
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('name-label-t');
      expect(text).toContain('icon-label-t');
      expect(text).toContain('color-label-t');
      expect(text).toContain('preview-label-t');
      expect(text).toContain('cancel-t');
    });

    it('translates the name input placeholder', async () => {
      await setup({ type: 'expense' });
      const input = fixture.nativeElement.querySelector('input[matInput]') as HTMLInputElement;
      expect(input.getAttribute('placeholder')).toBe('name-placeholder-t');
    });

    it('gives both groups translated aria-labels', async () => {
      await setup({ type: 'expense' });
      const groups = fixture.nativeElement.querySelectorAll('.icons-grid, .colors-grid');
      expect(Array.from(groups, (el: Element) => el.getAttribute('role'))).toEqual(['group', 'group']);
      const labels = Array.from(groups, (el: Element) => el.getAttribute('aria-label'));
      expect(labels).toEqual(['icon-group-t', 'color-group-t']);
    });

    for (const [grid, selector] of [['icon', '.icon-btn'], ['colour', '.color-btn']] as const) {
      it(`names every ${grid} button through the catalog, and says whether it is pressed`, async () => {
        await setup({ type: 'expense' });
        const buttons = Array.from(fixture.nativeElement.querySelectorAll(selector)) as HTMLButtonElement[];
        const keys = buttons.map(button => button.getAttribute('aria-label') ?? '');
        const catalog = en as unknown as Record<string, Record<string, Record<string, string>>>;
        const english = keys.map(key => {
          const [section, group, leaf] = key.split('.');
          return catalog[section]?.[group]?.[leaf];
        });

        expect(new Set(keys).size).withContext('one name each').toBe(buttons.length);
        expect(english.every(name => typeof name === 'string' && name.length > 0))
          .withContext(`every name resolves in en.json: ${keys.join(', ')}`)
          .toBeTrue();
        expect(buttons.filter(button => button.getAttribute('aria-pressed') === 'true').length)
          .withContext('at most one pressed')
          .toBeLessThanOrEqual(1);
        expect(buttons.every(button => ['true', 'false'].includes(button.getAttribute('aria-pressed') ?? '')))
          .withContext('every button says whether it is pressed')
          .toBeTrue();
      });
    }

    it('moves the pressed state with the pick', async () => {
      await setup({ type: 'expense' });
      component.selectIcon('pets');
      component.selectColor(CATEGORY_PALETTE[2]);
      fixture.detectChanges();

      const pressed = (selector: string) => Array.from(
        fixture.nativeElement.querySelectorAll(`${selector}[aria-pressed="true"]`) as NodeListOf<HTMLElement>,
        button => button.getAttribute('aria-label')
      );
      expect(pressed('.icon-btn')).toEqual(['settings.categoryIconNames.pets']);
      expect(pressed('.color-btn')).toEqual(['settings.categoryColorNames.yellow']);
    });

    it('leaves no button unnamed for axe', async () => {
      await setup({ type: 'expense' });

      const violations = summarizeViolations(await runAxe(fixture.nativeElement));
      expect(violations.filter(line => line.startsWith('button-name'))).toEqual([]);
    });

    it('passes the axe sweep on its dialog surface, title, labels and Cancel scored, in both themes', async () => {
      await setup({ type: 'expense' });
      const host = fixture.nativeElement as HTMLElement;
      const cancel = Array.from(host.querySelectorAll('mat-dialog-actions button')).find(
        button => button.textContent?.trim() === 'cancel-t'
      );
      const words: [Element | null | undefined, string][] = [
        [host.querySelector('.dialog-header-text'), 'title'],
        [host.querySelector('mat-label'), 'name label'],
        ...Array.from(host.querySelectorAll('.section-label'), (label, i): [Element, string] => [
          label,
          `${['icon', 'colour', 'preview'][i]} section label`,
        ]),
        [cancel?.querySelector('.mdc-button__label'), 'Cancel'],
      ];
      expect(words.filter(([part]) => !part).map(([, label]) => label)).withContext('the parts not rendered').toEqual([]);
      expect(words.length).withContext('the title, the name label, three section labels and Cancel').toBe(6);
      host.style.display = 'block';
      host.style.backgroundColor = 'var(--mat-dialog-container-color, var(--mat-sys-surface))';

      for (const scheme of AUDIT_SCHEMES) {
        await withScheme(TestBed.inject(ThemeService), scheme, async () => {
          fixture.detectChanges();
          expect(summarizeViolations(await runAxe(host))).withContext(`${scheme} scheme`).toEqual([]);
          await expectEachContrastScored(words.map(([part, label]): ContrastPart => [part!, `${scheme} ${label}`]));
        });
      }
    });

    it('falls back to the translated name label in the preview when the name is empty', async () => {
      await setup({ type: 'expense' });
      expect(
        (fixture.nativeElement.querySelector('.preview-name') as HTMLElement).textContent!.trim()
      ).toBe('name-label-t');
    });

    it('shows the typed name in the preview once there is one', async () => {
      await setup({ type: 'expense' });
      component.name = 'Coffee';
      fixture.detectChanges();
      expect(
        (fixture.nativeElement.querySelector('.preview-name') as HTMLElement).textContent!.trim()
      ).toBe('Coffee');
    });

    it('labels the submit button per mode: create', async () => {
      await setup({ type: 'expense' });
      expect(fixture.nativeElement.textContent).toContain('create-category-t');
      expect(fixture.nativeElement.textContent).not.toContain('save-changes-t');
    });

    it('labels the submit button per mode: edit', async () => {
      await setup({
        type: 'expense',
        category: { id: 'c1', name: 'Food', icon: 'restaurant', color: '#ef4444', type: 'expense' } as Category,
      });
      expect(fixture.nativeElement.textContent).toContain('save-changes-t');
    });
  });

  describe("an icon option's glyph, as the text size grows", () => {
    const options = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.icon-btn'));
    const glyphOf = (option: HTMLElement) => option.querySelector('mat-icon') as HTMLElement;

    beforeEach(async () => {
      await setup({ type: 'expense' });
    });

    it("draws every option's in a 22px square at the default text size and 1.3 times it at Extra large", () => {
      expect(options().length).withContext('the icon options').toBeGreaterThan(1);
      for (const option of options()) {
        expectGlyphSquare(glyphOf(option), 22, `${option.textContent?.trim()}, default text size`);
      }

      atExtraLarge(fixture);

      for (const option of options()) {
        expectGlyphSquare(glyphOf(option), 28.6, `${option.textContent?.trim()}, Extra large`);
      }
    });

    it('keeps every option its 44px square at Extra large, its glyph whole in its middle', () => {
      atExtraLarge(fixture);

      expect(options().length).withContext('the icon options').toBeGreaterThan(1);
      for (const option of options()) {
        const name = `${option.textContent?.trim()}, Extra large`;
        const box = option.getBoundingClientRect();
        expect([box.width, box.height]).withContext(`${name}: the option's box, px`).toEqual([44, 44]);
        expectIconHeld(option, glyphOf(option), name);
        expectIconCentred(option, glyphOf(option), name);
      }
    });
  });

  describe('save and cancel', () => {
    it('refuses to save a blank name', async () => {
      await setup({ type: 'expense' });
      component.name = '   ';
      component.save();
      expect(dialogRef.close).not.toHaveBeenCalled();
    });

    it('closes with the trimmed name and the selected icon and color', async () => {
      await setup({ type: 'expense' });
      component.name = '  Coffee  ';
      component.selectIcon('local_cafe');
      component.selectColor('#f97316');
      component.save();
      expect(dialogRef.close).toHaveBeenCalledWith({
        name: 'Coffee',
        icon: 'local_cafe',
        color: '#f97316',
      });
    });

    it('cancel closes without a result', async () => {
      await setup({ type: 'expense' });
      component.cancel();
      expect(dialogRef.close).toHaveBeenCalledWith();
    });
  });

  describe('colours, as painted', () => {
    const THEMES = ['light', 'dark'] as const;
    const el = () => fixture.nativeElement as HTMLElement;
    const part = (selector: string) => el().querySelector(selector) as HTMLElement;
    const iconButton = (icon: string) =>
      (Array.from(el().querySelectorAll('.icon-btn')) as HTMLElement[]).find(
        button => button.textContent?.trim() === icon
      ) as HTMLElement;

    beforeEach(async () => {
      await setup({ type: 'expense' });
      el().style.display = 'block';
      el().style.background = 'var(--mat-sys-surface)';
    });

    /** A computed colour as the whole channels it is painted in. */
    function rounded(computed: string): Rgb {
      const [r, g, b] = channels(computed).rgb.map(Math.round);
      return [r, g, b];
    }

    /** Each colour of a computed `box-shadow` list, in the order the layers are declared. */
    const shadowColours = (shadow: string): string[] =>
      Array.from(shadow.matchAll(/(?:rgba?|color)\([^)]*\)/g), match => match[0]);

    it('paints the section labels, the preview name and the preview rule in the theme tokens, in both themes', () => {
      const labels = Array.from(el().querySelectorAll('.section-label')) as HTMLElement[];
      expect(labels.length).withContext('icon, colour and preview').toBe(3);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          labels.forEach((label, i) => expectPainted(label, '--text-secondary', `${theme} section label ${i}`));
          expectPainted(part('.preview-name'), '--text-primary', `${theme} preview name`);
          expect(getComputedStyle(part('.preview-section')).borderTopColor)
            .withContext(`${theme} preview rule`)
            .toBe(tokenValue('--border-primary'));
        });
      }
    });

    it('draws each icon choice on --surface-card behind an edge in --border-primary, its glyph in --text-muted at 3:1 or better at rest and hovered, in both themes', () => {
      const button = iconButton('restaurant');
      const glyph = button.querySelector('mat-icon') as HTMLElement;
      const hovered = hoverValue(button, '.icon-btn', 'background-color');
      expect(hovered).withContext('the hover rule').toBe('var(--surface-icon-selected)');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(getComputedStyle(button).backgroundColor)
            .withContext(`${theme} fill at rest`)
            .toBe(tokenValue('--surface-card', 'background-color'));
          expect(getComputedStyle(button).borderTopColor)
            .withContext(`${theme} edge at rest`)
            .toBe(tokenValue('--border-primary'));
          expectPainted(glyph, '--text-muted', `${theme} glyph at rest`, 3);

          button.style.backgroundColor = hovered;
          try {
            expectPainted(glyph, '--text-muted', `${theme} glyph hovered`, 3);
          } finally {
            button.style.backgroundColor = '';
          }
        });
      }
    });

    it('fills the chosen icon with --surface-icon-selected, as painted, in both themes', () => {
      iconButton('restaurant').click();
      fixture.detectChanges();
      const chosen = el().querySelector('.icon-btn.selected') as HTMLElement;
      expect(chosen?.textContent?.trim()).withContext('the clicked icon is the chosen one').toBe('restaurant');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          const token = tokenValue('--surface-icon-selected', 'background-color');
          expect(getComputedStyle(chosen).backgroundColor).withContext(`${theme} its own fill`).toBe(token);
          expect(paintedBackground(chosen)).withContext(`${theme} as painted`).toEqual(rounded(token));
        });
      }
    });

    /**
     * Every colour a category can take: the picker's palette (a new
     * category's default among them), and the seeded colours and the
     * fallback, which an edited category can carry.
     */
    const everyCategoryColour = (): string[] => [
      ...new Set(
        [
          ...[...DEFAULT_EXPENSE_GROUPS, ...DEFAULT_INCOME_GROUPS].map(group => group.color),
          ...CATEGORY_PALETTE,
          CATEGORY_FALLBACK_COLOR,
        ].map(color => color.toLowerCase())
      ),
    ];

    /** Opens the dialog afresh on a category of `color`, the path that reaches every colour. */
    const setupIn = async (color: string): Promise<void> => {
      TestBed.resetTestingModule();
      await setup({
        type: 'expense',
        category: { id: 'c1', name: 'Food', icon: 'restaurant', color, type: 'expense' } as Category,
      });
    };

    it('draws the preview glyph at AA or better on its tile for every colour a category can take, in both themes', async () => {
      const colours = everyCategoryColour();
      expect(colours.length).toBe(31);
      expect(colours).withContext("a new category's colour").toContain(component.selectedColor.toLowerCase());

      for (const color of colours) {
        await setupIn(color);
        for (const scheme of AUDIT_SCHEMES) {
          withScheme(TestBed.inject(ThemeService), scheme, () => {
            fixture.detectChanges();
            const glyph = part('.preview-item mat-icon');
            const tile = paintedBackground(glyph.parentElement as HTMLElement);
            expect(scheme === 'dark' ? Math.max(...tile) < 128 : Math.min(...tile) > 128)
              .withContext(`${scheme} ${color} tile drawn for the scheme`)
              .toBeTrue();
            expect(ratio(paintedColor(glyph), tile))
              .withContext(`${scheme} ${color} preview glyph on its tile`)
              .toBeGreaterThanOrEqual(4.5);
          });
        }
      }
    });

    it('draws the chosen icon at AA or better on --surface-icon-selected for every colour a category can take, in both themes', async () => {
      const colours = everyCategoryColour();
      expect(colours).toContain(GLYPH_PROBE_COLOURS.light.toLowerCase());
      expect(colours).toContain(GLYPH_PROBE_COLOURS.dark.toLowerCase());

      for (const color of colours) {
        await setupIn(color);
        for (const scheme of AUDIT_SCHEMES) {
          withScheme(TestBed.inject(ThemeService), scheme, () => {
            fixture.detectChanges();
            const chosen = el().querySelector('.icon-btn.selected') as HTMLElement;
            expect(chosen?.textContent?.trim()).withContext(`${scheme} ${color} the chosen icon`).toBe('restaurant');
            const glyph = chosen.querySelector('mat-icon') as HTMLElement;
            expect(paintedBackground(glyph))
              .withContext(`${scheme} ${color} on --surface-icon-selected`)
              .toEqual(rounded(tokenValue('--surface-icon-selected', 'background-color')));
            expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
              .withContext(`${scheme} ${color} chosen icon`)
              .toBeGreaterThanOrEqual(4.5);
          });
        }
      }
    });

    it('draws the check on each chosen swatch at AA or better on the colour it offers, in both themes', () => {
      const swatches = Array.from(el().querySelectorAll('.color-btn')) as HTMLElement[];
      expect(swatches.length).withContext('one swatch per palette colour').toBe(CATEGORY_PALETTE.length);

      swatches.forEach((swatch, i) => {
        const color = CATEGORY_PALETTE[i];
        swatch.click();
        fixture.detectChanges();
        expect(component.selectedColor).withContext(`${color} chosen`).toBe(color);
        const check = swatch.querySelector('mat-icon') as HTMLElement;
        expect(check?.textContent?.trim()).withContext(`${color} check`).toBe('check');

        for (const scheme of AUDIT_SCHEMES) {
          withScheme(TestBed.inject(ThemeService), scheme, () => {
            fixture.detectChanges();
            expect(paintedBackground(check))
              .withContext(`${scheme} ${color} swatch fill`)
              .toEqual(rounded(computedAs(color, 'background-color')));
            expect(ratio(paintedColor(check), paintedBackground(check)))
              .withContext(`${scheme} ${color} check on its swatch`)
              .toBeGreaterThanOrEqual(4.5);
          });
        }
      });
    });

    it('marks the chosen swatch with an edge and a halo in --text-primary at 3:1 or better on the dialog, with a gap of the dialog surface, in both themes', () => {
      const chosen = el().querySelector('.color-btn.selected') as HTMLElement;
      expect(chosen).withContext("a new category's colour is one of the swatches").toBeTruthy();

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          const dialog = paintedBackground(part('.colors-grid'));
          const style = getComputedStyle(chosen);
          const [gap, halo] = shadowColours(style.boxShadow);

          expect(gap)
            .withContext(`${theme} gap, the M3 dialog container's surface the form sits on, so it reads as space and not as a third colour`)
            .toBe(tokenValue('--mat-sys-surface'));
          expect(halo).withContext(`${theme} halo`).toBe(tokenValue('--text-primary'));
          expect(ratio(channels(halo).rgb, dialog))
            .withContext(`${theme} halo on the dialog, which with the edge tells the chosen colour from the others (WCAG 1.4.11)`)
            .toBeGreaterThanOrEqual(3);
          expect(style.borderTopColor).withContext(`${theme} edge`).toBe(tokenValue('--text-primary'));
          expect(ratio(channels(style.borderTopColor).rgb, dialog))
            .withContext(`${theme} edge against the gap`)
            .toBeGreaterThanOrEqual(3);
        });
      }
    });
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await setup({ type: 'expense' });
    await readDialogActions(CategoryFormDialogComponent, { data: { type: 'expense' } }, container => {
      expectSharedRow(actionRowLook(container), 'the category form');
      expectStacked(stackedLook(container), 'the category form');
    });
  });

  it('its way out is a stroked button beside the filled primary', async () => {
    await readDialogActions(CategoryFormDialogComponent, { data: { type: 'expense' } }, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).toEqual(['stroked', 'filled']);
    });
  });
});
