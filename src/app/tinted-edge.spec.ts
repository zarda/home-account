import { Type } from '@angular/core';
import {
  PALETTES,
  SheetMount,
  channels,
  componentRules,
  computedAs,
  hoverValue,
  inPalette,
  mountUnderSheet,
  paintedBackground,
  ratio,
  settleAnimations,
  tokenValue,
} from './core/services/testing';
import type { Rgb } from './core/utils/color-contrast.utils';
import { AboutComponent } from './features/about/about.component';
import { DuplicateWarningComponent } from './features/ai/import/duplicate-warning/duplicate-warning.component';
import { FileDropzoneComponent } from './features/ai/import/file-dropzone/file-dropzone.component';
import { ImportHistoryComponent } from './features/ai/import/import-history/import-history.component';
import { ImportWizardComponent } from './features/ai/import/import-wizard/import-wizard.component';
import { TransactionPreviewTableComponent } from './features/ai/import/transaction-preview-table/transaction-preview-table.component';
import { AiSummaryComponent } from './features/dashboard/ai-summary/ai-summary.component';
import { DataManagementComponent } from './features/data/data-management/data-management.component';
import { InsightNarrativeComponent } from './features/reports/insights/insight-narrative/insight-narrative.component';
import { SnapshotTimelineComponent } from './features/reports/insights/snapshot-timeline/snapshot-timeline.component';
import { CategoryFormDialogComponent } from './features/settings/category-manager/category-form-dialog/category-form-dialog.component';
import { TransactionFormComponent } from './features/transactions/transaction-form/transaction-form.component';

/**
 * A border tinted with a share of a hue is the same colour it always was
 * in the two plain palettes and `--border-primary` in the two high-contrast
 * ones, where it reads at 3:1 or better against the box's own fill, a
 * card's and the page's. Each box is laid under its component's own compiled
 * stylesheet (`mountUnderSheet`), so the rule read is the one the app ships
 * and the colours are the ones the browser computes from it once the box's
 * own transition has settled; the components
 * themselves are not rendered, since each would need its whole set-up to
 * reach the state that draws the box.
 */
interface Edge {
  readonly component: Type<unknown>;
  readonly html: string;
  readonly selector: string;
  readonly side: 'top' | 'bottom';
  readonly hue: string;
  readonly share: number;
  readonly darkShare?: number;
  readonly width: string;
  readonly style: string;
  readonly stops?: readonly string[];
}

const EDGES: readonly Edge[] = [
  {
    component: DataManagementComponent,
    html: '<div class="danger-zone">Delete everything</div>',
    selector: '.danger-zone',
    side: 'top',
    hue: 'var(--color-error)',
    share: 30,
    width: '1px',
    style: 'solid',
  },
  {
    component: DataManagementComponent,
    html: '<div class="smart-import-section">Smart import</div>',
    selector: '.smart-import-section',
    side: 'top',
    hue: 'var(--color-accent)',
    share: 30,
    width: '1px',
    style: 'solid',
    stops: [
      'color-mix(in srgb, var(--color-accent) 10%, var(--surface-background))',
      'color-mix(in srgb, var(--color-ai) 10%, var(--surface-background))',
    ],
  },
  {
    component: ImportHistoryComponent,
    html: '<div class="errors">Two rows failed</div>',
    selector: '.errors',
    side: 'top',
    hue: 'var(--color-error)',
    share: 30,
    width: '1px',
    style: 'solid',
  },
  {
    component: AboutComponent,
    html: '<div class="donate-card">Donate</div>',
    selector: '.donate-card',
    side: 'top',
    hue: 'var(--color-accent)',
    share: 20,
    width: '1px',
    style: 'solid',
    stops: [
      'color-mix(in srgb, var(--color-accent) 10%, var(--surface-card))',
      'color-mix(in srgb, var(--color-primary) 10%, var(--surface-card))',
    ],
  },
  {
    component: AiSummaryComponent,
    html: '<div class="ai-summary-card">Summary</div>',
    selector: '.ai-summary-card',
    side: 'top',
    hue: 'var(--color-primary)',
    share: 30,
    width: '1px',
    style: 'solid',
    stops: [
      'color-mix(in srgb, var(--color-primary) 12%, var(--surface-card))',
      'color-mix(in srgb, var(--color-accent) 10%, var(--surface-card))',
    ],
  },
  {
    component: AiSummaryComponent,
    html: '<div class="structured-content"><p>Lead</p><h3 class="markdown-h1">This month</h3></div>',
    selector: '.markdown-h1',
    side: 'bottom',
    hue: 'var(--color-primary)',
    share: 40,
    width: '2px',
    style: 'solid',
  },
  {
    component: AiSummaryComponent,
    html: '<div class="structured-content"><p>Lead</p><h4 class="markdown-h2">Spending</h4></div>',
    selector: '.markdown-h2',
    side: 'bottom',
    hue: 'var(--color-primary)',
    share: 30,
    width: '1px',
    style: 'solid',
  },
  {
    component: AiSummaryComponent,
    html: '<div class="advice-section">Advice</div>',
    selector: '.advice-section',
    side: 'top',
    hue: 'var(--color-warning)',
    share: 40,
    width: '1px',
    style: 'solid',
  },
  {
    component: InsightNarrativeComponent,
    html: '<div class="narrative-card">Narrative</div>',
    selector: '.narrative-card',
    side: 'top',
    hue: 'var(--color-primary)',
    share: 30,
    width: '1px',
    style: 'solid',
    stops: [
      'color-mix(in srgb, var(--color-primary) 12%, var(--surface-card))',
      'color-mix(in srgb, var(--color-accent) 10%, var(--surface-card))',
    ],
  },
  {
    component: SnapshotTimelineComponent,
    html: '<div class="stale-strip">Out of date</div>',
    selector: '.stale-strip',
    side: 'top',
    hue: 'var(--color-warning)',
    share: 40,
    width: '1px',
    style: 'solid',
  },
  {
    component: TransactionFormComponent,
    html: '<button type="button" class="suggestion-chip">Groceries</button>',
    selector: '.suggestion-chip',
    side: 'top',
    hue: 'var(--color-primary)',
    share: 40,
    width: '1px',
    style: 'solid',
  },
  {
    component: ImportWizardComponent,
    html: '<div class="truncated-notice"><p>Cut short</p></div>',
    selector: '.truncated-notice',
    side: 'top',
    hue: 'var(--color-warning)',
    share: 25,
    width: '1px',
    style: 'solid',
  },
  {
    component: ImportWizardComponent,
    html: '<p class="dates-hint">Check the dates</p>',
    selector: '.dates-hint',
    side: 'top',
    hue: 'var(--color-warning)',
    share: 25,
    width: '1px',
    style: 'solid',
  },
  {
    component: ImportWizardComponent,
    html: '<div class="multi-image-info">Three images</div>',
    selector: '.multi-image-info',
    side: 'top',
    hue: 'var(--color-ai)',
    share: 20,
    width: '1px',
    style: 'solid',
  },
  {
    component: DuplicateWarningComponent,
    html: '<div class="warning-panel">Possible duplicate</div>',
    selector: '.warning-panel',
    side: 'top',
    hue: 'var(--color-warning)',
    share: 25,
    width: '1px',
    style: 'solid',
  },
  {
    component: FileDropzoneComponent,
    html: '<div class="multi-image-hint">Add more pages</div>',
    selector: '.multi-image-hint',
    side: 'top',
    hue: 'var(--color-ai)',
    share: 20,
    width: '1px',
    style: 'solid',
  },
  {
    component: FileDropzoneComponent,
    html: '<div class="error-banner">Too large</div>',
    selector: '.error-banner',
    side: 'top',
    hue: 'var(--color-error)',
    share: 30,
    width: '1px',
    style: 'solid',
  },
  {
    component: TransactionPreviewTableComponent,
    html: '<div class="transaction-card selected">Lunch</div>',
    selector: '.transaction-card',
    side: 'top',
    hue: 'var(--color-primary)',
    share: 25,
    darkShare: 35,
    width: '1px',
    style: 'solid',
  },
  {
    component: TransactionPreviewTableComponent,
    html: '<div class="transaction-card duplicate">Lunch</div>',
    selector: '.transaction-card',
    side: 'top',
    hue: 'var(--color-warning)',
    share: 25,
    width: '1px',
    style: 'solid',
  },
  {
    component: TransactionPreviewTableComponent,
    html: '<div class="transaction-card"><button type="button" class="inline-edit">Lunch</button></div>',
    selector: '.inline-edit',
    side: 'bottom',
    hue: 'currentcolor',
    share: 35,
    width: '1px',
    style: 'dotted',
  },
];

interface HoverEdge {
  readonly component: Type<unknown>;
  readonly html: string;
  readonly selector: string;
  readonly fill: 'background' | 'background-color';
  readonly share: number;
}

const HOVER_EDGES: readonly HoverEdge[] = [
  {
    component: CategoryFormDialogComponent,
    html: '<button type="button" class="icon-btn">A</button>',
    selector: '.icon-btn',
    fill: 'background-color',
    share: 40,
  },
  {
    component: DataManagementComponent,
    html: '<button type="button" class="export-btn">Export</button>',
    selector: '.export-btn',
    fill: 'background-color',
    share: 40,
  },
  {
    component: DataManagementComponent,
    html: '<div class="import-dropzone">Drop a file</div>',
    selector: '.import-dropzone',
    fill: 'background',
    share: 40,
  },
];

const SHEETS: readonly Type<unknown>[] = [
  ...new Set([...EDGES.map(edge => edge.component), ...HOVER_EDGES.map(edge => edge.component)]),
];

const tint = (hue: string, share: number): string => `color-mix(in srgb, ${hue} ${share}%, transparent)`;
const highContrast = (classes: readonly string[]): boolean => classes.includes('high-contrast');

describe('a tinted border', () => {
  let mount: SheetMount | null = null;

  const lay = (component: Type<unknown>, html: string, selector: string): HTMLElement => {
    mount = mountUnderSheet(component, html);
    const found = mount.host.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`tinted-edge: no ${selector} in the markup`);
    return found;
  };

  function expectFirm(colour: string, fills: readonly (readonly [string, Rgb])[], label: string): void {
    expect(colour).withContext(`${label} is the border's own colour`).toBe(tokenValue('--border-primary', 'border-top-color'));
    expect(channels(colour).alpha).withContext(`${label} is opaque, ${colour}`).toBe(1);
    for (const [surface, fill] of fills) {
      expect(ratio(channels(colour).rgb, fill))
        .withContext(`${label} against ${surface}`)
        .toBeGreaterThanOrEqual(3);
    }
  }

  const surfaces = (): (readonly [string, Rgb])[] => [
    ["a card's fill", channels(tokenValue('--surface-card', 'background-color')).rgb],
    ['the page', channels(tokenValue('--surface-background', 'background-color')).rgb],
  ];

  afterEach(() => {
    mount?.remove();
    mount = null;
  });

  it('twelve stylesheets carry it', () => {
    expect(SHEETS.length).toBe(12);
  });

  it('reaches a component from <html>: --tinted-edge-firm is set under high contrast only, and inherits', () => {
    const box = lay(DataManagementComponent, '<div class="danger-zone">Delete everything</div>', '.danger-zone');
    for (const { name, classes } of PALETTES) {
      inPalette(classes, () => {
        const firm = getComputedStyle(box).getPropertyValue('--tinted-edge-firm').trim();
        if (highContrast(classes)) {
          expect(firm).withContext(name).not.toBe('');
          expect(computedAs(firm, 'border-top-color'))
            .withContext(`${name}: the border's colour`)
            .toBe(tokenValue('--border-primary', 'border-top-color'));
        } else {
          expect(firm).withContext(name).toBe('');
        }
      });
    }
  });

  for (const edge of EDGES) {
    it(`${edge.component.name}, ${edge.html}: the tint it was outside high contrast, the firm border at 3:1 inside`, () => {
      const box = lay(edge.component, edge.html, edge.selector);
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          settleAnimations(document);
          const style = getComputedStyle(box);
          const colour = style.getPropertyValue(`border-${edge.side}-color`);
          expect(style.getPropertyValue(`border-${edge.side}-width`)).withContext(`${name}: width`).toBe(edge.width);
          expect(style.getPropertyValue(`border-${edge.side}-style`)).withContext(`${name}: style`).toBe(edge.style);
          if (highContrast(classes)) {
            expectFirm(
              colour,
              [
                ['its own fill', paintedBackground(box)],
                ...(edge.stops ?? []).map(
                  (stop, i) => [`its gradient's stop ${i + 1}`, channels(computedAs(stop, 'background-color')).rgb] as const
                ),
                ...surfaces(),
              ],
              `${name}: the edge`
            );
          } else {
            const share = classes.includes('dark-theme') ? (edge.darkShare ?? edge.share) : edge.share;
            expect(colour)
              .withContext(`${name}: ${share}% of ${edge.hue}`)
              .toBe(computedAs(tint(edge.hue, share), `border-${edge.side}-color`));
          }
        });
      }
    });
  }

  for (const edge of HOVER_EDGES) {
    it(`${edge.component.name} ${edge.selector}:hover: the tint it was outside high contrast, the firm border at 3:1 on the hovered fill inside`, () => {
      const box = lay(edge.component, edge.html, edge.selector);
      const declared = hoverValue(box, edge.selector, 'border-color');
      const fill = hoverValue(box, edge.selector, edge.fill);
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          const colour = computedAs(declared, 'border-top-color');
          if (highContrast(classes)) {
            expectFirm(
              colour,
              [['the hovered fill', channels(computedAs(fill, 'background-color')).rgb], ...surfaces()],
              `${name}: the hovered edge`
            );
            expect(computedAs(fill, 'background-color'))
              .withContext(`${name}: hovering still changes the fill`)
              .not.toBe(getComputedStyle(box).backgroundColor);
          } else {
            expect(colour)
              .withContext(`${name}: ${edge.share}% of the primary`)
              .toBe(computedAs(tint('var(--color-primary)', edge.share), 'border-top-color'));
          }
        });
      }
    });
  }

  for (const component of SHEETS) {
    it(`${component.name}: no border or outline mixes a colour outside the firm edge, and no rule firms one by hand`, () => {
      const rules = componentRules(component);
      const edges = ['border', 'border-color', 'border-top-color', 'border-bottom-color', 'border-block-end', 'border-block-start', 'outline', 'outline-color'];
      const raw = rules.flatMap(rule =>
        edges
          .map(property => rule.style.getPropertyValue(property))
          .filter(value => value.includes('color-mix(') && !value.includes('var(--tinted-edge-firm,'))
          .map(value => `${rule.selectorText} { ${value} }`)
      );
      expect(raw).withContext('raw mixes').toEqual([]);
      const byHand = rules
        .filter(rule => rule.selectorText.includes('.high-contrast') && rule.style.getPropertyValue('border-color') !== '')
        .map(rule => rule.selectorText);
      expect(byHand).withContext('high-contrast border rules').toEqual([]);
    });
  }

  it('all twenty-four declarations take the mixin', () => {
    const count = SHEETS.reduce(
      (sum, component) => sum + componentRules(component).filter(rule => rule.cssText.includes('var(--tinted-edge-firm,')).length,
      0
    );
    expect(count).toBe(24);
  });
});
