import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { MatCardAppearance, MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { pinLeadingMinus } from '../../../core/utils/money-display.utils';
import { roundsToNoChange } from '../../../core/utils/percent-change.utils';
import { FitTextDirective } from '../../directives/fit-text.directive';
import { LocaleNumberPipe } from '../../pipes/locale-number.pipe';
import { TranslatePipe } from '../../pipes/translate.pipe';

export type StatTone = 'neutral' | 'income' | 'expense' | 'positive' | 'negative';

/**
 * One stat-card anatomy (icon tile, label, value, optional delta chip and
 * detail line) replacing the three divergent per-page implementations.
 * Values arrive pre-formatted — currency/locale formatting stays with the
 * callers, this component owns layout and semantic color only.
 *
 * The value is a currency amount and is never clipped: on a card too narrow
 * for both, the delta column wraps onto a row of its own below the value, at
 * the card's right edge. Beside an icon tile the body is capped 52px short of
 * the card, the tile's 40 and the 12 between them, or its minimum would push
 * the tile onto a row of its own.
 */
@Component({
  selector: 'app-stat-card',
  standalone: true,
  imports: [MatCardModule, MatIconModule, LocaleNumberPipe, TranslatePipe, FitTextDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stat-card.component.html',
  styleUrl: './stat-card.component.scss',
})
export class StatCardComponent {
  /** Pre-translated label text. */
  label = input.required<string>();
  /** Muted inline suffix after the label (e.g. the base currency code). */
  labelSuffix = input('');
  /** Pre-formatted value string. */
  value = input.required<string>();
  /** Material icon for the leading tile; omit to hide the tile. */
  icon = input('');
  /** Semantic tint for icon tile + value. */
  tone = input<StatTone>('neutral');
  /** Percent change vs the previous period; null hides the chip. */
  delta = input<number | null>(null);
  /** Small caption under the delta chip (e.g. "vs previous period"). */
  deltaCaption = input('');
  /**
   * Inverts delta chip colors for metrics where an increase is bad
   * (expenses): up renders as negative, down as positive.
   */
  invertDelta = input(false);
  /**
   * Material's card appearance for the root card: raised by default, outlined
   * where the card sits on another card and its shadow alone would not tell
   * the two apart in dark.
   */
  appearance = input<MatCardAppearance>('raised');
  /** Optional small third line under the value. */
  detail = input('');
  detailTone = input<'neutral' | 'positive' | 'negative'>('neutral');

  /**
   * The arrow states which way the figure went, so the figure beside it
   * states size only. A screen reader never meets that arrow — Material
   * hides a mat-icon from assistive tech unless the caller says otherwise —
   * so the signed figure stays in the chip, visually hidden.
   */
  deltaMagnitude = computed(() => Math.abs(this.delta() ?? 0));

  /**
   * Whether the figure did not move, to the tenth of a percent the chip
   * states. The chip then says so in words, in place of a figure of nothing,
   * with no arrow and in neither the good colour nor the bad.
   */
  unchanged = computed(() => roundsToNoChange(this.deltaMagnitude()));

  deltaIsPositive = computed(() => {
    const delta = this.delta();
    if (delta === null) return false;
    const risingIsGood = !this.invertDelta();
    return delta > 0 ? risingIsGood : !risingIsGood;
  });

  /**
   * Value with a WORD JOINER pinned after a leading minus, so a wrapped
   * negative amount cannot strand its sign on its own line.
   */
  displayValue = computed(() => pinLeadingMinus(this.value()));
}
