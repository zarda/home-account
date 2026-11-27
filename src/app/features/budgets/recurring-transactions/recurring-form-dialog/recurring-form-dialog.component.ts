import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule, NgModel } from '@angular/forms';

import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';
import { RelabelOpenCalendarDirective } from '../../../../shared/directives/relabel-open-calendar.directive';

import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { RecurringTransaction, CreateRecurringDTO, FrequencyType, Category, MAX_REMINDER_LEAD_DAYS, baseCurrencyOf} from '../../../../models';
import { RecurringPrefill } from '../../../../core/utils/recurring-conversion.utils';
import { toDate } from '../../../../core/utils/transaction-date.utils';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CategoryGlyphPipe } from '../../../../shared/pipes/category-glyph.pipe';
import { DialogHeaderComponent } from '../../../../shared/components/dialog-header/dialog-header.component';

/**
 * Whether a stored value is one the select it fills can show: a whole number
 * inside the range its options span. The services accept a fractional day,
 * but no option carries one.
 */
const isWholeNumberIn = (value: unknown, lo: number, hi: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= lo && value <= hi;

export interface RecurringFormDialogData {
  /** An existing rule to edit. */
  recurring?: RecurringTransaction;
  /**
   * Initial values for a new rule — how a detected group converts. The
   * dialog stays in create mode: prefill seeds the fields, the user
   * confirms, and save still returns the DTO for the caller to create.
   */
  prefill?: RecurringPrefill;
}

@Component({
  selector: 'app-recurring-form-dialog',
  standalone: true,
  imports: [
    DialogHeaderComponent,
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatDatepicker,
    RelabelOpenCalendarDirective,
    MatDatepickerInput,
    MatDatepickerToggle,
    TranslatePipe,
    CategoryGlyphPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recurring-form-dialog.component.html',
  styleUrl: './recurring-form-dialog.component.scss',
})
export class RecurringFormDialogComponent implements OnInit {
  private dialogRef = inject(MatDialogRef<RecurringFormDialogComponent>);
  private data = inject<RecurringFormDialogData>(MAT_DIALOG_DATA);
  private authService = inject(AuthService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private translationService = inject(TranslationService);
  private destroyRef = inject(DestroyRef);

  /**
   * The end date's control, present while the end date field is on screen. An
   * end date is optional, so its model is a null whether the field is empty or
   * holds text that names no day; only the control can tell the two apart.
   */
  private endModel = viewChild<NgModel>('endModel');

  /** The rule's name as typed; a blank one keeps Save disabled, and save() sends it trimmed. */
  name = '';
  type: 'income' | 'expense' = 'expense';
  amount: number | null = null;
  currency = baseCurrencyOf(this.authService.currentUser());
  categoryId = '';
  description = '';
  frequencyType: FrequencyType = 'monthly';
  interval = 1;
  dayOfWeek: number | null = null;
  /**
   * Null means "same day as the start date" — the default for a new rule
   * and for one whose stored frequency never named a day. `showDayOfMonth`
   * decides whether the field is on screen at all; this only decides what
   * it starts at.
   */
  dayOfMonth: number | null = null;
  /**
   * Null once the field is emptied or holds text that is no day: the picker
   * input hands its control a null for both. No rule can start on nothing, so
   * `isValid` refuses it and the preview has no start day to name.
   */
  startDate: Date | null = new Date();
  endDate: Date | null = null;
  hasEndDate = false;
  remindDaysBefore: number | null = null;

  /** Options - computed for translation */
  get frequencyOptions(): { value: FrequencyType; label: string }[] {
    return [
      { value: 'daily', label: this.translationService.t('frequency.daily') },
      { value: 'weekly', label: this.translationService.t('frequency.weekly') },
      { value: 'monthly', label: this.translationService.t('frequency.monthly') },
      { value: 'yearly', label: this.translationService.t('frequency.yearly') },
    ];
  }

  get daysOfWeek(): { value: number; label: string }[] {
    return [
      { value: 0, label: this.translationService.t('days.sunday') },
      { value: 1, label: this.translationService.t('days.monday') },
      { value: 2, label: this.translationService.t('days.tuesday') },
      { value: 3, label: this.translationService.t('days.wednesday') },
      { value: 4, label: this.translationService.t('days.thursday') },
      { value: 5, label: this.translationService.t('days.friday') },
      { value: 6, label: this.translationService.t('days.saturday') },
    ];
  }

  daysOfMonth = Array.from({ length: 31 }, (_, i) => i + 1);

  reminderLeadDays = [0, 1, 2, 3, 7, 14, MAX_REMINDER_LEAD_DAYS];

  /**
   * Off carries null, the value updateRecurring reads as "remove the stored
   * lead"; every other entry is a number of days, zero included.
   */
  get reminderOptions(): { value: number | null; label: string }[] {
    return [
      { value: null, label: this.translationService.t('settings.reminderOff') },
      ...this.reminderLeadDays.map(days => ({ value: days, label: this.reminderLabel(days) })),
    ];
  }

  /**
   * One key per grammatical shape rather than a count run through a plural
   * rule: only en.json pluralizes, so a shared key reads "1 days before" in
   * every other locale.
   */
  private reminderLabel(days: number): string {
    const t = this.translationService.t.bind(this.translationService);
    if (days === 0) return t('settings.reminderSameDay');
    return days === 1
      ? t('settings.reminderDayBefore')
      : t('settings.reminderDaysBefore', { n: days });
  }

  currencies = this.currencyService.currencies;
  categories = signal<Category[]>([]);

  /** Computed: filter categories by type */
  filteredCategories = computed(() => {
    return this.categories().filter(c =>
      c.type === this.type || c.type === 'both'
    );
  });

  get isEdit(): boolean {
    return !!this.data?.recurring;
  }

  get isValid(): boolean {
    return (
      this.name.trim().length > 0 &&
      this.amount !== null &&
      this.amount > 0 &&
      this.categoryId.length > 0 &&
      this.interval > 0 &&
      this.startDate !== null &&
      !this.endDateUnreadable
    );
  }

  /**
   * Text in the end field that names no day. Its model is the null that means
   * "no end date", so a save from here would drop the end date the rule was
   * stored with while the field beside it says the text is wrong.
   */
  private get endDateUnreadable(): boolean {
    return this.endModel()?.hasError('matDatepickerParse') === true;
  }

  get showDayOfWeek(): boolean {
    return this.frequencyType === 'weekly';
  }

  get showDayOfMonth(): boolean {
    return this.frequencyType === 'monthly' || this.frequencyType === 'yearly';
  }

  get frequencyPreview(): string {
    const t = this.translationService.t.bind(this.translationService);
    switch (this.frequencyType) {
      case 'daily':
        return this.interval === 1
          ? t('settings.everyDay')
          : t('settings.everyNDays', { n: this.interval });
      case 'weekly': {
        const day = this.daysOfWeek.find(d => d.value === this.dayOfWeek)?.label || '';
        return this.interval === 1
          ? t('settings.everyWeekday', { day })
          : t('settings.everyNWeeksOn', { n: this.interval, day });
      }
      case 'monthly': {
        const day = this.dayOfMonth ?? this.startDate?.getDate();
        // A rule that names no day and has no start date has nothing to say.
        if (day === undefined) return '';
        const suffix = this.getDaySuffix(day);
        return this.interval === 1
          ? t('settings.everyMonthOn', { day, suffix })
          : t('settings.everyNMonthsOn', { n: this.interval, day, suffix });
      }
      case 'yearly':
        return this.interval === 1
          ? t('settings.everyYear')
          : t('settings.everyNYears', { n: this.interval });
      default:
        return '';
    }
  }

  ngOnInit(): void {
    this.loadCategories();

    if (this.data?.recurring) {
      this.populateFromRecurring(this.data.recurring);
    } else if (this.data?.prefill) {
      this.populateFromPrefill(this.data.prefill);
    }
  }

  private populateFromPrefill(prefill: RecurringPrefill): void {
    this.name = prefill.name;
    this.type = prefill.type;
    this.amount = prefill.amount;
    this.currency = prefill.currency;
    this.categoryId = prefill.categoryId;
    this.description = prefill.description;
    this.frequencyType = prefill.frequency.type;
    this.interval = prefill.frequency.interval;
    this.dayOfWeek = prefill.frequency.dayOfWeek ?? null;
    this.dayOfMonth = prefill.frequency.dayOfMonth ?? null;
    this.startDate = prefill.startDate;
  }

  private loadCategories(): void {
    this.categoryService.loadCategories().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (cats) => this.categories.set(cats)
    });
  }

  private populateFromRecurring(recurring: RecurringTransaction): void {
    this.name = recurring.name;
    this.type = recurring.type;
    this.amount = recurring.amount;
    this.currency = recurring.currency;
    this.categoryId = recurring.categoryId;
    this.description = recurring.description;
    this.frequencyType = recurring.frequency.type;
    this.interval = recurring.frequency.interval;
    this.dayOfWeek = recurring.frequency.dayOfWeek ?? null;
    // The services refuse a day outside 1-31 and a weekday outside 0-6 on
    // every path, and a refused resume names this form as where the rule is
    // put right. A select holding a value none of its options carries shows
    // nothing and hands the old value back to the save, so such a day opens
    // on "same day as the start date" (the key is then left out of the save)
    // and such a weekday on the start date's own, set once the start is known.
    this.dayOfMonth = isWholeNumberIn(recurring.frequency.dayOfMonth, 1, 31)
      ? recurring.frequency.dayOfMonth
      : null;
    // Every reader refuses a rule whose stored dates are not the timestamps
    // they claim to be, and names this form as where such a rule is put
    // right — so this is the one surface that has to accept them. A start
    // that cannot be read opens on today for the user to correct, and an
    // unreadable end is read as no end date, the way the engine's own walk
    // reads it.
    this.startDate = toDate(recurring.startDate) ?? new Date();
    // A weekly rule that names no weekday is a valid rule and keeps none; only
    // a stored weekday that is present and out of range is replaced, a stored
    // null included, which the services and the rules refuse as they refuse 9.
    if ('dayOfWeek' in recurring.frequency && !isWholeNumberIn(recurring.frequency.dayOfWeek, 0, 6)) {
      this.dayOfWeek = this.startDate.getDay();
    }
    this.remindDaysBefore = recurring.remindDaysBefore ?? null;
    const endDate = toDate(recurring.endDate);
    if (endDate) {
      this.hasEndDate = true;
      this.endDate = endDate;
    }
  }

  onTypeChange(): void {
    // Reset category when type changes
    this.categoryId = '';
  }

  onFrequencyTypeChange(): void {
    // Weekly has no "same as start date" reading — a start date names one
    // day of the month but not one day of the week — so it still needs an
    // invented default. Monthly/yearly leave the day unset; the preview and
    // the save both fall back to the start date on their own.
    if (this.frequencyType === 'weekly' && this.dayOfWeek === null) {
      this.dayOfWeek = new Date().getDay();
    }
  }

  toggleEndDate(): void {
    this.hasEndDate = !this.hasEndDate;
    if (!this.hasEndDate) {
      this.endDate = null;
    }
  }

  private getDaySuffix(day: number): string {
    if (day >= 11 && day <= 13) return 'th';
    switch (day % 10) {
      case 1: return 'st';
      case 2: return 'nd';
      case 3: return 'rd';
      default: return 'th';
    }
  }

  /**
   * Closes the dialog with the rule. In edit mode an end date or a reminder left unset goes as an
   * explicit null, which updateRecurring reads as deleting the stored field; a create leaves it out.
   */
  save(): void {
    if (!this.isValid || this.amount === null || this.startDate === null) return;

    const result: CreateRecurringDTO = {
      name: this.name.trim(),
      type: this.type,
      amount: this.amount,
      currency: this.currency,
      categoryId: this.categoryId,
      description: this.description.trim(),
      frequency: {
        type: this.frequencyType,
        interval: this.interval,
        ...(this.frequencyType === 'weekly' && this.dayOfWeek !== null && { dayOfWeek: this.dayOfWeek }),
        ...(this.showDayOfMonth && this.dayOfMonth !== null && { dayOfMonth: this.dayOfMonth }),
      },
      startDate: this.startDate,
      // In edit mode an unset end date must be sent explicitly as null so
      // updateRecurring deletes the stored field; when creating it is simply
      // omitted.
      ...(this.hasEndDate && this.endDate
        ? { endDate: this.endDate }
        : this.isEdit
          ? { endDate: null }
          : {}),
      // Same shape as the end date, and for the same reason: an edit that
      // cleared the reminder has to say so, a create simply says nothing.
      ...(this.remindDaysBefore !== null
        ? { remindDaysBefore: this.remindDaysBefore }
        : this.isEdit
          ? { remindDaysBefore: null }
          : {}),
    };

    this.dialogRef.close(result);
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
