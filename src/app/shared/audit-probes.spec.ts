import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';

import p3Source from '../../../docs/ui-audit/tools/probes/p3-targets.js' with { loader: 'text' };
import p4Source from '../../../docs/ui-audit/tools/probes/p4-overlap.js' with { loader: 'text' };

interface ProbeRow {
  probe: string;
  route: string;
  selector: string;
  reading: Record<string, unknown> | string;
  verdict: 'pass' | 'fail' | 'info' | 'error';
}

/**
 * Evaluates a probe as the page console does: the file is one expression,
 * and its value is the rows.
 */
function run(source: string): ProbeRow[] {
  return (new Function(`return (${source}\n);`) as () => ProbeRow[])();
}

function rowFor(rows: ProbeRow[], selector: string): ProbeRow | undefined {
  return rows.find(row => row.selector === selector);
}

function readingOf(row: ProbeRow | undefined): Record<string, unknown> {
  return row && typeof row.reading === 'object' ? row.reading : {};
}

/** A probe's `W×H` figure as numbers, or zeros where it printed none. */
function sides(figure: unknown): { width: number; height: number } {
  const [width, height] = typeof figure === 'string' ? figure.split('×').map(Number) : [0, 0];
  return { width: width || 0, height: height || 0 };
}

function afterBoxOf(source: string): string {
  return /\n {2}const afterBox = [\s\S]*?\n {2}};\n/.exec(source)?.[0] ?? '';
}

const FIXTURE_STYLES = `
  .probe-stage {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 2147483000;
    display: flex;
    align-items: flex-start;
    gap: 80px;
    padding: 60px;
    background: Canvas;
  }
  .probe-stage .cell {
    position: relative;
    display: flex;
    flex: none;
  }
  .probe-stage button.plain {
    appearance: none;
    position: relative;
    display: block;
    flex: none;
    box-sizing: border-box;
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: ButtonFace;
  }
  .probe-stage button.plain::after {
    content: '';
    position: absolute;
  }
  #probe-margin {
    width: 34px;
    height: 18px;
  }
  #probe-margin::after {
    top: -3px;
    bottom: -3px;
    left: 5px;
    right: 5px;
    box-sizing: border-box;
    padding: 12px;
    margin: -12px;
  }
  .probe-stage #probe-corner {
    position: absolute;
    top: -15px;
    left: -7px;
    width: 6px;
    height: 6px;
  }
  #probe-insets {
    width: 28px;
    height: 20px;
  }
  #probe-insets::after {
    inset: -10px -6px;
  }
  #probe-positive {
    width: 20px;
    height: 20px;
  }
  #probe-positive::after {
    inset: -20px;
    margin: 8px;
  }
  #probe-first,
  #probe-second {
    width: 30px;
    height: 30px;
  }
  #probe-first::after,
  #probe-second::after {
    inset: -5px;
  }
`;

@Component({
  template: `
    <div class="probe-stage">
      <div class="cell">
        <button class="plain" id="probe-margin" type="button" aria-label="Margin"></button>
        <button class="plain" id="probe-corner" type="button" aria-label="Corner"></button>
      </div>
      <div class="cell">
        <button class="plain" id="probe-insets" type="button" aria-label="Insets"></button>
      </div>
      <div class="cell">
        <button class="plain" id="probe-positive" type="button" aria-label="Positive"></button>
      </div>
      <div class="cell">
        <button class="plain" id="probe-first" type="button" aria-label="First"></button>
        <button class="plain" id="probe-second" type="button" aria-label="Second"></button>
      </div>
    </div>
  `,
  styles: FIXTURE_STYLES,
})
class PlainHost {}

@Component({
  imports: [MatChipsModule, MatFormFieldModule, MatIconModule],
  template: `
    <div class="probe-stage">
      <mat-form-field appearance="outline" class="tags-field" [style.width.px]="width()">
        <mat-chip-grid #grid aria-label="Tags">
          @for (tag of tags(); track tag) {
            <mat-chip-row>
              {{ tag }}
              <button matChipRemove type="button" [id]="'probe-remove-' + tag" [attr.aria-label]="'Remove ' + tag">
                <mat-icon>cancel</mat-icon>
              </button>
            </mat-chip-row>
          }
        </mat-chip-grid>
        <input placeholder="Add" [matChipInputFor]="grid" />
      </mat-form-field>
    </div>
  `,
  styles: FIXTURE_STYLES,
})
class ChipHost {
  readonly tags = signal(['rent']);
  readonly width = signal(360);
}

/**
 * A transaction row's shape, by its classes alone: a row whose host takes
 * a press anywhere on it, its first line a button 24px tall, a strip below
 * that is a Tab stop, and a menu in its corner.
 */
@Component({
  template: `
    <div class="probe-stage">
      <div class="transaction-row" id="probe-row">
        <button class="plain" id="probe-row-menu" type="button" aria-label="More actions"></button>
        <button class="plain row-activate" id="probe-row-button" type="button" aria-label="Weekly shop"></button>
        <span id="probe-row-strip" role="group" aria-label="Details" tabindex="0"></span>
      </div>
    </div>
  `,
  styles: `${FIXTURE_STYLES}
    #probe-row {
      position: relative;
      flex: none;
      box-sizing: border-box;
      width: 300px;
      height: 80px;
      padding: 8px;
    }
    #probe-row-button {
      width: 284px;
      height: 24px;
    }
    #probe-row-strip {
      display: block;
      width: 200px;
      height: 24px;
      margin-top: 2px;
    }
    .probe-stage #probe-row-menu {
      position: absolute;
      top: 0;
      right: 0;
      width: 40px;
      height: 40px;
    }
  `,
})
class RowHost {}

describe('the audit probes P3 and P4 over an ::after', () => {
  describe('on plain buttons', () => {
    let fixture: ComponentFixture<PlainHost>;
    let p3: ProbeRow[];
    let p4: ProbeRow[];

    beforeEach(() => {
      fixture = TestBed.createComponent(PlainHost);
      fixture.detectChanges();
      p3 = run(p3Source);
      p4 = run(p4Source);
    });

    it('P3 reads an ::after shaped as Material’s chip remove, insets and a negative margin, as 48 by 48', () => {
      const row = rowFor(p3, '#probe-margin');
      const reading = readingOf(row);
      expect(reading['box']).withContext('the button’s own box').toBe('34×18');
      expect(reading['after']).withContext('insets grown by the 12px negative margin a side').toBe('48×48');
      expect(reading['area']).withContext('the area a press can land in').toBe('48×48');
      expect(reading['under']).withContext('no floor is missed').toBeNull();
      expect(reading['hits']).withContext('each of the five points reaches the button').toBe('5/5');
      expect(row?.verdict).toBe('info');
    });

    it('P4 joins the same 48 by 48 area, and so lists a control standing in its corner', () => {
      const row = rowFor(p4, '#probe-margin | #probe-corner');
      const reading = readingOf(row);
      expect(row).withContext('the pair the corner makes with the grown area').toBeDefined();
      expect(reading['first']).withContext('the area P4 joined for the button').toBe('48×48');
      expect(reading['overlap']).toBe('6×6');
      expect(reading['centreGoesTo']).toBe('second');
    });

    it('P3 reads an ::after placed by insets alone, the review card’s remove, as it did', () => {
      const row = rowFor(p3, '#probe-insets');
      const reading = readingOf(row);
      expect(reading['box']).toBe('28×20');
      expect(reading['after']).withContext('inset: -10px -6px round 28 by 20').toBe('40×40');
      expect(reading['area']).toBe('40×40');
      expect(reading['under']).toBeNull();
      expect(row?.verdict).toBe('info');
    });

    it('P3 shrinks an ::after by a positive margin', () => {
      const reading = readingOf(rowFor(p3, '#probe-positive'));
      expect(reading['after']).withContext('inset: -20px round 20 by 20, less an 8px margin a side').toBe('44×44');
      expect(reading['area']).toBe('44×44');
    });

    it('P4 reads edges 4/4 on the control no neighbour covers and fewer on the one a neighbour covers', () => {
      const reading = readingOf(rowFor(p4, '#probe-first | #probe-second'));
      expect(reading['first']).toBe('40×40');
      expect(reading['second']).toBe('40×40');
      expect(reading['firstEdges'])
        .withContext('the first button’s trailing edge lies under the second’s ::after')
        .toBe('3/4');
      expect(reading['secondEdges']).withContext('the second button is painted over the first').toBe('4/4');
      expect(readingOf(rowFor(p4, '#probe-margin | #probe-corner'))['firstEdges'])
        .withContext('a corner is no edge’s middle')
        .toBe('4/4');
    });
  });

  describe('on a real chip row', () => {
    let fixture: ComponentFixture<ChipHost>;

    beforeEach(() => {
      fixture = TestBed.createComponent(ChipHost);
      fixture.detectChanges();
    });

    it('P3 reads the remove button’s area as 40 by 40 or more after clipping', () => {
      const rows = run(p3Source);
      const reading = readingOf(rowFor(rows, '#probe-remove-rent'));
      const after = sides(reading['after']);
      const area = sides(reading['area']);
      expect(after.width).withContext(`the ::after’s width, read ${String(reading['after'])}`).toBeGreaterThanOrEqual(40);
      expect(after.height).withContext(`the ::after’s height, read ${String(reading['after'])}`).toBeGreaterThanOrEqual(40);
      expect(area.width).withContext(`the area’s width, read ${String(reading['area'])}`).toBeGreaterThanOrEqual(40);
      expect(area.height).withContext(`the area’s height, read ${String(reading['area'])}`).toBeGreaterThanOrEqual(40);
      expect(reading['under']).toBeNull();
    });

    it('P4 joins the area P3 read for the remove button, and so lists a control standing in its corner', () => {
      const remove = document.getElementById('probe-remove-rent');
      const box = remove?.getBoundingClientRect();
      const corner = document.createElement('button');
      corner.id = 'probe-chip-corner';
      corner.type = 'button';
      corner.setAttribute('aria-label', 'Corner');
      corner.style.cssText = `position: fixed; left: ${(box?.left ?? 0) - 7}px; top: ${(box?.top ?? 0) - 15}px; `
        + 'width: 6px; height: 6px; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.querySelector('.probe-stage')?.append(corner);

      const area = readingOf(rowFor(run(p3Source), '#probe-remove-rent'))['area'];
      const row = rowFor(run(p4Source), '#probe-remove-rent | #probe-chip-corner');
      const reading = readingOf(row);
      expect(row).withContext('the pair the corner makes with the remove button’s area').toBeDefined();
      expect(reading['first']).withContext('P4’s area for the remove button against P3’s').toBe(area);
      expect(sides(reading['first']).width).toBeGreaterThanOrEqual(40);
      expect(sides(reading['first']).height).toBeGreaterThanOrEqual(40);
    });
  });

  describe("on a transaction row, whose host takes the press its button's 24px line does not", () => {
    let fixture: ComponentFixture<RowHost>;

    beforeEach(() => {
      fixture = TestBed.createComponent(RowHost);
      fixture.detectChanges();
    });

    it("P3 reads the row's button by its row, and so under no floor, with a note that says so", () => {
      const row = rowFor(run(p3Source), '#probe-row-button');
      const reading = readingOf(row);
      expect(reading['box']).withContext("the button's own box").toBe('284×24');
      expect(reading['area']).withContext('the area a press can land in is the row').toBe('300×80');
      expect(reading['under']).withContext('no floor is missed').toBeNull();
      expect(reading['note']).toBe('box under the floor; its row takes the press');
      expect(reading['takenBy']).withContext("the row's own strip and menu are counted apart, as a field's suffix is").toEqual([]);
      expect(row?.verdict).toBe('info');
    });

    it("P3 still reads the row's strip on its own, under the 40px floor", () => {
      const row = rowFor(run(p3Source), '#probe-row-strip');
      expect(readingOf(row)['under']).toBe(40);
      expect(row?.verdict).toBe('fail');
    });

    it("P4 pairs the row's button with nothing inside its own row", () => {
      const pairs = run(p4Source).filter(row => row.selector.includes('#probe-row-button'));
      expect(pairs.map(row => row.selector)).toEqual([]);
    });

    it('P4 still pairs it with a control from outside standing over the row, by the area P3 read', () => {
      const box = document.getElementById('probe-row')!.getBoundingClientRect();
      const over = document.createElement('button');
      over.id = 'probe-row-over';
      over.type = 'button';
      over.setAttribute('aria-label', 'Over');
      over.style.cssText = `position: fixed; left: ${box.left + 20}px; top: ${box.bottom - 12}px; `
        + 'width: 40px; height: 40px; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0;';
      document.querySelector('.probe-stage')?.append(over);

      const row = rowFor(run(p4Source), '#probe-row-button | #probe-row-over');
      expect(row).withContext("the pair a control over the row's foot makes with the row").toBeDefined();
      expect(readingOf(row)['first']).toBe(readingOf(rowFor(run(p3Source), '#probe-row-button'))['area']);
    });
  });

  it('both files carry one afterBox', () => {
    expect(afterBoxOf(p3Source)).withContext('P3’s afterBox, found').toContain('getComputedStyle(el, \'::after\')');
    expect(afterBoxOf(p4Source)).toBe(afterBoxOf(p3Source));
  });
});
