import { ChangeDetectionStrategy, Component, EventEmitter, OnInit, Output, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { InsightChip, InsightChipsService } from '../../../core/services/insight-chips.service';
import { TransactionFilters } from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/**
 * Row of tappable quick-filter chips computed from the current month's
 * spending (unusual amounts, newly active categories, top category).
 * Renders nothing when the analysis finds nothing notable.
 */
@Component({
  selector: 'app-insight-chips',
  standalone: true,
  imports: [MatIconModule, TranslatePipe],
  providers: [InsightChipsService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './insight-chips.component.html',
  styleUrl: './insight-chips.component.scss',
})
export class InsightChipsComponent implements OnInit {
  private chipsService = inject(InsightChipsService);

  /** Ids of the rows every chip leaves out: those the page hides while their delete waits. */
  readonly exclude = input<ReadonlySet<string>>(new Set());

  @Output() chipSelected = new EventEmitter<TransactionFilters>();

  chips = this.chipsService.chips;

  ngOnInit(): void {
    this.chipsService.load(this.exclude);
  }

  onChipClick(chip: InsightChip): void {
    // Fresh object so re-applying the same chip still triggers ngOnChanges
    // downstream.
    this.chipSelected.emit({ ...chip.filters });
  }
}
