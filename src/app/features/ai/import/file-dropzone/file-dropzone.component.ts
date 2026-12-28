import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  OnDestroy,
  Output,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import {
  IMPORT_FILE_MAX_BYTES,
  RefusedShare,
  ShareRefusalReason,
} from '../../../../core/services/share-intake.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import { looksLikeImageFile } from '../../../../core/utils/file.utils';
import { joinSentences } from '../../../../core/utils/import-review.utils';
import { FocusContext, dropRepeatsOfHeldKey, focusWhenRendered } from '../../../../shared/utils/focus-when-rendered';

/**
 * A file the zone, or a gate upstream, refused: its name as the disk spells
 * it and why. The banner keeps these rather than its sentences, and never the
 * File, which for a refused share is a blob nothing else holds.
 */
interface Refusal {
  readonly name: string;
  readonly reason: ShareRefusalReason;
}

/** Two lists are one banner when they name the same files for the same reasons, in order. */
function sameRefusals(a: readonly Refusal[], b: readonly Refusal[]): boolean {
  return a.length === b.length && a.every((r, i) => r.name === b[i].name && r.reason === b[i].reason);
}

/** One hint id per zone, so Browse's description never resolves to another zone's hint. */
let hintSeq = 0;

@Component({
  selector: 'app-file-dropzone',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    DragDropModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-dropzone.component.html',
  styleUrl: './file-dropzone.component.scss',
  host: {
    '(click)': 'onZoneClick($event)',
  },
})
export class FileDropzoneComponent implements OnDestroy {
  private translationService = inject(TranslationService);
  private localeFormat = inject(LocaleFormatService);
  private announcer = inject(AnnouncerService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);
  private readonly focus: FocusContext = {
    host: this.host.nativeElement,
    injector: this.injector,
    destroyRef: this.destroyRef,
  };

  @Input() acceptedTypes = '.csv,.pdf,.png,.jpg,.jpeg,.webp,.json';
  @Input() maxFileSize = IMPORT_FILE_MAX_BYTES;
  @Input() multiple = true;
  @Output() filesSelected = new EventEmitter<File[]>();

  isDragOver = signal(false);
  selectedFiles = signal<File[]>([]);
  /**
   * What the banner refuses, not its words: the sentences are written as it
   * renders, in the language the page is in then, so a reader who switches
   * language with a refusal standing reads it in the new one. Writing a list
   * equal to the standing one is no change and brings nothing into view; a
   * fresh pick empties it first, so its refusals always do.
   */
  private readonly refusals = signal<readonly Refusal[]>([], { equal: sameRefusals });
  readonly hasError = computed(() => this.refusals().length > 0);
  /**
   * One sentence a file, joined by the reader's own stop through
   * joinSentences, the import area's one way to join two sentences: a Latin
   * one and a space in en, 。 alone in ja and tc. None of the four sentences
   * ends in a stop of its own in any catalog, so none is given up.
   */
  readonly errorMessage = computed(() =>
    this.refusals()
      .map(r => this.refusal(r.name, r.reason))
      .reduce((lead, next) => joinSentences((k, p) => this.translationService.t(k, p), lead, next), '')
  );

  /**
   * Keyed by the File itself: two files can share a name (two iOS captures
   * are both image.jpg), and each row shows its own photo.
   */
  private filePreviews = new Map<File, string>();

  constructor() {
    effect(() => {
      if (this.refusals().length === 0) return;
      untracked(() => afterNextRender(
        () => this.host.nativeElement.querySelector('.error-banner')?.scrollIntoView({ block: 'nearest' }),
        { injector: this.injector },
      ));
    });
  }

  /**
   * Each listed file's number among its own kind, counted from 1 in list
   * order: a photo's among the photos, which is the number its badge shows
   * and its place in the order the photos are sent in, and any other file's
   * among the other files. Keyed by the File, as the previews are: two
   * captures are both image.jpg.
   */
  readonly places = computed(() => {
    const photos = new Map<File, number>();
    const others = new Map<File, number>();
    for (const file of this.selectedFiles()) {
      if (this.isImageFile(file)) photos.set(file, photos.size + 1);
      else others.set(file, others.size + 1);
    }
    return { photos, others };
  });

  /** A photo's number among the photos, its badge's; 0 for any other file. */
  photoNumber(file: File): number {
    return this.places().photos.get(file) ?? 0;
  }

  /** A file's number among the files that are not photos; 0 for a photo. */
  otherNumber(file: File): number {
    return this.places().others.get(file) ?? 0;
  }

  /** How many photos are listed. */
  photoCount(): number {
    return this.places().photos.size;
  }

  /** The badges, the rows' move menus and the drag handles stand once two photos are listed. */
  readonly hasMultipleImages = computed(() => this.photoCount() > 1);

  /**
   * What Browse's aria-describedby names, the hint under the zone's title,
   * and Add more's once files are listed: the same sentence, kept for a
   * screen reader alone where the list stands in the hint's place.
   */
  readonly hintId = `dropzone-hint-${++hintSeq}`;

  /** The hidden input whose own click opens the picker. */
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');

  /**
   * A pointer click anywhere on the empty zone opens the picker, as a click
   * on Browse does; the keyboard and a screen reader reach it through Browse
   * alone. Once files are picked the list of rows must not re-open it on
   * every stray click: adding more is Add more's.
   *
   * Only a click inside the zone counts, so the refusal banner beside it,
   * which is read rather than pressed, opens nothing. A click from inside a
   * control of the zone's is that control's own: Browse has opened the
   * picker already, and the input's own click, which is the picker, bubbles
   * out through the zone to here and would ask again. A control the zone
   * sits inside, a link of the page's own, is none of the zone's.
   */
  onZoneClick(event: Event): void {
    if (this.selectedFiles().length > 0) return;
    const target = event.target instanceof Element ? event.target : null;
    const zone = this.host.nativeElement.querySelector('.dropzone');
    if (!target || !zone?.contains(target)) return;
    const control = target.closest('button, a, input');
    if (control && zone.contains(control)) return;
    this.fileInput().nativeElement.click();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
  }

  /**
   * Takes the dropped files as a pick takes its own, but hands no focus on:
   * a drop that takes a focused Browse away with the empty zone leaves focus
   * on the page, where a pick through Browse goes on to Add more. That loss
   * is known, not intended.
   */
  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);

    const files = event.dataTransfer?.files;
    if (files) {
      this.processFiles(Array.from(files));
    }
  }

  /**
   * A pick through Browse takes Browse away: the list stands in the empty
   * zone's place, and a focused button taken out of the page drops focus to
   * the page itself. So when focus was inside the zone as the pick landed,
   * which is Browse or Add more, both buttons, and the pick listed a file,
   * focus goes on to Add more, the list's own way to pick again, as a remove
   * hands it on. Whether it was is read before the files are taken. A pointer
   * click on the zone and a tap on WebKit, which focuses no button, leave
   * focus on the page, and a pick that finds it outside the zone leaves it
   * there; a drop never comes here. Focus the host has moved by the render
   * stays where the host put it.
   */
  onFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    const held = this.host.nativeElement.contains(document.activeElement);
    if (input.files) {
      const taken = this.processFiles(Array.from(input.files));
      if (held && taken.length > 0) focusWhenRendered(this.focus, ['.add-more-btn'], { onlyIfDropped: true });
    }
    input.value = '';
  }

  /** Takes a pick or a drop, emits the list when it took a file, and returns what it took. */
  private processFiles(files: File[]): File[] {
    const taken = this.take(files);
    if (taken.length > 0) this.filesSelected.emit(this.selectedFiles());
    return taken;
  }

  /**
   * Checks each file, writes what the banner refuses, mints the previews of
   * what passed and lists it, then returns what it took. The banner starts
   * empty, unless `keepStanding` asks to keep the refusals it already shows:
   * the new ones, `upstream` first, are then added after those. Starting
   * empty is a change of its own, so a file refused again, whose list equals
   * the standing one, still brings the banner into view again.
   *
   * Lists what it takes with the photos above every other file: a new photo
   * goes in before the first file that is no photo, and each kind keeps the
   * order it came in. CDK slides the photos a drag passes by the dragged
   * row's height and its gap to the next photo, which is exact only while
   * the photos stand together; a CSV between two photos widened that gap by
   * its own row, so a passed photo, or the slot, was drawn over it. The
   * wizard reads the photos and the other files apart, each in list order,
   * so what it processes is the same.
   */
  private take(files: readonly File[], upstream: readonly Refusal[] = [], keepStanding = false): File[] {
    if (!keepStanding) this.refusals.set([]);
    const refused: Refusal[] = [...this.refusals(), ...upstream];

    const validFiles: File[] = [];

    for (const file of files) {
      if (file.size > this.maxFileSize) {
        refused.push({ name: file.name, reason: 'tooLarge' });
        continue;
      }

      if (!this.isValidFileType(file)) {
        refused.push({ name: file.name, reason: 'type' });
        continue;
      }

      validFiles.push(file);
    }

    this.refusals.set(refused);

    if (validFiles.length === 0) return [];
    this.listFiles(validFiles);
    this.announcer.announce(this.translationService.t('import.filesListed', { count: this.selectedFiles().length }), 'polite', 'replace');
    return this.multiple ? validFiles : this.selectedFiles();
  }

  /**
   * Puts what `take` passed on the list. The list is a `role="list"` of
   * items, and a pick or a drop that listed a file is followed by one polite
   * sentence saying how many files are listed now: the rows arrive in place
   * of the empty zone, or under rows already there, and nothing else tells a
   * screen reader that the pick took. The count is the list's state, so it
   * replaces a count still waiting to be said. A remove says nothing, since its
   * landing reads the row that took the removed one's place.
   */
  private listFiles(validFiles: File[]): void {
    if (this.multiple) {
      this.mintPreviews(validFiles);
      this.selectedFiles.update(current => {
        const photo = (f: File) => this.isImageFile(f);
        const other = (f: File) => !this.isImageFile(f);
        return [
          ...current.filter(photo),
          ...validFiles.filter(photo),
          ...current.filter(other),
          ...validFiles.filter(other),
        ];
      });
      return;
    }
    const kept = validFiles.slice(0, 1);
    this.selectedFiles().forEach(f => {
      if (!kept.includes(f)) this.revokePreview(f);
    });
    this.mintPreviews(kept);
    this.selectedFiles.set(kept);
  }

  /**
   * Generates the previews of the images take() lists, and of no other: a
   * blob for a file left off the list would live until the zone goes. The
   * same File taken again would otherwise overwrite its entry and leave the
   * old blob alive with nothing pointing at it.
   */
  private mintPreviews(files: readonly File[]): void {
    for (const file of files) {
      if (this.isImageFile(file)) {
        this.revokePreview(file);
        this.filePreviews.set(file, URL.createObjectURL(file));
      }
    }
  }

  /**
   * One sentence per reason, each under a literal key: the catalog check
   * reads only literal `t(` arguments. The zone's own two refusals come
   * through here too, so a file refused upstream reads as one refused here.
   */
  private refusal(name: string, reason: ShareRefusalReason): string {
    switch (reason) {
      case 'tooLarge':
        return this.translationService.t('import.fileTooLarge', {
          name,
          limit: this.formatFileSize(this.maxFileSize),
        });
      case 'backup':
        return this.translationService.t('import.shareBackup', { name });
      case 'type':
        return this.translationService.t('import.fileTypeUnsupported', { name });
      case 'empty':
        return this.translationService.t('import.fileEmpty', { name });
    }
  }

  private isValidFileType(file: File): boolean {
    const extension = '.' + file.name.split('.').pop()?.toLowerCase();
    const acceptedExtensions = this.acceptedTypes.split(',').map(t => t.trim().toLowerCase());

    if (acceptedExtensions.includes(extension)) {
      return true;
    }

    const mimeTypeMap: Record<string, string[]> = {
      '.csv': ['text/csv', 'application/vnd.ms-excel'],
      '.pdf': ['application/pdf'],
      '.png': ['image/png'],
      '.jpg': ['image/jpeg'],
      '.jpeg': ['image/jpeg'],
      '.webp': ['image/webp'],
      '.json': ['application/json']
    };

    for (const [ext, mimeTypes] of Object.entries(mimeTypeMap)) {
      if (acceptedExtensions.includes(ext) && mimeTypes.includes(file.type)) {
        return true;
      }
    }

    return false;
  }

  /**
   * The component holds blob URLs, so it has to release them when it goes:
   * the wizard renders one of these, so a session without this leaked two
   * sets of previews per image, not one.
   */
  ngOnDestroy(): void {
    this.filePreviews.forEach(url => URL.revokeObjectURL(url));
    this.filePreviews.clear();
  }

  private revokePreview(file: File): void {
    const preview = this.filePreviews.get(file);
    if (preview) {
      URL.revokeObjectURL(preview);
      this.filePreviews.delete(file);
    }
  }

  /**
   * For a host that has already let these files go from its own selection:
   * every change here emits the whole list, so a file this list still held
   * would walk back into the host's with the next add, remove or reorder.
   * It emits nothing: the host is the one asking, its selection is written
   * already, and an emit would run its handler over that selection again.
   */
  forget(files: readonly File[]): void {
    const gone = this.selectedFiles().filter(f => files.includes(f));
    const kept = this.selectedFiles().filter(f => !gone.includes(f));
    gone.forEach(f => this.revokePreview(f));
    this.selectedFiles.set(kept);
  }

  /**
   * For a host that received files elsewhere (a share reaches the wizard,
   * not this zone): they join this list as a pick's would, so the next add,
   * remove or reorder emits them with the rest, and the files a gate
   * upstream refused are named in this banner, after any refusal it still
   * shows. A file already listed, or repeated in the batch, is taken once.
   * It emits nothing: the host is the one asking, its selection is written
   * from this list once the call returns, and an emit would run its handler
   * over that selection twice. The host asks after an await, so the zone
   * can be gone by then, and a preview minted once it is has no destroy
   * left to release it: it takes nothing.
   */
  adopt(files: readonly File[], refused: readonly RefusedShare[] = []): File[] {
    if (this.destroyRef.destroyed) return [];
    const listed = this.selectedFiles();
    const fresh = files.filter((f, i) => !listed.includes(f) && files.indexOf(f) === i);
    return this.take(fresh, refused.map(r => ({ name: r.file.name, reason: r.reason })), true);
  }

  /**
   * Takes the file off the list and emits the rest. The remove pressed goes
   * with its row, and a focused button taken out of the page drops focus to
   * the page itself; the last file's remove takes the whole list with it. So
   * when focus was inside the zone as the remove was pressed, which a key
   * press or a click in Chrome leaves on the remove itself, focus goes on to
   * the remove of the row that takes this one's place, else of the row
   * before it, and to Browse, back with the empty zone, once nothing is
   * left: the places the review card hands a removed row's focus to.
   * Whether it was is read before the list changes, as a pick reads it, and
   * the landing is made, as a pick's is, only when the render finds focus
   * dropped to the page: focus on a control the zone still shows, such as
   * another row's menu button, was not dropped and stays there. A tap on WebKit,
   * or a click in Safari, presses the remove without focusing it, so
   * nothing was dropped and nothing moves: a landing there drew the focus
   * indicator on the next remove, and its row as focused, after a tap that
   * asked for neither.
   * Nothing is announced: the remove that takes focus reads the file now in
   * that place. The neighbour is found while it is still beside the file,
   * and its row by its new place.
   */
  removeFile(file: File, event: Event): void {
    event.stopPropagation();

    const held = this.host.nativeElement.contains(document.activeElement);
    const listed = this.selectedFiles();
    const at = listed.indexOf(file);
    const neighbour = at < 0 ? undefined : (listed[at + 1] ?? listed[at - 1]);

    this.revokePreview(file);

    this.selectedFiles.update(files => files.filter(f => f !== file));
    this.filesSelected.emit(this.selectedFiles());

    if (!held) return;
    focusWhenRendered(this.focus, [
      ...(neighbour ? [`[data-row="${this.selectedFiles().indexOf(neighbour)}"] .remove-btn`] : []),
      '.browse-btn',
    ], { onlyIfDropped: true });
  }

  /** Move up, in the menu a photo's row opens: one place towards the first photo. */
  moveFileUp(file: File): void {
    this.swapWithPhoto(file, -1);
  }

  /** Move down, in the menu a photo's row opens: one place towards the last photo. */
  moveFileDown(file: File): void {
    this.swapWithPhoto(file, 1);
  }

  /**
   * A row's menu moves its photo among the photos: it swaps rows with the
   * photo before or after it, which stands beside it, since the photos are
   * listed together above every other file. At either end of the photos,
   * where the menu's item is disabled, nothing moves, and the file after the
   * last photo is never one it swaps with. The photos are sent in list
   * order, so the badges stay the order they are read in.
   *
   * The menu takes focus while it is open and returns it to the button it
   * was opened from as it closes, whatever opened it, and that button moves
   * with its row. So the hand-off here acts only when the render that moves
   * the row drops that focus to the page, and then puts it back on the moved
   * row's menu button; focus the menu's return has kept is left alone.
   *
   * That return is why the repeats of a held key are dropped here and not
   * left to the hand-off, which stands its guard only when it moves focus:
   * an Enter held down on an item would go on to press the button the menu
   * returned focus to, open the menu again and move the photo again.
   */
  private swapWithPhoto(file: File, step: -1 | 1): void {
    const files = this.selectedFiles();
    const from = files.indexOf(file);
    if (from < 0 || !this.isImageFile(file)) return;
    const to = from + step;
    if (to < 0 || to >= files.length || !this.isImageFile(files[to])) return;

    const moved = [...files];
    [moved[from], moved[to]] = [moved[to], moved[from]];
    this.selectedFiles.set(moved);
    this.filesSelected.emit(moved);

    dropRepeatsOfHeldKey(this.focus);
    focusWhenRendered(this.focus, `[data-row="${to}"] .move-menu-btn`, { onlyIfDropped: true });
  }

  /**
   * Only a photo's row is a drag item, so the indices a drop reports count
   * the photos alone: where the dragged photo started among them and where
   * it landed. CDK slides every item a drag passes, a disabled one too, and
   * no sort predicate holds an item in place, so a row that is no photo is no
   * item at all: it never moves under a drag. The photos are listed first, so
   * a photo's place among them is its row in the list: the move is made on a
   * copy of the list, the signal's own array left as it was for whoever
   * holds it, and every other file keeps its row below the photos.
   */
  onFileDrop(event: CdkDragDrop<File[]>): void {
    const placed = [...this.selectedFiles()];
    moveItemInArray(placed, event.previousIndex, event.currentIndex);
    this.selectedFiles.set(placed);
    this.filesSelected.emit(placed);
  }

  isImageFile(file: File): boolean {
    return looksLikeImageFile(file);
  }

  getFilePreview(file: File): string {
    return this.filePreviews.get(file) || '';
  }

  getFileIcon(file: File): string {
    const extension = file.name.split('.').pop()?.toLowerCase();

    switch (extension) {
      case 'csv':
        return 'table_chart';
      case 'pdf':
        return 'picture_as_pdf';
      case 'png':
      case 'jpg':
      case 'jpeg':
      case 'webp':
        return 'image';
      case 'json':
        return 'backup';
      default:
        return 'insert_drive_file';
    }
  }

  getFileTypeClass(file: File): string {
    const extension = file.name.split('.').pop()?.toLowerCase();

    switch (extension) {
      case 'csv':
        return 'csv';
      case 'pdf':
        return 'pdf';
      case 'png':
      case 'jpg':
      case 'jpeg':
      case 'webp':
        return 'image';
      default:
        return '';
    }
  }

  getFileTypeLabel(file: File): string {
    const extension = file.name.split('.').pop()?.toUpperCase();
    return extension || 'FILE';
  }

  /**
   * A file's size, and the limit a refusal names, in the reader's language,
   * through the app's one locale formatter.
   */
  formatFileSize(bytes: number): string {
    return this.localeFormat.formatFileSize(bytes);
  }
}
