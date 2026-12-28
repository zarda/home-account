import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatOptionModule } from '@angular/material/core';
import { MatCalendar } from '@angular/material/datepicker';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatRadioModule } from '@angular/material/radio';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSliderModule } from '@angular/material/slider';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatStepperModule } from '@angular/material/stepper';
import { MatTabsModule } from '@angular/material/tabs';
import { closeEveryDialog, provideNoMotion, withAppCascade } from './core/services/testing';

@Component({
  selector: 'app-tie-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule],
  template: '<mat-dialog-content>Words</mat-dialog-content>',
})
class TieDialogComponent {}

/** One of each Material control a one-class rule of the global sheet lands on, so each control's own sheet is on the page. */
@Component({
  selector: 'app-tie-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatChipsModule,
    MatCalendar,
    MatExpansionModule,
    MatIconModule,
    MatListModule,
    MatMenuModule,
    MatOptionModule,
    MatRadioModule,
    MatSlideToggleModule,
    MatSliderModule,
    MatSnackBarModule,
    MatStepperModule,
    MatTabsModule,
  ],
  template: `
    <button mat-button type="button">Save</button>
    <button mat-icon-button type="button" aria-label="Edit"><mat-icon>edit</mat-icon></button>
    <mat-chip-set><mat-chip>Food</mat-chip></mat-chip-set>
    <mat-menu />
    <button mat-menu-item type="button">Edit</button>
    <mat-tab-group><mat-tab label="By category">Rows</mat-tab></mat-tab-group>
    <mat-slide-toggle>Auto-sync</mat-slide-toggle>
    <mat-slider><input matSliderThumb aria-label="Confidence"></mat-slider>
    <mat-checkbox>Recurring</mat-checkbox>
    <mat-radio-group aria-label="Type"><mat-radio-button value="expense">Expense</mat-radio-button></mat-radio-group>
    <mat-button-toggle-group aria-label="View"><mat-button-toggle value="list">List</mat-button-toggle></mat-button-toggle-group>
    <mat-stepper><mat-step label="Upload">Step</mat-step></mat-stepper>
    <mat-list><mat-list-item>Row</mat-list-item></mat-list>
    <mat-expansion-panel><mat-expansion-panel-header>Look</mat-expansion-panel-header>Body</mat-expansion-panel>
    <mat-calendar />
    <mat-option value="usd">USD</mat-option>
  `,
})
class TieHostComponent {}

/**
 * The rules of the global sheet whose selector is one Material class and
 * nothing more. Such a rule weighs (0,1,0), what Material's own rule for
 * that class weighs, so a property both declared would go to whichever
 * sheet stands later: the global one in Karma, Material's in the app. Each
 * row names the class and what the rule is for; the cases find the rule's
 * declarations in the sheet itself.
 */
const ONE_CLASS_RULES: readonly (readonly [selector: string, purpose: string])[] = [
  ['.mat-mdc-button-base', 'the focus indicator, shown'],
  ['.mat-mdc-chip', 'the focus indicator, shown'],
  ['.mat-mdc-menu-item', 'the focus indicator, shown'],
  ['.mat-mdc-tab', 'the focus indicator, shown'],
  ['.mat-mdc-slide-toggle', 'the focus indicator, shown'],
  ['.mat-mdc-slider', 'the focus indicator, shown'],
  ['.mat-mdc-checkbox', 'the focus indicator, shown'],
  ['.mat-mdc-radio-button', 'the focus indicator, shown'],
  ['.mat-button-toggle', 'the focus indicator, shown'],
  ['.mat-step-header', 'the focus indicator, shown'],
  ['.mat-mdc-list-item', 'the focus indicator, shown'],
  ['.mat-expansion-panel-header', 'the focus indicator, shown'],
  ['.mat-calendar-body-cell', 'the focus indicator, shown'],
  ['.mat-mdc-option', 'the focus indicator, shown'],
  ['.mat-mdc-icon-button', "the icon button's focus tint, off"],
  ['.mat-mdc-dialog-content', "a dialog's body, sized by its pane"],
  ['.mdc-snackbar__label', "a notice's words, breaking anywhere"],
  ['.mat-mdc-snack-bar-container', 'a notice, inside the window'],
];

const ONE_MATERIAL_CLASS = /^\.(?:mat|mdc|cdk)-[\w-]+$/;
const WEIGHS_ONE_CLASS = /^(?:\.[\w-]+|\[[^\]]+\]|:(?!where\b|is\b|not\b|has\b)[\w-]+)$/;

function globalSheet(): CSSStyleSheet {
  const link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .find(node => new URL(node.href).pathname.endsWith('/styles.css'));
  if (!link?.sheet) throw new Error('the global stylesheet is not linked');
  return link.sheet;
}

function styleRulesOf(sheet: CSSStyleSheet): CSSStyleRule[] {
  const found: CSSStyleRule[] = [];
  const walk = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) found.push(rule);
      else if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
    }
  };
  walk(sheet.cssRules);
  return found;
}

/** A rule's selector list, split at the commas that stand outside any parentheses. */
function itemsOf(rule: CSSStyleRule): string[] {
  const items: string[] = [];
  let depth = 0;
  let item = '';
  for (const char of rule.selectorText) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (char === ',' && depth === 0) {
      items.push(item.trim());
      item = '';
    } else {
      item += char;
    }
  }
  return [...items, item.trim()];
}

/** Each one-class Material selector of the global sheet, with every property a rule under it declares and whether it is important. */
function oneClassDeclarations(): Map<string, Map<string, string>> {
  const found = new Map<string, Map<string, string>>();
  for (const rule of styleRulesOf(globalSheet())) {
    for (const item of itemsOf(rule).filter(text => ONE_MATERIAL_CLASS.test(text))) {
      const declared = found.get(item) ?? new Map<string, string>();
      for (const property of Array.from(rule.style)) declared.set(property, rule.style.getPropertyPriority(property));
      found.set(item, declared);
    }
  }
  return found;
}

/** Every rule on the page outside the global sheet that weighs one class, matches `element` and declares `property` at `priority`. */
function tiesOn(element: Element, property: string, priority: string): string[] {
  const global = globalSheet();
  const ties: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet === global) continue;
    for (const rule of styleRulesOf(sheet)) {
      if (rule.style.getPropertyValue(property) === '' || rule.style.getPropertyPriority(property) !== priority) continue;
      for (const item of itemsOf(rule)) {
        if (WEIGHS_ONE_CLASS.test(item) && element.matches(item)) ties.push(`${item} { ${property} }`);
      }
    }
  }
  return ties;
}

describe("The global sheet's one-class rules over Material's selectors (#673)", () => {
  let fixture: ComponentFixture<TieHostComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TieHostComponent],
      providers: [provideNativeDateAdapter(), provideNoMotion()],
    });
    fixture = TestBed.createComponent(TieHostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    TestBed.inject(MatDialog).open(TieDialogComponent);
    TestBed.inject(MatSnackBar).open('Saved');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(async () => {
    TestBed.inject(MatSnackBar).dismiss();
    await closeEveryDialog();
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('lists every rule of the sheet whose selector is one Material class, so a new one is weighed here before it ships', () => {
    expect([...oneClassDeclarations().keys()].sort()).toEqual(ONE_CLASS_RULES.map(([selector]) => selector).sort());
  });

  it('finds a tie laid on the page, and reads it going the other way once the global sheet stands first', () => {
    const laid = document.createElement('style');
    laid.textContent = '.mat-mdc-icon-button { --mat-icon-button-focus-state-layer-opacity: 0.5; }';
    document.head.append(laid);
    try {
      const button = document.querySelector<HTMLElement>('.mat-mdc-icon-button')!;
      const property = '--mat-icon-button-focus-state-layer-opacity';
      expect(tiesOn(button, property, '')).toEqual([`.mat-mdc-icon-button { ${property} }`]);
      const read = (): string => getComputedStyle(button).getPropertyValue(property).trim();
      expect(read()).withContext("in Karma's order, the global sheet last").toBe('0');
      withAppCascade(() => expect(read()).withContext("in the app's order, the global sheet first").toBe('0.5'));
    } finally {
      laid.remove();
    }
  });

  for (const [selector, purpose] of ONE_CLASS_RULES) {
    it(`${selector} (${purpose}) declares nothing a Material rule of its weight declares, and computes alike in the app's sheet order and in Karma's`, () => {
      const declared = oneClassDeclarations().get(selector);
      const elements = Array.from(document.querySelectorAll<HTMLElement>(selector));
      expect(elements.length).withContext(`${selector}: a Material control on the page that carries the class`).toBeGreaterThan(0);
      expect(declared?.size ?? 0).withContext(`${selector}: what the global sheet declares for it`).toBeGreaterThan(0);
      if (!declared) return;

      for (const element of elements) {
        for (const [property, priority] of declared) {
          expect(tiesOn(element, property, priority))
            .withContext(`${selector}: rules outside the global sheet that weigh one class, match the control and declare ${property}`)
            .toEqual([]);
        }
        const read = (): string[] => [...declared.keys()].map(property => getComputedStyle(element).getPropertyValue(property).trim());
        const inKarma = read();
        let inApp: string[] = [];
        withAppCascade(() => (inApp = read()));
        expect(inApp).withContext(`${selector}: ${[...declared.keys()].join(', ')}, with the global sheet first`).toEqual(inKarma);
      }
    });
  }
});
