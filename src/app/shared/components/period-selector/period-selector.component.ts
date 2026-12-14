import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewChild,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';

import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepicker, MatDatepickerInput } from '@angular/material/datepicker';
import { RelabelOpenCalendarDirective } from '../../directives/relabel-open-calendar.directive';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslationService } from '../../../core/services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../utils/focus-when-rendered';
import { CustomPeriod, PeriodOption, PeriodSelection } from '../../../models';
import { periodWindow, pickerBounds } from '../../../core/utils/transaction-date.utils';

export type { CustomPeriod, PeriodOption, PeriodSelection };

/** Numbers each selector's chip label, so two selectors on one page describe their own buttons. */
let nextPeriodLabelId = 0;

/**
 * The selection every consumer starts from ('This Month', calendar
 * bounds). The selector emits only on user interaction, so parents seed
 * their initial load from this same source of truth.
 */
export function defaultPeriodSelection(): PeriodSelection {
  return {
    option: 'thisMonth',
    ...periodWindow('thisMonth', new Date()),
    label: '',
  };
}

/**
 * One period selector for dashboard + reports (previously ~70 duplicated
 * template lines and two subtly divergent date implementations): quick
 * ranges as a toggle group, plus a custom month/year picker behind a
 * calendar menu, surfaced as a dismissible chip.
 *
 * A picker opens against its input's box, so the two inputs lie unseen in
 * the calendar button's own box rather than out of the layout: an input with
 * no box opened its picker over the window's top corner, far from the button.
 */
@Component({
  selector: 'app-period-selector',
  standalone: true,
  imports: [
    MatButtonToggleModule,
    MatDatepicker,
    RelabelOpenCalendarDirective,
    MatDatepickerInput,
    MatMenuModule,
    MatIconModule,
    MatButtonModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './period-selector.component.html',
  styleUrl: './period-selector.component.scss',
})
export class PeriodSelectorComponent {
  private translationService = inject(TranslationService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: this.injector,
    destroyRef: this.destroyRef,
  };

  selectionChange = output<PeriodSelection>();

  /**
   * The oldest month the pickers offer. Null leaves them capped at next year
   * with no floor, which is what a failed read and a page with no single
   * account behind it get.
   */
  floor = input<Date | null>(null);

  bounds = computed(() => pickerBounds(this.floor(), new Date()));

  selectedPeriod = signal<PeriodOption>('thisMonth');
  private customPeriod = signal<CustomPeriod | null>(null);

  isCustomPeriod = computed(() => this.selectedPeriod() === 'custom');

  customPeriodLabel = computed(() => {
    const cp = this.customPeriod();
    if (!cp) return '';
    const locale = this.translationService.getIntlLocale();
    if (cp.type === 'year') {
      return new Date(cp.year, 0, 1).toLocaleDateString(locale, { year: 'numeric' });
    }
    return new Date(cp.year, cp.month!, 1).toLocaleDateString(locale, {
      month: 'short',
      year: 'numeric',
    });
  });

  /**
   * The id of the chip's label, which the calendar button takes as its
   * description while a month or a year is chosen: its name says what it
   * opens, in every state, and the chip is no live region, so a user sent
   * back to the button after a pick would otherwise not hear what was picked.
   */
  readonly periodLabelId = `period-selector-chosen-${nextPeriodLabelId++}`;

  @ViewChild('monthPicker') monthPicker!: MatDatepicker<Date>;
  @ViewChild('yearPicker') yearPicker!: MatDatepicker<Date>;

  private readonly clearButton = viewChild('clearButton', { read: ElementRef<HTMLButtonElement> });

  /** The calendar button, whose menu offers the month and year pickers. */
  private readonly menuTrigger = viewChild(MatMenuTrigger);

  /** The strip the quick ranges scroll sideways in when they are wider than the row. */
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    afterRenderEffect(() => {
      this.selectedPeriod();
      this.keepChosenInView();
    });
  }

  /**
   * Brings the chosen segment back inside the strip once the tick Material
   * opens in it has finished widening it. The tick's room is the button's
   * start padding, which Material eases in over 150ms after a 45ms delay
   * when motion is on, so the segment's box read straight after the choice
   * is narrower than the one it settles at.
   */
  onStripTransitionEnd(event: TransitionEvent): void {
    if (event.propertyName.startsWith('padding')) this.keepChosenInView();
  }

  /**
   * Scrolls the strip by its own `scrollLeft`, never the page, just far
   * enough that the chosen segment is whole inside it; a segment wider than
   * the strip is shown from its start. Nothing moves when a custom period is
   * chosen (no segment is checked) or when the strip fits. Boxes are read
   * against the strip's visible edges and moved by their difference, which
   * holds in either writing direction.
   */
  private keepChosenInView(): void {
    const strip = this.scroller()?.nativeElement;
    const chosen = strip?.querySelector<HTMLElement>('.mat-button-toggle-checked');
    if (!strip || !chosen || strip.scrollWidth <= strip.clientWidth) return;
    const box = strip.getBoundingClientRect();
    const start = box.left + strip.clientLeft;
    const end = start + strip.clientWidth;
    const segment = chosen.getBoundingClientRect();
    if (segment.width > strip.clientWidth) {
      strip.scrollLeft += getComputedStyle(strip).direction === 'rtl' ? segment.right - end : segment.left - start;
    } else if (segment.left < start) {
      strip.scrollLeft += segment.left - start;
    } else if (segment.right > end) {
      strip.scrollLeft += segment.right - end;
    }
  }

  onToggleChange(option: PeriodOption): void {
    this.customPeriod.set(null);
    this.selectedPeriod.set(option);
    this.emitSelection();
  }

  openMonthPicker(): void {
    this.openPastTheMenu(this.monthPicker);
  }

  openYearPicker(): void {
    this.openPastTheMenu(this.yearPicker);
  }

  /**
   * Opens `picker` from its menu entry with focus put back on the calendar
   * button first. A picker hands focus back, once it closes by Escape or by a
   * pick, to what held focus when it opened; left on the entry, that is an
   * element the menu takes off the page as it closes, and focus would fall to
   * the page. The button stays, so focus returns to it.
   */
  private openPastTheMenu(picker: MatDatepicker<Date>): void {
    this.menuTrigger()?.focus();
    picker.open();
  }

  onMonthSelected(date: Date, picker: MatDatepicker<Date>): void {
    picker.close();
    this.customPeriod.set({ type: 'month', year: date.getFullYear(), month: date.getMonth() });
    this.selectedPeriod.set('custom');
    this.emitSelection();
  }

  onYearSelected(date: Date, picker: MatDatepicker<Date>): void {
    picker.close();
    this.customPeriod.set({ type: 'year', year: date.getFullYear() });
    this.selectedPeriod.set('custom');
    this.emitSelection();
  }

  clearCustomPeriod(): void {
    const clear = this.clearButton()?.nativeElement;
    const held = !!clear && this.document.activeElement === clear;
    this.customPeriod.set(null);
    this.selectedPeriod.set('thisMonth');
    this.emitSelection();
    if (held) focusWhenRendered(this.focus, '.mat-button-toggle-checked .mat-button-toggle-button');
  }

  private emitSelection(): void {
    this.selectionChange.emit({
      option: this.selectedPeriod(),
      ...periodWindow(this.selectedPeriod(), new Date(), this.customPeriod()),
      label: this.customPeriodLabel(),
    });
  }
}
