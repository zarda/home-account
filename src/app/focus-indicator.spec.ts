import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { FocusMonitor } from '@angular/cdk/a11y';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatDatepicker, MatDatepickerInput } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { MatStepperModule } from '@angular/material/stepper';
import { MatTabsModule } from '@angular/material/tabs';
import { firstValueFrom } from 'rxjs';
import { provideAppDialogs } from './core/config/dialog.config';
import { TranslationService } from './core/services/translation.service';
import { DialogHeaderComponent } from './shared/components/dialog-header/dialog-header.component';
import { PeriodSelectorComponent } from './shared/components/period-selector/period-selector.component';
import { SidebarComponent } from './shared/layout/sidebar/sidebar.component';
import {
  IndicatorParts,
  PALETTES,
  createTranslationStub,
  expectIndicatorInEveryPalette,
  expectOneRule,
  inPalette,
  keepThePageWhereFound,
  outranks,
  pressKey,
  provideNoMotion,
  cornersCut,
  indicatorCornersCutBy,
  readIndicator,
  selectorsOf,
  specificityOf,
  styleRules,
  tokenValue,
} from './core/services/testing';

/**
 * The rules of the document's sheets with `selector` in their list that
 * declare `prop`: outside any media query, or under the one whose condition
 * holds `media`.
 */
function declaring(selector: string, prop: string, media: string | null = null): CSSStyleRule[] {
  return styleRules()
    .filter(({ media: condition }) => (media === null ? condition === null : !!condition?.includes(media)))
    .map(({ rule }) => rule)
    .filter(rule => selectorsOf(rule.selectorText).includes(selector) && rule.style.getPropertyValue(prop) !== '');
}

/**
 * The surfaces a button sits on, each painted with the tokens of the screen
 * it stands for: a card, the page, and the suffix of an outlined field
 * (every field in the app is one). Every button kind stands on the card,
 * held ones included. The period selector is the real one, with a month
 * chosen: the chip and the filled picker button. The save-search pill, the
 * search suggestions and the pinned pin of an expanded history row are
 * measured on their own templates, in transaction-filters.component.spec.ts
 * and search-answer-history.component.spec.ts.
 */
@Component({
  selector: 'app-focus-surfaces-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, PeriodSelectorComponent],
  template: `
    <div class="card">
      <button mat-icon-button type="button" data-case="icon-on-card" aria-label="Edit">
        <mat-icon>edit</mat-icon>
      </button>
      <button mat-flat-button type="button" data-case="flat">Save</button>
      <button mat-button type="button" data-case="text">Cancel</button>
      <button mat-stroked-button type="button" data-case="stroked">Browse</button>
      <button mat-raised-button type="button" data-case="raised">Donate</button>
      <button mat-fab type="button" data-case="fab" aria-label="Add a transaction">
        <mat-icon>add</mat-icon>
      </button>
      <button mat-mini-fab type="button" data-case="mini-fab" aria-label="Add">
        <mat-icon>add</mat-icon>
      </button>
      <button mat-stroked-button type="button" data-case="held-stroked" [disabled]="true" disabledInteractive>
        Share with…
      </button>
      <button mat-flat-button type="button" data-case="held-flat" [disabled]="true" disabledInteractive>
        Continue
      </button>
      <button mat-button type="button" data-case="held-text" [disabled]="true" disabledInteractive>
        Translate
      </button>
      <mat-form-field appearance="outline">
        <mat-label>API key</mat-label>
        <input matInput type="password" value="key">
        <button mat-icon-button matSuffix type="button" data-case="suffix" aria-label="Remove the API key">
          <mat-icon>close</mat-icon>
        </button>
      </mat-form-field>
    </div>
    <div class="page">
      <button mat-icon-button type="button" data-case="icon-on-page" aria-label="Back">
        <mat-icon>arrow_back</mat-icon>
      </button>
      <app-period-selector />
    </div>
  `,
  styles: `
    .card,
    .page {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      padding: 16px;
    }

    .card {
      background: var(--surface-card);
    }

    .page {
      background: var(--surface-background);
    }
  `,
})
class FocusSurfacesHostComponent {}

/** A dialog drawn with the shared header alone. */
@Component({
  selector: 'app-focus-headered-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogHeaderComponent, MatDialogModule],
  template: `
    <app-dialog-header [titleKey]="data.titleKey" />
    <mat-dialog-content></mat-dialog-content>
  `,
})
class FocusHeaderedDialogComponent {
  readonly data = inject<{ titleKey: string }>(MAT_DIALOG_DATA);
}

/** Each button on the host, by its `data-case`, and what a failure calls it. */
const CASES: readonly (readonly [dataCase: string, label: string])[] = [
  ['icon-on-card', 'an icon button on a card'],
  ['icon-on-page', 'an icon button on the page'],
  ['suffix', "an icon button in a form field's suffix"],
  ['flat', 'a flat button, on its own fill'],
  ['text', 'a text button'],
  ['stroked', 'a stroked button'],
  ['raised', 'a raised button, on its own fill'],
  ['fab', 'the FAB, on its own fill'],
  ['mini-fab', 'the mini FAB, on its own fill'],
];

/**
 * The held buttons on the host, by their `data-case`: disabled, and kept
 * focusable (disabledInteractive) so a keyboard user reaches them and the
 * hint that says why they are held. Material reads their label at 38% of
 * --mat-sys-on-surface, which an indicator in that colour would share.
 */
const HELD_CASES: readonly (readonly [dataCase: string, label: string])[] = [
  ['held-stroked', 'a held stroked button (Share with…, Stop sharing)'],
  ['held-flat', "a held flat button, on its own fill (the wizard's Continue)"],
  ['held-text', 'a held text button (Translate, Retry)'],
];

/** The kinds whose indicator Material draws outside the button, by the class it keys the margin on. */
const OUTSET_KINDS = [
  'mat-mdc-unelevated-button',
  'mat-mdc-raised-button',
  'mat-mdc-outlined-button',
  'mat-tonal-button',
];

describe('the focus indicator of a Material button', () => {
  let fixture: ComponentFixture<FocusSurfacesHostComponent>;
  let host: HTMLElement;
  let opened: MatDialogRef<FocusHeaderedDialogComponent> | undefined;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FocusSurfacesHostComponent, FocusHeaderedDialogComponent],
      providers: [
        provideAppDialogs(),
        provideNoMotion(),
        provideNativeDateAdapter(),
        { provide: TranslationService, useValue: { ...createTranslationStub(), getIntlLocale: () => 'en-US' } },
      ],
    });
    fixture = TestBed.createComponent(FocusSurfacesHostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
    const selector = fixture.debugElement.query(By.directive(PeriodSelectorComponent))
      .componentInstance as PeriodSelectorComponent;
    selector.onMonthSelected(new Date(2026, 2, 15), { close: () => undefined } as unknown as MatDatepicker<Date>);
    fixture.detectChanges();
  });

  afterEach(async () => {
    const ref = opened;
    opened = undefined;
    if (ref) {
      const closed = firstValueFrom(ref.afterClosed());
      ref.close();
      TestBed.tick();
      await closed;
    }
    fixture.destroy();
  });

  describe('from the stylesheet', () => {
    it('shows it on every Material button, in the text colour, 2px wide', () => {
      const rules = declaring('.mat-mdc-button-base', '--mat-focus-indicator-display');
      expectOneRule(rules);
      const read = (prop: string) => rules[0]?.style.getPropertyValue(prop).trim();
      expect(read('--mat-focus-indicator-display')).withContext('shown').toBe('block');
      expect(read('--mat-focus-indicator-border-color')?.toLowerCase())
        .withContext('in the text colour')
        .toBe('currentcolor');
      expect(read('--mat-focus-indicator-border-width')).withContext('2px wide').toBe('2px');
    });

    it('widens it to 3px under high contrast', () => {
      const rules = declaring('.high-contrast .mat-mdc-button-base', '--mat-focus-indicator-border-width');
      expectOneRule(rules);
      expect(rules[0]?.style.getPropertyValue('--mat-focus-indicator-border-width').trim()).toBe('3px');
    });

    it("lays no focus state layer under an icon button's indicator", () => {
      const rules = declaring('.mat-mdc-icon-button', '--mat-icon-button-focus-state-layer-opacity');
      expectOneRule(rules);
      expect(rules[0]?.style.getPropertyValue('--mat-icon-button-focus-state-layer-opacity').trim()).toBe('0');
    });

    it("clears the app's own outline from a focused button at (0,2,0), and leaves forced colours Material's", () => {
      const app = declaring(':focus-visible', 'outline-offset');
      expectOneRule(app);
      const cleared = declaring('.mat-mdc-button-base:focus-visible', 'outline-style', 'forced-colors: none');
      expectOneRule(cleared);
      expect(cleared[0]?.style.getPropertyValue('outline-style')).withContext('no outline').toBe('none');
      expect(specificityOf('.mat-mdc-button-base:focus-visible')).toEqual([0, 2, 0]);
      expect(outranks(specificityOf('.mat-mdc-button-base:focus-visible'), specificityOf(':focus-visible')))
        .withContext("over the app's own outline, whichever sheet comes first")
        .toBeTrue();
      const copies = styleRules().filter(
        ({ rule }) =>
          selectorsOf(rule.selectorText).includes('.mat-mdc-button-base:focus-visible') &&
          rule.style.getPropertyValue('outline-style') !== ''
      );
      expect(
        copies
          .filter(({ media }) => !media?.includes('forced-colors: none'))
          .map(({ media, rule }) => `${media ?? 'no query'}: ${rule.cssText}`)
      )
        .withContext("no copy outside (forced-colors: none), so forced colours keeps Material's outline")
        .toEqual([]);
    });

    for (const kind of OUTSET_KINDS) {
      it(`pulls a ${kind}'s indicator inside it at (0,3,1), over Material's own margin`, () => {
        const ours = `.mat-mdc-button-base.${kind} .mat-focus-indicator::before`;
        const rules = declaring(ours, 'margin');
        expectOneRule(rules);
        expect(rules[0]?.style.getPropertyValue('margin')).toBe('0px');
        expect(specificityOf(ours)).toEqual([0, 3, 1]);
        expectToOutrankMaterial(ours, kind, 'margin');
      });
    }

    it("pulls the FAB's indicator inside it at (0,3,1), on the FAB's own corner", () => {
      const fab = '.mat-mdc-button-base.mat-mdc-fab-base .mat-focus-indicator::before';
      const rules = declaring(fab, 'margin');
      expectOneRule(rules);
      expect(rules[0]?.style.getPropertyValue('margin')).toBe('0px');
      expect(rules[0]?.style.getPropertyValue('border-radius'))
        .toBe('var(--mat-fab-container-shape, var(--mat-sys-corner-large))');
      expect(specificityOf(fab)).toEqual([0, 3, 1]);
      expectToOutrankMaterial(fab, 'mat-mdc-fab-base', 'margin');
      expectToOutrankMaterial(fab, 'mat-mdc-fab-base', 'border-radius');

      const mini = '.mat-mdc-button-base.mat-mdc-mini-fab .mat-focus-indicator::before';
      const small = declaring(mini, 'border-radius');
      expectOneRule(small);
      expect(small[0]?.style.getPropertyValue('border-radius'))
        .toBe('var(--mat-fab-small-container-shape, var(--mat-sys-corner-medium))');
      expect(specificityOf(mini)).toEqual([0, 3, 1]);
      expectToOutrankMaterial(mini, 'mat-mdc-mini-fab', 'border-radius');
    });

    /**
     * Material's own rules that set `prop` on `kind`'s indicator are there,
     * and `ours` outranks each: a later Material that raised its own would
     * take the indicator back outside, or off the FAB's corner.
     */
    function expectToOutrankMaterial(ours: string, kind: string, prop: 'margin' | 'border-radius'): void {
      const theirs = styleRules().flatMap(({ rule }) =>
        rule.style.getPropertyValue(prop) === ''
          ? []
          : selectorsOf(rule.selectorText).filter(
              selector =>
                selector.endsWith(' .mat-focus-indicator::before') &&
                selector.includes(`.${kind}`) &&
                !selector.includes('.mat-mdc-button-base')
            )
      );
      expect(theirs.length).withContext(`Material's own ${prop} for ${kind}`).toBeGreaterThan(0);
      for (const selector of theirs) {
        expect(outranks(specificityOf(ours), specificityOf(selector))).withContext(`over ${selector}`).toBeTrue();
      }
    }
  });

  describe('rendered, in every palette', () => {
    for (const [dataCase, label] of CASES) {
      it(`${label}: inside, in its own text colour, 3:1 or better on what it is drawn over`, () => {
        expectIndicatorInEveryPalette(host.querySelector<HTMLElement>(`[data-case="${dataCase}"]`), label);
      });
    }

    for (const [dataCase, label] of HELD_CASES) {
      it(`${label}: inside, in --mat-sys-on-surface-variant, 3:1 or better on what it is drawn over`, () => {
        const button = host.querySelector<HTMLButtonElement>(`[data-case="${dataCase}"]`);
        expect(button?.getAttribute('aria-disabled')).withContext(`${label}: held`).toBe('true');
        expect(button?.disabled).withContext(`${label}: kept focusable, not natively disabled`).toBeFalse();
        expectIndicatorInEveryPalette(button, label, { colourToken: '--mat-sys-on-surface-variant' });
      });
    }

    it("the FAB's indicator follows the FAB's own corner", () => {
      const fab = host.querySelector('[data-case="fab"]') as HTMLElement;
      expect(readIndicator(fab).corner).toBe(getComputedStyle(fab).borderTopLeftRadius);
    });

    it("the mini FAB's indicator follows the mini FAB's own corner, not the FAB's", () => {
      const mini = host.querySelector('[data-case="mini-fab"]') as HTMLElement;
      const fab = host.querySelector('[data-case="fab"]') as HTMLElement;
      const corner = getComputedStyle(mini).borderTopLeftRadius;
      expect(corner)
        .withContext("the mini FAB's corner, apart from the FAB's")
        .not.toBe(getComputedStyle(fab).borderTopLeftRadius);
      expect(readIndicator(mini).corner).toBe(corner);
    });

    it('the clear button on the period chip: inside, in its own text colour, 3:1 or better on the chip', () => {
      expectIndicatorInEveryPalette(
        host.querySelector<HTMLElement>('app-period-selector .period-chip .clear-btn'),
        'the clear button on the period chip'
      );
    });

    it('the period picker button while a month is chosen: inside, in its own text colour, 3:1 or better on its fill', () => {
      const picker = host.querySelector<HTMLElement>('app-period-selector .picker-btn');
      expect(picker?.classList.contains('active')).withContext('the picker is filled').toBeTrue();
      expectIndicatorInEveryPalette(picker, 'the filled period picker button');
    });

    it("the close button of a dialog's header: inside, in its own text colour, 3:1 or better on the dialog", async () => {
      const ref = TestBed.inject(MatDialog).open(FocusHeaderedDialogComponent, { data: { titleKey: 'common.edit' } });
      opened = ref;
      TestBed.tick();
      await firstValueFrom(ref.afterOpened());
      TestBed.tick();
      const container = document.getElementById(ref.id);
      expectIndicatorInEveryPalette(
        container?.querySelector<HTMLElement>('.dialog-header-close') ?? null,
        "the close button of a dialog's header"
      );
    });
  });
});

/** Somewhere for the sidebar's Dashboard link to land, so it reads as the active one. */
@Component({ selector: 'app-focus-stub-page', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
class FocusStubPageComponent {}

/**
 * Every other Material control the app holds, on the surface each stands on:
 * a card for the chips, tabs, switches, the slider, checkboxes, radios, button
 * toggles, the stepper and the expansion panels; the shell's own sidebar for its
 * links; a menu's, a select's and a datepicker's own panel for their items,
 * options and day, month and year cells. Each in the states that change the
 * colour its indicator is drawn in or what it is drawn over: picked or not,
 * on or off, the active tab, the selected step, the expanded panel, the
 * active link, the selected day, month, year and option. The day is in a
 * month far from today, so no cell of its month carries today's outline
 * whenever the spec runs; today's own cell is read in a picker opened on
 * today's month, and the month or year read beside the chosen one is never
 * today's.
 *
 * Each shows the indicator a Material button does, from the buttons' own
 * rule, drawn where Material places it, over the tint Material lays
 * for focus, and read with that tint on: a control's tint would go only where
 * it took the indicator under 3:1, and none does. These are focused through
 * FocusMonitor with the keyboard as the origin, as the classes and `:focus`
 * their tints key on need; a keyboard-active option never takes focus, and
 * shows its indicator by its active class, which Material sets on any open,
 * by the mouse or a touch too. A day cell's indicator is pulled
 * inside the day's circle: Material draws it past the circle, where the chosen
 * day's on-primary colour meets the calendar's own surface (1.22:1, dark
 * 1.10:1). Its round corner is set at the app's own weight too: Material's
 * ties with the 4px corner every indicator takes, so which one shows would
 * rest on which of Material's sheets loads last, and a square's corners would
 * stand off the circle there. A switch's round indicator crosses its track. On the primary
 * track of a switch that is on, no one colour reads 3:1 there and on the page
 * alike (the line read 2.42:1 on the track, dark 1.27:1, tint or none), so a
 * band in --mat-sys-on-primary, the colour Material sets on primary, is laid
 * inside the line: the line reads on the page, the band on the track. The
 * slider is discrete, as the budget's alert is, and its round indicator about
 * the thumb crosses the primary track before the thumb and the tip of the
 * primary value bubble it shows on focus (the line read 2.34:1 there, dark
 * 1.54), so the same band is laid inside it.
 */
@Component({
  selector: 'app-focus-controls-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatChipsModule,
    MatDatepicker,
    MatDatepickerInput,
    MatExpansionModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatRadioModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatSliderModule,
    MatStepperModule,
    MatTabsModule,
    SidebarComponent,
  ],
  template: `
    <div class="card">
      <mat-chip-listbox aria-label="Kind" value="receipt">
        <mat-chip-option value="receipt" data-case="chip-picked">Receipt</mat-chip-option>
        <mat-chip-option value="statement" data-case="chip">Statement</mat-chip-option>
      </mat-chip-listbox>
      <mat-tab-group>
        <mat-tab label="Overview">Overview</mat-tab>
        <mat-tab label="Trends">Trends</mat-tab>
      </mat-tab-group>
      <mat-slide-toggle data-case="switch-on" [checked]="true">Remind me</mat-slide-toggle>
      <mat-slide-toggle data-case="switch-off">Weekly recap</mat-slide-toggle>
      <mat-slider min="50" max="100" step="5" discrete data-case="slider">
        <input matSliderThumb value="80" aria-label="Alert at">
      </mat-slider>
      <mat-checkbox data-case="checkbox-on" [checked]="true">Include receipts</mat-checkbox>
      <mat-checkbox data-case="checkbox-off">Include notes</mat-checkbox>
      <mat-radio-group aria-label="Format" value="csv">
        <mat-radio-button value="csv" data-case="radio-on">CSV</mat-radio-button>
        <mat-radio-button value="pdf" data-case="radio-off">PDF</mat-radio-button>
      </mat-radio-group>
      <mat-button-toggle-group aria-label="Type" value="expense">
        <mat-button-toggle value="expense" data-case="toggle-on">Expense</mat-button-toggle>
        <mat-button-toggle value="income" data-case="toggle-off">Income</mat-button-toggle>
      </mat-button-toggle-group>
      <mat-stepper>
        <mat-step label="Upload">Upload</mat-step>
        <mat-step label="Review">Review</mat-step>
      </mat-stepper>
      <mat-accordion>
        <mat-expansion-panel [expanded]="true" data-case="panel-open">
          <mat-expansion-panel-header><mat-panel-title>Preferences</mat-panel-title></mat-expansion-panel-header>
          <p>Theme</p>
        </mat-expansion-panel>
        <mat-expansion-panel data-case="panel-closed">
          <mat-expansion-panel-header><mat-panel-title>Categories</mat-panel-title></mat-expansion-panel-header>
          <p>Food</p>
        </mat-expansion-panel>
      </mat-accordion>
      <button mat-button type="button" [matMenuTriggerFor]="menu" data-case="menu-trigger">Custom</button>
      <mat-menu #menu="matMenu">
        <button mat-menu-item type="button">Pick a day</button>
        <button mat-menu-item type="button">Select month</button>
      </mat-menu>
      <mat-form-field appearance="outline">
        <mat-label>Category</mat-label>
        <mat-select value="food" data-case="select">
          <mat-option value="food">Food</mat-option>
          <mat-option value="travel">Travel</mat-option>
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>Date</mat-label>
        <input matInput [matDatepicker]="picker" [value]="day">
        <mat-datepicker #picker />
      </mat-form-field>
    </div>
    <app-sidebar />
  `,
  styles: `
    .card {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      padding: 16px;
      background: var(--surface-card);
    }
  `,
})
class FocusControlsHostComponent {
  readonly day = new Date(2025, 2, 12);
}

/**
 * The selector each control's indicator tokens are set on in styles.scss,
 * and what a failure calls it.
 */
const CONTROL_SELECTORS: readonly (readonly [selector: string, label: string])[] = [
  ['.mat-mdc-chip', 'a chip'],
  ['.mat-mdc-menu-item', 'a menu item'],
  ['.mat-mdc-tab', 'a tab'],
  ['.mat-mdc-slide-toggle', 'a switch'],
  ['.mat-mdc-slider', 'a slider'],
  ['.mat-mdc-checkbox', 'a checkbox'],
  ['.mat-mdc-radio-button', 'a radio button'],
  ['.mat-button-toggle', 'a button toggle'],
  ['.mat-step-header', 'a step header'],
  ['.mat-mdc-list-item', "a sidebar link (the nav list's item)"],
  ['.mat-expansion-panel-header', 'an expansion panel header'],
  ['.mat-calendar-body-cell', "a datepicker's day, month or year cell"],
  ['.mat-mdc-option', "a select's or autocomplete's option"],
];

/**
 * The element each control takes focus on where Material clears the app's
 * `:focus-visible` outline with a rule of the same weight, (0,1,0), so which
 * of the two wins rests on which sheet comes last: Material's in the app, the
 * app's in Karma. The app clears it there itself at (0,2,0), on the buttons'
 * own clear, so one look holds in either order. A menu item and a sidebar
 * link need none, Material's own being (0,2,0); a checkbox and a radio take
 * focus on an input Material paints at opacity 0; an option never takes it.
 */
const OUTLINE_CLEARED: readonly (readonly [selector: string, label: string])[] = [
  ['.mdc-evolution-chip__action', "a chip's action"],
  ['.mat-mdc-tab', 'a tab'],
  ['.mdc-switch', "a switch's button"],
  ['.mat-button-toggle-button', "a button toggle's button"],
  ['.mat-step-header', 'a step header'],
  ['.mat-expansion-panel-header', 'an expansion panel header'],
  ['.mat-calendar-body-cell', "a datepicker's day, month or year cell"],
];

describe('the focus indicator of other Material controls', () => {
  let fixture: ComponentFixture<FocusControlsHostComponent>;
  let host: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [FocusControlsHostComponent],
      providers: [
        provideNoMotion(),
        provideNativeDateAdapter(),
        provideRouter([{ path: 'dashboard', component: FocusStubPageComponent }]),
        { provide: TranslationService, useValue: createTranslationStub() },
      ],
    });
    fixture = TestBed.createComponent(FocusControlsHostComponent);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/dashboard');
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    fixture.destroy();
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  /** Focuses `target` as a key press does: FocusMonitor records the keyboard as where focus came from. */
  function focusByKeyboard(target: HTMLElement | null): void {
    expect(target).withContext('the element to focus').toBeTruthy();
    if (!target) return;
    TestBed.inject(FocusMonitor).focusVia(target, 'keyboard');
    fixture.detectChanges();
    expect(document.activeElement).withContext('focus, where the key took it').toBe(target);
  }

  /** The element a case names by `data-case`, under the host. */
  const byCase = (dataCase: string) => host.querySelector<HTMLElement>(`[data-case="${dataCase}"]`);

  /** Reads `control` in every palette with `parts`, under `label`. */
  function expectShown(control: HTMLElement | null, label: string, parts: (control: HTMLElement) => IndicatorParts): void {
    expect(control).withContext(label).toBeTruthy();
    if (!control) return;
    expectIndicatorInEveryPalette(control, label, { parts: parts(control) });
  }

  /** The element under `root` that `selector` names, failing the case where there is none. */
  function part(root: Element, selector: string): Element {
    const found = root.matches(selector) ? root : root.querySelector(selector);
    expect(found).withContext(`${selector} under ${root.tagName.toLowerCase()}`).not.toBeNull();
    return found ?? root;
  }

  describe('from the stylesheet', () => {
    for (const [selector, label] of CONTROL_SELECTORS) {
      it(`${label}: shown, in the text colour, 2px wide, 3px under high contrast (${selector})`, () => {
        const rules = declaring(selector, '--mat-focus-indicator-display');
        expectOneRule(rules);
        const read = (prop: string) => rules[0]?.style.getPropertyValue(prop).trim();
        expect(read('--mat-focus-indicator-display')).withContext('shown').toBe('block');
        expect(read('--mat-focus-indicator-border-color')?.toLowerCase())
          .withContext('in the text colour')
          .toBe('currentcolor');
        expect(read('--mat-focus-indicator-border-width')).withContext('2px wide').toBe('2px');
        expect(rules[0]?.selectorText).withContext("on the buttons' own rule").toContain('.mat-mdc-button-base');

        const wide = declaring(`.high-contrast ${selector}`, '--mat-focus-indicator-border-width');
        expectOneRule(wide);
        expect(wide[0]?.style.getPropertyValue('--mat-focus-indicator-border-width').trim())
          .withContext('3px under high contrast')
          .toBe('3px');
      });
    }

    for (const [target, label] of OUTLINE_CLEARED) {
      it(`${label}: the app's own outline gives way at (0,2,0) whichever sheet comes first, outside forced colours (${target}:focus-visible)`, () => {
        const focused = `${target}:focus-visible`;
        const cleared = declaring(focused, 'outline-style', 'forced-colors: none');
        expectOneRule(cleared);
        expect(cleared[0]?.style.getPropertyValue('outline-style')).withContext('no outline').toBe('none');
        expect(cleared[0]?.selectorText)
          .withContext("on the buttons' own clear")
          .toContain('.mat-mdc-button-base:focus-visible');
        expect(specificityOf(focused)).toEqual([0, 2, 0]);
        expect(outranks(specificityOf(focused), specificityOf(':focus-visible')))
          .withContext("over the app's own outline, whichever sheet comes first")
          .toBeTrue();
        const copies = styleRules().filter(
          ({ rule }) =>
            selectorsOf(rule.selectorText).includes(focused) && rule.style.getPropertyValue('outline-style') !== ''
        );
        expect(
          copies
            .filter(({ media }) => !media?.includes('forced-colors: none'))
            .map(({ media, rule }) => `${media ?? 'no query'}: ${rule.cssText}`)
        )
          .withContext('no copy outside (forced-colors: none), so forced colours keep what Material draws')
          .toEqual([]);
      });
    }

    it("pulls a day cell's indicator inside the day's circle at (0,2,1), over Material's own margin", () => {
      const picker = fixture.debugElement.query(By.directive(MatDatepicker)).injector.get(MatDatepicker);
      picker.open();
      fixture.detectChanges();
      TestBed.tick();
      const ours = '.mat-calendar-body-cell .mat-focus-indicator::before';
      const rules = declaring(ours, 'margin');
      expectOneRule(rules);
      expect(rules[0]?.style.getPropertyValue('margin')).toBe('0px');
      expect(specificityOf(ours)).toEqual([0, 2, 1]);
      const theirs = styleRules().flatMap(({ rule }) =>
        rule.style.getPropertyValue('margin') === ''
          ? []
          : selectorsOf(rule.selectorText).filter(
              selector => selector.endsWith('::before') && selector.includes('.mat-calendar-body-cell-content')
            )
      );
      expect(theirs.length).withContext("Material's own margin for a day cell's indicator").toBeGreaterThan(0);
      for (const selector of theirs) {
        expect(outranks(specificityOf(ours), specificityOf(selector))).withContext(`over ${selector}`).toBeTrue();
      }
      picker.close();
    });

    it("rounds a cell's indicator at (0,2,1), over Material's round corner for it and the 4px one every indicator takes, which tie at (0,1,1)", () => {
      const picker = fixture.debugElement.query(By.directive(MatDatepicker)).injector.get(MatDatepicker);
      picker.open();
      fixture.detectChanges();
      TestBed.tick();
      const ours = '.mat-calendar-body-cell .mat-focus-indicator::before';
      const rules = declaring(ours, 'border-radius');
      expectOneRule(rules);
      expect(rules[0]?.style.getPropertyValue('border-radius')).withContext('round').toBe('50%');
      expect(specificityOf(ours)).toEqual([0, 2, 1]);
      const theirs = styleRules().flatMap(({ rule }) =>
        rule.style.getPropertyValue('border-radius') === ''
          ? []
          : selectorsOf(rule.selectorText).filter(
              selector =>
                selector === '.mat-focus-indicator::before' ||
                (selector.endsWith('::before') && selector.includes('.mat-calendar-body-cell-content'))
            )
      );
      expect(theirs).withContext('the corner every indicator takes').toContain('.mat-focus-indicator::before');
      expect(theirs).withContext("Material's round corner for a cell's").toContain('.mat-calendar-body-cell-content::before');
      for (const selector of theirs) {
        expect(outranks(specificityOf(ours), specificityOf(selector))).withContext(`over ${selector}`).toBeTrue();
      }
      picker.close();
    });

    /** The indicators that lay an on-primary band inside their line, and what a failure calls each. */
    const BANDED: readonly (readonly [selector: string, label: string])[] = [
      ['.mdc-switch--selected .mat-focus-indicator::before', 'a switch that is on'],
      ['.mdc-slider__thumb .mat-focus-indicator::before', "a slider's thumb"],
    ];

    for (const [ours, label] of BANDED) {
      it(`${label}: a band in on-primary inside its indicator, as wide as the line, at (0,2,1), where Material lays no shadow of its own`, () => {
        const rules = declaring(ours, 'box-shadow');
        expectOneRule(rules);
        expect(rules[0]?.style.getPropertyValue('box-shadow').trim())
          .withContext('inset, no offset or blur, the width of the line, in on-primary')
          .toBe('inset 0 0 0 var(--mat-focus-indicator-border-width) var(--mat-sys-on-primary)');
        expect(specificityOf(ours)).toEqual([0, 2, 1]);
        const theirs = styleRules().flatMap(({ rule }) =>
          rule.style.getPropertyValue('box-shadow') === ''
            ? []
            : selectorsOf(rule.selectorText).filter(
                selector => !BANDED.some(([band]) => band === selector) && selector.endsWith('.mat-focus-indicator::before')
              )
        );
        expect(theirs).withContext('another shadow on a focus indicator, whichever sheet comes first').toEqual([]);
      });
    }

    it("a chip with a trailing action, a tag with its remove: its label places no indicator at (0,4,0), over Material's own (0,3,0), so the chip holds it whichever sheet comes first", () => {
      const ours = '.mat-mdc-chip.mdc-evolution-chip.mdc-evolution-chip--with-trailing-action .mat-mdc-chip-action-label';
      const rules = declaring(ours, 'position');
      expectOneRule(rules);
      expect(rules[0]?.style.getPropertyValue('position')).withContext('in flow, no containing block').toBe('static');
      expect(specificityOf(ours)).toEqual([0, 4, 0]);
      const theirs = styleRules().flatMap(({ rule }) =>
        rule.style.getPropertyValue('position') === ''
          ? []
          : selectorsOf(rule.selectorText).filter(
              selector => selector !== ours && selector.endsWith('.mat-mdc-chip-action-label')
            )
      );
      expect(theirs.length).withContext("Material's own position for a chip's label").toBeGreaterThan(0);
      for (const selector of theirs) {
        expect(outranks(specificityOf(ours), specificityOf(selector))).withContext(`over ${selector}`).toBeTrue();
      }
    });

    it("a sidebar link: in forced colours its indicator is drawn 4px inside the link, 2px clear of the outline that marks the page's own link", () => {
      const ours = '.mat-mdc-list-item > .mat-focus-indicator::before';
      const rules = declaring(ours, 'margin', 'forced-colors: active');
      expectOneRule(rules);
      expect(rules[0]?.style.getPropertyValue('margin')).toBe('4px');
      expect(declaring(ours, 'margin'))
        .withContext("outside forced colours it keeps Material's place, at the link's edge")
        .toEqual([]);
      const marker = styleRules().filter(
        ({ media, rule }) =>
          !!media?.includes('forced-colors: active') &&
          selectorsOf(rule.selectorText).some(selector => selector.startsWith('.nav-item.active')) &&
          rule.style.getPropertyValue('outline-offset') !== ''
      );
      expectOneRule(marker.map(({ rule }) => rule));
      const offset = parseFloat(marker[0]?.rule.style.getPropertyValue('outline-offset') ?? '');
      expect(offset).withContext("the marker's outline, drawn inside the link").toBeLessThanOrEqual(0);
      expect(parseFloat(rules[0]?.style.getPropertyValue('margin') ?? ''))
        .withContext(`the indicator's outer edge, against the marker's inner edge ${-offset}px inside the link`)
        .toBeGreaterThanOrEqual(-offset + 2);
    });
  });

  describe('rendered, focused by the keyboard, in every palette', () => {
    const chipParts = (chip: HTMLElement): IndicatorParts => ({
      indicator: part(chip, '.mat-mdc-chip-primary-focus-indicator'),
      layer: part(chip, '.mat-mdc-chip-focus-overlay'),
      layerPart: '',
    });

    it('a chip, picked or not: shown, in its own text colour, 3:1 on its surface', () => {
      for (const [dataCase, state] of [['chip-picked', 'picked'], ['chip', 'not picked']] as const) {
        const chip = byCase(dataCase);
        focusByKeyboard(chip?.querySelector<HTMLElement>('.mdc-evolution-chip__action--primary') ?? null);
        expectShown(chip, `a chip, ${state}`, chipParts);
      }
    });

    it('a menu item, the menu opened by the keyboard: shown, in its own text colour, 3:1 on the menu', () => {
      const trigger = byCase('menu-trigger');
      focusByKeyboard(trigger);
      pressKey(trigger!, 'Enter', { legacyKeyCode: true });
      fixture.detectChanges();
      TestBed.tick();
      const item = document.querySelector<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item');
      expect(document.activeElement).withContext('focus, on the first item').toBe(item);
      expect(item?.classList).withContext('focused by the keyboard').toContain('cdk-keyboard-focused');
      expectShown(item, 'a menu item', control => ({ indicator: control, layer: control, layerPart: '' }));
      fixture.debugElement.query(By.directive(MatMenuTrigger)).injector.get(MatMenuTrigger).closeMenu();
    });

    it('a tab, active or not: shown, in its own text colour, 3:1 on its surface', () => {
      const tabs = [...host.querySelectorAll<HTMLElement>('.mat-mdc-tab')];
      expect(tabs.length).withContext('two tabs').toBe(2);
      for (const [tab, state] of [[tabs[0], 'active'], [tabs[1], 'not active']] as const) {
        focusByKeyboard(tab ?? null);
        expectShown(tab ?? null, `a tab, ${state}`, control => ({
          indicator: control,
          layer: part(control, '.mdc-tab__ripple'),
          layerPart: '::before',
        }));
      }
    });

    /**
     * A switch's parts: the round indicator on its handle, under the tint
     * Material lays over it, and, where `overTrack`, the track it crosses,
     * read by the part that paints the track's fill in its state.
     */
    const switchParts = (control: HTMLElement, overTrack: boolean): IndicatorParts => {
      const on = !!control.querySelector('.mdc-switch--selected');
      return {
        indicator: part(control, '.mat-mdc-slide-toggle-ripple'),
        layer: part(control, '.mdc-switch__ripple'),
        layerPart: '::after',
        crosses: overTrack ? [{ element: part(control, '.mdc-switch__track'), part: on ? '::after' : '::before' }] : [],
      };
    };

    it('a switch, off: shown, in its own text colour, 3:1 on the page round its handle and on its track', () => {
      const toggle = byCase('switch-off');
      focusByKeyboard(toggle?.querySelector<HTMLElement>('button.mdc-switch') ?? null);
      expectShown(toggle, 'a switch, off', control => switchParts(control, true));
    });

    it('a switch, on: shown, in its own text colour, 3:1 on the page round its handle by its line and on its primary track by the on-primary band inside it', () => {
      const toggle = byCase('switch-on');
      focusByKeyboard(toggle?.querySelector<HTMLElement>('button.mdc-switch') ?? null);
      expectShown(toggle, 'a switch, on', control => switchParts(control, true));
      if (!toggle) return;
      for (const palette of PALETTES) {
        inPalette(palette.classes, () => {
          const at = `a switch, on, ${palette.name}`;
          const reading = readIndicator(toggle, switchParts(toggle, true));
          expect(reading.band).withContext(`${at}: the band, in on-primary`).toBe(tokenValue('--mat-sys-on-primary'));
          expect(reading.bandWidth).withContext(`${at}: the band, as wide as the line`).toBe(reading.width);
          const [page, track] = reading.scores;
          expect(reading.scores.length).withContext(`${at}: the page round the handle, and the track`).toBe(2);
          expect(page?.line).withContext(`${at}: the line, on the page`).toBeGreaterThanOrEqual(3);
          expect(track?.band).withContext(`${at}: the band, on the track under the tint`).toBeGreaterThanOrEqual(3);
        });
      }
    });

    /**
     * A slider thumb's parts: the round indicator about its knob, under the
     * focus tint Material lays over it, and the boxes it is drawn across:
     * the inactive track past the thumb, and the value bubble a discrete
     * slider shows on focus, whose tip reaches down over the indicator's top.
     * The active track before the thumb is painted by its top border, which
     * a cross does not read, in the bubble's own primary, so the bubble's
     * reading stands for it.
     */
    const sliderParts = (control: HTMLElement): IndicatorParts => {
      const thumb = part(control, '.mdc-slider__thumb');
      return {
        indicator: part(thumb, ':scope > .mat-focus-indicator'),
        layer: part(thumb, '.mat-mdc-slider-focus-ripple'),
        layerPart: '',
        crosses: [
          { element: part(control, '.mdc-slider__track--inactive'), part: '' },
          { element: part(thumb, '.mdc-slider__value-indicator'), part: '' },
        ],
      };
    };

    it("a slider's thumb, discrete as the budget's alert is: shown, in its own text colour, 3:1 on the page round the thumb and on the inactive track by its line, and on the primary track and value bubble by the on-primary band inside it", () => {
      const slider = byCase('slider');
      focusByKeyboard(slider?.querySelector<HTMLElement>('input.mdc-slider__input') ?? null);
      expectShown(slider, "a slider's thumb", sliderParts);
      if (!slider) return;
      const parts = sliderParts(slider);
      const bubble = part(slider, '.mdc-slider__value-indicator');
      const line = parts.indicator.getBoundingClientRect();
      expect(bubble.getBoundingClientRect().bottom)
        .withContext("the value bubble's tip, px, against the indicator's top: drawn across it")
        .toBeGreaterThan(line.top + 4);
      for (const palette of PALETTES) {
        inPalette(palette.classes, () => {
          const at = `a slider's thumb, ${palette.name}`;
          expect(getComputedStyle(part(slider, '.mdc-slider__track--active_fill')).borderTopColor)
            .withContext(`${at}: the active track, in the bubble's fill`)
            .toBe(getComputedStyle(bubble).backgroundColor);
          const reading = readIndicator(slider, parts);
          expect(reading.band).withContext(`${at}: the band, in on-primary`).toBe(tokenValue('--mat-sys-on-primary'));
          expect(reading.bandWidth).withContext(`${at}: the band, as wide as the line`).toBe(reading.width);
          const [page, track, tip] = reading.scores;
          expect(reading.scores.length).withContext(`${at}: the page round the thumb, the inactive track and the bubble`).toBe(3);
          expect(page?.line).withContext(`${at}: the line, on the page`).toBeGreaterThanOrEqual(3);
          expect(track?.line).withContext(`${at}: the line, on the inactive track`).toBeGreaterThanOrEqual(3);
          expect(tip?.band).withContext(`${at}: the band, on the bubble and the active track under the tint`).toBeGreaterThanOrEqual(3);
        });
      }
    });

    it("a slider's thumb shows it after a mouse click too, as Material marks the thumb focused whatever moved focus there", () => {
      const slider = byCase('slider');
      const input = slider?.querySelector<HTMLElement>('input.mdc-slider__input') ?? null;
      expect(input).withContext("the slider's input").not.toBeNull();
      if (!slider || !input) return;
      TestBed.inject(FocusMonitor).focusVia(input, 'mouse');
      fixture.detectChanges();
      expect(document.activeElement).withContext('focus, on the input the mouse moved it to').toBe(input);
      expect(part(slider, '.mdc-slider__thumb').classList)
        .withContext("the thumb, marked focused by Material's own focus listener, which reads no origin")
        .toContain('mdc-slider__thumb--focused');
      const reading = readIndicator(slider, sliderParts(slider));
      expect(reading.content).withContext("the indicator's show rule holds").toBe('""');
      expect(reading.display).withContext('shown').toBe('block');
    });

    it('a checkbox, checked or not: shown, in its own text colour, 3:1 on its surface', () => {
      for (const [dataCase, state] of [['checkbox-on', 'checked'], ['checkbox-off', 'not checked']] as const) {
        const box = byCase(dataCase);
        focusByKeyboard(box?.querySelector<HTMLElement>('input.mdc-checkbox__native-control') ?? null);
        expectShown(box, `a checkbox, ${state}`, control => ({
          indicator: part(control, '.mat-mdc-checkbox-ripple'),
          layer: part(control, '.mdc-checkbox__ripple'),
          layerPart: '',
        }));
      }
    });

    const radioParts = (control: HTMLElement): IndicatorParts => ({
      indicator: part(control, '.mat-radio-ripple'),
      layer: part(control, '.mdc-radio__background'),
      layerPart: '::before',
    });

    it('a radio button, chosen or not: shown, in its own text colour, 3:1 on its surface', () => {
      for (const [dataCase, state] of [['radio-on', 'chosen'], ['radio-off', 'not chosen']] as const) {
        const radio = byCase(dataCase);
        focusByKeyboard(radio?.querySelector<HTMLElement>('input.mdc-radio__native-control') ?? null);
        expectShown(radio, `a radio button, ${state}`, radioParts);
      }
    });

    it('a radio button shows it after a mouse click too, as Material keys it on any focus (decided)', () => {
      const radio = byCase('radio-off');
      const input = radio?.querySelector<HTMLElement>('input.mdc-radio__native-control') ?? null;
      expect(input).withContext("the radio's input").not.toBeNull();
      if (!radio || !input) return;
      TestBed.inject(FocusMonitor).focusVia(input, 'mouse');
      fixture.detectChanges();
      expect(radio.classList).withContext('focused by the mouse').toContain('cdk-mouse-focused');
      const reading = readIndicator(radio, radioParts(radio));
      expect(reading.content).withContext("the indicator's show rule holds").toBe('""');
      expect(reading.display).withContext('shown').toBe('block');
    });

    it('a button toggle, checked or not: shown, in its own text colour, 3:1 on its surface', () => {
      for (const [dataCase, state] of [['toggle-on', 'checked'], ['toggle-off', 'not checked']] as const) {
        const toggle = byCase(dataCase);
        focusByKeyboard(toggle?.querySelector<HTMLElement>('button.mat-button-toggle-button') ?? null);
        expectShown(toggle, `a button toggle, ${state}`, control => ({
          indicator: part(control, 'button.mat-button-toggle-button'),
          layer: part(control, '.mat-button-toggle-focus-overlay'),
          layerPart: '',
        }));
      }
    });

    it('a step header, selected or not: shown, in its own text colour, 3:1 on its surface', () => {
      const headers = [...host.querySelectorAll<HTMLElement>('mat-step-header')];
      expect(headers.length).withContext('two step headers').toBe(2);
      for (const [header, state] of [[headers[0], 'selected'], [headers[1], 'not selected']] as const) {
        focusByKeyboard(header ?? null);
        expectShown(header ?? null, `a step header, ${state}`, control => ({
          indicator: part(control, '.mat-step-header-ripple'),
          layer: control,
          layerPart: '',
        }));
      }
    });

    it("a sidebar link, the page's or another: shown, in its own text colour, 3:1 on the sidebar", () => {
      const links = [...host.querySelectorAll<HTMLElement>('app-sidebar a.nav-item')];
      const active = links.find(link => link.classList.contains('active')) ?? null;
      const other = links.find(link => !link.classList.contains('active')) ?? null;
      expect(active).withContext("the page's own link, Dashboard").not.toBeNull();
      for (const [link, state] of [[active, "the page's own"], [other, 'another']] as const) {
        focusByKeyboard(link);
        expectShown(link, `a sidebar link, ${state}`, control => ({
          indicator: part(control, ':scope > .mat-focus-indicator'),
          layer: control,
          layerPart: '::before',
        }));
      }
    });

    it('an expansion panel header, open or closed: shown, in its own text colour, 3:1 on its surface', () => {
      for (const [dataCase, state] of [['panel-open', 'open'], ['panel-closed', 'closed']] as const) {
        const header = byCase(dataCase)?.querySelector<HTMLElement>('mat-expansion-panel-header') ?? null;
        focusByKeyboard(header);
        expectShown(header, `an expansion panel header, ${state}`, control => ({
          indicator: control,
          layer: control,
          layerPart: '',
        }));
      }
    });

    it("loses no corner to its group's or its panel's rounding: a toggle group's first and last segment, and a panel's header open or closed", () => {
      const read: [string, HTMLElement | null, Element | null][] = [];
      for (const dataCase of ['toggle-on', 'toggle-off']) {
        const button = byCase(dataCase)?.querySelector<HTMLElement>('button.mat-button-toggle-button') ?? null;
        read.push([`the toggle ${dataCase}`, button, button]);
      }
      for (const dataCase of ['panel-open', 'panel-closed']) {
        const header = byCase(dataCase)?.querySelector<HTMLElement>('mat-expansion-panel-header') ?? null;
        read.push([`the header of ${dataCase}`, header, header]);
      }
      for (const [label, control, indicator] of read) {
        expect(control).withContext(label).not.toBeNull();
        if (!control || !indicator) continue;
        focusByKeyboard(control);
        fixture.detectChanges();
        expect(getComputedStyle(indicator, '::before').content).withContext(`${label}: its indicator, shown`).toBe('""');
        expect(indicatorCornersCutBy(indicator)).withContext(`${label}: corners a rounded ancestor cuts`).toEqual([]);
      }
    });

    it('reads a square line in a round clip as cut at each corner, and a line rounded with it as whole', () => {
      const clip = { left: 0, top: 0, right: 100, bottom: 40, radii: [12, 12, 12, 12] as const };
      expect(cornersCut(clip, { left: 0, top: 0, right: 100, bottom: 40, radii: [0, 0, 0, 0] }))
        .toEqual(['top left', 'top right', 'bottom right', 'bottom left']);
      expect(cornersCut(clip, { left: 0, top: 0, right: 100, bottom: 40, radii: [12, 12, 12, 12] })).toEqual([]);
      expect(cornersCut(clip, { left: 4, top: 4, right: 96, bottom: 36, radii: [8, 8, 8, 8] })).toEqual([]);
      expect(cornersCut(clip, { left: 0, top: 0, right: 50, bottom: 40, radii: [4, 0, 0, 4] })).toEqual(['top left', 'bottom left']);
    });

    const cellParts = (control: HTMLElement): IndicatorParts => {
      const content = part(control, '.mat-calendar-body-cell-content');
      return { indicator: content, layer: content, layerPart: '' };
    };

    it("a datepicker's day cell, the chosen day or another: shown, in its own text colour, 3:1 on its surface", () => {
      const picker = fixture.debugElement.query(By.directive(MatDatepicker)).injector.get(MatDatepicker);
      picker.open();
      fixture.detectChanges();
      TestBed.tick();
      const cell = (day: number) =>
        [...document.querySelectorAll<HTMLElement>('.mat-calendar-body-cell')].find(
          node => node.textContent?.trim() === String(day)
        ) ?? null;
      for (const [day, state] of [[12, 'the chosen day'], [13, 'another day']] as const) {
        const target = cell(day);
        focusByKeyboard(target);
        expectShown(target, `a day cell, ${state}`, cellParts);
        if (target) {
          const reading = readIndicator(target, cellParts(target));
          expect(reading.margin).withContext(`${state}: drawn inside the day's circle, on its own fill`).toBe('0px');
          expect(reading.corner).withContext(`${state}: round, the day's circle`).toBe('50%');
        }
      }
      picker.close();
    });

    it("a datepicker's day cell, today's, in a picker opened on today's month: shown, in its own text colour, 3:1 on its surface, round inside today's outline", () => {
      const picker = fixture.debugElement.query(By.directive(MatDatepicker)).injector.get(MatDatepicker);
      picker.startAt = new Date();
      picker.open();
      fixture.detectChanges();
      TestBed.tick();
      const today = document.querySelector('.mat-calendar-body-today')?.closest<HTMLElement>('.mat-calendar-body-cell') ?? null;
      expect(today).withContext("today's cell, marked by its outline").not.toBeNull();
      focusByKeyboard(today);
      expectShown(today, "a day cell, today's", cellParts);
      if (today) {
        const reading = readIndicator(today, cellParts(today));
        expect(reading.margin).withContext("today's: drawn inside today's outline, on its own fill").toBe('0px');
        expect(reading.corner).withContext("today's: round, the day's circle").toBe('50%');
      }
      picker.close();
    });

    it("a datepicker's day cell keeps its round indicator when the 4px corner every indicator takes comes after Material's round one", () => {
      const picker = fixture.debugElement.query(By.directive(MatDatepicker)).injector.get(MatDatepicker);
      picker.open();
      fixture.detectChanges();
      TestBed.tick();
      const radiusOn = (selector: string) =>
        styleRules().find(
          ({ rule }) =>
            selectorsOf(rule.selectorText).includes(selector) && rule.style.getPropertyValue('border-radius') !== ''
        )?.rule;
      const corner = radiusOn('.mat-focus-indicator::before');
      const round = radiusOn('.mat-calendar-body-cell-content::before');
      expect(corner?.style.getPropertyValue('border-radius')).withContext('the corner every indicator takes').toContain('4px');
      expect(round?.style.getPropertyValue('border-radius')).withContext("Material's round corner for a cell's").toBe('50%');
      const last = document.createElement('style');
      last.textContent = corner?.cssText ?? '';
      document.head.append(last);
      try {
        const sheets = [...document.styleSheets];
        expect(sheets.indexOf(last.sheet as CSSStyleSheet))
          .withContext("the 4px corner's rule, after Material's round one")
          .toBeGreaterThan(round?.parentStyleSheet ? sheets.indexOf(round.parentStyleSheet) : sheets.length);
        const target =
          [...document.querySelectorAll<HTMLElement>('.mat-calendar-body-cell')].find(
            node => node.textContent?.trim() === '13'
          ) ?? null;
        focusByKeyboard(target);
        if (target) {
          expect(readIndicator(target, cellParts(target)).corner)
            .withContext("another day, the 4px corner's rule last of all")
            .toBe('50%');
        }
      } finally {
        last.remove();
      }
      picker.close();
    });

    for (const [view, kind, chosenLabel] of [
      ['year', 'month', 'MAR'],
      ['multi-year', 'year', '2025'],
    ] as const) {
      it(`a datepicker's ${kind} cell, in its ${view} view, the chosen ${kind} or another: shown, in its own text colour, 3:1 on its surface, on the chosen one's primary capsule too`, () => {
        const picker = fixture.debugElement.query(By.directive(MatDatepicker)).injector.get(MatDatepicker);
        picker.startView = view;
        picker.open();
        fixture.detectChanges();
        TestBed.tick();
        const cells = [...document.querySelectorAll<HTMLElement>(`mat-${view}-view .mat-calendar-body-cell`)];
        const marked = (cell: HTMLElement, mark: string) =>
          !!cell.querySelector('.mat-calendar-body-cell-content')?.classList.contains(mark);
        const chosen = cells.find(cell => marked(cell, 'mat-calendar-body-selected')) ?? null;
        const other =
          cells.find(cell => !marked(cell, 'mat-calendar-body-selected') && !marked(cell, 'mat-calendar-body-today')) ??
          null;
        expect(chosen?.textContent?.trim()).withContext(`the chosen ${kind}, of 12 March 2025`).toBe(chosenLabel);
        expect(other).withContext(`another ${kind}, neither chosen nor today's`).not.toBeNull();
        for (const [target, state] of [[chosen, `the chosen ${kind}`], [other, `another ${kind}`]] as const) {
          focusByKeyboard(target);
          expectShown(target, `a ${kind} cell, ${state}`, cellParts);
          if (target) {
            const reading = readIndicator(target, cellParts(target));
            expect(reading.margin).withContext(`${state}: drawn inside the ${kind}'s capsule, on its own fill`).toBe('0px');
            expect(reading.corner).withContext(`${state}: round, inside the ${kind}'s capsule`).toBe('50%');
          }
        }
        picker.close();
      });
    }

    const optionParts = (control: HTMLElement): IndicatorParts => ({
      indicator: part(control, '.mat-mdc-option-ripple'),
      layer: control,
      layerPart: '',
    });

    it("a select's option, active by the keyboard and holding no focus, chosen or not: shown, in its own text colour, 3:1 on the panel", () => {
      const trigger = byCase('select');
      focusByKeyboard(trigger);
      pressKey(trigger!, 'Enter', { legacyKeyCode: true });
      fixture.detectChanges();
      TestBed.tick();
      const select = fixture.debugElement.query(By.directive(MatSelect)).injector.get(MatSelect);
      expect(select.panelOpen).withContext('the panel, open').toBeTrue();
      const options = [...document.querySelectorAll<HTMLElement>('.mat-mdc-select-panel mat-option')];
      expect(options.length).withContext('two options').toBe(2);
      for (const [index, state] of [[0, 'chosen'], [1, 'not chosen']] as const) {
        if (index > 0) pressKey(trigger!, 'End', { legacyKeyCode: true });
        fixture.detectChanges();
        const option = options[index] ?? null;
        expect(option?.classList).withContext(`${state}: the active option`).toContain('mat-mdc-option-active');
        expect(document.activeElement).withContext(`${state}: focus stays on the select`).toBe(trigger);
        expectShown(option, `an option, ${state}`, optionParts);
        if (option) {
          expect(readIndicator(option, optionParts(option)).content)
            .withContext(`${state}: shown by the active option's class, with no focus of its own`)
            .toBe('""');
        }
      }
      select.close();
    });

    it('a select opened by the mouse or a touch shows it on its active option too, the chosen one or else the first, as Material marks the active option on any open (decided)', () => {
      const trigger = byCase('select');
      const opener = trigger?.querySelector<HTMLElement>('.mat-mdc-select-trigger') ?? null;
      expect(opener).withContext("the select's trigger").not.toBeNull();
      if (!trigger || !opener) return;
      const select = fixture.debugElement.query(By.directive(MatSelect)).injector.get(MatSelect);
      for (const origin of ['mouse', 'touch'] as const) {
        for (const [value, index, state] of [['travel', 1, 'Travel chosen'], [null, 0, 'none chosen']] as const) {
          const at = `${origin}, ${state}`;
          select.value = value;
          TestBed.inject(FocusMonitor).focusVia(trigger, origin);
          opener.click();
          fixture.detectChanges();
          TestBed.tick();
          expect(select.panelOpen).withContext(`${at}: the panel, open`).toBeTrue();
          const options = [...document.querySelectorAll<HTMLElement>('.mat-mdc-select-panel mat-option')];
          expect(options.length).withContext(`${at}: two options`).toBe(2);
          const option = options[index] ?? null;
          expect(option?.classList).withContext(`${at}: the active option`).toContain('mat-mdc-option-active');
          if (option) {
            const reading = readIndicator(option, optionParts(option));
            expect(reading.content).withContext(`${at}: the active option's show rule holds`).toBe('""');
            expect(reading.display)
              .withContext(`${at}: shown; it reads none with .mat-mdc-option off the indicator rule`)
              .toBe('block');
          }
          select.close();
          fixture.detectChanges();
          TestBed.tick();
        }
      }
    });
  });
});

/**
 * Stroked buttons 100px wide, each in a box 4px narrower that cuts it off
 * one way, and one in a box with room to spare: what `readIndicator` names
 * as cutting the indicator off. Two more are placed absolutely against a box
 * further up, past a narrower box between, which cuts such a button off by
 * its clip-path and not by its overflow.
 */
@Component({
  selector: 'app-focus-cut-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule],
  template: `
    <div class="narrow by-overflow"><button mat-stroked-button type="button" data-case="overflow">Cut</button></div>
    <div class="narrow by-clip-path"><button mat-stroked-button type="button" data-case="clip-path">Cut</button></div>
    <div class="narrow by-paint"><button mat-stroked-button type="button" data-case="paint">Cut</button></div>
    <div class="roomy"><button mat-stroked-button type="button" data-case="roomy">Whole</button></div>
    <div class="placed-against">
      <div class="narrow by-clip-path"><button mat-stroked-button type="button" data-case="placed-clip-path">Cut</button></div>
    </div>
    <div class="placed-against">
      <div class="narrow by-overflow"><button mat-stroked-button type="button" data-case="placed-overflow">Whole</button></div>
    </div>
  `,
  styles: `
    div {
      display: block;
      padding: 0;
      margin-block-end: 16px;
    }

    button {
      width: 100px;
    }

    .narrow {
      width: 96px;
    }

    .by-overflow,
    .roomy {
      overflow: hidden;
    }

    .by-clip-path {
      clip-path: inset(0);
    }

    .by-paint {
      contain: paint;
    }

    .roomy {
      width: 200px;
    }

    .placed-against {
      position: relative;
      width: 200px;
    }

    .placed-against .narrow {
      block-size: 48px;
    }

    .placed-against button {
      position: absolute;
    }
  `,
})
class FocusCutHostComponent {}

describe('what readIndicator reads', () => {
  let fixture: ComponentFixture<FocusCutHostComponent>;
  let host: HTMLElement;
  const button = (dataCase: string) => host.querySelector(`[data-case="${dataCase}"]`) as HTMLElement;

  keepThePageWhereFound();

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FocusCutHostComponent], providers: [provideNoMotion()] });
    fixture = TestBed.createComponent(FocusCutHostComponent);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => fixture.destroy());

  it('names a box whose overflow cuts the indicator off', () => {
    expect(readIndicator(button('overflow')).clippedBy).toEqual(['div.narrow.by-overflow']);
  });

  it('names a box whose clip-path cuts the indicator off', () => {
    expect(readIndicator(button('clip-path')).clippedBy).toEqual(['div.narrow.by-clip-path']);
  });

  it('names a box whose paint containment cuts the indicator off', () => {
    expect(readIndicator(button('paint')).clippedBy).toEqual(['div.narrow.by-paint']);
  });

  it('names nothing where the box that clips its overflow holds the indicator', () => {
    expect(readIndicator(button('roomy')).clippedBy).toEqual([]);
  });

  /** What a tap 1px in from `placed`'s far edge lands on, the button scrolled into the window first. */
  function landingPastTheBox(placed: HTMLElement): Element | null {
    placed.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = placed.getBoundingClientRect();
    return document.elementFromPoint(box.right - 1, box.top + box.height / 2);
  }

  it('names a box whose clip-path cuts an absolutely placed indicator off, though the box it is placed against lies further up', () => {
    const placed = button('placed-clip-path');
    expect(placed.contains(landingPastTheBox(placed)))
      .withContext('a tap on the button past the narrower box: the clip-path cuts it, as painted')
      .toBeFalse();
    expect(readIndicator(placed).clippedBy).toEqual(['div.narrow.by-clip-path']);
  });

  it('names no box whose overflow lies between an absolutely placed indicator and the box it is placed against', () => {
    const placed = button('placed-overflow');
    expect(placed.contains(landingPastTheBox(placed)))
      .withContext('a tap on the button past the narrower box: its overflow cuts nothing of it, as painted')
      .toBeTrue();
    expect(readIndicator(placed).clippedBy).toEqual([]);
  });

  it("leaves a button that already showed Material's keyboard focus showing it", () => {
    const focused = button('roomy');
    focused.classList.add('cdk-keyboard-focused');
    readIndicator(focused);
    expect(focused.classList.contains('cdk-keyboard-focused')).withContext('after the reading').toBeTrue();
  });

  it("leaves a button that did not show Material's keyboard focus without it", () => {
    const plain = button('roomy');
    readIndicator(plain);
    expect(plain.classList.contains('cdk-keyboard-focused')).withContext('after the reading').toBeFalse();
  });
});
