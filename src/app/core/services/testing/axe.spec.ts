import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import axe, { type AxeResults, type ElementContext, type IncompleteResult, type RunOptions } from 'axe-core';
import { type EffectiveTheme, ThemeService } from '../theme.service';
import {
  AUDIT_SCHEMES,
  DISABLED_RULES,
  KNOWN_VIOLATIONS,
  KNOWN_VIOLATION_REASONS,
  accessibleDescription,
  accessibleName,
  auditInView,
  axeOptions,
  contrastUnscored,
  expectContrastScored,
  expectEachContrastScored,
  expectHeadingsInOrder,
  expectNoNestedInteractive,
  expectPageHeadingsInOrder,
  headingOutline,
  headingsOutOfOrder,
  holdsShownWords,
  nestedInteractiveFindings,
  pageHeadingsOutOfOrder,
  runAxe,
  shownRuns,
  standOnThePage,
  summarizeViolations,
  unexpectedViolations,
  withScheme,
} from './axe';
import { needsMotion } from './no-motion';
import { keepThePageWhereFound } from './page-scroll';

/**
 * The axe harness itself, proven against a component that is wrong on
 * purpose.
 *
 * This lives in the UNIT suite, not beside the walkthrough it serves, for
 * three reasons. It needs no emulator, so the harness stays proven on a
 * machine — or a CI job — where the JDK step is skipped. `app.smoke.spec.ts`
 * pins `random: false` globally because its last spec shuts the shared
 * Firebase app down, so adding a file there means reasoning about
 * declaration order for no gain. And a route deliberately carrying a
 * violation would poison `expectPage`, which sweeps every route it visits.
 *
 * Without this, a misconfigured pass — a tag name typo'd, a rule set
 * disabled wholesale — would report zero violations on every route and read
 * exactly like success.
 */
@Component({
  selector: 'app-axe-broken-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- eslint-disable-next-line @angular-eslint/template/alt-text -- an image with no text alternative is the defect axe has to find -->
    <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />
  `,
})
class BrokenFixtureComponent {}

@Component({
  selector: 'app-axe-sound-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="" />',
})
class SoundFixtureComponent {}

/**
 * A button that starts on a pair clearing AA and moves, slowly, to one that
 * fails it — the shape of the transactions quick filters, whose "This month"
 * class lands after first render and whose `transition: all` then carries
 * the colours across.
 */
@Component({
  selector: 'app-axe-moving-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<button type="button" class="swatch" [class.late]="late()">Pay</button>',
  styles: `
    .swatch { color: #000000; background: #ffffff; transition: all 60s linear; }
    .swatch.late { color: #777777; background: #888888; }
  `,
})
class MovingFixtureComponent {
  readonly late = signal(false);
}

@Component({
  selector: 'app-axe-spinner-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span class="spinner" aria-hidden="true"></span>',
  styles: `
    .spinner { display: inline-block; width: 8px; height: 8px; animation: axe-spin 1s linear infinite; }
    @keyframes axe-spin { to { transform: rotate(360deg); } }
  `,
})
class SpinnerFixtureComponent {}

/**
 * A failing pair under a spacer taller than any Karma frame, inside a fixed
 * scroller the way the app shell's `.main-container` holds every page.
 *
 * The scroller is the point. Axe grids the whole document, so a pair in plain
 * flow is scored at any depth; what it skips is a node under a fixed ancestor
 * whose top is at or below the viewport's bottom, which axe calls offscreen.
 * Every routed page sits under one, so a plain pass never scores the cards
 * below its fold.
 */
@Component({
  selector: 'app-axe-fold-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div class="scroller"><div class="spacer"></div><p class="pair">Total</p></div>',
  styles: `
    .scroller { position: fixed; inset: 0; overflow-y: auto; }
    .spacer { height: 2000px; }
    .pair { margin: 0; color: #777777; background: #888888; }
  `,
})
class FoldFixtureComponent {}

/**
 * Two nodes no scroll can bring into the band below the app's header: one
 * pinned to the top of the viewport, one taller than any viewport.
 */
@Component({
  selector: 'app-axe-out-of-band-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p class="pinned">Total</p><div class="tall"><p>Total</p></div>',
  styles: `
    .pinned { position: fixed; top: 0; inset-inline: 0; margin: 0; }
    .tall { height: 4000px; }
  `,
})
class OutOfBandFixtureComponent {}

/**
 * Words further down the document than body's box reaches. styles.scss holds
 * html and body at the frame's height, and the spacer is taller than any
 * Karma frame. The words have no fill of their own, as most text on a page
 * has none.
 */
@Component({
  selector: 'app-axe-below-body-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div class="spacer"></div><p class="words">Total</p>',
  styles: `
    :host { display: block; }
    .spacer { height: 2000px; }
    .words { margin: 0; color: var(--text-primary); }
  `,
})
class BelowBodyFixtureComponent {}

/** Words in a box fixed over the viewport, as a dialog's overlay pane stands over the page under it. */
@Component({
  selector: 'app-axe-overlay-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p class="over">Total</p>',
  styles: `
    .over { position: fixed; top: 100px; inset-inline: 0; margin: 0; color: #000000; background: #ffffff; }
  `,
})
class OverlayFixtureComponent {}

/** Two parts whose words clear AA, and one whose words are not drawn. */
@Component({
  selector: 'app-axe-parts-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="parts">
      <p class="first">Total</p>
      <p class="second">Paid</p>
      <p class="undrawn">Due</p>
    </div>
  `,
  styles: `
    .parts { background: #ffffff; }
    p { margin: 0; color: #000000; }
    .undrawn { visibility: hidden; }
  `,
})
class PartsFixtureComponent {}

/** A pair that clears AA in the light theme and fails it in the dark one. */
@Component({
  selector: 'app-axe-dark-only-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p class="pair">Total</p>',
  styles: `
    .pair { margin: 0; color: #000000; background: #ffffff; }
    :host-context(.dark-theme) .pair { color: #777777; background: #888888; }
  `,
})
class DarkOnlyFixtureComponent {}

/**
 * A component that reads the theme, the shape of every chart card: its first
 * render creates ThemeService inside the Angular zone, so the service's
 * effect is flushed in a run of that zone.
 */
@Component({
  selector: 'app-axe-theme-reader-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p>{{ theme.effectiveTheme() }}</p>',
})
class ThemeReaderFixtureComponent {
  readonly theme = inject(ThemeService);
}

/**
 * Material's slide toggle with nothing to name it. Its `role="switch"` button
 * points `aria-labelledby` at the toggle's own `<label for>`, which projects
 * nothing, and Material hides a label that is empty (`label:empty { display:
 * none }`).
 */
@Component({
  selector: 'app-axe-unnamed-switch-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSlideToggle],
  template: '<mat-slide-toggle />',
})
class UnnamedSwitchFixtureComponent {}

/** The same switch named by the words beside it, the way the Auto sync switch is. */
@Component({
  selector: 'app-axe-labelled-switch-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSlideToggle],
  template: '<span id="axe-switch-words">Auto sync</span><mat-slide-toggle aria-labelledby="axe-switch-words" />',
})
class LabelledSwitchFixtureComponent {}

/** The same switch named by the words it projects into its own label. */
@Component({
  selector: 'app-axe-projected-switch-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSlideToggle],
  template: '<mat-slide-toggle>Auto sync</mat-slide-toggle>',
})
class ProjectedSwitchFixtureComponent {}

/** A field named by a `<label for>` alone, which the same check reads for a field's own rule. */
@Component({
  selector: 'app-axe-labelled-field-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<label for="axe-field">Amount</label><input id="axe-field" />',
})
class LabelledFieldFixtureComponent {}

/** A page's heading, then a card's that skips the level between. */
@Component({
  selector: 'app-axe-skipped-heading-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<h1>Data</h1><h3 id="axe-skipped-heading">Export</h3>',
})
class SkippedHeadingFixtureComponent {}

/** The same card's heading one level under the page's. */
@Component({
  selector: 'app-axe-nested-heading-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<h1>Data</h1><h2>Export</h2>',
})
class NestedHeadingFixtureComponent {}

/** A card's heading and the one under it, with no page heading above them. */
@Component({
  selector: 'app-axe-opens-at-two-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<h2>Export</h2><h3>Format</h3>',
})
class OpensAtTwoFixtureComponent {}

/** A page whose every h1 is out of a reader's reach, so its card's h2 is the first heading heard. */
@Component({
  selector: 'app-axe-unreachable-opening-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template:
    '<h1 hidden>Data</h1><div aria-hidden="true"><h1>Data</h1></div><div inert><h1>Data</h1></div><h2>Export</h2>',
})
class UnreachableOpeningFixtureComponent {}

/** A hidden card heading ahead of the page's h1, which is still the first heading heard. */
@Component({
  selector: 'app-axe-hidden-heading-first-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<h2 hidden>Draft</h2><h1>Data</h1><h2>Export</h2>',
})
class HiddenHeadingFirstFixtureComponent {}

/** A page titled by an element that takes the heading role at level 1, then its card's h2. */
@Component({
  selector: 'app-axe-heading-role-opening-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div role="heading" aria-level="1">Data</div><h2>Export</h2>',
})
class HeadingRoleOpeningFixtureComponent {}

/** Two h1 tags a reader hears as no heading and as a level 2 one, then an h3 under the second. */
@Component({
  selector: 'app-axe-level-overridden-opening-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<h1 role="presentation">Data</h1><h1 aria-level="2">Export</h1><h3>Format</h3>',
})
class LevelOverriddenOpeningFixtureComponent {}

/** Words and no heading at all. */
@Component({
  selector: 'app-axe-headingless-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p>Total</p>',
})
class HeadinglessFixtureComponent {}

/** Two buttons that wait, one on a spinner that can take focus as Material's does, one on a spinner that cannot, and words that are no control. */
@Component({
  selector: 'app-axe-busy-buttons-fixture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="focusable"><span role="progressbar" tabindex="-1" aria-hidden="true"></span>Save</button>
    <button type="button" class="plain"><span role="progressbar" aria-hidden="true"></span>Save</button>
    <p class="words">Total</p>
  `,
})
class BusyButtonsFixtureComponent {}

describe('the axe harness', () => {
  function rulesOf(results: AxeResults): string[] {
    return summarizeViolations(results).map(line => line.split(' ')[0]);
  }

  async function violationsOf(component: typeof BrokenFixtureComponent): Promise<string[]> {
    TestBed.configureTestingModule({ imports: [component] });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return rulesOf(await runAxe(fixture.nativeElement as Element));
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('reports an image with no alt attribute', async () => {
    expect(await violationsOf(BrokenFixtureComponent)).toContain('image-alt');
  });

  it('says nothing about a decorative image that declares itself', async () => {
    expect(await violationsOf(SoundFixtureComponent)).toEqual([]);
  });

  it('runs the two WCAG conformance tags and nothing wider', () => {
    expect(axeOptions().runOnly).toEqual({ type: 'tag', values: ['wcag2a', 'wcag2aa'] });
  });

  it('disables exactly the page-level rules Karma owns, and no others', () => {
    expect([...DISABLED_RULES].sort()).toEqual([
      'bypass',
      'document-title',
      'html-has-lang',
      'landmark-banner-is-top-level',
      'landmark-one-main',
      'landmark-unique',
      'page-has-heading-one',
      'region',
    ]);
  });

  it('leaves colour contrast on — it is the rule with the most to say', () => {
    expect(axeOptions().rules?.['color-contrast']).toBeUndefined();
  });

  it('scores every part with color-contrast alone, in one run that keeps each node\'s element', async () => {
    TestBed.configureTestingModule({ imports: [PartsFixtureComponent] });
    const fixture = TestBed.createComponent(PartsFixtureComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const run = spyOn(axe, 'run').and.callThrough();

    await expectEachContrastScored([
      [host.querySelector('.first') as HTMLElement, 'the first'],
      [host.querySelector('.second') as HTMLElement, 'the second'],
    ]);

    expect(run).withContext('one run for both parts').toHaveBeenCalledTimes(1);
    const results = await (run.calls.mostRecent().returnValue as unknown as Promise<AxeResults>);
    expect([...results.passes, ...results.violations, ...results.incomplete, ...results.inapplicable].map(r => r.id))
      .withContext('the rules the pass ran')
      .toEqual(['color-contrast']);
    expect(results.passes[0]?.nodes.map(node => node.element?.className))
      .withContext('every passed node, with its element')
      .toEqual(['first', 'second']);
  });

  it('reports a part none of whose own words passed, though the part beside it did', async () => {
    TestBed.configureTestingModule({ imports: [PartsFixtureComponent] });
    const fixture = TestBed.createComponent(PartsFixtureComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(await contrastUnscored([
      [host.querySelector('.first') as HTMLElement, 'the first'],
      [host.querySelector('.undrawn') as HTMLElement, 'the undrawn words'],
    ])).toEqual(['the undrawn words: no pass of its own']);
  });

  describe('the nested-interactive run', () => {
    const FOCUSABLE = ['nested-interactive (1): .focusable'];
    let host: HTMLElement;
    const part = (selector: string) => host.querySelector(selector) as HTMLElement;

    beforeEach(() => {
      TestBed.configureTestingModule({ imports: [BusyButtonsFixtureComponent] });
      const fixture = TestBed.createComponent(BusyButtonsFixtureComponent);
      fixture.detectChanges();
      host = fixture.nativeElement as HTMLElement;
    });

    it('reports a button whose progressbar can take focus, hidden from a screen reader or not', async () => {
      expect(await nestedInteractiveFindings(part('.focusable'))).withContext('under aria-hidden').toEqual(FOCUSABLE);

      part('.focusable [role="progressbar"]').removeAttribute('aria-hidden');
      expect(await nestedInteractiveFindings(part('.focusable'))).withContext('read by a screen reader').toEqual(FOCUSABLE);
    });

    it('passes a button whose progressbar holds no tabindex', async () => {
      await expectNoNestedInteractive(part('.plain'), 'the button');
    });

    it('runs nested-interactive alone', async () => {
      const run = spyOn(axe, 'run').and.callThrough();

      await nestedInteractiveFindings(part('.plain'));

      expect(run).toHaveBeenCalledTimes(1);
      const results = await (run.calls.mostRecent().returnValue as unknown as Promise<AxeResults>);
      expect([...results.passes, ...results.violations, ...results.incomplete, ...results.inapplicable].map(r => r.id))
        .toEqual(['nested-interactive']);
    });

    it('refuses an element the rule never judged, though a control inside it passed', async () => {
      const unjudged = /^nested-interactive: axe never judged the element itself/;

      await expectAsync(nestedInteractiveFindings(part('.words'))).withContext('no control at all').toBeRejectedWithError(unjudged);
      part('.focusable').remove();
      await expectAsync(nestedInteractiveFindings(host)).withContext('a control under the element').toBeRejectedWithError(unjudged);
    });

    describe('with a node axe left incomplete (#693)', () => {
      const leaving = (selector: string, from: 'passes' | 'nowhere') => {
        const run = axe.run.bind(axe) as (context: ElementContext, options: RunOptions) => Promise<AxeResults>;
        spyOn(axe, 'run').and.callFake(((context: ElementContext, options: RunOptions) =>
          run(context, options).then(results => {
            const left = { id: 'nested-interactive', nodes: [{ element: part(selector), target: [selector] }] };
            const passes =
              from === 'passes'
                ? results.passes.map(pass => ({ ...pass, nodes: pass.nodes.filter(node => node.element !== part(selector)) }))
                : results.passes;
            return { ...results, passes, incomplete: [...results.incomplete, left as unknown as IncompleteResult] };
          })) as unknown as typeof axe.run);
      };

      it('names a control axe filed under incomplete as left incomplete, where it threw that the run was pointed elsewhere', async () => {
        leaving('.plain', 'passes');

        expect(await nestedInteractiveFindings(part('.plain'))).toEqual(['nested-interactive, left incomplete (1): .plain']);
        await expectAsync(expectNoNestedInteractive(part('.words'), 'the words'))
          .withContext('an element axe judged nowhere still throws')
          .toBeRejectedWithError(/^nested-interactive: axe never judged the element itself/);
      });

      it('reports a node left incomplete inside a control that passed, and none outside it', async () => {
        leaving('.plain [role="progressbar"]', 'nowhere');

        expect(await nestedInteractiveFindings(part('.plain')))
          .withContext('the control it stands in')
          .toEqual(['nested-interactive, left incomplete (1): .plain [role="progressbar"]']);
        expect(await nestedInteractiveFindings(part('.focusable')))
          .withContext('another control')
          .toEqual(FOCUSABLE);
      });
    });
  });

  describe('an unnamed switch', () => {
    const BUTTON_NAME_ENTRY = { enabled: true, checks: { 'explicit-label': { enabled: false } } };

    function render(component: typeof UnnamedSwitchFixtureComponent): HTMLElement {
      TestBed.configureTestingModule({ imports: [component] });
      const fixture = TestBed.createComponent(component);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    function switchOf(host: HTMLElement): HTMLElement {
      return host.querySelector('button[role="switch"]') as HTMLElement;
    }

    /** Every rule a run looked at, whatever it found. */
    function rulesRun(results: AxeResults): string[] {
      return [...results.passes, ...results.violations, ...results.incomplete, ...results.inapplicable]
        .map(result => result.id)
        .sort();
    }

    it('reports button-name on a slide toggle that nothing names', async () => {
      const host = render(UnnamedSwitchFixtureComponent);
      expect(accessibleName(switchOf(host))).withContext('the switch has no name').toBe('');

      expect(rulesOf(await runAxe(host))).toEqual(['button-name']);
    });

    it('passes the same switch without the entry, through the label it cannot see', async () => {
      const host = render(UnnamedSwitchFixtureComponent);
      const options = axeOptions();
      const { 'button-name': entry, ...others } = options.rules ?? {};
      expect(entry as unknown).withContext('the entry the shared pass carries').toEqual(BUTTON_NAME_ENTRY);

      const results = await axe.run(host, { ...options, rules: others });

      expect(rulesOf(results)).withContext('without the entry').not.toContain('button-name');
      const passed = results.passes.find(result => result.id === 'button-name')?.nodes[0];
      expect(passed?.any.map(check => check.id)).withContext('the check that passed it').toEqual(['explicit-label']);
    });

    it('reports nothing on a switch named by the words beside it or by the words it projects, contrast aside', async () => {
      for (const [component, how] of [
        [LabelledSwitchFixtureComponent, 'aria-labelledby'],
        [ProjectedSwitchFixtureComponent, 'projected words'],
      ] as const) {
        const host = render(component);
        expect(accessibleName(switchOf(host))).withContext(`named by ${how}`).toBe('Auto sync');
        expect(rulesOf(await runAxe(host)).filter(id => id !== 'color-contrast'))
          .withContext(`named by ${how}`)
          .toEqual([]);
        TestBed.resetTestingModule();
      }
    });

    it('turns explicit-label off for button-name alone, and leaves a field its label', async () => {
      const options = axeOptions();
      expect(options.rules?.['button-name'] as unknown).toEqual(BUTTON_NAME_ENTRY);
      expect((options as { checks?: unknown }).checks).withContext('no check switched for every rule').toBeUndefined();
      expect(Object.entries(options.rules ?? {}).filter(([, rule]) => 'checks' in rule).map(([id]) => id))
        .withContext('the rules that set a check')
        .toEqual(['button-name']);

      const field = render(LabelledFieldFixtureComponent);
      expect(accessibleName(field.querySelector('input') as HTMLElement)).withContext('the field\'s name').toBe('Amount');
      expect(rulesOf(await runAxe(field))).withContext('a field named by its label').not.toContain('label');
    });

    it('stays out of the contrast sweep and of the heading run', async () => {
      const host = render(UnnamedSwitchFixtureComponent);
      const run = spyOn(axe, 'run').and.callThrough();

      await contrastUnscored([[host, 'the switch']]);
      const contrast = await (run.calls.mostRecent().returnValue as unknown as Promise<AxeResults>);
      expect(rulesRun(contrast)).withContext('the contrast sweep').toEqual(['color-contrast']);

      run.calls.reset();
      const lines = await headingsOutOfOrder(host);
      expect(run).withContext('the heading run is one axe run').toHaveBeenCalledTimes(1);
      const headings = await (run.calls.mostRecent().returnValue as unknown as Promise<AxeResults>);
      expect(rulesRun(headings)).withContext('the heading run').toEqual(['heading-order']);
      expect(lines.filter(line => line.startsWith('button-name')))
        .withContext('what the heading run reports')
        .toEqual([]);
    });
  });

  describe('the heading run', () => {
    function render(component: typeof SkippedHeadingFixtureComponent): HTMLElement {
      TestBed.configureTestingModule({ imports: [component] });
      const fixture = TestBed.createComponent(component);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('reports a heading that skips the level under the one before it', async () => {
      const host = render(SkippedHeadingFixtureComponent);
      expect(rulesOf(await runAxe(host))).withContext('the shared pass').toEqual([]);

      expect(await headingsOutOfOrder(host)).toEqual(['heading-order (1): #axe-skipped-heading']);
    });

    it('says it found no heading under a root that has none, rather than reading clean', async () => {
      expect(await headingsOutOfOrder(render(HeadinglessFixtureComponent))).toEqual(['heading-order: no heading found']);
    });

    it('passes a heading one level under the one before it', async () => {
      await expectHeadingsInOrder(render(NestedHeadingFixtureComponent));
    });

    it("reads the outline as each heading's level and words, in order", () => {
      expect(headingOutline(render(SkippedHeadingFixtureComponent))).toEqual(['h1 Data', 'h3 Export']);
      expect(headingOutline(document.createElement('div'))).withContext('no heading').toEqual([]);
    });

    it('fails a page that opens at h2 with no h1', async () => {
      const host = render(OpensAtTwoFixtureComponent);
      expect(await headingsOutOfOrder(host))
        .withContext("the root's run alone: axe passes the document's first heading at any level, and Karma's page has none of its own")
        .toEqual([]);

      expect(await pageHeadingsOutOfOrder(host)).toEqual(['heading-order: the page opens at h2, not h1']);
    });

    it('passes a page that opens at h1', async () => {
      await expectPageHeadingsInOrder(render(NestedHeadingFixtureComponent), 'a page that opens at h1');
    });

    it("keeps the run's own lines for a page that opens at h1", async () => {
      const host = render(SkippedHeadingFixtureComponent);
      const own = await headingsOutOfOrder(host);
      expect(own).withContext("the root's run alone: the h3 skips under the h1").toEqual(['heading-order (1): #axe-skipped-heading']);

      expect(await pageHeadingsOutOfOrder(host)).toEqual(own);
    });

    it('gives only the line that says no heading was found for a page with none', async () => {
      expect(await pageHeadingsOutOfOrder(render(HeadinglessFixtureComponent))).toEqual(['heading-order: no heading found']);
    });

    it('fails a page whose only h1 is hidden, under aria-hidden or inert', async () => {
      const host = render(UnreachableOpeningFixtureComponent);
      expect(await headingsOutOfOrder(host))
        .withContext("the root's run alone: axe orders only the headings a reader reaches, so the h2 is the document's first")
        .toEqual([]);

      expect(await pageHeadingsOutOfOrder(host)).toEqual(['heading-order: the page opens at h2, not h1']);
    });

    it('passes a page whose h1 is the first heading a reader reaches, a hidden h2 before it', async () => {
      await expectPageHeadingsInOrder(render(HiddenHeadingFirstFixtureComponent), 'a page with a hidden h2 before its h1');
    });

    it('passes a page opened by role="heading" at aria-level 1', async () => {
      await expectPageHeadingsInOrder(render(HeadingRoleOpeningFixtureComponent), 'a page whose title is a role="heading"');
    });

    it("reads the opening's level as a reader hears it: aria-level over the tag, and an h1 that takes another role as no heading", async () => {
      const host = render(LevelOverriddenOpeningFixtureComponent);
      expect(await headingsOutOfOrder(host))
        .withContext("the root's run alone: axe orders the level 2 heading, then the h3 one under it")
        .toEqual([]);

      expect(await pageHeadingsOutOfOrder(host)).toEqual(['heading-order: the page opens at h2, not h1']);
    });
  });

  describe('motion', () => {
    it('scores the colours a transition is heading for, not the ones it is passing through', async () => {
      needsMotion();
      TestBed.configureTestingModule({ imports: [MovingFixtureComponent] });
      const fixture = TestBed.createComponent(MovingFixtureComponent);
      fixture.detectChanges();
      const button = (fixture.nativeElement as Element).querySelector('button') as HTMLElement;
      expect(getComputedStyle(button).backgroundColor).toBe('rgb(255, 255, 255)');

      fixture.componentInstance.late.set(true);
      fixture.detectChanges();
      expect(getComputedStyle(button).backgroundColor)
        .withContext('the transition has only just started')
        .toBe('rgb(255, 255, 255)');

      const results = await runAxe(fixture.nativeElement as Element);

      expect(summarizeViolations(results).map(line => line.split(' ')[0])).toContain('color-contrast');
      expect(getComputedStyle(button).backgroundColor).toBe('rgb(136, 136, 136)');
    });

    it('leaves an animation with no end running rather than throwing on it', async () => {
      needsMotion();
      TestBed.configureTestingModule({ imports: [SpinnerFixtureComponent] });
      const fixture = TestBed.createComponent(SpinnerFixtureComponent);
      fixture.detectChanges();
      const spinner = (fixture.nativeElement as Element).querySelector('.spinner') as HTMLElement;
      expect(spinner.getAnimations().length).toBe(1);

      await expectAsync(runAxe(fixture.nativeElement as Element)).toBeResolved();

      expect(spinner.getAnimations().map(animation => animation.playState)).toEqual(['running']);
    });
  });

  describe('below the fold', () => {
    keepThePageWhereFound();

    it('scores a node below the fold once it is scrolled into view, and not before', async () => {
      TestBed.configureTestingModule({ imports: [FoldFixtureComponent] });
      const fixture = TestBed.createComponent(FoldFixtureComponent);
      fixture.detectChanges();
      const pair = (fixture.nativeElement as Element).querySelector('.pair') as HTMLElement;
      expect(pair.getBoundingClientRect().top)
        .withContext('the pair starts below the fold')
        .toBeGreaterThan(window.innerHeight);

      expect(rulesOf(await runAxe(pair)))
        .withContext('a plain pass never reaches below the fold')
        .not.toContain('color-contrast');
      expect(rulesOf(await auditInView(pair))).toContain('color-contrast');
    });

    it('refuses a node no scroll can bring into the band below the 64 px header', async () => {
      TestBed.configureTestingModule({ imports: [OutOfBandFixtureComponent] });
      const fixture = TestBed.createComponent(OutOfBandFixtureComponent);
      fixture.detectChanges();
      const root = fixture.nativeElement as Element;

      await expectAsync(auditInView(root.querySelector('.pinned') as HTMLElement))
        .withContext('pinned under the header')
        .toBeRejectedWithError(/outside the band .*64/);
      await expectAsync(auditInView(root.querySelector('.tall') as HTMLElement))
        .withContext('taller than the band')
        .toBeRejectedWithError(/outside the band .*64/);
    });
  });

  describe('below body\'s box', () => {
    keepThePageWhereFound();

    it('leaves words below body\'s box unscored until their host stands on the page\'s fill', async () => {
      TestBed.configureTestingModule({ imports: [BelowBodyFixtureComponent] });
      const fixture = TestBed.createComponent(BelowBodyFixtureComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const words = host.querySelector('.words') as HTMLElement;
      expect(words.getBoundingClientRect().top)
        .withContext('the words start below body\'s box')
        .toBeGreaterThan(document.body.getBoundingClientRect().bottom);

      const bare = await runAxe(words);
      expect([...bare.passes, ...bare.violations].map(result => result.id))
        .withContext('with no fill, passed or failed')
        .not.toContain('color-contrast');
      const left = bare.incomplete.find(result => result.id === 'color-contrast');
      expect((left?.nodes[0]?.any[0]?.data as { messageKey?: string } | undefined)?.messageKey)
        .withContext('with no fill, why it was left incomplete')
        .toBe('elmPartiallyObscured');
      expect(await contrastUnscored([[words, 'the words with no fill']]))
        .withContext('a sweep that meets them says why')
        .toEqual(['the words with no fill: no pass of its own, left incomplete: elmPartiallyObscured']);

      standOnThePage(host);
      expect(getComputedStyle(host).backgroundColor)
        .withContext('the host paints what body paints')
        .toBe(getComputedStyle(document.body).backgroundColor);
      await expectContrastScored(words, 'on the page\'s fill');
    });
  });

  describe('a rule axe skipped on an error', () => {
    keepThePageWhereFound();

    it('refuses a pass in which axe skipped a rule on an error', async () => {
      TestBed.configureTestingModule({ imports: [NestedHeadingFixtureComponent] });
      const fixture = TestBed.createComponent(NestedHeadingFixtureComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const run = axe.run.bind(axe) as (context: ElementContext, options: RunOptions) => Promise<AxeResults>;
      let planted = '';
      spyOn(axe, 'run').and.callFake(((context: ElementContext, options: RunOptions) =>
        run(context, options).then(results => {
          const skipped: Pick<IncompleteResult, 'id' | 'nodes' | 'error'> = {
            id: planted,
            nodes: [],
            error: { name: 'TypeError', message: 'planted', stack: '' },
          };
          return { ...results, incomplete: [...results.incomplete, skipped as IncompleteResult] };
        })) as unknown as typeof axe.run);

      const passes: readonly (readonly [string, string, () => Promise<unknown>])[] = [
        ['the shared pass', 'aria-allowed-attr', () => runAxe(host)],
        ['the contrast sweep', 'color-contrast', () => contrastUnscored([[host, 'the page']])],
        ['the nested-interactive run', 'nested-interactive', () => nestedInteractiveFindings(host)],
        ['the heading run', 'heading-order', () => headingsOutOfOrder(host)],
        ['the page heading run', 'heading-order', () => pageHeadingsOutOfOrder(host)],
      ];
      for (const [pass, rule, audit] of passes) {
        planted = rule;
        await expectAsync(audit())
          .withContext(`${pass}, with ${rule} filed under incomplete with its error, as axe files a rule that threw`)
          .toBeRejectedWithError(new RegExp(`^axe skipped ${rule} \\(planted\\) on an error$`));
      }
    });

    it('refuses color-contrast thrown on a page pinned above the viewport', async () => {
      TestBed.configureTestingModule({ imports: [OverlayFixtureComponent] });
      const fixture = TestBed.createComponent(OverlayFixtureComponent);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const root = document.documentElement;
      const tall = document.body.appendChild(document.createElement('div'));
      tall.style.height = '3000px';
      const pinned = { position: 'fixed', width: '100%', 'overflow-y': 'scroll', top: '-1700px' };
      root.classList.add('cdk-global-scrollblock');
      for (const [name, value] of Object.entries(pinned)) root.style.setProperty(name, value);
      try {
        expect(document.body.getBoundingClientRect().bottom)
          .withContext("body's box, with <html> pinned 1700px up as the CDK pins a page it found scrolled")
          .toBeLessThan(0);
        expect(host.querySelector('.over')?.getBoundingClientRect().top)
          .withContext('the words, fixed over the viewport as an overlay pane is')
          .toBe(100);

        await expectAsync(runAxe(host))
          .withContext("axe's own throw on color-contrast, ending as axe ends a rule it skipped, and no other rule skipped beside it")
          .toBeRejectedWithError(/^axe skipped color-contrast \((?:(?!\), ).)+ Skipping color-contrast rule\.\) on an error$/);
      } finally {
        root.classList.remove('cdk-global-scrollblock');
        for (const name of Object.keys(pinned)) root.style.removeProperty(name);
        tall.remove();
      }
    });
  });

  describe('either scheme', () => {
    const root = document.documentElement;
    /** The theme classes <html> carried as the running case started, which this describe clears for the case. */
    let found = { light: false, dark: false };

    /**
     * Tears the case's module down, then puts back the theme classes the case
     * found. A ThemeService the case built puts back, as its injector goes,
     * the classes it found: none, since this describe cleared them. TestBed's
     * own teardown runs after every afterEach of this describe, so without
     * the reset here it would clear them again. The classes go back even when
     * a fixture's teardown throws, so a case that fails there still leaves the
     * page as it found it.
     */
    function putBackTheClassesFound(): void {
      try {
        TestBed.resetTestingModule();
      } finally {
        root.classList.toggle('light-theme', found.light);
        root.classList.toggle('dark-theme', found.dark);
      }
    }

    beforeEach(() => {
      found = { light: root.classList.contains('light-theme'), dark: root.classList.contains('dark-theme') };
      root.classList.remove('light-theme', 'dark-theme');
    });

    afterEach(putBackTheClassesFound);

    function renderDarkOnly(): { theme: ThemeService; host: Element } {
      TestBed.configureTestingModule({ imports: [DarkOnlyFixtureComponent] });
      const fixture = TestBed.createComponent(DarkOnlyFixtureComponent);
      fixture.detectChanges();
      return { theme: TestBed.inject(ThemeService), host: fixture.nativeElement as Element };
    }

    it('audits the light scheme and the dark one', () => {
      expect([...AUDIT_SCHEMES]).toEqual(['light', 'dark']);
    });

    it('reports a pair that fails only in the dark theme under the dark scheme alone', async () => {
      const { theme, host } = renderDarkOnly();

      const dark = await withScheme(theme, 'dark', () => {
        expect(theme.effectiveTheme())
          .withContext('forced through the service, not stamped on <html>')
          .toBe('dark');
        return runAxe(host);
      });
      const light = await withScheme(theme, 'light', () => {
        expect(theme.effectiveTheme()).toBe('light');
        return runAxe(host);
      });

      expect(rulesOf(dark)).toContain('color-contrast');
      expect(rulesOf(light)).not.toContain('color-contrast');
    });

    it('forces the scheme the service already resolves to, once its class has been taken off', async () => {
      const { theme, host } = renderDarkOnly();
      TestBed.tick();
      const resolved = theme.effectiveTheme();
      const other = resolved === 'dark' ? 'light' : 'dark';
      expect(root.classList.contains(`${resolved}-theme`))
        .withContext('the service stamped the host scheme')
        .toBeTrue();
      root.classList.remove('light-theme', 'dark-theme');

      await withScheme(theme, resolved, () => {
        expect(root.classList.contains(`${resolved}-theme`))
          .withContext(`${resolved}-theme`)
          .toBeTrue();
        expect(root.classList.contains(`${other}-theme`))
          .withContext(`${other}-theme`)
          .toBeFalse();
        return runAxe(host);
      });
    });

    /**
     * The scheme the host does not resolve to. Forced to it, a pass's restore
     * to 'system' changes the effective theme and the service stamps a class
     * again, so only putting the classes back after that leaves none behind.
     */
    function hostOpposite(theme: ThemeService): EffectiveTheme {
      return theme.effectiveTheme() === 'dark' ? 'light' : 'dark';
    }

    it('leaves neither theme class behind and the preference on system', async () => {
      const { theme, host } = renderDarkOnly();
      expect(theme.theme()).toBe('system');

      await withScheme(theme, hostOpposite(theme), () => runAxe(host));

      expect(root.classList.contains('dark-theme')).withContext('dark-theme').toBeFalse();
      expect(root.classList.contains('light-theme')).withContext('light-theme').toBeFalse();
      expect(theme.theme()).toBe('system');
    });

    it('restores the same way when the pass it wraps rejects', async () => {
      const { theme } = renderDarkOnly();
      const forced = hostOpposite(theme);

      const failingPass = (): Promise<AxeResults> => {
        expect(root.classList.contains(`${forced}-theme`))
          .withContext('forced while the pass runs')
          .toBeTrue();
        return Promise.reject(new Error('the pass failed'));
      };

      await expectAsync(withScheme(theme, forced, failingPass))
        .toBeRejectedWithError('the pass failed');

      expect(root.classList.contains('dark-theme')).withContext('dark-theme').toBeFalse();
      expect(root.classList.contains('light-theme')).withContext('light-theme').toBeFalse();
      expect(theme.theme()).toBe('system');
    });

    it('flips a theme a rendered component reads without a recursive tick', () => {
      TestBed.configureTestingModule({ imports: [ThemeReaderFixtureComponent] });
      const fixture = TestBed.createComponent(ThemeReaderFixtureComponent);
      fixture.detectChanges();
      const theme = TestBed.inject(ThemeService);
      const errors = spyOn(console, 'error');

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(theme, scheme, () => {
          expect(theme.effectiveTheme()).withContext(scheme).toBe(scheme);
        });
      }

      const recursive = errors.calls
        .allArgs()
        .map(args => args.map(String).join(' '))
        .filter(line => line.includes('NG0101'));
      expect(recursive).withContext('console.error lines naming NG0101').toEqual([]);
    });
  });

  describe('the frozen violations', () => {
    const frozenRules = [...new Set(Object.values(KNOWN_VIOLATIONS).flat())].sort();

    it('gives every frozen rule a reason', () => {
      expect(frozenRules.filter(rule => !KNOWN_VIOLATION_REASONS[rule]))
        .withContext('a violation nobody wrote a reason for is an exemption, not a debt')
        .toEqual([]);
    });

    it('keeps no reason for a rule it no longer freezes', () => {
      expect(Object.keys(KNOWN_VIOLATION_REASONS).filter(rule => !frozenRules.includes(rule)))
        .withContext('a reason outliving its row reads as a violation that is still tolerated')
        .toEqual([]);
    });

    it('drops a frozen violation from what a route reports', async () => {
      const results = {
        violations: [{ id: 'color-contrast', nodes: [{ target: ['.a'] }] }],
      } as Parameters<typeof unexpectedViolations>[0];
      const fixtureTable = { '/transactions': ['color-contrast'] };

      expect(unexpectedViolations(results, '/transactions', fixtureTable)).toEqual([]);
    });

    it('still reports a frozen rule on a route that did not carry it', () => {
      const results = {
        violations: [{ id: 'nested-interactive', nodes: [{ target: ['.a'] }] }],
      } as Parameters<typeof unexpectedViolations>[0];
      const fixtureTable = { '/transactions': ['nested-interactive'] };

      expect(unexpectedViolations(results, '/data', fixtureTable)).toEqual([
        'nested-interactive (1): .a',
      ]);
    });

    it('reports a rule nobody froze at all', () => {
      const results = {
        violations: [{ id: 'button-name', nodes: [{ target: ['.b'] }] }],
      } as Parameters<typeof unexpectedViolations>[0];

      expect(unexpectedViolations(results, '/transactions')).toEqual(['button-name (1): .b']);
    });

    it('summarizes a violation with its rule, its count and its first targets', () => {
      const results = {
        violations: [
          { id: 'color-contrast', nodes: [{ target: ['.a'] }, { target: ['.b', '.c'] }] },
        ],
      } as Parameters<typeof summarizeViolations>[0];

      expect(summarizeViolations(results)).toEqual(['color-contrast (2): .a, .b .c']);
    });
  });

  describe('accessible names and descriptions', () => {
    const VISUALLY_HIDDEN =
      'position: absolute; width: 1px; min-width: 0; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap';
    let host: HTMLElement;

    /** `html` rendered in a fresh host on the page, which the case reads by id. */
    function render(html: string): (id: string) => Element {
      host.innerHTML = html;
      return id => host.querySelector(`#${id}`)!;
    }

    beforeEach(() => {
      host = document.createElement('div');
      document.body.appendChild(host);
    });

    afterEach(() => host.remove());

    it('gives a control the name its shown label carries, and none from a display:none label', () => {
      const node = render(`
        <label for="shown">Amount</label><input id="shown" />
        <label for="gone" style="display: none">Amount</label><input id="gone" />
      `);

      expect(accessibleName(node('shown'))).withContext('a shown label').toBe('Amount');
      expect(accessibleName(node('gone'))).withContext('a display:none label').toBe('');
    });

    it('keeps the name of a label clipped out of sight, as a screen reader does', () => {
      const node = render(`<label for="clipped" style="${VISUALLY_HIDDEN}">Amount</label><input id="clipped" />`);

      expect(accessibleName(node('clipped'))).toBe('Amount');
    });

    it('reads the description from the nodes aria-describedby names, in its order, a display:none one included, and from aria-description without them', () => {
      const node = render(`
        <button id="browse" type="button" aria-describedby="second first">Browse</button>
        <span id="first">Photos or CSV.</span>
        <span id="second" style="display: none">Drop files here.</span>
        <button id="plain" type="button">Plain</button>
        <button id="inline" type="button" aria-description="Opens the picker.">Inline</button>
      `);

      expect(accessibleDescription(node('browse'))).toBe('Drop files here. Photos or CSV.');
      expect(accessibleName(node('browse'))).withContext('the name stays the button\'s own').toBe('Browse');
      expect(accessibleDescription(node('plain'))).withContext('nothing describes it').toBe('');
      expect(accessibleDescription(node('inline'))).withContext('aria-description').toBe('Opens the picker.');
    });

    it('holds the words a control shows when its name has them whole, as words, read without regard to case', () => {
      expect(holdsShownWords('Add location to Coffee Shop', 'Add location', 'en')).withContext('at the start').toBeTrue();
      expect(holdsShownWords('View Transactions for Japan trip', 'view transactions', 'en'))
        .withContext('in another case').toBeTrue();
      expect(holdsShownWords('Add\n    location to Cafe', ' Add location ', 'en'))
        .withContext('a run of white space reads as one space').toBeTrue();
      expect(holdsShownWords('檢視交易：「Japan trip」', '檢視交易', 'tc')).withContext('tc, kept whole').toBeTrue();
      expect(holdsShownWords('檢視「Japan trip」的交易', '檢視交易', 'tc'))
        .withContext('tc, split round the name').toBeFalse();
      expect(holdsShownWords('Add tag to Coffee Shop', 'Add location', 'en')).withContext('other words').toBeFalse();
      expect(holdsShownWords('Credit card', 'Edit', 'en')).withContext('only inside a longer word').toBeFalse();
      expect(holdsShownWords('Address of Cafe', 'Add', 'en')).withContext('only at the start of a longer word').toBeFalse();
      expect(holdsShownWords('Edit credit card', 'Edit', 'en'))
        .withContext('whole once, though also inside a longer word').toBeTrue();
      expect(holdsShownWords('Delete Cafe (2)', 'Delete', 'en')).withContext('beside a space').toBeTrue();
      expect(holdsShownWords('目標を追加', '追加', 'ja')).withContext('ja, beside kana').toBeTrue();
      expect(holdsShownWords('新增目標', '目標', 'tc')).withContext('tc, beside Han').toBeTrue();
      expect(() => holdsShownWords('Receipt image 1 of 2 for Cafe', ' ', 'en'))
        .withContext('a control that shows no words').toThrowError(/shows no words/);
    });

    it("reads a control's shown runs as the preview table's, the legend's and the type toggle's own walkers did: each text node apart, its white space one space, past a mat-icon's ligature and whatever an aria-hidden element holds", () => {
      const node = render(`
        <button id="legend" type="button">
          <mat-icon>restaurant</mat-icon>
          <span>  Food
            and   drink </span>
          <span aria-hidden="true">·</span>
          <span><b>$500.00</b>, <i>50%</i></span>
          <span aria-hidden="true"><em>hidden deep</em></span>
          <mat-icon><span>nested ligature</span></mat-icon>
          Edit
        </button>
        <button id="glyph" type="button"><mat-icon>close</mat-icon> <span aria-hidden="true">×</span></button>
      `);

      expect(shownRuns(node('legend')))
        .withContext('every run outside a mat-icon and aria-hidden, in document order')
        .toEqual(['Food and drink', '$500.00', ',', '50%', 'Edit']);
      expect(shownRuns(node('glyph'))).withContext('a control that shows only a glyph').toEqual([]);
    });

    it('refuses to read a name while a pass is still running, and leaves the pass whole', async () => {
      TestBed.configureTestingModule({ imports: [BrokenFixtureComponent] });
      const fixture = TestBed.createComponent(BrokenFixtureComponent);
      fixture.detectChanges();
      const node = render('<button id="named" type="button">Named</button>');

      const pass = runAxe(fixture.nativeElement as Element);
      expect(() => accessibleName(node('named'))).toThrowError(/a pass is still running/);
      expect(rulesOf(await pass)).withContext('the pass it overlapped').toContain('image-alt');
      expect(accessibleName(node('named'))).withContext('once the pass is done').toBe('Named');
    });

    it('leaves axe as it found it, so the next read and the next pass both work', async () => {
      const node = render('<button id="named" type="button">Named</button>');

      expect(accessibleName(node('named'))).toBe('Named');
      node('named').textContent = 'Renamed';
      expect(accessibleName(node('named'))).withContext('a second read, of the DOM as it is now').toBe('Renamed');
      expect(await violationsOf(BrokenFixtureComponent)).withContext('a pass after it').toContain('image-alt');
    });
  });
});
