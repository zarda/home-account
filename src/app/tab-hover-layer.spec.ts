import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatTabsModule } from '@angular/material/tabs';
import { provideNoMotion, selectorsOf, styleRules } from './core/services/testing';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTabsModule],
  template: `
    <mat-tab-group>
      <mat-tab label="Budgets">one</mat-tab>
      <mat-tab label="Recurring">two</mat-tab>
    </mat-tab-group>
  `,
})
class TabsHost {}

/** The selector with every `:hover` taken to hold and its pseudo-element left off, for `matches()`. */
function whenHovered(selector: string): string {
  return selector.replace(/::[\w-]+$/, '').replace(/:hover/g, ':is(*)');
}

/** The classes, attributes and pseudo-classes a selector counts, a `:not()` by its argument. */
function classCount(selector: string): number {
  return (selector.replace(/:not\(/g, '(').match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) ?? []).length;
}

describe("A tab's hover layer on a touch screen (#680)", () => {
  let fixture: ComponentFixture<TabsHost>;
  let layers: HTMLElement[];

  /** The rules that set the opacity of a hovered tab's layer, each with the media query it stands under. */
  const hoverLayerRules = () =>
    styleRules().flatMap(({ media, rule }) =>
      selectorsOf(rule.selectorText)
        .filter(selector =>
          selector.includes(':hover') &&
          selector.endsWith('.mdc-tab__ripple::before') &&
          !selector.includes('mat-mdc-tab-link') &&
          rule.style.getPropertyValue('opacity') !== '')
        .map(selector => ({ media, selector, opacity: rule.style.getPropertyValue('opacity').trim() })));

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TabsHost], providers: [provideNoMotion()] });
    fixture = TestBed.createComponent(TabsHost);
    fixture.detectChanges();
    layers = Array.from(fixture.nativeElement.querySelectorAll('.mat-mdc-tab .mdc-tab__ripple')) as HTMLElement[];
  });

  it('is painted by a rule of Material\'s that reads no token: a fixed opacity on the hovered tab', () => {
    const materials = hoverLayerRules().filter(({ media }) => media === null);

    expect(materials.map(({ selector, opacity }) => `${selector} { opacity: ${opacity} }`))
      .withContext('Material\'s rule for a hovered tab\'s layer, outside any media query; were it to read a token, the token is what a touch screen would set')
      .toEqual(['.mat-mdc-tab:hover .mdc-tab__ripple::before { opacity: 0.04 }']);
  });

  it('is taken off where no pointer hovers, by a rule that outranks Material\'s by its selector', () => {
    const all = hoverLayerRules();
    const material = all.find(({ media }) => media === null);
    const touch = all.filter(({ media }) => media !== null);

    expect(layers.length).withContext('the two tabs\' layers').toBe(2);
    expect(touch.map(({ media, opacity }) => `${media}: ${opacity}`))
      .withContext('the rule for a hovered tab\'s layer under a media query: a finger leaves :hover on the tab it tapped, and the layer with it')
      .toEqual(['(hover: none): 0']);
    for (const layer of layers) {
      expect(layer.matches(whenHovered(touch[0]?.selector ?? ':not(*)')))
        .withContext('the rule reaches each tab\'s layer once its tab is hovered')
        .toBeTrue();
    }
    expect(classCount(touch[0]?.selector ?? ''))
      .withContext('the classes its selector counts, over Material\'s three: the rule wins on a touch screen in either sheet order')
      .toBeGreaterThan(classCount(material?.selector ?? ''));
  });

  it('leaves the layer of a tab the keyboard or a script focused, which Material paints by another rule', () => {
    const touch = hoverLayerRules().find(({ media }) => media !== null);
    const tab = layers[0].closest('.mat-mdc-tab') as HTMLElement;

    for (const focused of ['cdk-keyboard-focused', 'cdk-program-focused']) {
      tab.classList.add(focused);
      expect(layers[0].matches(whenHovered(touch?.selector ?? '*')))
        .withContext(`a hovered tab that is ${focused}: its focus layer stays`)
        .toBeFalse();
      tab.classList.remove(focused);
    }
    for (const pressed of ['cdk-mouse-focused', 'cdk-touch-focused']) {
      tab.classList.add(pressed);
      expect(layers[0].matches(whenHovered(touch?.selector ?? ':not(*)')))
        .withContext(`a hovered tab that is ${pressed}, as a tap leaves it: its layer goes`)
        .toBeTrue();
      tab.classList.remove(pressed);
    }
  });

  it('leaves the layer as Material paints it where a pointer hovers, as this window computes it', () => {
    const hovers = !matchMedia('(hover: none)').matches;

    expect(hoverLayerRules().filter(({ media }) => media !== null && !media.includes('hover: none')))
      .withContext('no rule of the app\'s sets the layer under any other query')
      .toEqual([]);
    expect(hovers).withContext('ChromeHeadless answers (hover: hover), so the touch rule is read from the stylesheet and not from a computed style').toBeTrue();
  });
});
