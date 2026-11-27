import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, Injector, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { CommonModule } from '@angular/common';

import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog, MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';
import { RelabelOpenCalendarDirective } from '../../../shared/directives/relabel-open-calendar.directive';
import { Observable, Subscription, debounceTime, distinctUntilChanged, filter } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  TransactionService,
  RECEIPT_IMAGE_LIMIT_ERROR,
  RECEIPT_ATTACH_FAILED,
  GOAL_LINK_INVALID,
  SPLIT_REFUSED,
} from '../../../core/services/transaction.service';
import { GoalService } from '../../../core/services/goal.service';
import { ReceiptQuotaService } from '../../../core/services/receipt-quota.service';
import {
  ReceiptToNoteService,
  RECEIPT_TO_NOTE_AI_UNAVAILABLE,
  RECEIPT_TO_NOTE_NO_DETAILS,
  RECEIPT_TO_NOTE_DOWNLOAD_FAILED,
} from '../../../core/services/receipt-to-note.service';
import { ReceiptLimitDialogComponent } from '../receipt-images/receipt-limit-dialog.component';
import { openReceiptViewer } from '../receipt-viewer/receipt-viewer-dialog.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CurrencyCodeDialogComponent } from '../../../shared/components/currency-code-dialog/currency-code-dialog.component';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AIStrategyService, ProcessedTransaction } from '../../../core/services/ai-strategy.service';
import { AIImportService } from '../../../core/services/ai-import.service';
import type { ReceiptAttemptDiagnostics } from '../../../core/services/ai-types';
import { ReceiptAttemptService, buildReceiptConfirmPayload } from '../../../core/services/receipt-attempt.service';
import { GroundingHistoryService } from '../../../core/services/grounding-history.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { TagSuggestionService } from '../../../core/services/tag-suggestion.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import {
  Transaction,
  CreateTransactionDTO,
  BudgetPeriod,
  Category,
  CurrencyInfo,
  CurrencySuggestion,
  CurrencySuggestionReason,
  FieldConfidence,
  FieldDoubt,
  Goal,
  SplitPart,
  baseCurrencyOf,
  gradeNeedsVerification,
  normalizeShares,
  shareKey
} from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { CategoryGlyphPipe } from '../../../shared/pipes/category-glyph.pipe';
import { DialogHeaderComponent } from '../../../shared/components/dialog-header/dialog-header.component';
import { NoteTranslationComponent } from '../../../shared/components/note-translation/note-translation.component';
import { CameraCaptureComponent } from '../camera-capture/camera-capture.component';
import { compressImage } from '../../../shared/utils/image-compression';
import { countryForCoordinates, currencyForCountry } from '../../../core/utils/country-bounds';
import { locationSlot } from '../../../core/utils/import-dto.utils';
import { countryDisplayName, currencyReasonKey, localeRegion, suggestCurrency } from '../../../core/utils/currency-suggestion.utils';
import { readCountryCode } from '../../../core/utils/receipt-extraction.utils';
import { countTypeAnswers, datedToday, fieldDoubtSentence, joinSentences, readerFlaggedType, withoutFieldConfidence } from '../../../core/utils/import-review.utils';
import { CurrencyChoiceSessionService } from '../../../core/services/currency-choice-session.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { normalizeTag, normalizeTags } from '../../../core/utils/tag.utils';
import { dayKey, parseDateInput } from '../../../core/utils/transaction-date.utils';
import {
  MAX_RECEIPT_BYTES,
  MAX_RECEIPTS_PER_TRANSACTION,
} from '../../../core/services/storage.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { NotificationService } from '../../../core/services/notification.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { PwaService } from '../../../core/services/pwa.service';
import { splitRemainder } from '../../../core/utils/split-purchase.utils';
import { SplitPartsComponent } from './split-parts/split-parts.component';
import type { RowSharingService } from '../../../core/services/row-sharing.service';
import { ShareChange, ShareTarget, applyShareChange, landedKinds, shareChange } from '../../../core/utils/share-change.utils';

interface DialogData {
  mode: 'add' | 'edit';
  transaction?: Transaction;
}

/**
 * The currency select's last option, which opens the code dialog rather than
 * standing for a currency; never three letters, so it cannot collide with a
 * code. The select writes it to the control before `selectionChange` can put
 * the pick back, so `currencyEdits$` filters it out once for both currency
 * subscribers: to the goal labels, the split remainder and the session
 * memory it never happened.
 */
const OTHER_CURRENCY = 'other-currency';

/**
 * The dialog a transaction is added and edited in.
 *
 * The calendar marks a day holding income, expense or both with a dot the
 * stylesheet sets through `::ng-deep`, since the datepicker renders in the
 * overlay. The dot is laid over the foot of the day's circle rather than
 * stacked under the date, because the popup's rows have no spare height and
 * a stacked dot was pushed out of view.
 *
 * A *Shared with* chip grows to hold its household's name, up to 60
 * characters, on as many lines as the name takes, from the 40px target floor,
 * and never cuts it (docs/ui-overflow.md G3): Material's chip label cuts its
 * text unless told to wrap.
 */
@Component({
  selector: 'app-transaction-form',
  standalone: true,
  imports: [
    LoadingSpinnerComponent,
    DialogHeaderComponent,
    NoteTranslationComponent,
    SplitPartsComponent,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepicker,
    RelabelOpenCalendarDirective,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatChipsModule,
    MatTooltipModule,
    TranslatePipe,
    CategoryGlyphPipe,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transaction-form.component.html',
  styleUrl: './transaction-form.component.scss',
})
export class TransactionFormComponent implements OnInit, AfterViewInit, OnDestroy {
  private notifications = inject(NotificationService);
  private fb = inject(FormBuilder);
  private dialogRef = inject(MatDialogRef<TransactionFormComponent>);
  data: DialogData = inject(MAT_DIALOG_DATA);
  private transactionService = inject(TransactionService);
  private goalService = inject(GoalService);
  private categoryService = inject(CategoryService);
  private currencyService = inject(CurrencyService);
  private authService = inject(AuthService);
  private translationService = inject(TranslationService);
  private strategyService = inject(AIStrategyService);
  private receiptQuota = inject(ReceiptQuotaService);
  private receiptToNote = inject(ReceiptToNoteService);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  private aiImportService = inject(AIImportService);
  private groundingHistory = inject(GroundingHistoryService);
  private tagSuggestions = inject(TagSuggestionService);
  private tagMemory = inject(TagMemoryService);
  private cdr = inject(ChangeDetectorRef);
  private analytics = inject(AnalyticsService);
  private receiptAttempts = inject(ReceiptAttemptService);
  private currencySession = inject(CurrencyChoiceSessionService);
  private localeFormat = inject(LocaleFormatService);
  private announcer = inject(AnnouncerService);
  pwa = inject(PwaService);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  /** The share controls' service, once loaded; see rowSharing(). */
  private sharingLoad?: Promise<RowSharingService | null>;
  /** True from a scan that fell back until the user settles the currency; what makes a hand edit worth remembering. */
  private scanCurrencyFellBack = false;
  /** The currency control's own edits, the placeholder filtered out once for both subscribers below; see OTHER_CURRENCY. */
  private currencyEdits$!: Observable<string>;

  @ViewChild('picker') picker!: MatDatepicker<Date>;
  @ViewChild('currencySelect', { read: ElementRef }) currencySelect?: ElementRef<HTMLElement>;

  form!: FormGroup;
  isSubmitting = signal(false);
  transactionType = signal<'expense' | 'income'>('expense');
  private categoryIdSignal = signal<string>('');

  /**
   * True while a receipt photo is being read, by the scan or by the import of
   * a photo that held several; the receipt buttons are disabled until it ends.
   */
  isScanning = signal(false);
  scanError = signal<string | null>(null);
  /**
   * Compressed receipt images queued for upload alongside the transaction,
   * each with its preview data URL. On edit these append after the stored
   * images — replacing one is remove-then-attach. Each entry is made once per
   * pick and never copied, so the strip keys its rows by the entry: two picks
   * of one picture share a preview.
   */
  pendingReceipts = signal<{ file: File; preview: string }[]>([]);

  /**
   * Whether a receipt scan filled any of this form.
   *
   * The same form serves manual entry and receipt-assisted entry, and the
   * transaction that comes out is identical either way, so nothing on the
   * saved record can tell the two apart. Reported as the `method` of
   * transaction_add, which is the whole point of that event — knowing whether
   * scanning is worth its maintenance cost. Cleared whenever the scan is
   * undone, so a failed or discarded scan does not claim credit for a form the
   * user then filled in by hand.
   */
  private filledByScan = false;
  /** The queued image the scan ran against; discarding it clears filledByScan. */
  private scannedReceipt: { file: File; preview: string } | null = null;
  /**
   * What the last scan said about the type, held for the save to report.
   *
   * The scan's own grade does not outlive the user's answer: any type change
   * drops it (scanFieldConfidence), so by the time the form is saved nothing
   * on the form says the reader doubted the type. The side the reader flagged
   * is filed here instead, beside the diagnostics of the engine that read it,
   * and the save counts it against the side the type ends on, the way the
   * import review counts its rows (`countTypeAnswers`). Cleared with the scan
   * itself: a failed or discarded scan leaves nothing to report, and a
   * manual entry never had one.
   */
  private scanReading: {
    flaggedType: 'income' | 'expense' | undefined;
    diagnostics: ReceiptAttemptDiagnostics | null;
  } | null = null;
  /** What the last scan offered, so saving can record which offers were refused. */
  private scanSuggestedTags: string[] = [];
  /**
   * The country the reader read off a printed address, and the exact name it
   * prefilled alongside it. `locationField` carries the country to the save
   * only while the Location field still holds this name unedited — a typed
   * name outranks the paper it replaced, and the country goes with it (#156).
   */
  private printedLocationCountry: { name: string; country: string } | null = null;

  /**
   * The country the last scan concluded the receipt was issued in.
   *
   * Separate state from `printedLocationCountry`, not a relaxation of it. That
   * one is gated on the Location field still holding the paper's own address,
   * because an edited address no longer describes what the paper described.
   * This one never came from an address at all — a receipt can name its
   * country through a tax number, a phone format or its own script — so an
   * empty or rewritten address field does not refute it (0068).
   */
  private scanCountry: string | null = null;

  /**
   * True while the type standing in the form is one a scan filed and the
   * user has not changed since. Only then may a later expense reading move
   * it back: an income reading always files its type, but an expense reading
   * never overrides a type the user picked, the one the form opened with
   * included. Any type change clears it; discarding the photo does not, since
   * the type the scan filed is still standing in the field.
   */
  private typeFromScan = false;

  /**
   * The category a type change blanked, kept so the way back can return it.
   * The field is required and the category list is per side, so a category of
   * the side the form has left cannot stay; but a type tapped by mistake, or
   * a scan that read a refund and moved the type under a purchase category,
   * would otherwise cost the user a category they had already chosen. It is
   * set before the field is patched, and any category chosen afterwards ends
   * it: from then on the field holds something of the user's own.
   */
  private categoryBlankedByType: string | null = null;

  /**
   * Images already stored on the item being edited, by storage slot. Kept as
   * local state so per-image removal and conversion update the strip without
   * re-reading the document.
   */
  storedReceipts = signal<{ url: string; slot: number }[]>([]);
  /**
   * Slot with an in-flight remove/convert, so one image's spinner does not
   * lock its siblings.
   */
  busyStoredSlot = signal<number | null>(null);

  /**
   * Images a saved edit took with it while the form stayed open (a share or
   * a split refused after the edit landed). They left the queue so a second
   * save does not append them again; the row holds them now, so they still
   * count against the cap.
   */
  private readonly receiptsLanded = signal(0);

  /** True while another image can be queued under the per-transaction cap. */
  canQueueMore = computed(
    () =>
      this.storedReceipts().length + this.receiptsLanded() + this.pendingReceipts().length <
      MAX_RECEIPTS_PER_TRANSACTION
  );

  /**
   * Tags live in a signal rather than a form control: Material's chip grid
   * is not a value accessor for the array, it emits add/remove events.
   */
  tags = signal<string[]>([]);
  readonly tagSeparatorKeys = [ENTER, COMMA] as const;

  /** Coordinates captured for the location field; the name is a form control. */
  locationCoords = signal<{ lat: number; lng: number } | null>(null);
  isLocating = signal(false);
  /** Hide the capture button entirely where the API does not exist. */
  readonly geolocationAvailable = 'geolocation' in navigator;

  /**
   * The category offered for the description typed, from the side the form
   * stands on; cleared once a category is chosen, or when the type moves to a
   * side it does not fit.
   */
  suggestedCategory = signal<Category | null>(null);
  isSuggesting = signal(false);

  /**
   * Whether to offer the receipt UI at all. Deliberately connectivity-blind:
   * attaching and previewing images is worth having with no signal, and only
   * the scan itself needs a reachable engine.
   */
  isAiAvailable = computed(() => this.strategyService.hasAnyEngine());

  /**
   * How clearly the scan read the amount and date, when it could say, and the
   * type where the receipt spoke to it. Any type change drops the type's
   * grade: the type standing after it is the user's answer.
   */
  scanFieldConfidence = signal<FieldConfidence | null>(null);

  /**
   * Whether the last scan was read on the device, whose amount and date
   * grades are the reader's policy rather than a confidence a model
   * reported: the flag then names the scan instead of quoting a percentage
   * (verifyFieldTooltip). Set with scanFieldConfidence on every scan, and
   * cleared with it.
   */
  scanReadOnDevice = signal(false);

  /**
   * Why a grade of the last scan is under the bar where the app stamped it
   * and no reader measured it: a cloud date nothing could read, an amount
   * summed from the lines read. The flag then says why and quotes no
   * percentage (verifyFieldTooltip). Set with scanFieldConfidence on every
   * scan, and cleared with it.
   */
  scanFieldDoubt = signal<FieldDoubt | null>(null);

  /**
   * The date the last scan put in the field, held until the user moves the
   * date to another day or the scan is undone. A scanned date on another
   * day than today is flagged beside the field (shouldVerifyField) and
   * nothing more: the field is already under the user's hand, so the
   * import review's gate would only be in the way here. Not resolved the
   * way the import path resolves its dates — a doubted reading lands here
   * as read and only a missing date falls to now — so a scanned date can
   * be both doubted and not today.
   */
  scanDate = signal<Date | null>(null);

  /**
   * A currency the receipt did not state, offered from the ladder in
   * currency-suggestion.utils.ts: the receipt's own country first, then where
   * the device is, then the last choice this session, then the locale.
   * Offered rather than applied: the stored value stays the account's base
   * currency until the user accepts.
   */
  suggestedCurrency = signal<CurrencySuggestion | null>(null);

  /**
   * The position the scan fetched for its currency guess, offered as the
   * receipt's coordinate. Only for a receipt dated today: a fix taken at home
   * says nothing about where last week's receipt was paid. (#314)
   */
  suggestedCoordinates = signal<{ lat: number; lng: number } | null>(null);

  /**
   * A currency this transaction uses that the picker does not list.
   *
   * Extraction and the code dialog behind the select's last option can each
   * produce any currency the rates endpoint knows, which is far more than the
   * nineteen the picker curates. Without an option to match,
   * `mat-select` finds nothing selected and opening the form to edit anything
   * else would silently rewrite the currency — so the row's own code is added
   * for as long as the form is showing it.
   */
  private unlistedCurrency = signal<CurrencyInfo | null>(null);

  currencies = computed<CurrencyInfo[]>(() => {
    const curated = this.currencyService.getSupportedCurrencies();
    const extra = this.unlistedCurrency();
    return extra ? [...curated, extra] : curated;
  });
  /** What the select's last option is bound to; see `onCurrencySelected`. */
  readonly otherCurrency = OTHER_CURRENCY;
  expenseCategories = this.categoryService.expenseCategories;
  incomeCategories = this.categoryService.incomeCategories;

  get periods(): { value: BudgetPeriod; label: string }[] {
    return [
      { value: 'weekly', label: this.translationService.t('transactions.weekly') },
      { value: 'monthly', label: this.translationService.t('transactions.monthly') },
      { value: 'yearly', label: this.translationService.t('transactions.yearly') }
    ];
  }

  /**
   * The form's current currency, mirrored into a signal (the categoryIdSignal
   * pattern) so goal option labels can react to it under OnPush.
   */
  readonly formCurrency = signal<string>('');

  /**
   * Same mirror for the goal control: the split section's `@if` reads this
   * rather than form.get('goalId')?.value, which would not re-run the
   * template under OnPush when the control changes on its own.
   */
  readonly goalIdSignal = signal<string | null>(null);

  /**
   * The amounts taken off this purchase, one per added row. Empty is not a
   * split — the purchase is written the way it always was.
   */
  readonly splitParts = signal<SplitPart[]>([]);

  /**
   * What the parts are taken off, mirrored the way the currency is: the
   * remainder is computed from it, and a computed cannot read a FormControl.
   */
  readonly splitTotal = signal<number>(0);

  /**
   * Whether the split, if there is one, lets the entry be saved: parts that
   * leave no positive remainder would only be refused by the service, so the
   * submit is held here instead. `form.invalid` is not folded in — it is not
   * a signal, and the button's binding already reads it.
   */
  readonly canSubmit = computed(() => {
    const parts = this.splitParts();
    return parts.length === 0
      || splitRemainder(this.splitTotal(), parts, this.formCurrency()) !== null;
  });

  /**
   * The note as it currently stands, for the lens beneath the field. Mirrored
   * the same way the currency is: the lens takes a signal, and reading the
   * control from the template would not re-run under OnPush.
   */
  readonly noteValue = signal<string>('');

  /**
   * The account's live households, offered as the Shared with chips; with
   * none, the control is not there at all. Filled once the share controls'
   * service has loaded (watchShareTargets).
   */
  readonly shareTargets = signal<ShareTarget[]>([]);

  /** The households chosen in the chips: on edit, the row's own to begin with. */
  readonly shareSelection = signal<string[]>(normalizeShares(this.data.transaction?.sharedWith));

  /**
   * The households the row names, as far as this form knows: the row's own
   * as it opened, moved on by each share change that went through, so a
   * second save after a refusal sends only what is still owed.
   */
  private readonly sharesHeld = signal<string[]>(normalizeShares(this.data.transaction?.sharedWith));

  /**
   * A household taken off the chips stops seeing the row, and its goals stop
   * counting it; the form says so beside the chips before it is saved.
   */
  readonly pendingUnshare = computed(() =>
    shareChange(this.sharesHeld(), this.shareSelection(), this.shareTargets().map(target => target.householdId))
      .unshare.length > 0
  );

  /**
   * An unshare made offline is queued, and the household keeps seeing the
   * row until the device reconnects and the unshare lands; the form says
   * that too.
   */
  readonly offlineUnshare = computed(() => !this.pwa.isOnline() && this.pendingUnshare());

  private goalsSub?: Subscription;

  /**
   * Goals the picker offers: every active goal, plus — on edit — the row's
   * currently linked goal even when since deactivated, so the stored value
   * still renders and can be cleared. A linked goal that no longer exists
   * at all hides the picker; the held value then rides through the save
   * unchanged, where the service tolerates it.
   */
  goalOptions = computed<Goal[]>(() => {
    const active = this.goalService.activeGoals();
    const linkedId = this.data.transaction?.goalId;
    if (!linkedId || active.some(goal => goal.id === linkedId)) return active;
    const linked = this.goalService.goals().find(goal => goal.id === linkedId);
    return linked ? [...active, linked] : active;
  });

  /**
   * Option label: the goal's name, with its currency appended when it
   * differs from the transaction's — the amount will be converted at save,
   * and the suffix is what says so.
   */
  goalLabel(goal: Goal): string {
    return goal.currency === this.formCurrency()
      ? goal.name
      : `${goal.name} (${goal.currency})`;
  }

  /** Store transaction dates for calendar highlighting - keyed by "year-month" */
  private transactionDatesCache = new Map<string, Map<string, 'income' | 'expense' | 'both'>>();
  private loadingMonths = new Set<string>();
  private datesSubs: Subscription[] = [];

  /** Computed signal that reacts to both type changes and category loading */
  filteredCategories = computed(() => this.categoriesOfType(this.transactionType()));

  /** The categories a form of this type offers, whichever type the form stands on now. */
  private categoriesOfType(type: 'expense' | 'income'): Category[] {
    return type === 'income' ? this.incomeCategories() : this.expenseCategories();
  }

  /** Computed signal for selected category (used by mat-select-trigger) */
  selectedCategory = computed(() => {
    const categoryId = this.categoryIdSignal();
    if (!categoryId) return null;
    return this.filteredCategories().find(c => c.id === categoryId) || null;
  });

  /**
   * The name the field shows for a category, for a sentence about it. A
   * category of the side the form has left is still in the catalogue; the id
   * stands in only for one the catalogue does not hold at all.
   */
  private categoryDisplayName(categoryId: string): string {
    const name = this.categoryService.categories().find(c => c.id === categoryId)?.name;
    return name ? this.translationService.t(name) : categoryId;
  }

  /**
   * Holds a categories read of its own for as long as it is open, even when a
   * list is already cached, so the pickers follow a category another device
   * adds while the form is up, as the goal picker does with its goals read.
   * The read ends with the form.
   */
  constructor() {
    this.categoryService.loadCategories().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  /**
   * Keep the picker able to show `code`, whether or not it is curated.
   * A no-op for the nineteen that already have an option.
   */
  private ensureCurrencyListed(code: string | null | undefined): void {
    if (!code || this.currencyService.getSupportedCurrencies().some(c => c.code === code)) {
      this.unlistedCurrency.set(null);
      return;
    }
    this.unlistedCurrency.set(this.currencyService.getCurrencyInfo(code) ?? null);
  }

  /**
   * Holds a goals read of its own for as long as the form is open: the goals
   * signal is warm only while some page subscribes (ADR 0009), and the
   * transactions page that opens the form has no goal surface.
   */
  ngOnInit(): void {
    this.initForm();
    this.watchShareTargets();
    this.ensureCurrencyListed(this.data.transaction?.currency);
    // The goals signal is only warm if some page subscribed (ADR 0009), and
    // the transactions page has no goal surface — the picker owns its own.
    this.goalsSub = this.goalService.getGoals().subscribe();
    this.seedStoredReceipts();
    this.tags.set([...(this.data.transaction?.tags ?? [])]);
    const location = this.data.transaction?.location;
    if (location?.lat !== undefined && location?.lng !== undefined) {
      this.locationCoords.set({ lat: location.lat, lng: location.lng });
    }
    this.currencyEdits$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(code => this.onCurrencyEdited(String(code ?? '')));
  }

  /**
   * Attach the device's coordinates to the location. Denial or failure
   * degrades to whatever name was typed — the form never blocks on this.
   * Coarse accuracy is enough for "where was this shop" and avoids the long
   * cold-start wait GPS-grade accuracy costs.
   */
  useMyLocation(): void {
    if (!this.geolocationAvailable || this.isLocating()) return;

    this.isLocating.set(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        this.locationCoords.set({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        // The field now holds a real position, so the scan's offer of one is spent.
        this.suggestedCoordinates.set(null);
        this.isLocating.set(false);
        this.notifications.success(this.translationService.t('transactions.locationCaptured'));
      },
      positionError => {
        this.isLocating.set(false);
        const key = positionError.code === 1
          ? 'transactions.locationDenied'
          : 'transactions.locationUnavailable';
        this.notifications.error(this.translationService.t(key));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  clearCoordinates(): void {
    this.locationCoords.set(null);
    // Clearing the coordinates is a refusal, so the offer goes with them.
    this.suggestedCoordinates.set(null);
  }

  addTag(event: MatChipInputEvent): void {
    const tag = normalizeTag(event.value);
    if (tag && !this.tags().includes(tag)) {
      this.tags.update(tags => [...tags, tag]);
    }
    event.chipInput.clear();
  }

  removeTag(tag: string): void {
    this.tags.update(tags => tags.filter(existing => existing !== tag));
  }

  /**
   * Snapshot the edited item's stored images as {url, slot} pairs. The slot
   * is the entry's index in receiptUrls (a legacy row's single receiptUrl is
   * slot 0); tombstoned entries are skipped but the survivors keep their
   * original slots, which is what per-image removal and conversion act on.
   */
  private seedStoredReceipts(): void {
    const transaction = this.data.transaction;
    if (this.data.mode !== 'edit' || !transaction) return;
    const slots = transaction.receiptUrls
      ?? (transaction.receiptUrl ? [transaction.receiptUrl] : []);
    this.storedReceipts.set(
      slots.map((url, slot) => ({ url, slot })).filter(entry => !!entry.url)
    );
  }

  ngAfterViewInit(): void {
    this.setupDatepickerListeners();
  }

  ngOnDestroy(): void {
    this.datesSubs.forEach(sub => sub.unsubscribe());
    this.goalsSub?.unsubscribe();
  }

  private setupDatepickerListeners(): void {
    if (!this.picker) return;

    const openSub = this.picker.openedStream.subscribe(() => {
      const now = new Date();
      this.preloadMonthsAround(now.getFullYear(), now.getMonth());
    });
    this.datesSubs.push(openSub);
  }

  private preloadMonthsAround(year: number, month: number): void {
    const prevMonth = month === 0 ? 11 : month - 1;
    const prevYear = month === 0 ? year - 1 : year;
    this.loadTransactionDatesForMonth(prevYear, prevMonth);

    this.loadTransactionDatesForMonth(year, month);

    const nextMonth = month === 11 ? 0 : month + 1;
    const nextYear = month === 11 ? year + 1 : year;
    this.loadTransactionDatesForMonth(nextYear, nextMonth);
  }

  onCalendarMonthChange(date: Date): void {
    this.preloadMonthsAround(date.getFullYear(), date.getMonth());
  }

  onCalendarYearChange(date: Date): void {
    this.preloadMonthsAround(date.getFullYear(), date.getMonth());
  }

  private loadTransactionDatesForMonth(year: number, month: number): void {
    const monthKey = `${year}-${month}`;

    if (this.transactionDatesCache.has(monthKey) || this.loadingMonths.has(monthKey)) {
      return;
    }

    this.loadingMonths.add(monthKey);
    const sub = this.transactionService.getTransactionDatesForMonth(year, month).subscribe(dates => {
      this.transactionDatesCache.set(monthKey, dates);
      this.loadingMonths.delete(monthKey);
      this.cdr.markForCheck();
    });
    this.datesSubs.push(sub);
  }

  dateClass = (date: Date): string => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const monthKey = `${year}-${month}`;

    if (!this.transactionDatesCache.has(monthKey)) {
      this.loadTransactionDatesForMonth(year, month);
      return '';
    }

    const monthData = this.transactionDatesCache.get(monthKey);
    const dateKey = `${year}-${month}-${date.getDate()}`;
    const type = monthData?.get(dateKey);

    if (type === 'income') return 'has-income';
    if (type === 'expense') return 'has-expense';
    if (type === 'both') return 'has-both';
    return '';
  };

  /**
   * The note's mirror is seeded from its control, since valueChanges never
   * fires for a control's first value and on edit the lens offers the stored
   * note before anything is typed. Any type change, a scan's own type patch
   * included, ends a scan's hold on the type and drops the type's grade, so
   * scanReceipt sets both again after its patch.
   */
  private initForm(): void {
    const transaction = this.data.transaction;
    const defaultCurrency = baseCurrencyOf(this.authService.currentUser());
    const initialType = transaction?.type || 'expense';

    this.transactionType.set(initialType);

    this.form = this.fb.group({
      type: [initialType, Validators.required],
      amount: [transaction?.amount || '', [Validators.required, Validators.min(0.01)]],
      currency: [transaction?.currency || defaultCurrency, Validators.required],
      categoryId: [transaction?.categoryId || '', Validators.required],
      description: [transaction?.description || '', Validators.required],
      date: [transaction?.date?.toDate?.() || new Date(), Validators.required],
      note: [transaction?.note || ''],
      period: [transaction?.period || null],
      goalId: [transaction?.goalId || null],
      locationName: [transaction?.location?.name || ''],
    });

    // The one filtered stream both currency subscribers read; see OTHER_CURRENCY.
    this.currencyEdits$ = this.form.get('currency')!.valueChanges
      .pipe(filter(code => code !== OTHER_CURRENCY));

    // Mirror the currency into its signal for the goal option labels.
    this.formCurrency.set(transaction?.currency || defaultCurrency);
    this.currencyEdits$.subscribe((currency) => {
      this.formCurrency.set(currency || '');
    });

    // Same mirror for the amount, which the split's remainder is taken from.
    this.splitTotal.set(Number(transaction?.amount) || 0);
    this.form.get('amount')?.valueChanges.subscribe((amount) => {
      this.splitTotal.set(Number(amount) || 0);
    });

    // Same mirror for the goal link, which the split section's @if reads.
    this.goalIdSignal.set(transaction?.goalId || null);
    this.form.get('goalId')?.valueChanges.subscribe((goalId) => {
      this.goalIdSignal.set(goalId || null);
    });

    // Seeded from the control rather than from the transaction: on edit the
    // lens has to offer a translation of the stored note before anything is
    // typed, and valueChanges alone never fires for the value it started with.
    this.noteValue.set(this.form.get('note')!.value ?? '');
    this.form.get('note')!.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(note => this.noteValue.set(note ?? ''));

    // Watch for type changes
    this.form.get('type')?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => {
        // Any type change ends a scan's hold on the type: from here on it is
        // the user's, and an expense reading leaves it alone. It is the
        // user's answer about the type, too, so the reader's doubt about it
        // goes, as a flip drops it on the review card; the other fields'
        // flags stay. A scan's own type patch passes through here as well;
        // scanReceipt sets the hold and its own grades again right after it.
        this.typeFromScan = false;
        this.scanFieldConfidence.update(fc => withoutFieldConfidence(fc ?? undefined, 'type') ?? null);
        this.transactionType.set(type);
        // A category the new side cannot hold is blanked, and the blank is
        // said out loud with the name of what went; an empty field whose
        // blanked category fits the side the type has come back to is given
        // that category again, and that is said too.
        const currentCategoryId = this.form.get('categoryId')?.value;
        const validCategories = this.filteredCategories();
        if (currentCategoryId) {
          if (!validCategories.some(c => c.id === currentCategoryId)) {
            // Recorded first, so the blank the patch writes is never seen
            // without the category it replaced.
            this.categoryBlankedByType = currentCategoryId;
            this.form.patchValue({ categoryId: '' });
            this.announcer.announce(
              this.translationService.t('transactions.categoryClearedForType', {
                category: this.categoryDisplayName(currentCategoryId),
              })
            );
          }
        } else if (this.categoryBlankedByType) {
          const blanked = validCategories.find(c => c.id === this.categoryBlankedByType);
          if (blanked) {
            // The patch is a category chosen, which ends the hold.
            this.form.patchValue({ categoryId: blanked.id });
            this.announcer.announce(
              this.translationService.t('transactions.categoryRestoredForType', {
                category: this.categoryDisplayName(blanked.id),
              })
            );
          }
        }
        // The suggestion chip too: it was asked for on the side the form has
        // left, and one tap on it would write that side's category onto this
        // one. A scan moves the type now, and its flag asks the user to move
        // it back, so the chip can easily outlive the side it answered for.
        const suggestion = this.suggestedCategory();
        if (suggestion && !validCategories.some(c => c.id === suggestion.id)) {
          this.suggestedCategory.set(null);
        }
        // Same for the split's own rows, which the picker no longer offers: a
        // part naming a category of the other type renders as a blank select
        // and would still be written. Said out loud like the category reset
        // above: a blank required field shows that something changed, not
        // which category went, and a dropped row leaves nothing to see at all.
        const before = this.splitParts().length;
        this.splitParts.update(parts =>
          parts.filter(part => validCategories.some(c => c.id === part.categoryId))
        );
        const dropped = before - this.splitParts().length;
        if (dropped > 0) {
          this.announcer.announce(
            this.translationService.t('transactions.splitPartsDropped', { count: dropped })
          );
        }
      });

    // Watch for category changes to update the trigger display
    this.categoryIdSignal.set(transaction?.categoryId || '');
    this.form.get('categoryId')?.valueChanges.subscribe((categoryId) => {
      this.categoryIdSignal.set(categoryId || '');
      // Clear suggestion when category is manually selected
      if (categoryId) {
        this.suggestedCategory.set(null);
        // The field holds a category again, so the one a type change blanked
        // is no longer the way back to anything.
        this.categoryBlankedByType = null;
      }
    });

    // A date moved to another day is the user's own answer about the day,
    // and the scan's claim ends there; the same day re-entered is not.
    this.form.get('date')!.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => this.onDateEdited(value));

    // Setup AI category suggestion
    this.setupCategorySuggestion();
  }

  /**
   * On an edit the shares are applied after the update and before the split,
   * so every part is shared as the purchase now is. A refused share leaves the
   * dialog open with a message, since the edit has landed and the chips are
   * still there to correct.
   */
  async onSubmit(): Promise<void> {
    if (this.form.invalid || this.isSubmitting()) return;

    const splitParts = this.splitParts();
    // A split is one runTransaction and Firestore rejects those offline.
    // Refused before anything is attempted, and with its own message: the
    // generic failure would say nothing the user could act on, and the entry
    // is still in the form to save whole or to retry on a connection.
    if (splitParts.length && !this.pwa.isOnline()) {
      this.notifications.error(this.translationService.t('transactions.splitOffline'));
      return;
    }

    this.isSubmitting.set(true);

    try {
      const formValue = this.form.value;
      const sent = this.pendingReceipts();
      const receipts = sent.map(pending => pending.file);

      /**
       * On an edit the period, the goal and the tags always travel, so a
       * cleared select or an emptied list clears the stored value, which an
       * omitted key would leave in place. Only a new row carries its shares:
       * updateTransaction refuses them, and an edit unshares before the update
       * and shares after it.
       */
      const transactionData: CreateTransactionDTO = {
        type: formValue.type,
        amount: parseFloat(formValue.amount),
        currency: formValue.currency,
        categoryId: formValue.categoryId,
        description: formValue.description,
        date: formValue.date,
        ...(formValue.note ? { note: formValue.note } : {}),
        // Edit always sends the period, for the same reason tags does below:
        // clearing the select has to reach the document, and an omitted key
        // would leave the old period in place.
        ...(this.data.mode === 'edit'
          ? { period: formValue.period ?? undefined }
          : formValue.period
            ? { period: formValue.period }
            : {}),
        // Same presence contract as period: on edit the key always travels,
        // so clearing the select unlinks rather than leaving the old goal.
        ...(this.data.mode === 'edit'
          ? { goalId: formValue.goalId ?? undefined }
          : formValue.goalId
            ? { goalId: formValue.goalId }
            : {}),
        ...(receipts.length ? { receiptFiles: receipts } : {}),
        // Edit always sends tags — an emptied list must clear the stored
        // ones, which an omitted field would leave in place.
        ...(this.data.mode === 'edit'
          ? { tags: this.tags() }
          : this.tags().length
            ? { tags: this.tags() }
            : {}),
        ...this.locationField(formValue.locationName),
        // Only a new row carries its shares: updateTransaction refuses them,
        // and an edit's are applied on their own, the unshares before it and
        // the shares once it is saved.
        ...(this.data.mode === 'add' ? this.sharedWithField() : {}),
      };

      if (this.data.mode === 'add') {
        if (splitParts.length) {
          await this.transactionService.addSplitTransaction(transactionData, splitParts);
        } else {
          await this.transactionService.addTransaction(transactionData);
        }
        // Tagged here rather than in TransactionService.addTransaction: that
        // chokepoint also serves backup restore and offline replay, which
        // would report thousands of events for one user action and none of
        // them for a real entry decision.
        this.analytics.trackTransactionAdd({
          method: this.filledByScan ? 'receipt_scan' : 'manual',
          type: transactionData.type === 'income' ? 'income' : 'expense',
          has_tags: this.tags().length > 0,
          has_location: !!transactionData.location,
          receipt_image_count: receipts.length,
        });
        // A scan the user kept reports how its reader's type flag fared: that
        // it was raised and whether the type saved is the other side. A
        // manual entry and a discarded or failed scan hold no reading, and an
        // edit takes the other branch.
        if (this.scanReading) {
          const { flaggedType, diagnostics } = this.scanReading;
          this.analytics.trackReceiptConfirm(
            buildReceiptConfirmPayload(
              'form',
              diagnostics,
              countTypeAnswers([
                { type: transactionData.type, ...(flaggedType ? { typeFlaggedAs: flaggedType } : {}) },
              ])
            )
          );
        }
        // One share however many households: see landedKinds.
        if (transactionData.sharedWith?.length) this.analytics.trackHouseholdAction({ action: 'share' });
        // The chips left on and the offers taken off, so the next scan of
        // this merchant starts from the user's own decision.
        if (this.filledByScan && this.scanSuggestedTags.length) {
          const kept = this.tags();
          await this.tagMemory.remember(
            transactionData.description,
            kept,
            this.scanSuggestedTags.filter(tag => !kept.includes(tag))
          );
        }
      } else if (this.data.transaction) {
        const txId = this.data.transaction.id;
        // Before the edit: the update rewrites the copy in every household
        // the row names, so one still named would receive the text it is
        // being withdrawn from, and would keep it if anything after the edit
        // failed. Offline this resolves once queued, which puts the
        // withdrawal ahead of the edit in the mutation queue, and the cached
        // row the update reads already lacks the key. A household that could
        // not be taken off stops the save, with the edit still in the form.
        if (!(await this.applyShares(txId, 'unshare'))) {
          return;
        }
        const queued: { shares?: Promise<boolean> } = {};
        await this.transactionService.updateTransaction(txId, transactionData, {
          // Offline the server's answer waits for the connection, which the
          // app may not live to see: the shares are queued right behind the
          // edit instead, where the mutation queue keeps them in order and
          // across a restart.
          onIssued: () => {
            if (!this.pwa.isOnline()) queued.shares = this.applyShares(txId, 'share');
          },
        });
        // The edit has landed with these images: a second save, after a
        // refusal below, must not append them again.
        this.pendingReceipts.update(list => list.filter(pending => !sent.includes(pending)));
        this.receiptsLanded.update(count => count + sent.length);
        // Online, after the update, so a failed save adds no household; and
        // before the split, so every part is shared as the purchase now is.
        // A refused share is a message and not a close: the edit landed, and
        // the chips are still here to correct.
        if (!(await (queued.shares ?? this.applyShares(txId, 'share')))) {
          return;
        }
        // After the update, never with it: the split shrinks the stored row
        // to its remainder, so it has to read the amount this edit just
        // wrote rather than the one it replaced.
        if (splitParts.length) {
          await this.transactionService.splitTransaction(txId, splitParts);
        }
      }

      this.dialogRef.close(true);
    } catch (error) {
      if (error instanceof Error && error.message === RECEIPT_IMAGE_LIMIT_ERROR) {
        this.openLimitDialog();
      } else if (error instanceof Error && error.message === RECEIPT_ATTACH_FAILED) {
        // The batch rolled back: the entry or edit and its queued images
        // were not kept. On an edit, a household taken off in the same save went
        // before it and stays off; sharesHeld records that, so a retry does
        // not send it again.
        this.notifications.error(this.translationService.t('receiptImages.attachFailed'));
      } else if (error instanceof Error && error.message === GOAL_LINK_INVALID) {
        // The chosen goal vanished or was deactivated under the open form.
        // Nothing of the entry or edit was saved, except that on an edit a
        // household taken off went before it and stays off. The entry is
        // still here to re-aim.
        this.notifications.error(this.translationService.t('transactions.goalLinkInvalid'));
      } else if (error instanceof Error && error.message === SPLIT_REFUSED) {
        // The service refused the parts — nothing of the split was written.
        // On an edit the amount change did land, which is why this is a
        // message and not a close: the parts are still here to correct.
        this.notifications.error(this.translationService.t('transactions.splitFailed'));
      } else {
        // A rules rejection, a failed rates load, a network error — the
        // dialog is disableClose, so without this the user pressed Add,
        // nothing happened, and their only exit discarded the entry.
        console.error('[TransactionForm] Save failed:', error);
        this.notifications.error(this.translationService.t('common.error'));
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  /**
   * The DTO's location fragment. A blank name means no location: the field
   * is omitted on add, and cleared on edit (coordinates hang off the name —
   * a bare lat/lng with nothing human-readable would render as an empty
   * chip, so clearing the name discards them too). When a coordinate is
   * attached, its bundled-table country overrules whatever the receipt's own
   * address printed — the phone outranking the paper, backwards from the
   * currency ladder's own precedence — acceptable only because a coordinate
   * lands here solely by the user's own deliberate action, never a scan's
   * guess (#156).
   */
  private locationField(rawName: unknown): Partial<CreateTransactionDTO> {
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (!name) {
      // No address, but the scan may still have concluded a country. That is
      // a location in its own right now (0068); it renders as the country's
      // name and it is what makes a trip reportable.
      const scanned = locationSlot(undefined, this.scanCountry);
      if (scanned.location) return scanned;
      return this.data.mode === 'edit' ? { location: undefined } : {};
    }
    const coords = this.locationCoords();
    if (!coords) {
      // The scan's own conclusion about the address it just prefilled, kept
      // only while the field still holds that exact prefill. A name the user
      // typed is their own answer to "where", and the paper's country is not
      // attached to it.
      const printedCountry = this.printedLocationCountry?.name === name
        ? this.printedLocationCountry.country
        : undefined;
      return locationSlot(name, printedCountry);
    }
    // Placed on device from the bundled table; absent when the coordinates
    // fall in open water or a country the table does not cover.
    const country = countryForCoordinates(coords.lat, coords.lng);
    return locationSlot(name, country, coords);
  }

  /**
   * The share controls' service. This form is in the initial bundle, the
   * service and the index reading it does are not: it is reached by this
   * dynamic import, once per form. Null for a form closed before the code
   * arrived, whose injector can no longer be asked.
   */
  private rowSharing(): Promise<RowSharingService | null> {
    return this.sharingLoad ??= import('../../../core/services/row-sharing.service')
      .then(({ RowSharingService }) => (this.destroyRef.destroyed ? null : this.injector.get(RowSharingService)));
  }

  /** Lists the account's live households in the chips for as long as the form is open. */
  private watchShareTargets(): void {
    this.rowSharing().then(sharing => {
      if (!sharing || this.destroyRef.destroyed) return;
      sharing.targets()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(targets => this.shareTargets.set(targets));
    }).catch(error => console.warn('[TransactionForm] The share controls did not load', error));
  }

  /** The chosen households as a new row's share keys, in the order the chips list them. */
  private sharedWithField(): Partial<CreateTransactionDTO> {
    const chosen = this.shareSelection();
    const keys = this.shareTargets()
      .filter(target => chosen.includes(target.householdId))
      .map(target => shareKey(target.householdId));
    return keys.length ? { sharedWith: keys } : {};
  }

  /**
   * Turns one half of the chips' difference from the row into a change:
   * 'share', one share per household added; 'unshare', one unshare per
   * household taken off. The halves go on either side of an edit, so each
   * sends only its own kind. False when any of it did not go through, which
   * RowSharingService has already reported.
   */
  private async applyShares(txId: string, half: keyof ShareChange): Promise<boolean> {
    const targets = this.shareTargets();
    const difference = shareChange(this.sharesHeld(), this.shareSelection(), targets.map(target => target.householdId));
    const change: ShareChange = { share: [], unshare: [], [half]: difference[half] };
    if (change.share.length === 0 && change.unshare.length === 0) return true;
    const sharing = await this.rowSharing().catch(error => {
      console.warn('[TransactionForm] The share controls did not load; no share was changed', error);
      this.notifications.error(this.translationService.t('transactions.share.failed'));
      return null;
    });
    if (!sharing) return false;
    const { landed, failed } = await sharing.apply(txId, change, targets);
    this.sharesHeld.update(held => applyShareChange(held, landed));
    for (const action of landedKinds(landed)) this.analytics.trackHouseholdAction({ action });
    return !failed;
  }

  private openLimitDialog(): void {
    this.dialog.open(ReceiptLimitDialogComponent, {
      maxWidth: '95vw',
      autoFocus: false,
    });
  }

  onCancel(): void {
    this.dialogRef.close(false);
  }

  // === AI Receipt Scanner Methods ===

  /**
   * Hands off to the multi-photo capture dialog. It subscribes before closing
   * this dialog, so the capture opens only once this dialog's overlay is
   * disposed, whichever page opened the form.
   */
  openLongReceiptCapture(): void {
    // Subscribe before closing: the capture dialog must open only after
    // this dialog's overlay is fully disposed, regardless of which page
    // opened the form.
    this.dialogRef.afterClosed().subscribe(() => {
      this.dialog.open(CameraCaptureComponent, {
        width: '500px',
        maxWidth: '95vw',
      });
    });
    this.dialogRef.close(false);
  }

  /**
   * The scan fills the form from one receipt, so it runs only for the first
   * photo queued into an empty strip. With no reachable engine the photo is
   * queued all the same, and the user is told at once rather than by a generic
   * failure after a long wait.
   */
  async onReceiptSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);

    // Reset input so the same files can be selected again
    input.value = '';

    if (files.length === 0) return;

    // Validate file types
    if (files.some(file => !file.type.startsWith('image/'))) {
      const message = this.translationService.t('ai.invalidFileType');
      this.notifications.error(message);
      return;
    }

    // Cap the queue at what the transaction can still hold.
    const capacity = MAX_RECEIPTS_PER_TRANSACTION
      - this.storedReceipts().length
      - this.receiptsLanded()
      - this.pendingReceipts().length;
    if (capacity <= 0) {
      this.notifications.error(
        this.translationService.t('receiptImages.maxPerTransaction', {
          max: MAX_RECEIPTS_PER_TRANSACTION,
        })
      );
      return;
    }
    const accepted = files.slice(0, capacity);
    if (accepted.length < files.length) {
      this.notifications.info(
        this.translationService.t('receiptImages.maxPerTransaction', {
          max: MAX_RECEIPTS_PER_TRANSACTION,
        })
      );
    }

    // Every queued image stores a NEW one — at the limit, offer
    // cleanup/upgrade instead. All or nothing: a partial queue would save
    // a different set of images than the user picked.
    if (!(await this.receiptQuota.canAddImages(accepted.length))) {
      this.openLimitDialog();
      return;
    }

    // Compress/resize and cap at the receipt size limit before keeping them.
    let queued: { file: File; preview: string }[];
    try {
      queued = await Promise.all(
        accepted.map(async file => {
          let receipt: File;
          try {
            receipt = await compressImage(file, { maxBytes: MAX_RECEIPT_BYTES });
          } catch {
            receipt = file;
          }
          return { file: receipt, preview: await this.readAsDataUrl(receipt) };
        })
      );
    } catch {
      this.notifications.error(this.translationService.t('ai.readError'));
      return;
    }

    const wasEmpty = this.pendingReceipts().length === 0;
    this.pendingReceipts.update(list => [...list, ...queued]);

    // The AI scan fills the form from one receipt; run it for the first
    // image queued into an empty strip, as before multi-select existed.
    if (wasEmpty && queued.length > 0) {
      if (this.strategyService.canProcessNow()) {
        this.scannedReceipt = queued[0];
        this.scanReceipt(queued[0].file);
      } else {
        // The image is kept either way — only the scan needs a reachable
        // engine. Saying so now beats a generic failure after a long wait.
        this.notifications.info(this.translationService.t('ai.scanOffline'));
      }
    }
  }

  private readAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Failed to read receipt image'));
      reader.readAsDataURL(file);
    });
  }

  /**
   * Fill the form from one receipt photo.
   *
   * Routed through AIStrategyService rather than a named provider, so the scan
   * honours whichever model the user configured and can fall back to the
   * on-device pipeline where one exists.
   *
   * Its patches run through the form's own subscriptions. The fallback flag is
   * cleared before them, or onCurrencyEdited would take this scan's own read
   * for the user settling an earlier scan's fallback (#156); the type hold and
   * the grades are set after them, since a type change ends the hold and drops
   * the type's grade, and the reader's type doubt is read off the scan's own
   * row for the same reason.
   * The type is patched before the category, so the category is looked up on
   * the side the row now sits on.
   *
   * A scan that moves the type back and names a category for that side ends
   * the hold on a category a type change blanked, since handing the held pick
   * back first would announce a category the field never keeps. One that
   * names none leaves the hold, and the pick still comes back, said aloud.
   */
  private async scanReceipt(file: File): Promise<void> {
    this.isScanning.set(true);
    this.scanError.set(null);
    this.scanSuggestedTags = [];
    let receiptCount = 1;
    // The form door: a failed scan leaves a record, a successful one leaves
    // the transaction the user goes on to save, which is the record.
    const attempt = this.receiptAttempts.begin('form', 'receipt_image', [file]);

    try {
      const result = await this.strategyService.processReceipt(file);
      const primary = result.transactions[0];
      // Unlike a parsed receipt, a processing result can legitimately come
      // back with no rows — an unreadable photo is not an error to the engine.
      if (!primary) {
        attempt.failed('nothing_extracted');
        throw new Error('The scan produced no transaction');
      }

      // Cleared before the patch below, which fires onCurrencyEdited through
      // valueChanges — otherwise a still-true flag left over from an earlier
      // scan this form instance ran would mistake this scan's own read for a
      // user settling that earlier fallback (#156).
      this.scanCurrencyFellBack = false;
      this.scanCountry = null;

      // Auto-fill form with extracted data
      this.ensureCurrencyListed(primary.currency);
      const scannedDate = primary.date || new Date();
      this.form.patchValue({
        amount: primary.amount > 0 ? primary.amount : '',
        currency: primary.currency || this.form.get('currency')?.value,
        description: primary.description || '',
        date: scannedDate,
      });
      // After the patch, not before: the patch fires onDateEdited through
      // valueChanges, and the day it carries is this scan's own, not the
      // user moving the date.
      this.scanDate.set(scannedDate);

      // The itemized receipt body is assembled upstream, which already falls
      // back to the item lines when the model reproduced no receipt text.
      if (primary.notes) {
        this.form.patchValue({ note: primary.notes });
      }

      // The type before the category, so the category is looked up on the
      // side the row now sits on. An income reading always files its type. An
      // expense reading files only over an income an earlier scan filed and
      // the user has left alone, which is how a purchase scanned after a
      // discarded refund takes that income back; it never overrides a type
      // the user picked.
      const standingType = this.form.get('type')?.value;
      const typeWasFromScan = this.typeFromScan;
      if ((primary.type === 'income' || typeWasFromScan) && primary.type !== standingType) {
        // A category a type change blanked is the way back for the user's own
        // pick. A scan that moves the type back and names a category for the
        // side it lands on has a newer answer, filled below: handing the held
        // pick back first would announce a category the field never keeps. A
        // scan that names none leaves the hold standing, and the pick still
        // comes back, said aloud.
        const suggested = primary.suggestedCategoryId;
        if (suggested && this.categoriesOfType(primary.type).some(c => c.id === suggested)) {
          this.categoryBlankedByType = null;
        }
        this.form.patchValue({ type: primary.type });
      }
      this.typeFromScan = primary.type === 'income' && (standingType !== 'income' || typeWasFromScan);
      // Filed after the patch above, whose valueChanges drops the type grade
      // from the form: the reader's doubt is read off the scan's own row.
      this.scanReading = {
        flaggedType: readerFlaggedType({ type: primary.type, fieldConfidence: primary.fieldConfidence }),
        diagnostics: result.diagnostics ?? null,
      };

      // Set category if suggested
      if (primary.suggestedCategoryId) {
        const category = this.filteredCategories().find(c => c.id === primary.suggestedCategoryId);
        if (category) {
          this.form.patchValue({ categoryId: primary.suggestedCategoryId });
          this.categoryIdSignal.set(primary.suggestedCategoryId);
        }
      }

      // The address the receipt prints, into an empty Location field only —
      // a place the user already typed outranks anything read off the paper.
      const printedLocation = primary.location?.name;
      const typedLocation = String(this.form.get('locationName')?.value ?? '').trim();
      if (printedLocation && !typedLocation) {
        this.form.patchValue({ locationName: printedLocation });
        // The reader's own country claim for that address, carried to the
        // save only while the field still holds exactly this prefill — an
        // edit means the paper's address no longer describes it (#156).
        this.printedLocationCountry = primary.location?.country
          ? { name: printedLocation, country: primary.location.country }
          : null;
      } else {
        this.printedLocationCountry = null;
      }
      // The receipt's own country claim, independent of whether it printed an
      // address and of what the Location field ends up holding.
      this.scanCountry = primary.receiptCountry || null;

      this.scanFieldConfidence.set(primary.fieldConfidence ?? null);
      this.scanReadOnDevice.set(primary.source === 'native');
      this.scanFieldDoubt.set(primary.fieldDoubt ?? null);

      // The receipt did not say what money this was, so the account's base
      // currency is sitting in the field. Offer a better guess; never apply it.
      this.suggestedCurrency.set(null);
      this.suggestedCoordinates.set(null);
      this.scanCurrencyFellBack = !!primary.currencyFellBack;
      if (primary.currencyFellBack) {
        void this.suggestCurrencyFromLocation(primary);
      }

      // Show success message
      const message = this.translationService.t('ai.scanSuccess');
      this.notifications.success(message);
      this.filledByScan = true;
      attempt.succeeded(result);
      receiptCount = result.receiptCount ?? 1;
      await this.suggestTagsForScan(primary);
    } catch (error) {
      console.error('Receipt scan error:', error);
      attempt.failed(error);
      const message = this.translationService.t('ai.scanError');
      this.scanError.set(message);
      this.notifications.error(message);
      // A failed scan leaves the user filling the form in by hand. An offer
      // the previous scan made no longer describes anything on the form.
      this.filledByScan = false;
      this.scanReading = null;
      this.scanFieldConfidence.set(null);
      this.scanReadOnDevice.set(false);
      this.scanFieldDoubt.set(null);
      this.scanDate.set(null);
      this.suggestedCurrency.set(null);
      this.suggestedCoordinates.set(null);
      this.scanCurrencyFellBack = false;
      this.scanCountry = null;
      // typeFromScan is left as it was. The catch does not touch the type
      // field, so the flag still says whose the standing type is: an income a
      // scan filed may still be taken back by the next scan, and a type the
      // user picked still may not.
    } finally {
      this.isScanning.set(false);
    }

    if (receiptCount > 1) {
      await this.offerMultiReceiptReview(receiptCount);
    }
  }

  /**
   * Tags only from what the account already uses, into the chip input where
   * each can be removed before saving. Runs after the scan has been reported
   * as done: a second round-trip, and never a reason to fail the first.
   */
  private async suggestTagsForScan(primary: ProcessedTransaction): Promise<void> {
    try {
      const [suggestedTags] = await this.tagSuggestions.suggest(
        [{ description: primary.description, ...(primary.notes ? { details: primary.notes } : {}) }],
        await this.groundingHistory.recent()
      );
      if (suggestedTags?.length) {
        this.scanSuggestedTags = suggestedTags;
        this.tags.update(current => normalizeTags([...current, ...suggestedTags]));
      }
    } catch (error) {
      console.warn('[TransactionForm] Tag suggestion failed:', error);
    }
  }

  /**
   * Offer a currency for a scan that fell back, from the ladder.
   *
   * The receipt's own country is asked first and costs nothing. A position
   * is fetched only when that rung is silent and the receipt is dated today
   * — an old receipt never prompts for location — and a coordinate already
   * attached to this transaction is reused whatever the date, being the
   * receipt's own place. Refusal is silent: the base currency is already in
   * the field, and a suggestion nobody asked for is not worth an error.
   *
   * The receipt rung is asked the way the ladder asks it, through
   * readCountryCode, which turns an alias such as UK into GB, so no position
   * is fetched that the ladder would set aside for the receipt (#156).
   */
  private async suggestCurrencyFromLocation(primary: ProcessedTransaction): Promise<void> {
    // The same question the ladder's own receipt rung asks (#156):
    // readCountryCode canonicalizes CLDR aliases (UK → GB) before the
    // currency table is consulted, so this gate never fetches a position
    // the ladder was always going to ignore in favour of the receipt.
    const receiptSpeaks = !!currencyForCountry(readCountryCode(primary.receiptCountry));
    const attached = this.locationCoords();
    // Not `datedToday`: that name belongs to the imported helper this file
    // also uses, and to the suggestCurrency field set below.
    const fieldIsToday = this.isDatedToday();
    let positionCountry: string | undefined;

    if (!receiptSpeaks) {
      const coords = attached ?? (fieldIsToday ? await this.currentCoordinates() : null);
      if (coords) {
        // A fix fetched for the currency is also where this receipt was paid
        // — when it is from today. Offered, never attached (#314).
        if (!attached && fieldIsToday) {
          this.suggestedCoordinates.set(coords);
        }
        positionCountry = countryForCoordinates(coords.lat, coords.lng) ?? undefined;
      }
    }

    this.suggestedCurrency.set(suggestCurrency({
      receiptCountry: primary.receiptCountry,
      positionCountry,
      datedToday: attached !== null || fieldIsToday,
      sessionCurrency: this.currencySession.current() ?? undefined,
      localeRegion: localeRegion(),
      currentCurrency: String(this.form.get('currency')?.value ?? ''),
    }));
  }

  /** A coarse position, or null for any reason at all. */
  private currentCoordinates(): Promise<{ lat: number; lng: number } | null> {
    if (!this.geolocationAvailable) {
      return Promise.resolve(null);
    }
    return new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(
        position => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
        () => resolve(null),
        // A country needs nothing better than this, and a cached fix avoids
        // waking the GPS for an answer that is only a suggestion.
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }
      );
    });
  }

  /** "Looks like South Korea — use KRW?", or just "Use THB?" for a session rung that knows no country. */
  suggestionLabel(suggestion: CurrencySuggestion): string {
    return suggestion.country
      ? this.translationService.t('import.currencyFromCountry', {
          country: countryDisplayName(suggestion.country, this.localeFormat.locale),
          currency: suggestion.code,
        })
      : this.translationService.t('import.currencySuggested', { currency: suggestion.code });
  }

  reasonLabel(reason: CurrencySuggestionReason): string {
    return this.translationService.t(currencyReasonKey(reason));
  }

  /** Take the suggested currency, adding it to the picker if it is uncurated, and remember it for the session. */
  acceptCurrencySuggestion(): void {
    const suggestion = this.suggestedCurrency();
    if (!suggestion) {
      return;
    }
    this.ensureCurrencyListed(suggestion.code);
    this.suggestedCurrency.set(null);
    this.form.patchValue({ currency: suggestion.code });
  }

  dismissCurrencySuggestion(): void {
    this.suggestedCurrency.set(null);
  }

  /**
   * The select's last option: a code the curated list does not carry, typed
   * into the code dialog. The pick is put back before anything reads it, and
   * the dialog's answer goes in the way a scanned code does —
   * `ensureCurrencyListed` first, so the select has an option to show it by,
   * then the control, whose subscribers take it as the hand edit it is.
   *
   * `panelOpen` gates the dialog itself (WCAG 3.2.2): on a closed, focused
   * select, ArrowDown/ArrowUp/End/PageDown and typeahead select an option —
   * including the placeholder — without ever opening the panel, and Material
   * still fires `selectionChange` for that. A pick made from the open panel
   * (click, or Enter/Space on the highlighted option) still reads `panelOpen`
   * true here: the select closes only after this event is done firing.
   *
   * Focus goes back to the select by element: a clicked option takes focus
   * and leaves with its panel, so the dialog's default — the element focused
   * when it opened — would be a detached node.
   */
  onCurrencySelected(event: MatSelectChange): void {
    if (event.value !== OTHER_CURRENCY) return;
    const control = this.form.get('currency')!;
    control.setValue(this.formCurrency(), { emitEvent: false });
    if (!event.source.panelOpen) return;
    this.dialog
      .open<CurrencyCodeDialogComponent, void, string>(CurrencyCodeDialogComponent, {
        width: '400px',
        restoreFocus: this.currencySelect?.nativeElement ?? true,
      })
      .afterClosed()
      .subscribe(code => {
        if (!code) return;
        this.ensureCurrencyListed(code);
        control.setValue(code);
        this.cdr.markForCheck();
      });
  }

  /**
   * A currency the user settles by hand on a fallen-back scan is as good an
   * answer as an accepted chip, and the next receipt this session should
   * know it. A scan whose currency was read is not a choice about fallback.
   *
   * The flag is left standing rather than cleared here, so a later correction
   * to the same fallen-back scan overwrites the session with the user's
   * final answer instead of their first. It is cleared only where a new
   * scan — or the discarding of one — means there is no fallback left to settle.
   */
  private onCurrencyEdited(code: string): void {
    if (!this.scanCurrencyFellBack || !code) {
      return;
    }
    this.suggestedCurrency.set(null);
    this.currencySession.remember(code);
  }

  private isDatedToday(): boolean {
    const value = this.form.get('date')?.value;
    const date = value instanceof Date ? value : parseDateInput(value);
    return !!date && dayKey(date) === dayKey(new Date());
  }

  acceptCoordinateSuggestion(): void {
    const coords = this.suggestedCoordinates();
    if (!coords) return;
    this.locationCoords.set(coords);
    this.suggestedCoordinates.set(null);
  }

  dismissCoordinateSuggestion(): void {
    this.suggestedCoordinates.set(null);
  }

  /**
   * True when a field is worth a second look: the scan was unsure enough
   * about it, or — for the date — it read a day other than today.
   *
   * This form has no review step — a scanned value goes straight into a field
   * the user is about to submit — so the flag has to live beside the input
   * itself, the way the import preview flags its own rows.
   */
  shouldVerifyField(field: keyof FieldConfidence): boolean {
    return this.readerDoubts(field) || (field === 'date' && this.scanDateOnAnotherDay() !== null);
  }

  /**
   * True for the segment that shows the type the scan doubted: the checked
   * one, whose trend icon the flag replaces. The flag sits inside the
   * segment rather than beside the toggle, so the group never moves or
   * shrinks when it appears.
   */
  flagsType(type: 'expense' | 'income'): boolean {
    return this.transactionType() === type && this.shouldVerifyField('type');
  }

  /**
   * A segment's accessible name. The flag icon is hidden from assistive
   * technology, so a flagged segment leads with the flag's sentence and then
   * says its type, as the review card's type toggle does.
   */
  typeButtonLabel(type: 'expense' | 'income'): string {
    return joinSentences(
      this.translationService.t.bind(this.translationService),
      this.flagsType(type) ? this.verifyFieldTooltip('type') : '',
      this.translationService.t(type === 'income' ? 'common.income' : 'common.expense')
    );
  }

  private readerDoubts(field: keyof FieldConfidence): boolean {
    return gradeNeedsVerification(this.scanFieldConfidence()?.[field]);
  }

  /** The scanned date still standing in the field, when it is on another day than today. */
  private scanDateOnAnotherDay(): Date | null {
    const scanned = this.scanDate();
    return scanned && !datedToday(scanned) ? scanned : null;
  }

  /**
   * Why a field is flagged, phrased as the import preview phrases it. For
   * the date, the reader's own doubt is the stronger claim and leads; the
   * not-today sentence follows it, or stands alone when the reading was
   * clear.
   *
   * The type has a sentence of its own and no percentage, as on the review
   * card: its grade is the device reader's policy rather than a measurement
   * (ADR 0162), and a percentage would report a reading nothing took. A
   * scan read on the device grades its amount and date by policy too, so
   * their doubt names the scan; a cloud grade the app stamped itself says
   * why (scanFieldDoubt); only a doubt a cloud model reported quotes its
   * confidence. That choice is the card's too, in
   * `fieldDoubtSentence`; the form joins its not-today sentence after it.
   */
  verifyFieldTooltip(field: keyof FieldConfidence): string {
    if (field === 'type') {
      return this.translationService.t('import.verifyType');
    }
    const t = this.translationService.t.bind(this.translationService);
    const doubt = fieldDoubtSentence(
      t, field, this.scanReadOnDevice(), this.scanFieldConfidence()?.[field], this.scanFieldDoubt()
    );
    const anotherDay = field === 'date' ? this.scanDateOnAnotherDay() : null;
    if (!anotherDay) {
      return doubt;
    }
    const notToday = t('import.dateNotTodayTooltip', { date: this.localeFormat.formatDate(anotherDay) });
    return this.readerDoubts(field) ? joinSentences(t, doubt, notToday) : notToday;
  }

  private onDateEdited(value: unknown): void {
    const scanned = this.scanDate();
    if (!scanned) return;
    const date = parseDateInput(value);
    if (date && dayKey(date) !== dayKey(scanned)) {
      this.scanDate.set(null);
    }
  }

  /**
   * A single-shot scan spotted several receipts in the photo. The form can
   * hold only the primary one, so offer the receipt-aware import review;
   * declining keeps the already-patched form. The form closes before it
   * navigates, so the import wizard reads the completed navigation's history
   * state.
   */
  private async offerMultiReceiptReview(count: number): Promise<void> {
    const file = this.pendingReceipts()[0]?.file;
    if (!file) return;

    const data: ConfirmDialogData = {
      title: this.translationService.t('ai.multipleReceiptsTitle'),
      message: this.translationService.t('ai.multipleReceiptsMessage', { count }),
      confirmLabel: this.translationService.t('ai.reviewSeparately'),
      cancelLabel: this.translationService.t('ai.keepSingle'),
      icon: 'receipt_long',
    };
    const confirmed = await new Promise<boolean>(resolve => {
      this.dialog.open(ConfirmDialogComponent, { data }).afterClosed()
        .subscribe(result => resolve(!!result));
    });
    if (!confirmed) return;

    this.isScanning.set(true);
    // This extraction starts at the form, from an image the user chose
    // there — the same door the single-shot scan above already opened and
    // settled, not the camera's (#151).
    const attempt = this.receiptAttempts.begin('form', 'receipt_image', [file]);
    try {
      // Never queued: the scan above already patched this photo's primary
      // receipt into the open form, so a stored copy would reach the ledger
      // again through the drain once the connection returns.
      const importResult = await this.aiImportService.importFromMultipleImages([file], {
        queueWhenOffline: false,
      });
      if (importResult.transactions.length > 0) {
        attempt.succeeded(importResult);
      } else {
        attempt.failed('nothing_extracted');
      }
      // Close before navigating so the wizard reads the completed
      // navigation's history state
      this.dialogRef.close(false);
      this.router.navigate(['/import/file'], {
        state: { importResult, fromCamera: true, door: 'form', multiImage: false },
      });
    } catch (error) {
      attempt.failed(error);
      console.error('Multi-receipt import error:', error);
      this.notifications.error(this.translationService.t('ai.scanError'));
    } finally {
      this.isScanning.set(false);
    }
  }

  removePendingReceipt(index: number): void {
    const removed = this.pendingReceipts()[index];
    this.pendingReceipts.update(list => list.filter((_, i) => i !== index));
    // Discarding the image the scan ran against withdraws the scan's claim
    // on this form — whatever the user keeps typing is manual entry.
    if (removed && removed === this.scannedReceipt) {
      this.scannedReceipt = null;
      this.filledByScan = false;
      this.scanReading = null;
      this.scanError.set(null);
      this.scanFieldConfidence.set(null);
      this.scanReadOnDevice.set(false);
      this.scanFieldDoubt.set(null);
      this.scanDate.set(null);
      this.suggestedCurrency.set(null);
      this.scanCurrencyFellBack = false;
      // The prefilled address's country claim dies with the scan that made
      // it — otherwise a still-typed Location field would save with a
      // country read off a receipt the user just discarded. The receipt's own
      // country claim dies with it for the same reason.
      this.printedLocationCountry = null;
      this.scanCountry = null;
      // typeFromScan stays. The type the scan filed is still standing in the
      // field, beside the amount and description it read, and only the
      // user's own type change makes it theirs. Cleared here, a purchase
      // scanned next could never take a discarded refund's income back, and
      // would be saved as income.
    }
  }

  /** Open the in-app viewer on one stored image, at the slot its thumbnail sits in. */
  openReceipt(stored: { url: string; slot: number }): void {
    const transaction = this.data.transaction;
    if (!transaction) return;
    openReceiptViewer(this.dialog, { transaction, slot: stored.slot });
  }

  /**
   * Remove one stored receipt image from the item being edited, freeing one
   * slot of the receipt-image quota. The rest of the strip is untouched.
   */
  async removeStoredReceipt(stored: { url: string; slot: number }): Promise<void> {
    const transaction = this.data.transaction;
    if (!transaction || this.busyStoredSlot() !== null) return;

    const data: ConfirmDialogData = {
      title: this.translationService.t('receiptImages.removeOneConfirmTitle'),
      message: this.translationService.t('receiptImages.removeOneConfirmMessage'),
      confirmLabel: this.translationService.t('common.remove'),
      confirmColor: 'warn',
      icon: 'delete',
    };
    const confirmed = await new Promise<boolean>(resolve => {
      this.dialog.open(ConfirmDialogComponent, { data }).afterClosed()
        .subscribe(result => resolve(!!result));
    });
    if (!confirmed) return;

    this.busyStoredSlot.set(stored.slot);
    try {
      await this.transactionService.removeReceiptAt(transaction.id, stored.slot);
      this.storedReceipts.update(list => list.filter(entry => entry.slot !== stored.slot));
      this.notifications.success(this.translationService.t('receiptImages.removed'));
    } catch {
      this.notifications.error(this.translationService.t('common.error'));
    } finally {
      this.busyStoredSlot.set(null);
    }
  }

  /**
   * Convert one stored receipt image into detailed note text and remove
   * that image. The note control picks up the new text so the form stays
   * consistent with what was persisted.
   */
  async convertStoredReceiptToNote(stored: { url: string; slot: number }): Promise<void> {
    const transaction = this.data.transaction;
    if (!transaction || this.busyStoredSlot() !== null) return;

    this.busyStoredSlot.set(stored.slot);
    try {
      // Convert against the note currently in the form, not the stored one
      const note = await this.receiptToNote.convertReceiptToNote(
        {
          ...transaction,
          note: this.form.get('note')?.value || transaction.note,
        },
        stored.slot
      );
      this.form.patchValue({ note });
      this.storedReceipts.update(list => list.filter(entry => entry.slot !== stored.slot));
      this.notifications.success(this.translationService.t('receiptImages.converted'));
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message === RECEIPT_TO_NOTE_AI_UNAVAILABLE) {
        this.notifications.error(this.translationService.t('receiptImages.convertFailedNoAi'));
      } else if (message === RECEIPT_TO_NOTE_NO_DETAILS) {
        this.notifications.error(this.translationService.t('receiptImages.convertFailedNoDetails'));
      } else if (message === RECEIPT_TO_NOTE_DOWNLOAD_FAILED) {
        this.notifications.error(this.translationService.t('receiptImages.convertFailedDownload'));
      } else {
        this.notifications.error(this.translationService.t('receiptImages.convertFailed'));
      }
    } finally {
      this.busyStoredSlot.set(null);
    }
  }

  // === AI Category Suggestion Methods ===

  private setupCategorySuggestion(): void {
    if (!this.strategyService.canUseCloud()) return;

    const descriptionControl = this.form.get('description');
    if (!descriptionControl) return;

    const sub = descriptionControl.valueChanges.pipe(
      debounceTime(500),
      distinctUntilChanged(),
      filter((value: string): value is string => !!value && value.length >= 3)
    ).subscribe((description: string) => {
      // Only suggest if no category is selected yet
      if (!this.form.get('categoryId')?.value) {
        this.fetchCategorySuggestion(description);
      }
    });

    this.datesSubs.push(sub);
  }

  private async fetchCategorySuggestion(description: string): Promise<void> {
    this.analytics.trackAiAssistUsed({ feature: 'categorization' });
    this.isSuggesting.set(true);
    this.suggestedCategory.set(null);

    try {
      const suggestedId = await this.strategyService.suggestCategory(description, this.filteredCategories());

      if (suggestedId) {
        // Looked up on the side the form is on when the answer arrives, not
        // the one it was asked on: a type changed while the request was out
        // leaves an answer for the other side, which is not offered.
        const category = this.filteredCategories().find(c => c.id === suggestedId);
        if (category) {
          this.suggestedCategory.set(category);
        }
      }
    } catch (error) {
      console.error('Category suggestion error:', error);
      // Silently fail - don't show error to user
    } finally {
      this.isSuggesting.set(false);
    }
  }

  acceptSuggestion(): void {
    const category = this.suggestedCategory();
    if (category) {
      this.form.patchValue({ categoryId: category.id });
      this.categoryIdSignal.set(category.id);
      this.suggestedCategory.set(null);
    }
  }
}
