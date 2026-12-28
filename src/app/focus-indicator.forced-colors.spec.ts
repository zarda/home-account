/**
 * What forced colours keep of a focused Material button, read in a browser
 * that renders them: `npm run test:forced-colors` starts ChromeHeadless with
 * `--force-high-contrast` (karma.forced-colors.conf.cjs), and `test:ci` leaves
 * this file out, so it runs locally, like `test:ios`.
 *
 * In forced colours Material outlines every kind of button the app holds in a
 * solid line, and the app's clear of a focused button's outline stands under
 * `(forced-colors: none)` alone (styles.scss), so that line stays. Karma lays
 * the app's sheet after Material's, so a clear outside that query would win
 * their tie here, and the outline would read none.
 *
 * The sidebar marks the page's own link with a 2px outline of its own in
 * forced colours, at the link's edge. A focused link draws its indicator
 * 4px inside the link there (styles.scss), so on the page's own link the two
 * lines stand apart, and a focused link elsewhere never looks like the mark.
 */
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslationService } from './core/services/translation.service';
import { SidebarComponent } from './shared/layout/sidebar/sidebar.component';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom, of } from 'rxjs';
import { CategoryManagerComponent } from './features/settings/category-manager/category-manager.component';
import { CategoryService } from './core/services/category.service';
import { NotificationService } from './core/services/notification.service';
import { AnnouncerService } from './core/services/announcer.service';
import { channels, createTranslationStub, paintedBackground, provideNoMotion } from './core/services/testing';

/** A Material button of each kind the app holds, by its `data-case`. */
@Component({
  selector: 'app-forced-colours-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button mat-button type="button" data-case="text">Cancel</button>
    <button mat-flat-button type="button" data-case="flat">Save</button>
    <button mat-stroked-button type="button" data-case="stroked">Browse</button>
    <button mat-raised-button type="button" data-case="raised">Donate</button>
    <button mat-icon-button type="button" data-case="icon" aria-label="Edit">
      <mat-icon>edit</mat-icon>
    </button>
  `,
})
class ForcedColoursHostComponent {}

@Component({
  selector: 'app-forced-colours-warn-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule],
  template: `
    <button mat-flat-button color="warn" type="button" data-case="flat">Delete</button>
    <button mat-stroked-button color="warn" type="button" data-case="stroked">Delete</button>
    <button mat-flat-button color="primary" type="button" data-case="flat-primary">Save</button>
    <button mat-stroked-button color="primary" type="button" data-case="stroked-primary">Save</button>
    <button mat-raised-button color="primary" type="button" data-case="raised-primary">Donate</button>
  `,
})
class ForcedColoursWarnHostComponent {}

/** The two floating buttons, bare as Material draws them and sized as the transactions page sizes its own. */
@Component({
  selector: 'app-forced-colours-fab-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button mat-fab type="button" data-case="fab" aria-label="Add">
      <mat-icon>add</mat-icon>
    </button>
    <button mat-mini-fab type="button" data-case="mini-fab" aria-label="Add">
      <mat-icon>add</mat-icon>
    </button>
    <button mat-fab color="primary" type="button" class="add-fab !w-12 !h-12 !min-w-0" data-case="add-fab" aria-label="Add transaction">
      <mat-icon>add</mat-icon>
    </button>
  `,
})
class ForcedColoursFabHostComponent {}

/** A dialog with a body and the shared row of two buttons under it. */
@Component({
  selector: 'app-forced-colours-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>Delete this goal?</h2>
    <mat-dialog-content>Its history goes with it.</mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" mat-dialog-close>Cancel</button>
      <button mat-flat-button color="warn" type="button">Delete</button>
    </mat-dialog-actions>
  `,
})
class ForcedColoursDialogComponent {}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** A colour as `rgb(r, g, b)`, for the text of an expectation. */
const css = (rgb: readonly number[]): string => `rgb(${rgb.join(', ')})`;

/** A computed colour that is opaque, as `rgb(r, g, b)`. */
function opaque(computed: string, what: string): string {
  const read = channels(computed);
  expect(read.alpha).withContext(`${what} is opaque`).toBe(1);
  return css(read.rgb.map(Math.round));
}

describe('a button in forced colours', () => {
  it('draws a resting stroked button one line, its border on every side, in one colour off the surface it stands on, its words off that surface too', () => {
    TestBed.configureTestingModule({ imports: [ForcedColoursHostComponent], providers: [provideNoMotion()] });
    const fixture = TestBed.createComponent(ForcedColoursHostComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    try {
      fixture.detectChanges();
      const button = host.querySelector<HTMLElement>('[data-case="stroked"]')!;
      expect(document.activeElement).withContext('focus, on nothing: the button is read at rest').toBe(document.body);
      const surface = css(paintedBackground(host));
      const style = getComputedStyle(button);
      const edges = SIDES.map(side => {
        expect(style.getPropertyValue(`border-${side}-style`)).withContext(`its ${side} border`).toBe('solid');
        expect(parseFloat(style.getPropertyValue(`border-${side}-width`))).withContext(`its ${side} border, px`).toBeGreaterThanOrEqual(1);
        return opaque(style.getPropertyValue(`border-${side}-color`), `its ${side} border`);
      });
      expect(new Set(edges).size).withContext('colours among its four sides').toBe(1);
      expect(style.outlineStyle).withContext('an outline round the border at rest: the border is its one line').toBe('none');
      expect(edges[0]).withContext('its border against the surface it stands on').not.toBe(surface);
      expect(css(paintedBackground(button))).withContext('the colour painted under its words, the surface it stands on').toBe(surface);
      expect(opaque(style.color, 'its words')).withContext('its words against that surface').not.toBe(surface);
    } finally {
      host.remove();
    }
  });

  it('draws a resting FAB and mini FAB, and the page\'s own Add, a boundary off the surface around it, the glyph off the face under it', () => {
    TestBed.configureTestingModule({ imports: [ForcedColoursFabHostComponent], providers: [provideNoMotion()] });
    const fixture = TestBed.createComponent(ForcedColoursFabHostComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    try {
      fixture.detectChanges();
      expect(document.activeElement).withContext('focus, on nothing: each is read at rest').toBe(document.body);
      const surface = css(paintedBackground(host));
      for (const kind of ['fab', 'mini-fab', 'add-fab']) {
        const button = host.querySelector<HTMLElement>(`[data-case="${kind}"]`)!;
        const drawn = [
          { where: 'outline', style: getComputedStyle(button).outlineStyle, width: getComputedStyle(button).outlineWidth, colour: getComputedStyle(button).outlineColor },
          { where: 'border', style: getComputedStyle(button).borderTopStyle, width: getComputedStyle(button).borderTopWidth, colour: getComputedStyle(button).borderTopColor },
          ...SIDES.map(side => {
            const before = getComputedStyle(button, '::before');
            return {
              where: `::before ${side}`,
              style: before.getPropertyValue(`border-${side}-style`),
              width: before.getPropertyValue(`border-${side}-width`),
              colour: before.getPropertyValue(`border-${side}-color`),
            };
          }),
        ].filter(line => line.style === 'solid' && parseFloat(line.width) >= 1);
        expect(drawn.map(line => line.where))
          .withContext(`the ${kind}: where a boundary is drawn, which is the transparent border Material lays over the face, on every side`)
          .toEqual(SIDES.map(side => `::before ${side}`));
        const boundaries = drawn.map(line => opaque(line.colour, `the ${kind}'s boundary, ${line.where}`));
        expect(new Set(boundaries).size).withContext(`the ${kind}: colours among its boundary's sides`).toBe(1);
        const boundary = boundaries[0];
        expect(boundary).withContext(`the ${kind}'s boundary against the surface around it`).not.toBe(surface);
        const before = getComputedStyle(button, '::before');
        expect([before.content, before.position, before.top, before.left])
          .withContext(`the ${kind}: the box that carries the boundary, laid over the whole face`)
          .toEqual(['""', 'absolute', '0px', '0px']);
        const face = css(paintedBackground(button));
        const glyph = button.querySelector<HTMLElement>('mat-icon')!;
        expect(opaque(getComputedStyle(glyph).color, `the ${kind}'s glyph`)).withContext(`the ${kind}'s glyph against the face under it`).not.toBe(face);
        if (face === surface) {
          expect(boundary).withContext(`the ${kind}, its face the page's own colour: the boundary is all that marks it off`).not.toBe(face);
        }
      }
    } finally {
      host.remove();
    }
  });

  it("draws the line over a dialog's row of buttons: solid, a pixel or more, in a colour off the dialog's surface", async () => {
    TestBed.configureTestingModule({ imports: [ForcedColoursDialogComponent], providers: [provideNoMotion()] });
    const ref = TestBed.inject(MatDialog).open(ForcedColoursDialogComponent);
    try {
      await firstValueFrom(ref.afterOpened());
      const row = document.querySelector<HTMLElement>('mat-dialog-actions')!;
      const surface = css(paintedBackground(row));
      const style = getComputedStyle(row);
      expect(style.borderTopStyle).withContext("the row's top line").toBe('solid');
      expect(parseFloat(style.borderTopWidth)).withContext("the row's top line, px").toBeGreaterThanOrEqual(1);
      expect(opaque(style.borderTopColor, "the row's top line")).withContext("the row's top line against the dialog's surface").not.toBe(surface);
      expect(css(paintedBackground(document.querySelector<HTMLElement>('mat-dialog-content')!)))
        .withContext('the surface under the body above the line, the same as under the row')
        .toBe(surface);
    } finally {
      ref.close();
    }
  });

  it("holds a resting filled button's boundary: Material's 1px solid outline, off its face, on a flat, a warn and a raised one", () => {
    TestBed.configureTestingModule({ imports: [ForcedColoursWarnHostComponent], providers: [provideNoMotion()] });
    const fixture = TestBed.createComponent(ForcedColoursWarnHostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    for (const kind of ['flat-primary', 'flat', 'raised-primary']) {
      const style = getComputedStyle(host.querySelector<HTMLElement>(`[data-case="${kind}"]`) as HTMLElement);
      expect(style.outlineStyle).withContext(`the ${kind} button's outline`).toBe('solid');
      expect(parseFloat(style.outlineWidth)).withContext(`the ${kind} button's outline width`).toBeGreaterThanOrEqual(1);
      expect(style.outlineColor).withContext(`the ${kind} button's outline against its face`).not.toBe(style.backgroundColor);
    }
    fixture.destroy();
  });

  it('gives a warn button the boundary and the readable words its primary twin has: a drawn border on a stroked one, an outline on a filled one, the system face under the words of both', () => {
    TestBed.configureTestingModule({ imports: [ForcedColoursWarnHostComponent], providers: [provideNoMotion()] });
    const fixture = TestBed.createComponent(ForcedColoursWarnHostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const read = (selector: string) => getComputedStyle(host.querySelector<HTMLElement>(selector) as HTMLElement);

    const stroked = read('[data-case="stroked"]');
    expect(stroked.borderTopStyle).withContext("the stroked button's border").toBe('solid');
    expect(parseFloat(stroked.borderTopWidth)).withContext("the stroked button's border width").toBeGreaterThanOrEqual(1);
    expect(stroked.borderTopColor).withContext("the stroked button's border against its face").not.toBe(stroked.backgroundColor);

    for (const [warn, primary] of [['flat', 'flat-primary'], ['stroked', 'stroked-primary']]) {
      const own = read(`[data-case="${warn}"]`);
      const twin = read(`[data-case="${primary}"]`);
      expect(own.borderTopStyle).withContext(`the ${warn} button's border style, as its primary twin's`).toBe(twin.borderTopStyle);
      expect(own.borderTopWidth).withContext(`the ${warn} button's border width, as its primary twin's`).toBe(twin.borderTopWidth);
      expect(own.outlineStyle).withContext(`the ${warn} button's outline style, as its primary twin's`).toBe(twin.outlineStyle);
      expect(own.outlineWidth).withContext(`the ${warn} button's outline width, as its primary twin's`).toBe(twin.outlineWidth);
      expect(own.outlineColor).withContext(`the ${warn} button's outline colour, as its primary twin's`).toBe(twin.outlineColor);
      expect(own.color).withContext(`the ${warn} button's words, as its primary twin's`).toBe(twin.color);
      expect(own.backgroundColor).withContext(`the ${warn} button's face, as its primary twin's`).toBe(twin.backgroundColor);
      expect(own.color).withContext(`the ${warn} button's words against its face`).not.toBe(own.backgroundColor);
    }
    fixture.destroy();
  });
});

describe('the focus look in forced colours', () => {
  let fixture: ComponentFixture<ForcedColoursHostComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ForcedColoursHostComponent], providers: [provideNoMotion()] });
    fixture = TestBed.createComponent(ForcedColoursHostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    fixture.destroy();
  });

  it('runs in forced colours', () => {
    expect(matchMedia('(forced-colors: active)').matches)
      .withContext('started by npm run test:forced-colors, whose launcher passes --force-high-contrast')
      .toBeTrue();
  });

  it('a focused Material button keeps an outline', () => {
    const host = fixture.nativeElement as HTMLElement;
    for (const kind of ['text', 'flat', 'stroked', 'raised', 'icon']) {
      const button = host.querySelector<HTMLElement>(`[data-case="${kind}"]`);
      expect(button).withContext(`the ${kind} button`).not.toBeNull();
      if (!button) continue;
      TestBed.inject(FocusMonitor).focusVia(button, 'keyboard');
      fixture.detectChanges();
      expect(button.matches(':focus-visible')).withContext(`the ${kind} button, focused as a key press does`).toBeTrue();
      const style = getComputedStyle(button);
      expect(style.outlineStyle).withContext(`the ${kind} button's outline`).toBe('solid');
      expect(parseFloat(style.outlineWidth)).withContext(`the ${kind} button's outline width`).toBeGreaterThanOrEqual(1);
      button.blur();
    }
  });
});

/** Somewhere for the sidebar's Dashboard link to land, so it reads as the page's own. */
@Component({ selector: 'app-forced-colours-stub-page', changeDetection: ChangeDetectionStrategy.OnPush, template: '' })
class ForcedColoursStubPageComponent {}

describe("the sidebar's links in forced colours", () => {
  let fixture: ComponentFixture<SidebarComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [SidebarComponent],
      providers: [
        provideNoMotion(),
        provideRouter([{ path: 'dashboard', component: ForcedColoursStubPageComponent }]),
        { provide: TranslationService, useValue: createTranslationStub() },
      ],
    });
    fixture = TestBed.createComponent(SidebarComponent);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/dashboard');
    fixture.detectChanges();
  });

  afterEach(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    fixture.destroy();
  });

  it("a focused link draws its indicator 2px or more inside the outline that marks the page's own link", () => {
    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('a.nav-item')];
    const active = links.find(link => link.classList.contains('active')) ?? null;
    const other = links.find(link => !link.classList.contains('active')) ?? null;
    expect(active).withContext("the page's own link, Dashboard").not.toBeNull();
    expect(other).withContext('another link').not.toBeNull();
    if (!active || !other) return;
    const mark = getComputedStyle(active);
    expect(mark.outlineStyle).withContext("the page's own link, marked by its outline").toBe('solid');
    const markInner = -parseFloat(mark.outlineOffset);
    for (const [link, state] of [[active, "the page's own link"], [other, 'another link']] as const) {
      TestBed.inject(FocusMonitor).focusVia(link, 'keyboard');
      fixture.detectChanges();
      expect(link.matches(':focus-visible')).withContext(`${state}, focused as a key press does`).toBeTrue();
      if (link === active) {
        expect(getComputedStyle(link).outlineStyle).withContext(`${state}: its mark, kept while focused`).toBe('solid');
      }
      const indicator = link.querySelector<HTMLElement>(':scope > .mat-focus-indicator');
      expect(indicator).withContext(`${state}: its focus indicator`).not.toBeNull();
      if (!indicator) continue;
      const line = getComputedStyle(indicator, '::before');
      expect(line.content).withContext(`${state}: the indicator's show rule holds`).toBe('""');
      expect(line.display).withContext(`${state}: shown`).toBe('block');
      const box = indicator.getBoundingClientRect();
      const edge = link.getBoundingClientRect();
      const outer = Math.min(
        box.top - edge.top + parseFloat(line.marginTop),
        edge.right - box.right + parseFloat(line.marginRight),
        edge.bottom - box.bottom + parseFloat(line.marginBottom),
        box.left - edge.left + parseFloat(line.marginLeft)
      );
      expect(outer)
        .withContext(`${state}: the indicator's outer edge, px inside the link, against the mark's inner edge ${markInner}px in`)
        .toBeGreaterThanOrEqual(markInner + 2);
      link.blur();
    }
  });
});

describe('a toggle group in a narrow row, in forced colours', () => {
  it("keeps the mark Material draws on a checked segment, the band its focus overlay fills, though the row drops the selection tick", async () => {
    await TestBed.configureTestingModule({
      imports: [CategoryManagerComponent],
      providers: [
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: CategoryService, useValue: { loadCategories: () => of([]) } },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        provideNoMotion(),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(CategoryManagerComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    try {
      fixture.detectChanges();
      (host.querySelector('.manager-header') as HTMLElement).style.width = '256px';
      fixture.detectChanges();

      const segments = Array.from(host.querySelectorAll<HTMLElement>('.manager-header mat-button-toggle'));
      (segments[0].querySelector('.mat-button-toggle-button') as HTMLElement).click();
      fixture.detectChanges();
      const checked = segments[0];
      const other = segments[1];
      expect(checked.classList.contains('mat-button-toggle-checked')).withContext('a checked segment').toBeTrue();

      const tick = checked.querySelector('.mat-button-toggle-checkbox-wrapper') as HTMLElement;
      expect(getComputedStyle(tick).display).withContext("the row's rule drops the selection tick").toBe('none');

      const band = getComputedStyle(checked.querySelector('.mat-button-toggle-focus-overlay') as HTMLElement);
      expect(band.borderBottomStyle).withContext("the checked segment's band, drawn").toBe('solid');
      expect(parseFloat(band.borderBottomWidth)).withContext("the checked segment's band, its width").toBeGreaterThanOrEqual(1);
      expect(band.opacity).withContext("the checked segment's band, its opacity").not.toBe('0');
      expect(getComputedStyle(other.querySelector('.mat-button-toggle-focus-overlay') as HTMLElement).borderBottomWidth)
        .withContext('an unchecked segment draws no band')
        .toBe('0px');
    } finally {
      host.remove();
    }
  });
});
