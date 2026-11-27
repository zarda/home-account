import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  Output,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDatepicker, MatDatepickerInput } from '@angular/material/datepicker';
import { RelabelOpenCalendarDirective } from '../../../../shared/directives/relabel-open-calendar.directive';
import { MatDialog } from '@angular/material/dialog';
import { FormsModule } from '@angular/forms';
import {
  Category,
  CategorizedImportTransaction,
  currencyDecimalPlaces,
  CurrencyInfo,
  CurrencySuggestionReason,
  FieldConfidence,
  gradeNeedsVerification,
  roundToMinorUnit,
  signedAmountText,
} from '../../../../models';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslationService } from '../../../../core/services/translation.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { CurrencyChoiceSessionService } from '../../../../core/services/currency-choice-session.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import { countryDisplayName, currencyReasonKey } from '../../../../core/utils/currency-suggestion.utils';
import { countryOptions } from '../../../../core/utils/country-options.utils';
import {
  CategoryRowType,
  fallbackCategoryFor,
  gradeCategorySuggestion,
  UNRESOLVED_CATEGORY_CONFIDENCE,
} from '../../../../core/utils/categorization.utils';
import {
  amountIsUnfilled,
  answerTypeFlag,
  blankImportRow,
  datedToday,
  descriptionIsUnfilled,
  fieldDoubtSentence,
  joinSentences,
  mergeImportRows,
  mergeableRow,
  needsDateAnswer,
  parseAmountInput,
  rowCarriesReviewerWork,
  rowIsUnfilled,
  splitImportRow,
  withoutFieldConfidence,
  withoutFieldDoubt,
} from '../../../../core/utils/import-review.utils';
import { nextImportRowId } from '../../../../core/utils/import-row-id.utils';
import { isImeComposition } from '../../../../core/utils/keyboard.utils';
import { normalizeTag, normalizeTags } from '../../../../core/utils/tag.utils';
import { CategorySuggestionComponent } from '../category-suggestion/category-suggestion.component';
import { FocusContext, focusWhenRendered } from '../../../../shared/utils/focus-when-rendered';
import { LocaleDatePipe } from '../../../../shared/pipes/locale-date.pipe';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { LocationLabelPipe } from '../../../../shared/pipes/location-label.pipe';
import { FitTextDirective } from '../../../../shared/directives/fit-text.directive';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { CurrencyCodeDialogComponent } from '../../../../shared/components/currency-code-dialog/currency-code-dialog.component';

/**
 * The fields a row edits in place, each with the input its editor focuses
 * on open and the triggers it could hand focus back to when an edit ends on
 * a key — tried in order. A map rather than a selector derived from the
 * field name: only two of these live in a `.<field>-section` holding an
 * `.inline-edit`, and a derived selector that matches nothing drops focus at
 * the document root without a word. Each input selector must match at most
 * one element per row: notes' box can be on the card independently of
 * `editing` (a filed note renders through `!!row.notes`), so sharing
 * `.inline-input` with a row whose description editor is also open would
 * give `querySelector` two matches to resolve by DOM order alone —
 * `.notes-input` is its own class so that ambiguity cannot arise.
 *
 * The place is the one field whose commit can take its own trigger off the
 * card: emptying the name of a location with nothing else under it withdraws
 * the whole chip, and what stands where it stood is the add trigger.
 *
 * Notes is the one field whose box also shows a filed value: its trigger
 * exists only while the row has no note, and Escape in a filed note's box
 * is a draft drop rather than an editor exit.
 *
 * Split's trigger can be gone when its edit ends too, though never by its own
 * commit, which splitImportRow refuses when it would leave the row unfilled:
 * some other path has emptied the amount, or a bulk currency switch under the
 * open editor has left the row worth less than the two minor units canSplit
 * asks for (USD 0.50 taken to JPY, ADR 0109). Escape then lands on the
 * add-tag trigger, the strip's next control over.
 */
const EDITORS = {
  amount: { input: '.inline-input', triggers: ['.amount-section .inline-edit'] },
  description: { input: '.inline-input', triggers: ['.description-section .inline-edit'] },
  tag: { input: '.inline-input', triggers: ['.tag-add'] },
  place: { input: '.inline-input', triggers: ['.place-name', '.location-add'] },
  // The primary vanishes two ways, and its own commit is neither:
  // splitImportRow refuses outright a split that would leave the row
  // unfilled, so the trigger's !amountIsUnfilled half fails only if some
  // other path emptied the amount while this editor was open. The second is
  // canSplit, which hides the trigger on a row worth less than two minor
  // units (ADR 0109) — a bulk re-denomination under an open editor is the
  // way there, USD 0.50 taken to JPY. Escape needs a landing in both, and
  // the add-tag trigger is the strip's next control over.
  split: { input: '.inline-input', triggers: ['.split-trigger', '.tag-add'] },
  notes: { input: '.notes-input', triggers: ['.add-notes-btn'] },
} as const;

type EditField = keyof typeof EDITORS;

/**
 * What every handler that records the reviewer's own work writes beside its
 * change. The mark is what Remove asks about (`rowCarriesReviewerWork`); the
 * failure reason goes with it because it describes the row as it was
 * submitted, and a row the reviewer has since changed would otherwise go on
 * saying it could not be saved beside the fix.
 */
const EDITED_ON_CARD = { editedOnCard: true, importFailure: undefined } as const;

/**
 * Cancels the Enter a field on the card commits on, so no keypress follows
 * it. The commit hands focus back to the trigger the field replaced
 * (closeEdit), and a button presses itself on the keypress that follows
 * Enter's keydown to whatever holds focus by then: an Enter left as it was
 * opened the field it had just closed, or a second tag field after a tag.
 * The transaction filters' save box cancels the Enter that saves for the
 * same reason (onSaveLabelEnter). Each commit calls it past its composition
 * guard, so an Enter that ends an IME composition is the IME's and stays as
 * it is; the blur that also reaches a commit has nothing to cancel.
 */
function cancelCommittingEnter(event: Event): void {
  if (event.type === 'keydown') event.preventDefault();
}

/** One datalist per card instance: two on a page must not answer to one id. */
let vocabularyListSeq = 0;

/**
 * The import's review card: every row the import will write, each corrected
 * in place before it is written.
 *
 * The description trigger keeps a line to itself, so the badges above it
 * never run onto the name the reviewer checks each row by, and its box is
 * fitted to that name, so the dotted rule marking it as a control ends where
 * a short name does.
 *
 * The location chip's country button wears a class of its own beside the
 * removal's, never `.extra-remove`: that class is how the chip's removal is
 * found, and a second element wearing it would be found first.
 *
 * The currency and country menus mark what the row already holds with
 * `.current`, not `.selected`, which the stylesheet spends on a checked card,
 * so the two never read as one state.
 */
@Component({
  selector: 'app-transaction-preview-table',
  standalone: true,
  imports: [
    EmptyStateComponent,
    CommonModule,
    MatCheckboxModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatDatepicker,
    RelabelOpenCalendarDirective,
    MatDatepickerInput,
    FormsModule,
    CategorySuggestionComponent,
    MatTooltipModule,
    LocaleDatePipe,
    TranslatePipe,
    LocationLabelPipe,
    FitTextDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transaction-preview-table.component.html',
  styleUrl: './transaction-preview-table.component.scss'
})
export class TransactionPreviewTableComponent implements AfterViewInit {
  private translationService = inject(TranslationService);
  /**
   * Read at call time, not bound once, so a spec's spy on the service's `t`
   * still reaches every sentence the card joins.
   */
  private readonly t = (key: string, params?: Record<string, string | number>) =>
    this.translationService.t(key, params);
  private currencyService = inject(CurrencyService);
  private currencySession = inject(CurrencyChoiceSessionService);
  private localeFormat = inject(LocaleFormatService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  /**
   * A swap's landing is a list of selectors because a control's usual place
   * is not always on the card: the overrule's is absent while that row's
   * description is being edited, and the header's bulk Keep may have no card
   * left beneath it at all.
   */
  private readonly focus: FocusContext = {
    host: this.host.nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };
  private cdr = inject(ChangeDetectorRef);
  private notifications = inject(NotificationService);
  private announcer = inject(AnnouncerService);
  /**
   * Root-provided, so no MatDialogModule: this template renders no dialog
   * selector, and ADR 0128 keeps a module out of `imports` for that reason.
   */
  private dialog = inject(MatDialog);

  @Input() transactions: CategorizedImportTransaction[] = [];
  /**
   * The account's catalogue, which the wizard reads live and which can land
   * after the rows it judges. Until it does, any category fits either side
   * (`fitsSide`), so a row a door filed on the other side's category paints
   * holding it. Its arrival is the first moment the card can tell, so that
   * is when every row is held to its side (`holdRowsToTheirSides`). Only the
   * arrival: a catalogue that changes once loaded moves no chip under the
   * reviewer's hands, and a merge's re-file is the guard for that case.
   */
  @Input()
  get categories(): Category[] {
    return this.catalogue;
  }
  set categories(categories: Category[]) {
    const arriving = this.catalogue.length === 0 && categories.length > 0;
    this.catalogue = categories;
    if (arriving) this.holdRowsToTheirSides();
  }
  private catalogue: Category[] = [];
  /**
   * The rows a receipt reader produced, by id: the ones whose date is a
   * question the reviewer answers (`needsDateAnswer`). The wizard fills it.
   * Per row rather than per batch, because the dropzone accepts a mixed pick
   * and `processFiles` concatenates the photo batch's rows with every CSV and
   * PDF row into one array — a batch-wide bit would turn each historical CSV
   * row into a question the moment one photo rode along.
   */
  @Input() dateAttentionIds: ReadonlySet<string> = new Set();
  /**
   * Every tag the account already files by, offered to the add control. The
   * wizard fills it; an account with none gets a bare field, which still
   * takes anything typed into it.
   */
  @Input() tagVocabulary: readonly string[] = [];
  /**
   * What a hand-added row is denominated in when there is no row above it to
   * copy a currency from — the account's base, which the wizard reads. Empty
   * only in a test that never adds one; the curated picker's first code
   * stands in then.
   */
  @Input() defaultCurrency = '';
  @Output() transactionsUpdated = new EventEmitter<CategorizedImportTransaction[]>();
  @Output() selectionChanged = new EventEmitter<Set<string>>();

  /**
   * Row ids that have fallen back at some point this session, kept apart
   * from `currencyFellBack` itself — which the first hand-correction clears,
   * because the row really is settled and the marker earns its removal.
   * Eligibility to record a choice is a different question from whether the
   * marker is still showing, the same separation the transaction form keeps
   * between its own visible marker and its own `scanCurrencyFellBack` flag
   * (#156): otherwise a second correction to an already-settled row sees a
   * clean `currencyFellBack` and records nothing, and the session is left
   * holding the user's first guess rather than the answer they landed on.
   *
   * This Set's own correctness assumes the review step stays eagerly
   * instantiated the way it is today (its content sits directly in the
   * `mat-step`, not behind a lazy `<ng-template matStepContent>`). If that
   * ever changes, the step's view — and this Set with it — resets each time
   * the stepper navigates away and back, while the rows themselves persist
   * on the parent; a row's eligibility would be forgotten and the
   * first-answer bug this Set exists to prevent would return with no spec
   * to catch it.
   */
  private fellBackEligible = new Set<string>();

  readonly currencies = this.currencyService.getSupportedCurrencies();

  /** What every row's tag input points its `list` at. */
  readonly vocabularyListId = `tag-vocabulary-${++vocabularyListSeq}`;

  /**
   * Whether the rows have painted: from then on a chip the card moves on
   * its own is one a reviewer may already have read.
   */
  private viewInitialized = false;

  ngAfterViewInit(): void {
    this.viewInitialized = true;
  }

  /**
   * Plain methods, not computed(): `transactions` is a regular `@Input` array,
   * not a signal — a computed would evaluate once and
   * cache stale selection state forever
   */
  selectedCount(): number {
    return this.transactions.filter(t => t.selected).length;
  }

  /** 1-based photo list for the receipt badge, e.g. "1–3" for a merged row. */
  receiptPhotos(row: CategorizedImportTransaction): string {
    const meta = row.imageMetadata;
    const sources = meta?.mergedFromImages?.length ? meta.mergedFromImages : [meta?.imageIndex ?? 0];
    return sources.map(i => i + 1).join('–');
  }

  allSelected(): boolean {
    const nonDuplicates = this.transactions.filter(t => !t.isDuplicate);
    return nonDuplicates.length > 0 && nonDuplicates.every(t => t.selected);
  }

  someSelected(): boolean {
    return this.transactions.some(t => t.selected);
  }

  /**
   * Replace one row in place of mutating it.
   *
   * Every edit here used to assign straight onto the `@Input()` object, which
   * worked only because `emitChanges` happened to emit a fresh array — the
   * parent's signal saw a new reference while the objects inside it were the
   * same ones the parent already held. Any `computed()` reading those objects
   * would have gone stale. Rewriting the row makes the change visible by
   * identity, which matters now that a row carries state (`fieldConfidence`)
   * an edit is supposed to clear.
   *
   * It does not set `editedOnCard`. Selection, a duplicate overrule, a
   * dismissed currency offer and a recurring link come through here too, and
   * none of them is work Remove should ask before throwing away; each
   * handler that records the reviewer's own content spreads
   * `EDITED_ON_CARD` itself, and the bulk currency switch, the bulk Keep, a
   * split and a merge never come through here at all.
   */
  private replaceRow(
    transaction: CategorizedImportTransaction,
    changes: Partial<CategorizedImportTransaction>
  ): void {
    const index = this.transactions.indexOf(transaction);
    if (index === -1) return;
    this.transactions = [
      ...this.transactions.slice(0, index),
      { ...transaction, ...changes },
      ...this.transactions.slice(index + 1),
    ];
    this.emitChanges();
  }

  toggleSelectAll(checked: boolean): void {
    this.transactions = this.transactions.map(t =>
      t.isDuplicate ? t : { ...t, selected: checked }
    );
    this.emitChanges();
  }

  toggleSelection(transaction: CategorizedImportTransaction, checked: boolean): void {
    this.replaceRow(transaction, { selected: checked });
  }

  /**
   * A flip is the reviewer's answer to the question the type's flag asked,
   * so the type grade goes with it, the way a date answer takes the date's.
   * The rest of the grade stays: the flip says nothing about the figure or
   * the day. The type the reader flagged stays on the row as a mark of its
   * own (`answerTypeFlag`), since the grade was the only record of it, and
   * the first flag survives a second flip.
   *
   * The category is held to the new side (`categoryOnSide`); left where it
   * was, an expense category would be written onto an income row, and a
   * flip back brings back the one the flip moved. A move is announced,
   * because the chip it changed sits elsewhere on the row from the toggle
   * that was pressed (ADR 0149).
   */
  toggleType(transaction: CategorizedImportTransaction): void {
    const type = transaction.type === 'income' ? 'expense' : 'income';
    const filed = this.categoryOnSide(transaction, type);
    this.replaceRow(transaction, {
      type,
      ...answerTypeFlag(transaction),
      ...filed,
      ...EDITED_ON_CARD,
    });
    if (filed.suggestedCategoryId !== transaction.suggestedCategoryId) {
      this.announceCategoryRefiled(transaction, filed.suggestedCategoryId);
    }
  }

  /**
   * Says that a row's category moved, for the two edits that can move it: a
   * flip on the toggle, which files the row on the other side's catch-all or
   * brings back the category an earlier flip moved, and a merge whose
   * survivor lands on a side its category does not fit, the net's turn or
   * not. The catalogue entry's own name is what the chip shows, and the id
   * stands in only if the catalogue does not hold the category at all.
   */
  private announceCategoryRefiled(row: CategorizedImportTransaction, categoryId: string): void {
    const name = this.categories.find(c => c.id === categoryId)?.name;
    this.announcer.announce(
      this.translationService.t('import.announceCategoryRefiled', {
        description: this.announceDescription(row),
        category: name ? this.translationService.t(name) : categoryId,
      })
    );
  }

  /**
   * The row's category, held to one side, by the first of three answers.
   *
   * 1. The category a change of side moved off the row (`movedCategory`),
   *    once this side can hold it again: it returns at the grade it held
   *    and the mark is cleared. A reviewer who flips a row and flips it
   *    back is undoing the flip, not asking for the catch-all it was
   *    filed on in between.
   * 2. Otherwise a category this side can hold stays with its grade, and
   *    the mark with it. So does one the catalogue does not hold, since
   *    nothing shows it is on the wrong side.
   * 3. Otherwise the category moves to this side's catch-all, graded as an
   *    answer that resolved to nothing and never above what the row had: a
   *    catch-all nobody categorized stays at its floor, and a hand-added
   *    row at 0. The row remembers the category, the grade and the grade's
   *    source it left, and holds no source while it sits on the catch-all.
   *
   * Which side an id sits on is `fitsSide`'s, the doors' own grader, so the
   * card cannot disagree with them about it.
   */
  private categoryOnSide(
    row: CategorizedImportTransaction,
    type: CategoryRowType
  ): Pick<CategorizedImportTransaction, 'suggestedCategoryId' | 'categoryConfidence' | 'categorySource' | 'movedCategory'> {
    const moved = row.movedCategory;
    if (moved && this.fitsSide(moved.suggestedCategoryId, type)) {
      return {
        suggestedCategoryId: moved.suggestedCategoryId,
        categoryConfidence: moved.categoryConfidence,
        categorySource: moved.categorySource,
        movedCategory: undefined,
      };
    }
    if (this.fitsSide(row.suggestedCategoryId, type)) {
      return {
        suggestedCategoryId: row.suggestedCategoryId,
        categoryConfidence: row.categoryConfidence,
        movedCategory: row.movedCategory,
      };
    }
    return {
      suggestedCategoryId: fallbackCategoryFor(type),
      categoryConfidence: Math.min(row.categoryConfidence, UNRESOLVED_CATEGORY_CONFIDENCE),
      // Nothing named the catch-all: the source leaves with the category it
      // described, and comes back with it on a flip back. Written as
      // undefined on purpose, since the caller's spread would otherwise keep
      // the old one over a category it no longer describes.
      categorySource: undefined,
      movedCategory: {
        suggestedCategoryId: row.suggestedCategoryId,
        categoryConfidence: row.categoryConfidence,
        ...(row.categorySource ? { categorySource: row.categorySource } : {}),
      },
    };
  }

  /**
   * Whether the catalogue lets a row of `type` hold `categoryId`: the
   * grader the doors file a row with, asked about the id alone, so the
   * confidence it is handed is beside the point. An id the catalogue does
   * not hold, and a catalogue that has not loaded, fit, because nothing
   * shows the id is on the wrong side.
   */
  private fitsSide(categoryId: string, type: CategoryRowType): boolean {
    return gradeCategorySuggestion({ suggestedCategoryId: categoryId, confidence: 0 }, type, this.categories)
      .suggestedCategoryId === categoryId;
  }

  /**
   * Every row held to its own side (`categoryOnSide`), for the catalogue's
   * arrival: a row filed before it landed may hold the other side's
   * category, and is moved as a flip onto its side would move it. A row
   * that already fits keeps its identity, so an arrival that moves nothing
   * hands the wizard nothing. No row is marked edited: the move is not the
   * reviewer's work, and Remove has nothing of theirs to ask about.
   *
   * It is said once for the batch, and only once the rows have painted. On
   * the first binding the card simply opens with each row on its side, and
   * no reviewer saw a chip move.
   */
  private holdRowsToTheirSides(): void {
    let moved = false;
    const rows = this.transactions.map(row => {
      const filed = this.categoryOnSide(row, row.type);
      if (filed.suggestedCategoryId === row.suggestedCategoryId
        && filed.categoryConfidence === row.categoryConfidence
        && filed.movedCategory === row.movedCategory) {
        return row;
      }
      moved = true;
      return { ...row, ...filed };
    });
    if (!moved) return;
    this.transactions = rows;
    this.emitChanges();
    this.cdr.markForCheck();
    if (this.viewInitialized) {
      this.announcer.announce(this.translationService.t('import.announceCategoriesRefiledOnLoad'));
    }
  }

  /**
   * The type toggle's name: the type it shows, led by the flag's sentence
   * when the reader doubted it. The mark rides on the button's own name, as
   * it does on the date and currency chips, because that name replaces the
   * one the flag icon inside would otherwise contribute.
   */
  typeToggleLabel(row: CategorizedImportTransaction): string {
    const label = this.translationService.t(row.type === 'income' ? 'common.income' : 'common.expense');
    return joinSentences(
      this.t,
      this.needsVerification(row, 'type') ? this.verificationTooltip(row, 'type') : '',
      label
    );
  }

  /**
   * A pick is the reviewer's own answer, so the category a flip moved off
   * the row (`movedCategory`) is forgotten: a flip back would otherwise
   * bring it back over what was chosen. Picking the category the row
   * already holds changes nothing, and forgets nothing either.
   */
  updateCategory(transaction: CategorizedImportTransaction, categoryId: string): void {
    if (categoryId === transaction.suggestedCategoryId) return;
    this.replaceRow(transaction, {
      suggestedCategoryId: categoryId,
      categoryConfidence: 1.0, // User confirmed
      categorySource: 'reviewer',
      movedCategory: undefined,
      ...EDITED_ON_CARD,
    });
  }

  /**
   * The curated picker, plus the row's own code when it is not curated.
   * getCurrencyInfo already answers any ISO code (currencyInfoFor); the
   * literal covers a code the ISO table does not know.
   */
  currencyOptions(row: CategorizedImportTransaction): CurrencyInfo[] {
    const curated = this.currencies;
    if (curated.some(c => c.code === row.currency)) return curated;
    const own = this.currencyService.getCurrencyInfo(row.currency)
      ?? { code: row.currency, nameKey: row.currency, symbol: row.currency };
    return [own, ...curated];
  }

  /** Decimals follow the currency: ¥1,200, not ¥1,200.00. */
  formatAmount(row: CategorizedImportTransaction): string {
    return this.currencyService.formatCurrency(row.amount, row.currency);
  }

  /**
   * The sign beside the amount field while it is open: what signedAmountText
   * leads the row's figure with, the figure left out. The field and the
   * button's figure read the one rule the transactions list reads, so the
   * field keeps the sign its button showed.
   */
  amountSign(row: CategorizedImportTransaction): string {
    return signedAmountText(row, () => '');
  }

  /**
   * The figure the amount button shows, led by the sign the row's type gives
   * it (signedAmountText). The button's text and its name both read it, so
   * the name holds the words a voice user sees on the button (WCAG 2.5.3).
   */
  signedAmount(row: CategorizedImportTransaction): string {
    return signedAmountText(row, () => this.formatAmount(row));
  }

  /**
   * Records this row as eligible to have a currency choice remembered, and
   * reports whether it now is. True the first time a row falls back, and
   * every time after — clearing the visible marker on the row does not
   * retire the row's own membership here. See `fellBackEligible` for why the
   * two have to stay apart. Named as an action rather than a plain predicate
   * because the recording is not incidental: `applyCurrencyToSelected` below
   * calls this once per selected row specifically so every row's membership
   * gets recorded, and depends on that call never being skipped by
   * short-circuiting.
   */
  private recordFellBackEligibility(transaction: CategorizedImportTransaction): boolean {
    const eligible = !!transaction.currencyFellBack || this.fellBackEligible.has(transaction.id);
    if (eligible) {
      this.fellBackEligible.add(transaction.id);
    }
    return eligible;
  }

  /**
   * The figure follows the currency it is stored in — ADR 0109's rule,
   * applied here to a change of currency rather than of figure. A figure
   * that rounds to nothing leaves the row unfilled — the placeholder and
   * the Continue gate both say so, but neither is anywhere near the chip
   * this edit is made from, so a row blanked here is exactly as unnoticed
   * as one a bulk switch blanks; the count is 1 rather than a distinct
   * wording, so applyCurrencyToSelected's own notice is the one voice for
   * both (#430).
   */
  updateCurrency(transaction: CategorizedImportTransaction, code: string): void {
    if (code === transaction.currency) return;
    // Chosen by the user, so whatever the source failed to read no longer
    // applies — and a choice made for a fallen-back row is worth remembering
    // for the next one this session, including a later hand-correction to
    // this same row after an earlier one already cleared its marker.
    if (this.recordFellBackEligibility(transaction)) {
      this.currencySession.remember(code);
    }
    // Read ahead of replaceRow: after it, the row's amount is already
    // rounded and a row that was blank to start looks the same as one this
    // edit just blanked.
    const blanked =
      !amountIsUnfilled(transaction) &&
      amountIsUnfilled({ ...transaction, amount: roundToMinorUnit(transaction.amount, code) });
    this.replaceRow(transaction, {
      currency: code,
      amount: roundToMinorUnit(transaction.amount, code),
      currencyFellBack: false,
      currencySuggestion: undefined,
      ...EDITED_ON_CARD,
    });
    if (blanked) {
      this.notifications.info(
        this.translationService.t('import.bulkCurrencyBlanked', { count: 1, currency: code })
      );
    }
  }

  /**
   * A batch of photos from one trip is nearly always one currency. Bulk is
   * the user's choice, never the ladder's (ADR 0062) — but the session
   * memory is documented to hold a choice for a row nobody could read, so a
   * currency picked for a batch that already read fine does not belong
   * there. Gated the same way the per-row edit is, on eligibility rather
   * than the live marker, so a row already settled by hand earlier this
   * session still counts here.
   *
   * Rounds each row's amount the same way `updateCurrency` does, and for
   * the same reason — see its comment.
   *
   * The per-row chip rounds without asking, and this keeps that same rule —
   * a bulk switch is never refused. But a chip is one row the reviewer is
   * already looking at when it blanks; a bulk switch can blank several
   * without any of them being looked at, so this is the one path that says
   * how many. Just a count: each blanked row's own placeholder already
   * names itself, and the Continue gate holds until every one is filled.
   */
  applyCurrencyToSelected(code: string): void {
    // A row already in the picked currency has nothing to switch — leaving
    // it out of `changing` keeps it out of eligibility, the blanked count and
    // the mark, the same as any other choice that changes nothing.
    const changing = this.transactions.filter(t => t.selected && t.currency !== code);
    let eligible = false;
    // Not `changing.some(t => this.recordFellBackEligibility(t))`: `.some`
    // stops at the first `true`, and every selected row needs its own
    // membership in `fellBackEligible` recorded, not just the first one.
    for (const t of changing) {
      if (this.recordFellBackEligibility(t)) eligible = true;
    }
    if (eligible) {
      this.currencySession.remember(code);
    }
    // Counted before the map below replaces `amount`: after it, every row
    // has already been rounded and a row that was blank to start looks the
    // same as one the switch just blanked.
    const blanked = changing.filter(
      t => !amountIsUnfilled(t) && amountIsUnfilled({ ...t, amount: roundToMinorUnit(t.amount, code) })
    ).length;
    this.transactions = this.transactions.map(t =>
      t.selected && t.currency !== code
        ? {
            ...t,
            currency: code,
            amount: roundToMinorUnit(t.amount, code),
            currencyFellBack: false,
            currencySuggestion: undefined,
            ...EDITED_ON_CARD,
          }
        : t
    );
    this.emitChanges();
    if (blanked > 0) {
      this.notifications.info(
        this.translationService.t('import.bulkCurrencyBlanked', { count: blanked, currency: code })
      );
    }
  }

  /**
   * The last entry in both currency menus: a code the curated list does not
   * carry, typed into the code dialog. The answer takes the path a listed
   * pick takes — `updateCurrency` for the row's own menu,
   * `applyCurrencyToSelected` for the bulk one — so the rounding, the
   * blanking notice, the session memory and the mark all follow it. It is
   * applied to the batch as the batch holds it when the answer lands, found
   * by id, the rule `removeRow` keeps for the same reason.
   *
   * Focus goes back to the menu's own trigger by element: the entry that
   * opened the dialog leaves with its menu, so the dialog's default — the
   * element focused when it opened — would be a detached node, and focus
   * would drop to the document root.
   */
  chooseOtherCurrency(row?: CategorizedImportTransaction): void {
    const trigger = this.host.nativeElement.querySelector<HTMLElement>(
      row ? this.inRow(row, '.currency-chip') : '.bulk-currency'
    );
    this.dialog
      .open<CurrencyCodeDialogComponent, void, string>(CurrencyCodeDialogComponent, {
        width: '400px',
        restoreFocus: trigger ?? true,
      })
      .afterClosed()
      .subscribe(code => {
        if (!code) return;
        if (row) {
          const current = this.transactions.find(t => t.id === row.id);
          if (!current) return;
          this.updateCurrency(current, code);
        } else {
          this.applyCurrencyToSelected(code);
        }
        this.cdr.markForCheck();
      });
  }

  currencyFellBackTooltip(): string {
    return this.translationService.t('import.currencyFellBack');
  }

  /**
   * A button's aria-label replaces the name its content would compute, so the
   * marker icon inside the chip is never announced on its own. The mark rides
   * on the chip's own name instead.
   */
  currencyChipLabel(row: CategorizedImportTransaction): string {
    const label = this.translationService.t('import.setCurrency', { currency: row.currency });
    return joinSentences(this.t, row.currencyFellBack ? this.currencyFellBackTooltip() : '', label);
  }

  /**
   * The name a row-change announcement uses: its description, or a stand-in
   * when there is none. This slot sits inside a sentence — "Tag lunch added
   * to {{description}}" — so the stand-in has to be a noun phrase a
   * screen-reader user can parse there, not editDescriptionLabel's
   * imperative placeholder ("Add a description"), which would read as
   * "Tag lunch added to Add a description". A hand-added row can be tagged,
   * placed or removed before anything is typed into it, and every announce
   * call needs the same answer rather than each deciding on its own whether
   * to say nothing instead. Remove's question and the row's checkbox name
   * the row the same way, each inside a sentence of its own, and so does
   * every field and button the card stamps once per row: the template reads
   * it, which is why it is protected. The fields commit on Enter or blur,
   * never per keystroke, so a description being typed does not rename the
   * field it is typed into. A filled row's description goes in the reader's
   * own quotation marks, `common.quotedName` (none in en and ja, 「」 in tc);
   * the stand-in never does, since in quotes it would read as the row's
   * name. The keys it fills hold no quotation marks of their own.
   */
  protected announceDescription(row: CategorizedImportTransaction): string {
    return descriptionIsUnfilled(row)
      ? this.translationService.t('import.untitledRow')
      : this.translationService.t('common.quotedName', { name: row.description });
  }

  /**
   * The reviewer's overrule of a duplicate verdict. The verdict was decided
   * inside the import doors, on inputs the reviewer could not change, and it
   * was what deselected the row — so the overrule selects it again. The
   * wizard reads the flag's true → false off this emission and keeps the row
   * clear through later re-checks until the row itself is edited.
   */
  clearDuplicate(transaction: CategorizedImportTransaction): void {
    this.replaceRow(transaction, { isDuplicate: false, duplicateOf: undefined, selected: true });
    // The badge and its own visual state carry this for a sighted reviewer;
    // a screen reader on a card of twenty rows has no equivalent unless the
    // change is announced here (#430).
    this.announcer.announce(
      this.translationService.t('import.announceNotDuplicate', { description: this.announceDescription(transaction) })
    );
    // The button goes with the badge, and a focused element that leaves the
    // DOM drops focus at the document root; the description trigger beneath
    // is the row's nearest control, the one the editors' exits hand back to.
    // Unless that row's description is being edited, in which case the
    // trigger is not on the card at all and the date button below it is the
    // next control down.
    focusWhenRendered(this.focus, [
      this.inRow(transaction, '.description-text'),
      this.inRow(transaction, '.date-chip')
    ]);
  }

  /**
   * `tags` is spread only when non-empty, so an emptied list is exactly "not
   * written". The location is no longer that simple: since 0068 the mapper
   * rebuilds one from `receiptCountry` when the row carries no location, so
   * clearing the slot alone would let the country the user just dismissed
   * walk back in. Both marks go, or removal does not mean removal.
   *
   * The chip leaves with its button, and the add trigger is what stands in
   * its place — the same landing setCountry names — or the bare editor when
   * the row's own place editor was open.
   */
  removeLocation(transaction: CategorizedImportTransaction): void {
    this.replaceRow(transaction, { location: undefined, receiptCountry: undefined, ...EDITED_ON_CARD });
    this.announcer.announce(
      this.translationService.t('import.announceLocationRemoved', { description: this.announceDescription(transaction) })
    );
    focusWhenRendered(this.focus, [this.inRow(transaction, '.location-add'), this.inRow(transaction, '.place-input')]);
  }

  /**
   * The country this row will file under, however it was arrived at: one
   * printed in an address, one the reader concluded with no address to print
   * (0068), or one picked here by hand. Deliberately the same precedence the
   * DTO mapper applies, so the chip names the country that actually lands.
   */
  effectiveCountry(row: CategorizedImportTransaction): string | undefined {
    return row.location?.country ?? row.receiptCountry;
  }

  /**
   * That country in the active language. Resolved at render rather than
   * stored, for the reason locationLabel gives: one language's answer baked
   * into the row would be wrong in every other.
   */
  countryLabel(row: CategorizedImportTransaction): string {
    const code = this.effectiveCountry(row);
    return code ? countryDisplayName(code, this.localeFormat.locale) : '';
  }

  /**
   * The countries the picker offers — the transaction filter's own list,
   * with the row's country appended when the bundled table has no box for
   * it. Called from inside the menu's lazy content and nowhere else: this
   * names and collates 79 regions per call, and a batch is twenty rows.
   */
  countryChoices(row: CategorizedImportTransaction): { code: string; name: string }[] {
    return countryOptions(this.localeFormat.locale, this.effectiveCountry(row));
  }

  /**
   * The name trigger's own name. Its content is the place, or — on a row
   * that has a country and nothing else — an edit glyph, which says neither
   * what it edits nor what is in it.
   */
  placeNameLabel(row: CategorizedImportTransaction): string {
    const name = row.location?.name;
    return name
      ? this.translationService.t('import.editPlaceName', { name })
      : this.translationService.t('import.addPlaceName');
  }

  /** Likewise the country button, whose glyph alone says nothing when no country is set. */
  countryButtonLabel(row: CategorizedImportTransaction): string {
    const country = this.countryLabel(row);
    return country
      ? this.translationService.t('import.changeCountry', { country })
      : this.translationService.t('import.setCountry');
  }

  /**
   * Pick the row's country by hand, or withdraw it.
   *
   * `receiptCountry` goes either way. The mark is what the reader concluded,
   * and the mapper falls back to it whenever the location carries no country
   * of its own (`import-dto.utils`) — so left behind it would quietly put
   * the overruled country back the moment the picked one was withdrawn. A
   * country chosen by hand is the evidence now.
   *
   * Withdrawing from a location with no name drops the location whole, and
   * any coordinate on it with that: `locationSlot` refuses a bare coordinate
   * pair, so keeping one would leave a chip on the card standing for a
   * location the write would discard.
   *
   * That withdrawal takes the country button off the card with the chip, so
   * the add trigger that replaces it is where focus goes instead — a
   * selector that matches nothing would drop focus at the document root.
   *
   * Only the withdrawal is announced: picking a country is a choice made
   * from the very menu open in front of the reviewer, but withdrawing one
   * can take the chip — and the country with it — off a row they may have
   * moved on from already (#430).
   */
  setCountry(row: CategorizedImportTransaction, code: string | null): void {
    // Compared against the chip's own displayed value, not the stored field
    // alone: a country the reader concluded shows here through `receiptCountry`
    // with no location country set at all, and re-picking or withdrawing that
    // same country is exactly as inert as doing so on one set by hand.
    if (code === (this.effectiveCountry(row) ?? null)) return;
    const location = row.location;
    this.replaceRow(row, {
      location: code
        ? { ...(location ?? {}), country: code }
        : location?.name
          ? { ...location, country: undefined }
          : undefined,
      receiptCountry: undefined,
      ...EDITED_ON_CARD,
    });
    if (!code) {
      this.announcer.announce(
        this.translationService.t('import.announceCountryRemoved', { description: this.announceDescription(row) })
      );
    }
    focusWhenRendered(this.focus, [this.inRow(row, '.extra-country'), this.inRow(row, '.location-add')]);
  }

  /**
   * The chip goes with the tag; the add trigger is the strip's unconditional
   * control, or the bare input when that row's own tag editor was open.
   */
  removeTag(transaction: CategorizedImportTransaction, tag: string): void {
    this.replaceRow(transaction, { tags: (transaction.tags ?? []).filter(t => t !== tag), ...EDITED_ON_CARD });
    this.announcer.announce(
      this.translationService.t('import.announceTagRemoved', { description: this.announceDescription(transaction), tag })
    );
    focusWhenRendered(this.focus, [this.inRow(transaction, '.tag-add'), this.inRow(transaction, '.tag-input')]);
  }

  /** Accept = the ordinary currency edit, so one path clears the marks and records the choice. */
  acceptCurrencySuggestion(transaction: CategorizedImportTransaction): void {
    const offer = transaction.currencySuggestion;
    if (!offer) return;
    this.updateCurrency(transaction, offer.code);
    // The offer's own chip goes with the accepted choice, and the currency
    // chip is where the choice now shows — the same landing dismiss names,
    // for the same unmount.
    focusWhenRendered(this.focus, this.inRow(transaction, '.currency-chip'));
  }

  /** Dismiss = drop the mark. The row keeps its fallen-back marker; nothing was applied. */
  dismissCurrencySuggestion(transaction: CategorizedImportTransaction): void {
    this.replaceRow(transaction, { currencySuggestion: undefined });
    focusWhenRendered(this.focus, this.inRow(transaction, '.currency-chip'));
  }

  currencyOfferText(row: CategorizedImportTransaction): string {
    const offer = row.currencySuggestion;
    if (!offer) return '';
    return offer.country
      ? this.translationService.t('import.currencyFromCountry', {
          country: countryDisplayName(offer.country, this.localeFormat.locale),
          currency: offer.code,
        })
      : this.translationService.t('import.currencySuggested', { currency: offer.code });
  }

  currencyOfferReason(row: CategorizedImportTransaction): string {
    const offer = row.currencySuggestion;
    return offer ? this.reasonLabel(offer.reason) : '';
  }

  /**
   * The accept button's name opens with the question its chip shows, so a
   * speech-input user who says the words they see reaches it (WCAG 2.5.3),
   * and then gives the reason, which the chip does not show — the form's
   * own offer is named by the same two strings, its text. Its tooltip shows
   * this whole name: MatTooltip has the CDK describe its host by any
   * message that is not the host's whole aria-label, so a tooltip of the
   * reason alone was read again after the name.
   */
  currencyOfferLabel(row: CategorizedImportTransaction): string {
    return joinSentences(this.t, this.currencyOfferText(row), this.currencyOfferReason(row));
  }

  private reasonLabel(reason: CurrencySuggestionReason): string {
    return this.translationService.t(currencyReasonKey(reason));
  }

  /** Link to the offered rule, or undo it — restoring what the source said about isRecurring. */
  toggleRecurringLink(transaction: CategorizedImportTransaction, linked: boolean): void {
    const match = transaction.recurringMatch;
    if (!match) return;
    this.replaceRow(
      transaction,
      linked
        ? { recurringId: match.id, isRecurring: true }
        : { recurringId: undefined, isRecurring: match.sourceIsRecurring }
    );
  }

  /**
   * Why a re-offered row failed last time, in the reviewer's own language.
   *
   * Resolved through the row's own catalog key (`importFailure`, stamped by
   * the wizard via `importFailureKey`) rather than `ImportError.message`
   * itself, which is a raw code or a provider's English — never this
   * codebase's to put on a card untranslated. Empty for a row nobody has
   * tried yet, which is the template's own cue to render nothing.
   */
  importFailureText(row: CategorizedImportTransaction): string {
    return row.importFailure ? this.translationService.t(row.importFailure) : '';
  }

  /**
   * Whether a field was read confidently enough not to need a second look.
   *
   * An unreported confidence is not a low one: CSV and JSON imports have no
   * model to ask, and flagging every one of their rows would train the user to
   * ignore the marker.
   */
  needsVerification(transaction: CategorizedImportTransaction, field: keyof FieldConfidence): boolean {
    return gradeNeedsVerification(transaction.fieldConfidence?.[field]);
  }

  /**
   * Explains why a row is dated today rather than something read off the
   * source — the implausible wording when the row was read clearly and
   * still cannot be right, the unreadable wording otherwise.
   */
  dateAssumedTooltip(row: CategorizedImportTransaction): string {
    return this.translationService.t(
      row.dateImplausible ? 'import.dateImplausibleTooltip' : 'import.dateAssumedTooltip'
    );
  }

  /**
   * Tooltip for a flagged field, carrying the percentage a cloud model
   * reported — except a date whose row already carries `dateAssumed`: the
   * shown value is "now", not a reading, so a confidence percentage would
   * describe a date that isn't there anymore. The assumed wording takes over
   * instead.
   *
   * The type has a sentence of its own and no percentage. Its grade is the
   * device reader's policy rather than a measurement — every income verdict
   * it reaches is graded under the bar so that the reviewer is asked (ADR
   * 0162) — and a percentage would report a reading nothing took. A row the
   * device read (`readOnDevice`) grades its amount and date by policy too
   * (the parser's tiers and demotions, the cross-check's 0.5 and 0.8), so
   * their sentences name the scan, for the same reason, and a cloud row
   * whose grade the app stamped itself (`fieldDoubt`) says why. The order is
   * the point: the type, then an assumed date, then the device, then the
   * app's own reason, then the percentage.
   */
  verificationTooltip(
    transaction: CategorizedImportTransaction,
    field: keyof FieldConfidence
  ): string {
    if (field === 'type') {
      return this.translationService.t('import.verifyType');
    }
    if (field === 'date' && transaction.dateAssumed) {
      return this.dateAssumedTooltip(transaction);
    }
    return fieldDoubtSentence(
      this.translationService.t.bind(this.translationService),
      field,
      !!transaction.readOnDevice,
      transaction.fieldConfidence?.[field],
      transaction.fieldDoubt,
    );
  }

  private attention(row: CategorizedImportTransaction): boolean {
    return this.dateAttentionIds.has(row.id);
  }

  /**
   * A receipt row dated on another day, and still asked about.
   *
   * The mark is the question minus the rows asked for the other reason — an
   * assumed date reads as today — so it is written that way rather than
   * restating needsDateAnswer's conjuncts. Spelling them out a second time
   * is what let the `selected` guard go missing from one of the two, and a
   * mark on a row with no Keep beside it points at a control that is not
   * there. One `now` for both readings, so a run that straddles midnight
   * cannot read the row two ways in one call.
   */
  dateNotToday(row: CategorizedImportTransaction): boolean {
    const now = new Date();
    return needsDateAnswer(row, this.attention(row), now) && !datedToday(row.date, now);
  }

  /**
   * Whether the date button wears a flag: a grade under the bar, or a
   * receipt day that is not today. An assumed date with a clear grade wears
   * none — the question chip is that row's surface, and the wording still
   * rides on the button's name.
   */
  dateFlagged(row: CategorizedImportTransaction): boolean {
    return this.needsVerification(row, 'date') || this.dateNotToday(row);
  }

  /**
   * An assumed date is asked about on every batch — the chip's Keep is the
   * only way to settle it — and gated only under attention; a date on
   * another day is asked about only under attention at all.
   */
  showsDateChip(row: CategorizedImportTransaction): boolean {
    return (!!row.dateAssumed && !row.dateReviewed) || needsDateAnswer(row, this.attention(row));
  }

  /**
   * Why the date is marked, in the reviewer's words: checked, once they
   * answered (so the check icon has a name); for an assumed or graded date,
   * the wording verificationTooltip already chooses; otherwise the receipt
   * was dated another day. Empty for a row nobody doubts.
   */
  dateTooltip(row: CategorizedImportTransaction): string {
    if (row.dateReviewed) {
      return this.translationService.t('import.dateReviewed');
    }
    if (row.dateAssumed || this.needsVerification(row, 'date')) {
      return this.verificationTooltip(row, 'date');
    }
    if (this.dateNotToday(row)) {
      return this.translationService.t('import.dateNotTodayTooltip', { date: this.formattedDate(row) });
    }
    return '';
  }

  changeDateLabel(row: CategorizedImportTransaction): string {
    return this.translationService.t('import.changeDate', { date: this.formattedDate(row) });
  }

  /** The mark leads the button's name, exactly as currencyChipLabel does. */
  dateChipLabel(row: CategorizedImportTransaction): string {
    return joinSentences(this.t, this.dateTooltip(row), this.changeDateLabel(row));
  }

  dateChipText(row: CategorizedImportTransaction): string {
    return row.dateAssumed
      ? this.translationService.t('import.dateAssumedKeep')
      : this.translationService.t('import.dateNotTodayKeep', { date: this.formattedDate(row) });
  }

  /**
   * The keep button's name opens with the question its chip shows, so a
   * speech-input user who says the words they see reaches it (WCAG 2.5.3),
   * and then says why the row is asked, which the chip does not. Its
   * tooltip shows this whole name, as currencyOfferLabel's does, so a
   * screen reader reads the reason once.
   */
  keepDateLabel(row: CategorizedImportTransaction): string {
    return joinSentences(this.t, this.dateChipText(row), this.dateTooltip(row));
  }

  /**
   * What every date answer settles, in one place so a picked day, Keep and
   * the bulk Keep cannot drift: the marks go, the date's grade goes (absent
   * is the reading needsVerification already gives a row nobody doubts), the
   * app's reason for doubting the date goes with it while the amount's stays
   * (`withoutFieldDoubt`, written `undefined` when none is left so the
   * spread clears it), and the row is marked answered. With the marks left
   * standing, needsVerification and the assumed tooltip would keep a kept
   * row amber after the reviewer had answered. An answer is the reviewer's
   * own work, so it marks the row too.
   */
  private dateAnswered(row: CategorizedImportTransaction): Partial<CategorizedImportTransaction> {
    return {
      ...EDITED_ON_CARD,
      dateReviewed: true,
      dateAssumed: undefined,
      dateImplausible: undefined,
      fieldConfidence: withoutFieldConfidence(row.fieldConfidence, 'date'),
      fieldDoubt: withoutFieldDoubt(row.fieldDoubt, 'date'),
    };
  }

  /** `null` is what the picker emits for a cleared input; a row cannot be dated nothing. */
  updateDate(row: CategorizedImportTransaction, value: Date | null): void {
    if (!value) return;
    this.replaceRow(row, { ...this.dateAnswered(row), date: value });
    this.focusAnsweredDate(row);
  }

  /**
   * The only answer for a date that is already right: the picker's
   * dateChange does not fire when the same day is picked again, so nothing
   * else settles such a row.
   */
  keepDate(row: CategorizedImportTransaction): void {
    this.replaceRow(row, this.dateAnswered(row));
    this.focusAnsweredDate(row);
  }

  /**
   * The date button, after an answer that took the question chip away with
   * the control that was pressed — Keep, or the chip's own calendar button,
   * which the picker hands focus back to a moment before the chip unmounts.
   * The button is where the answer landed, it stays on the card, and it now
   * names the day as it stands. Harmless when the picker was opened from
   * the button itself: that is the same element.
   */
  private focusAnsweredDate(row: CategorizedImportTransaction): void {
    focusWhenRendered(this.focus, this.inRow(row, '.date-chip'));
  }

  /**
   * Selected receipt rows still owing a date answer — what the header's
   * bulk Keep is for. A plain method for the reason selectedCount gives:
   * both the rows and the attention set are plain @Input()s.
   */
  unansweredCount(): number {
    return this.transactions.filter(t => needsDateAnswer(t, this.attention(t))).length;
  }

  /**
   * Keep for every row still asked: a trip's worth of receipts are all
   * dated on their own days, and the dates are usually right. Exactly the
   * rows needsDateAnswer names, each settled the way the single Keep
   * settles it, so a bulk-kept assumed row does not stay amber; every other
   * row keeps its identity, the way applyCurrencyToSelected leaves the
   * unselected ones.
   */
  keepAllDates(): void {
    this.transactions = this.transactions.map(t =>
      needsDateAnswer(t, this.attention(t)) ? { ...t, ...this.dateAnswered(t) } : t
    );
    this.emitChanges();
    // The button removes itself with the last question it answered, so it
    // takes focus to the document root unless the answer puts it somewhere.
    // The first row's date button is the top of what was just answered; an
    // empty list has none, and the header's own checkbox outlives it.
    const first = this.transactions[0];
    focusWhenRendered(this.focus, [
      ...(first ? [this.inRow(first, '.date-chip')] : []),
      '.header-left input[type="checkbox"]'
    ]);
  }

  /**
   * Where a held Continue press routes: `disabledInteractive` keeps the
   * wizard's button clickable at `aria-disabled` rather than truly disabled,
   * because a native `disabled` button eats the click and leaves nobody
   * pointed at the row that is holding it (#430). An unfilled row outranks
   * an unanswered date — its placeholder is the only sign anything is wrong,
   * where a date question already carries its own chip.
   */
  revealFirstBlocking(): boolean {
    const unfilled = this.transactions.find(rowIsUnfilled);
    if (unfilled) {
      this.scrollRowIntoView(unfilled);
      this.startEdit(unfilled, amountIsUnfilled(unfilled) ? 'amount' : 'description');
      return true;
    }
    const unanswered = this.transactions.find(t => needsDateAnswer(t, this.attention(t)));
    if (unanswered) {
      this.scrollRowIntoView(unanswered);
      focusWhenRendered(this.focus, this.inRow(unanswered, '.date-chip'));
      return true;
    }
    return false;
  }

  /**
   * Centred rather than merely visible: the batch scrolls inside its own
   * list, not the page, and a row left flush with the scroller's edge is as
   * easy to miss again as one still off it.
   */
  private scrollRowIntoView(row: CategorizedImportTransaction): void {
    this.host.nativeElement.querySelector<HTMLElement>(this.inRow(row))?.scrollIntoView({
      block: 'center',
      behavior: this.prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  /** Both of check-motion.mjs's own kill-switches: the OS query, and the in-app preference it mirrors onto the document root. */
  private prefersReducedMotion(): boolean {
    return matchMedia('(prefers-reduced-motion: reduce)').matches
      || document.documentElement.classList.contains('reduced-motion');
  }

  private formattedDate(row: CategorizedImportTransaction): string {
    return this.localeFormat.formatDate(row.date);
  }

  /**
   * Which field a row is being edited in, by row id — never a flag on the row
   * itself, because committing an edit replaces the row and would drop the
   * state the commit is still reading. Keyed the way fellBackEligible is, and
   * surviving replaceRow for the same reason.
   */
  private editing = new Map<string, EditField>();

  /** A plain method rather than a computed, for the reason selectedCount gives. */
  isEditing(row: CategorizedImportTransaction, field: EditField): boolean {
    return this.editing.get(row.id) === field;
  }

  /**
   * Open the editor on a field and put the caret in it, so the tap that asked
   * to edit is also the tap that starts typing.
   */
  startEdit(row: CategorizedImportTransaction, field: EditField): void {
    this.editing.set(row.id, field);
    this.amountRejected.delete(row.id);
    this.cdr.markForCheck();
    focusWhenRendered(this.focus, this.inRow(row, EDITORS[field].input));
  }

  /**
   * Scoped to one card: there is one of every control per row inside the
   * @for. An omitted selector names the card itself — scrollRowIntoView's
   * own target, the one thing here with nothing under EDITORS to reach it by.
   */
  private inRow(row: CategorizedImportTransaction, selector = ''): string {
    const card = `[data-row-id="${CSS.escape(row.id)}"]`;
    return selector ? `${card} ${selector}` : card;
  }

  /**
   * Close the editor, leaving the row as it was. Clearing the state is the
   * first thing every exit does: the input goes with it, and the blur that
   * departure fires reaches the same commit handler, which reads the cleared
   * state as "nothing is being edited" and stands down.
   *
   * A key that ends the edit hands focus back to the trigger that replaces
   * the input, so a keyboard reviewer walking down the batch is not dropped
   * at the document root by every correction — and the trigger they land on
   * names the value as it now stands. A blur is the one exit that does not:
   * focus is already going somewhere the reviewer chose, and pulling it back
   * would trap them in the row.
   */
  private closeEdit(row: CategorizedImportTransaction, restoreFocus: boolean): void {
    const field = this.editing.get(row.id);
    this.editing.delete(row.id);
    this.amountRejected.delete(row.id);
    this.cdr.markForCheck();
    if (restoreFocus && field) {
      focusWhenRendered(this.focus, EDITORS[field].triggers.map(selector => this.inRow(row, selector)));
    }
  }

  cancelEdit(row: CategorizedImportTransaction): void {
    this.closeEdit(row, true);
  }

  commitDescription(row: CategorizedImportTransaction, event: Event): void {
    if (!this.editing.has(row.id)) return;
    // ja and tc type through an IME, where Enter confirms the conversion
    // rather than finishing the line — the same guard the saved-search label
    // carries. The amount takes it too: an IME left in Japanese mode composes
    // digits as well, and that Enter would end the edit mid-figure.
    if (isImeComposition(event)) return;
    cancelCommittingEnter(event);
    const description = (event.target as HTMLInputElement).value.trim();
    this.closeEdit(row, event.type === 'keydown');
    // An emptied field is a reviewer starting over, not one asking for a row
    // that reads as nothing in the list.
    if (!description || description === row.description) return;
    this.replaceRow(row, { description, ...EDITED_ON_CARD });
  }

  /**
   * File the place name typed on the chip, guarded the way the description
   * editor is.
   *
   * An emptied field means something here that it does not there: the name
   * is one of the two facts this chip carries, and withdrawing it is not
   * withdrawing the location. A country under it stays, as a chip of its
   * own; with nothing under it the location goes. Neither case touches
   * `receiptCountry` — a country the reader concluded is not something the
   * reviewer just declined, and it keeps its own chip through the removal
   * button, which is where declining it lives.
   *
   * Both branches carry the rest of the location through rather than rebuild
   * it from the fields named here, because the name is not all a row can
   * hold: `importFromJSON` rebuilds a restored backup's row through
   * `locationSlotFrom`, which keeps a coordinate pair the receipt door never
   * attaches. A list of fields to keep would drop the ones nobody thought
   * of. The one case where dropping them is right is a location left with no
   * country at all: `locationSlot` refuses a bare coordinate pair, so
   * nothing would remain to write.
   */
  commitPlaceName(row: CategorizedImportTransaction, event: Event): void {
    if (!this.editing.has(row.id)) return;
    if (isImeComposition(event)) return;
    cancelCommittingEnter(event);
    const name = (event.target as HTMLInputElement).value.trim();
    this.closeEdit(row, event.type === 'keydown');
    if (name === (row.location?.name ?? '')) return;
    if (!name) {
      const location = { ...row.location };
      delete location.name;
      this.replaceRow(row, { location: location.country ? location : undefined, ...EDITED_ON_CARD });
      return;
    }
    this.replaceRow(row, { location: { ...row.location, name }, ...EDITED_ON_CARD });
  }

  /**
   * File one tag on the row, the way the description editor files a line:
   * one value per commit, because this field is a single tag and not the
   * transaction form's chip input — a comma typed here is part of the tag.
   *
   * Spelled through normalizeTag on the way in, so a tag added here matches
   * a stored one exactly and the filter can find the row. Nothing typed, or
   * a tag the row already carries, closes the editor and changes nothing —
   * and the row's own tags are spelled the same way for that comparison
   * only, because a JSON backup restores them verbatim: a row holding
   * `Coffee` would otherwise take the vocabulary's `coffee` as a second tag
   * and file both, the mapper passing tags through untouched.
   */
  commitTag(row: CategorizedImportTransaction, event: Event): void {
    if (!this.editing.has(row.id)) return;
    if (isImeComposition(event)) return;
    cancelCommittingEnter(event);
    const tag = normalizeTag((event.target as HTMLInputElement).value);
    const tags = row.tags ?? [];
    this.closeEdit(row, event.type === 'keydown');
    if (!tag || normalizeTags(tags).includes(tag)) return;
    this.replaceRow(row, { tags: [...tags, tag], ...EDITED_ON_CARD });
    this.announcer.announce(
      this.translationService.t('import.announceTagAdded', { description: this.announceDescription(row), tag })
    );
  }

  /**
   * Which rows' amount editors are holding a figure that could not be read,
   * by row id for the reason `editing` gives. Read through a method because
   * AOT rejects a private member in a template where JIT lets one through.
   */
  private amountRejected = new Set<string>();

  amountUnreadable(row: CategorizedImportTransaction): boolean {
    return this.amountRejected.has(row.id);
  }

  /**
   * A hand-typed amount settles the figure: the grade goes with it, and so
   * does the app's reason for doubting the amount (`withoutFieldDoubt`), the
   * same rule a date answer follows; the date's reason stays, since nobody
   * answered it. The figure already shown closes the editor and changes
   * nothing.
   *
   * The parsed figure is rounded to what the row's own currency stores
   * before it is compared against the old one or written — a JPY row
   * typed at 179.33 settles at 179, the only figure formatAmount would
   * ever show for it, so the two never disagree.
   *
   * A figure that rounds to nothing is refused, on every row, the same way
   * an unreadable one is: amountRejected holds the row and the editor stays
   * open, marked invalid. 0.4 on a JPY row rounds to that same nothing —
   * written over a real figure it reads to the reviewer as one erased, and
   * on a row already at amount 0 the amount === row.amount short-circuit
   * below would otherwise close the editor having shown nothing changed on
   * a figure just typed. Both are the same silent loss, so both are refused
   * the one way.
   *
   * A figure parseAmountInput cannot read is refused for the same reason:
   * closing on it looked to the reviewer exactly like a commit — the editor
   * shut, the old amount stood, and the row went to import at a number they
   * believed they had just replaced. Escape is still the way out, and it is
   * the only deliberate way the old figure is kept: startEdit on any other
   * field of the same row — notes among them now — clears amountRejected
   * too, so the refusal goes with the editor and the typed figure with it.
   *
   * commitSplit below holds its own editor open on the same rule, for the
   * same reason: a figure that reads fine on its own but would leave
   * nothing behind on the row it came from is exactly as silent a mistake
   * as one that rounds to nothing or that parseAmountInput could not read
   * at all.
   */
  commitAmount(row: CategorizedImportTransaction, event: Event): void {
    if (!this.editing.has(row.id)) return;
    if (isImeComposition(event)) return;
    cancelCommittingEnter(event);
    const parsed = parseAmountInput((event.target as HTMLInputElement).value);
    const amount = parsed === null ? null : roundToMinorUnit(parsed, row.currency);
    if (amount === null || amount === 0) {
      this.amountRejected.add(row.id);
      this.cdr.markForCheck();
      return;
    }
    this.closeEdit(row, event.type === 'keydown');
    if (amount === row.amount) return;
    this.replaceRow(row, {
      amount,
      fieldConfidence: withoutFieldConfidence(row.fieldConfidence, 'amount'),
      fieldDoubt: withoutFieldDoubt(row.fieldDoubt, 'amount'),
      ...EDITED_ON_CARD,
    });
  }

  /**
   * Take the typed amount off the row into a new row directly beneath it.
   * splitImportRow is the only judge of what a valid split is — it rounds
   * before refusing, so a figure that reads fine here on its own can still
   * fail once rounded: 19.999 and 0.004 on a whole-number row, or 0.4 on a
   * JPY row, which a cent-based row would have kept. splitImportRow judges
   * all three the one way, and calling it directly rather than
   * re-checking `amount >= row.amount` first is what keeps the two from
   * disagreeing over exactly those figures. Its refusal reads to the
   * reviewer exactly like an unreadable one, so it holds the editor open
   * the same way commitAmount does rather than let it close having
   * silently done nothing.
   *
   * Nothing typed is different. This field opens empty by design rather
   * than pre-filled the way commitAmount's is, so a blank commit is not a
   * reviewer clearing a figure — it is a reviewer who opened the editor and
   * changed their mind. It closes the way commitTag and commitPlaceName
   * close on their own empty-by-design starts, on the Enter path as much as
   * on blur, rather than trap a keyboard reviewer behind an aria-invalid
   * field the only way out of which is clicking back in to press Escape.
   *
   * The new row is spliced in under the row it came from rather than
   * appended, and opens straight into its own description editor: it was
   * born holding the original's, which is rarely right for a line item
   * taken out on its own. Focus moves the way every other row-creating
   * control on this card moves it (addRow).
   *
   * The indexOf guard stands ahead of closeEdit and the part's editing entry:
   * a row gone from the table by the time this commits leaves its editor as
   * it was, and no entry in `editing` for a part never spliced in to render
   * and clear it.
   */
  commitSplit(row: CategorizedImportTransaction, event: Event): void {
    if (!this.editing.has(row.id)) return;
    if (isImeComposition(event)) return;
    cancelCommittingEnter(event);
    if (!(event.target as HTMLInputElement).value.trim()) {
      this.closeEdit(row, event.type === 'keydown');
      return;
    }
    const amount = parseAmountInput((event.target as HTMLInputElement).value);
    const split = amount === null ? null : splitImportRow(row, amount, nextImportRowId('split'));
    if (!split) {
      this.amountRejected.add(row.id);
      this.cdr.markForCheck();
      return;
    }
    // Ahead of closeEdit and the part's own editing entry: a row gone from
    // the table by the time this commits must not leave the editor closed
    // and an orphan entry in `editing` for a part that never gets spliced
    // in to render and clear it.
    const index = this.transactions.indexOf(row);
    if (index === -1) return;
    const [kept, part] = split;
    this.closeEdit(row, false);
    this.editing.set(part.id, 'description');
    const before = this.transactions.slice(0, index);
    const after = this.transactions.slice(index + 1);
    // The part is known by its splitFrom; the half left behind has only
    // this mark to say the split happened to it. Neither half is the row
    // that was refused, so neither keeps its reason or its count of failed
    // attempts — carried, the count would set a half aside on its own first
    // failure.
    this.transactions = [
      ...before,
      { ...kept, ...EDITED_ON_CARD, importAttempts: undefined },
      { ...part, importFailure: undefined, importAttempts: undefined },
      ...after,
    ];
    this.emitChanges();
    this.cdr.markForCheck();
    focusWhenRendered(this.focus, this.inRow(part, EDITORS.description.input));
  }

  /**
   * The trigger's own name. A blank description falls back to the button's
   * own visible text rather than editDescriptionLabel's "Add a description":
   * that names an action this control does not perform, and on a row with
   * both triggers showing it would collide with the real add-description
   * button's name.
   */
  splitLabel(row: CategorizedImportTransaction): string {
    return descriptionIsUnfilled(row)
      ? this.translationService.t('import.splitRow')
      : this.translationService.t('import.splitRowLabel', { description: row.description });
  }

  /**
   * The split refusal's own floor, named rather than left as "too small":
   * the smallest positive figure the row's own currency can hold, one
   * whole yen on a JPY row and one cent on a USD one. `10 ** -digits` is
   * that unit at whatever precision currencyDecimalPlaces gives the row,
   * formatted the same way formatAmount renders it so the two figures a
   * reviewer compares never disagree.
   */
  minimumAmountText(row: CategorizedImportTransaction): string {
    return this.currencyService.formatCurrency(10 ** -currencyDecimalPlaces(row.currency), row.currency);
  }

  /**
   * A row can only split into two figures each worth at least a minor unit,
   * so anything worth less than twice that unit — ¥1, $0.01 — has no split
   * that clears minimumAmountText's floor on both halves at once. ¥2 is the
   * split at the floor, ¥1 and ¥1: each half clears the unit, and the two
   * are not apart at all. The trigger hides rather than offer a control
   * every figure would refuse.
   */
  canSplit(row: CategorizedImportTransaction): boolean {
    return row.amount >= 2 * 10 ** -currencyDecimalPlaces(row.currency);
  }

  /**
   * Mergeable rows per currency, counted once per array rather than once
   * per row. canMerge is bound in the row @for, so a scan of the list from
   * inside it is quadratic on every render, and every other eager per-row
   * predicate on this card is O(1) — the O(n) work belongs behind the menu,
   * in mergeTargets, where it runs only for a menu someone opened. The
   * array's identity is the key: every edit here produces a new array
   * rather than mutating the old one (the reason replaceRow rewrites a
   * row), and the wizard hands back a new one on every emission, so a
   * census cannot outlive the rows it counted.
   */
  private mergeCensus: { rows: readonly CategorizedImportTransaction[]; byCurrency: Map<string, number> } | null = null;

  private mergeableByCurrency(): Map<string, number> {
    let census = this.mergeCensus;
    if (census?.rows !== this.transactions) {
      const byCurrency = new Map<string, number>();
      for (const t of this.transactions) {
        if (mergeableRow(t)) byCurrency.set(t.currency, (byCurrency.get(t.currency) ?? 0) + 1);
      }
      census = this.mergeCensus = { rows: this.transactions, byCurrency };
    }
    return census.byCurrency;
  }

  /**
   * Whether this row can merge at all — mergeImportRows' own two refusals,
   * read here too so the trigger renders only when the menu behind it would
   * have something to offer: the row takes part (mergeableRow), and so does
   * at least one other row in its currency.
   */
  canMerge(row: CategorizedImportTransaction): boolean {
    return mergeableRow(row) && (this.mergeableByCurrency().get(row.currency) ?? 0) > 1;
  }

  /**
   * The rows canMerge counted, less this one, as a filter — called only from
   * inside the lazy menu content, the way countryChoices is: filtering every
   * row on a batch of twenty is a cost worth paying only for a menu someone
   * actually opened.
   */
  mergeTargets(row: CategorizedImportTransaction): CategorizedImportTransaction[] {
    return this.transactions.filter(t => t !== row && t.currency === row.currency && mergeableRow(t));
  }

  /**
   * The trigger's own name. Unlike splitLabel there is no blank fallback:
   * the template offers this trigger only under canMerge, which refuses a
   * blank row on either side (mergeableRow).
   */
  mergeLabel(row: CategorizedImportTransaction): string {
    return this.translationService.t('import.mergeIntoLabel', { description: row.description });
  }

  /**
   * One target's own name in the menu — mergeTargets lists only rows that
   * pass mergeableRow, so the description is never blank here either.
   */
  mergeOptionLabel(target: CategorizedImportTransaction): string {
    return this.translationService.t('import.mergeOption', {
      description: target.description,
      amount: this.formatAmount(target),
      date: this.formattedDate(target),
    });
  }

  /**
   * Fold row into target. mergeImportRows is the single judge of validity —
   * canMerge and mergeTargets already keep a currency mismatch, a blank row
   * and a flagged one off the menu, so the null case here is the pure
   * function refusing on its own account, not a path the UI is expected to
   * reach.
   *
   * Both rows are read by id when the click lands, not taken as given: the
   * listener holds the row objects captured when the lazy menu rendered,
   * while the wizard replaces a row under the same id whenever a re-check
   * reconciles its verdict. Under zone.js the tick after that reconcile
   * refreshes the open menu's contexts before a click can dispatch;
   * resolving by id makes the click independent of whether such a refresh
   * ran in between at all (none does after a harness assignment, and a
   * zoneless scheduler may order it differently). Filtered by identity, a
   * stale source would vanish and the target stay as it was. A row gone
   * from the batch by then is the stale-commit no-op commitSplit models
   * with its indexOf guard.
   *
   * The survivor's category is held to the side the net lands on, as a flip
   * holds it (`categoryOnSide`), whichever side that is. A net that points
   * the other way puts the survivor there; a survivor still holding the
   * other side's category is re-filed on the side it stays on. The
   * target's category is what mergeImportRows hands over, having no
   * catalogue to judge it by, and a category that fits is left as it was.
   * The catalogue's arrival already holds every row to its side
   * (`holdRowsToTheirSides`), so after it this re-file is the guard for a
   * catalogue that changes once loaded, a category edited in another tab.
   * A move is announced, as a flip's is, because the chip it changed sits
   * on the survivor while the menu was opened from the row that left.
   *
   * row's own trigger leaves with it, so focus has nowhere on row to return
   * to; it goes to the survivor instead — its own merge trigger when a third
   * row still shares its currency, its description trigger when this merge
   * just took the last one. Material's own focus restore targets the
   * trigger this click removed, and afterNextRender runs after the change
   * detection that removes it, so this call is what actually wins.
   */
  mergeInto(row: CategorizedImportTransaction, target: CategorizedImportTransaction): void {
    const source = this.transactions.find(t => t.id === row.id);
    const dest = this.transactions.find(t => t.id === target.id);
    if (!source || !dest || source === dest) return;
    const folded = mergeImportRows(dest, source);
    if (!folded) return;
    const filed = this.categoryOnSide(folded, folded.type);
    // mergedReceiptIds records a merge only between two receipts' rows; the
    // mark records every one. The survivor is not the row that was refused,
    // so it keeps neither the reason nor the count of failed attempts —
    // carried, the count would set it aside on its own first failure.
    const merged: CategorizedImportTransaction = { ...folded, ...filed, ...EDITED_ON_CARD, importAttempts: undefined };
    this.forgetRow(source.id);
    this.transactions = this.transactions.filter(t => t !== source).map(t => t === dest ? merged : t);
    this.emitChanges();
    this.cdr.markForCheck();
    if (filed.suggestedCategoryId !== folded.suggestedCategoryId) {
      this.announceCategoryRefiled(merged, filed.suggestedCategoryId);
    }
    focusWhenRendered(this.focus, [this.inRow(merged, '.merge-trigger'), this.inRow(merged, '.description-section .inline-edit')]);
  }

  /**
   * The trigger's own name. A blank description falls back to the button's
   * own visible text, splitLabel's reason: import.removeRowLabel would name
   * a value the row does not have, on a control offered even before
   * anything has been written into it.
   */
  removeLabel(row: CategorizedImportTransaction): string {
    return descriptionIsUnfilled(row)
      ? this.translationService.t('common.remove')
      : this.translationService.t('import.removeRowLabel', { description: row.description });
  }

  /**
   * The row checkbox's name. The box shows no text and every row has one, so
   * its name says which row it chooses. A blank row takes the stand-in the
   * card's sentences use ("Select an untitled row"), not removeLabel's
   * fallback to its button's own visible text: the box has none to fall
   * back on.
   */
  selectLabel(row: CategorizedImportTransaction): string {
    return this.translationService.t('import.selectRowLabel', { description: this.announceDescription(row) });
  }

  /**
   * Remove asks first only when the row carries the reviewer's own work
   * (`rowCarriesReviewerWork`): an edit, a split or a merge is not something
   * a rescan gives back. A bare scanned row still leaves in one press — ADR
   * 0108's rule, with Deselect the reversible answer.
   *
   * The answer is applied to the row as the batch holds it when the answer
   * lands, found by id: while the question is open the wizard can hand back
   * a new object under the same id (a re-check reconciling its verdict), and
   * the object this press captured would no longer be found. A row gone by
   * then is the stale-commit no-op mergeInto models.
   */
  removeRow(row: CategorizedImportTransaction): void {
    if (!rowCarriesReviewerWork(row)) {
      this.takeRowOff(row);
      return;
    }
    const data: ConfirmDialogData = {
      title: this.translationService.t('import.removeRowTitle'),
      message: this.translationService.t('import.removeRowConfirm', { description: this.announceDescription(row) }),
      confirmLabel: this.translationService.t('common.remove'),
      cancelLabel: this.translationService.t('common.cancel'),
      confirmColor: 'warn',
      icon: 'delete',
    };
    this.dialog.open(ConfirmDialogComponent, { width: '400px', data }).afterClosed().subscribe(confirmed => {
      const current = confirmed ? this.transactions.find(t => t.id === row.id) : undefined;
      if (current) this.takeRowOff(current);
    });
  }

  /**
   * The row's own trigger leaves with it, so focus goes where a keyboard
   * reviewer clearing a batch would want it — the same control on the next
   * row, the previous row's when this was the last, and the list's own
   * control when the list is empty. The wizard prunes `receiptRowIds` along
   * with everything else it keeps for the id on its own (0106's mechanics,
   * `onTransactionsUpdated`). After a confirmed answer the dialog has already
   * handed focus back to the pressed trigger, and this, landing on the next
   * render, is what moves it on.
   */
  private takeRowOff(row: CategorizedImportTransaction): void {
    const index = this.transactions.indexOf(row);
    if (index === -1) return;
    const neighbour = this.transactions[index + 1] ?? this.transactions[index - 1];
    this.forgetRow(row.id);
    this.transactions = this.transactions.filter(t => t !== row);
    this.emitChanges();
    this.cdr.markForCheck();
    this.announcer.announce(
      this.translationService.t('import.announceRowRemoved', { description: this.announceDescription(row) })
    );
    focusWhenRendered(this.focus, [
      ...(neighbour ? [this.inRow(neighbour, '.remove-trigger')] : []),
      '.add-row'
    ]);
  }

  /**
   * Drop every per-id container's entry for a row that just left the card.
   * `editing`, `amountRejected`, `draftNotes` and `fellBackEligible` are all
   * keyed by row id and outlive `replaceRow`'s swap on purpose — until
   * mergeInto and removeRow, a row's id never stopped appearing in
   * `transactions` at all, so nothing else has ever needed to prune them.
   */
  private forgetRow(id: string): void {
    this.editing.delete(id);
    this.amountRejected.delete(id);
    this.draftNotes.delete(id);
    this.fellBackEligible.delete(id);
  }

  /**
   * The gate's own readings of the two fields it holds an import for, bound
   * as fields because the template cannot reach an imported function. The
   * placeholder, the trigger's name and the wizard's count must all come
   * from here: a truthiness test beside a trimmed gate leaves a row of
   * spaces counted as unfilled and shown as filled, on a trigger with no
   * width to press on.
   */
  readonly amountIsUnfilled = amountIsUnfilled;
  readonly descriptionIsUnfilled = descriptionIsUnfilled;

  /**
   * The triggers' names have to carry their values, which their own content
   * states without saying what it is — and a field nothing has been written
   * into has no value to carry, so the name says what the placeholder in it
   * says rather than naming an empty string or a formatted zero.
   */
  editDescriptionLabel(row: CategorizedImportTransaction): string {
    return descriptionIsUnfilled(row)
      ? this.translationService.t('import.addDescription')
      : this.translationService.t('import.editDescription', { description: row.description });
  }

  editAmountLabel(row: CategorizedImportTransaction): string {
    return amountIsUnfilled(row)
      ? this.translationService.t('import.addAmount')
      : this.translationService.t('import.editAmount', { amount: this.signedAmount(row) });
  }

  /**
   * What has been typed into a row's notes editor so far, by row id — not on
   * the row itself, because the row is the parent's object: the old textarea
   * wrote straight onto it, so a note typed during an in-flight import could
   * change what was written for a row not yet processed. Whether the editor
   * is open needs no container of its own: a row edits one field at a time,
   * notes included, so `editing` already carries that, and a filed note's
   * box is on the card by `row.notes`, not by `editing`. A draft here can
   * outlive its box, but only on a path no pointer or keyboard reaches — a
   * same-row `startEdit` to another field with no blur in between; every
   * reachable path blurs the textarea first, and `commitNotes` is what
   * drains this map there.
   */
  private draftNotes = new Map<string, string>();

  /** Plain methods, for the reason selectedCount gives. */
  showsNotes(row: CategorizedImportTransaction): boolean {
    return !!row.notes || this.isEditing(row, 'notes');
  }

  /** What the editor shows: the draft while one is being typed, else the row's own note. */
  notesText(row: CategorizedImportTransaction): string {
    return this.draftNotes.get(row.id) ?? row.notes ?? '';
  }

  updateNotesDraft(row: CategorizedImportTransaction, text: string): void {
    this.draftNotes.set(row.id, text);
  }

  /**
   * File the note when the editor is left. An emptied note is absent rather
   * than '': the mapper writes `note` on truthiness, and '' would be a key
   * holding nothing. Nothing typed, or the note the row already had, is not
   * a change and replaces nothing.
   *
   * An editor left with nothing in it also closes — closeEdit's doing now:
   * opening one is a single tap on a crowded card, and without it that tap
   * could not be taken back. A filed note needs no such push; its box stays
   * up on `row.notes` alone, whatever the shared slot just cleared to.
   */
  commitNotes(row: CategorizedImportTransaction): void {
    const draft = this.draftNotes.get(row.id);
    this.draftNotes.delete(row.id);
    if (this.isEditing(row, 'notes')) this.closeEdit(row, false);
    const notes = draft?.trim() || undefined;
    if (draft === undefined || notes === row.notes) return;
    this.replaceRow(row, { notes, ...EDITED_ON_CARD });
  }

  /**
   * Abandon the draft, the way Escape abandons the description and the
   * amount — but not through cancelEdit: a filed note's box is on the card
   * whatever `editing` holds, so a row that came with a note has no slot of
   * its own to close, and if this row's slot holds some other field, that
   * editor is open on purpose and is not what Escape here means. Only when
   * the slot is notes does closing it apply.
   */
  cancelNotes(row: CategorizedImportTransaction): void {
    this.draftNotes.delete(row.id);
    if (this.isEditing(row, 'notes')) this.closeEdit(row, true);
    else this.cdr.markForCheck();
  }

  /** One row per line of what is shown, so the box grows as the reviewer types. */
  getRowCount(row: CategorizedImportTransaction): number {
    const notes = this.notesText(row);
    if (!notes) return 1;
    const lineCount = notes.split('\n').length;
    return Math.min(Math.max(lineCount, 1), 20);
  }

  /**
   * A blank row at the end of the list, for what the reader never reached.
   *
   * The notice above the list tells the reviewer to add whatever the answer
   * was cut short of; this is the control that lets them, and it belongs to
   * the list rather than to any row — appended at the end, never spliced in
   * after the row it took its day and currency from, because the list is in
   * the order the source gave it and a row nobody read has no place in that
   * order.
   *
   * The editor is seeded before the row is emitted, because the emission is
   * what the parent renders the row from: the state that decides whether it
   * comes up as an input rather than an empty trigger has to be in place by
   * then. `focusWhenRendered` waits for whichever pass renders it, so the
   * tap that added the row is the tap that starts typing.
   *
   * The row goes onto the card's own list as well, the way every edit here
   * does — the parent owns the array, but the card must not be rendering a
   * list the reviewer has already added to.
   */
  addRow(): void {
    const row = blankImportRow(
      nextImportRowId('manual'),
      this.transactions.at(-1),
      // The picker's first code covers a card given no base currency at all,
      // which is a test's shape rather than the wizard's.
      this.defaultCurrency || this.currencies[0]?.code || 'USD'
    );
    this.editing.set(row.id, 'description');
    this.transactions = [...this.transactions, row];
    this.emitChanges();
    this.cdr.markForCheck();
    focusWhenRendered(this.focus, this.inRow(row, EDITORS.description.input));
  }

  private emitChanges(): void {
    this.transactionsUpdated.emit([...this.transactions]);
    const selectedIds = new Set(
      this.transactions.filter(t => t.selected).map(t => t.id)
    );
    this.selectionChanged.emit(selectedIds);
  }
}
