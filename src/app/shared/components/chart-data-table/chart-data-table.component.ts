import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { ScrollRegionDirective } from '../../directives/scroll-region.directive';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { uniqueElementId } from '../../../core/utils/element-id.utils';

/** One point of a chart as a table row: its header (a date or a month) and its cells, `null` where it has no value. */
export interface ChartTableRow {
  readonly header: string;
  readonly cells: readonly (string | null)[];
}

/** The rows of a table nobody has open: one empty list, so handing it again changes nothing. */
export const NO_CHART_ROWS: readonly ChartTableRow[] = [];

/**
 * A chart's points as a real table, behind a text button under the chart
 * (#565): the text alternative of a chart that has no other.
 *
 * Closed at first, with no table in the tree. *Show as table* opens it and
 * becomes *Hide table*. The words alone say the state: the button carries
 * no `aria-expanded`, which beside changing words is read as "Hide table,
 * expanded", the state said twice. It carries `aria-controls` only while
 * the table it controls exists, so it never points at nothing. Opening
 * leaves focus on the button, and so does closing.
 *
 * The caller passes plain data: the `caption` (the chart's own name), the
 * `columns` (the first heads the row headers' column), and the `rows`, each
 * a header and its cells already formatted. A `null` cell is drawn empty,
 * neither a dash nor a zero. Nothing here formats a value or knows a chart.
 * The caller that binds `open` hands `NO_CHART_ROWS` while it is false.
 *
 * The table stands in a scroller of bounded block size that scrolls both
 * ways, so a long or a wide table scrolls inside it and never the page; the
 * scroller is a scroll region, a tab stop only while it overflows. The
 * region has a name of its own, the caption's words and that it is a table
 * that scrolls (`common.tableScrollArea`), held in a hidden element beside
 * it: named by the caption as the table is, a screen reader that entered
 * the region said the one name twice. The column heads stay at the top of
 * the scroller while the rows scroll under them, on the card's own ground;
 * the table's borders are separate ones with no spacing, since a collapsed
 * border belongs to the table's grid and scrolls away from a cell held in
 * place.
 */
@Component({
  selector: 'app-chart-data-table',
  standalone: true,
  imports: [MatButtonModule, ScrollRegionDirective, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './chart-data-table.component.html',
  styleUrl: './chart-data-table.component.scss',
})
export class ChartDataTableComponent {
  /** The chart's own name: the table's caption, and the words its scroller's name starts with. */
  readonly caption = input.required<string>();

  /** The column headers, the row headers' own first. */
  readonly columns = input.required<readonly string[]>();

  /** One row per point of the chart. Read only while the table is open. */
  readonly rows = input.required<readonly ChartTableRow[]>();

  /**
   * Whether the table is shown. A caller may bind it both ways and build
   * its rows only while it is true: a closed table draws none, so up to 200
   * rows formatted on every change of the chart would be read by nobody.
   */
  readonly open = model(false);

  /** The ids of the caption, the scroller and the scroller's name, each this instance's own. */
  readonly captionId = uniqueElementId('chart-data-table-caption');
  readonly regionId = uniqueElementId('chart-data-table-region');
  readonly regionNameId = uniqueElementId('chart-data-table-region-name');

  toggle(): void {
    this.open.update(open => !open);
  }
}
