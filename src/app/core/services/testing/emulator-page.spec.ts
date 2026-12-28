import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { tabLabelled, waitOnPage } from './emulator-page';
import { provideNoMotion } from './no-motion';

@Component({
  imports: [MatTabsModule, MatIconModule],
  template: `
    <mat-tab-group>
      <mat-tab label="Analysis">one</mat-tab>
      <mat-tab>
        <ng-template mat-tab-label>
          <mat-icon>query_stats</mat-icon>
          <span class="long">Cash-flow Forecast</span>
          <span class="short">Forecast</span>
        </ng-template>
        two
      </mat-tab>
      <mat-tab label="Analysis">three</mat-tab>
    </mat-tab-group>
  `
})
class TabsHost {}

describe('the emulator page helper, away from the emulators', () => {
  describe('waitOnPage', () => {
    it('answers once the predicate holds, rendering before each ask', async () => {
      let renders = 0;
      await waitOnPage('the third render', () => renders >= 3, () => renders++);
      expect(renders).toBe(3);
    });

    it('names what it waited on when the time runs out', async () => {
      await expectAsync(waitOnPage('a row that never comes', () => false, undefined, 150)).toBeRejectedWithError(
        'Timed out waiting for: a row that never comes'
      );
    });
  });

  describe('tabLabelled', () => {
    let root: HTMLElement;

    beforeEach(() => {
      TestBed.configureTestingModule({ imports: [TabsHost], providers: [provideNoMotion()] });
      const fixture = TestBed.createComponent(TabsHost);
      fixture.detectChanges();
      root = fixture.nativeElement;
    });

    it('finds a tab by either wording its label carries, its icon left out, wherever it stands in the row', () => {
      const tabs = Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]'));
      expect(tabs.length).withContext('the tabs drawn').toBe(3);
      expect(tabLabelled(root, 'Forecast')).withContext('by its short wording').toBe(tabs[1]);
      expect(tabLabelled(root, 'Cash-flow Forecast')).withContext('by its long wording').toBe(tabs[1]);
    });

    it('throws with the wordings it read when no tab carries the label, or two do', () => {
      const read = '"Analysis", "Cash-flow Forecast / Forecast", "Analysis"';
      expect(() => tabLabelled(root, 'Insights')).toThrowError(`0 tabs labelled "Insights" among: ${read}`);
      expect(() => tabLabelled(root, 'Analysis')).toThrowError(`2 tabs labelled "Analysis" among: ${read}`);
      expect(() => tabLabelled(document.createElement('div'), 'Analysis')).toThrowError(
        '0 tabs labelled "Analysis" among: no tab'
      );
    });
  });
});
