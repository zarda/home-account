import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, NO_ERRORS_SCHEMA } from '@angular/core';
import { By } from '@angular/platform-browser';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';

import { FileDropzoneComponent } from './file-dropzone.component';
import { IMPORT_FILE_MAX_BYTES, RefusedShare } from '../../../../core/services/share-intake.service';
import { TranslationService } from '../../../../core/services/translation.service';
import {
  accessibleDescription,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  channels,
  createTranslationStub,
  dragByHandle,
  dragByTouch,
  expectOneRule,
  expectPainted,
  fileRowOf,
  hoverValue,
  inPalette,
  keepThePageWhereFound,
  mouse,
  paintedBackground,
  paintedColor,
  PALETTES,
  pressKey,
  provideNoMotion,
  ratio,
  selectorsOf,
  settleAnimations,
  styleRules,
  textLines,
  tokenValue,
  type TranslationStub,
  withTheme,
} from '../../../../core/services/testing';
import en from '../../../../../assets/i18n/en.json';
import ja from '../../../../../assets/i18n/ja.json';
import tc from '../../../../../assets/i18n/tc.json';

describe('FileDropzoneComponent', () => {
  let component: FileDropzoneComponent;
  let fixture: ComponentFixture<FileDropzoneComponent>;

  const image = (name: string) => new File([''], name, { type: 'image/jpeg' });
  const csv = (name: string) => new File([''], name, { type: 'text/csv' });
  const names = (files: readonly File[]) => files.map(f => f.name);

  /** Drives the private processFiles the way the file input does. */
  function select(...files: File[]): void {
    component.onFileSelect({ target: { files, value: 'x' } } as unknown as Event);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FileDropzoneComponent],
      schemas: [NO_ERRORS_SCHEMA],
      // The component itself reads the catalog now — its two file refusals
      // are user-facing sentences — so the stub is needed even with the
      // template blanked.
      providers: [
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion()
      ]
    })
      .overrideComponent(FileDropzoneComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(FileDropzoneComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should not be in drag over state initially', () => {
      expect(component.isDragOver()).toBeFalse();
    });

    it('should have no selected files initially', () => {
      expect(component.selectedFiles().length).toBe(0);
    });

    it('should not have error initially', () => {
      expect(component.hasError()).toBeFalse();
    });

    it('should have default accepted types', () => {
      expect(component.acceptedTypes).toBe('.csv,.pdf,.png,.jpg,.jpeg,.webp,.json');
    });

    it('should default its max file size to the shared intake ceiling', () => {
      expect(component.maxFileSize).toBe(IMPORT_FILE_MAX_BYTES);
    });
  });

  describe('drag events', () => {
    it('should set isDragOver to true on dragover', () => {
      const event = new DragEvent('dragover');
      spyOn(event, 'preventDefault');
      spyOn(event, 'stopPropagation');

      component.onDragOver(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.stopPropagation).toHaveBeenCalled();
      expect(component.isDragOver()).toBeTrue();
    });

    it('should set isDragOver to false on dragleave', () => {
      component.isDragOver.set(true);
      const event = new DragEvent('dragleave');
      spyOn(event, 'preventDefault');
      spyOn(event, 'stopPropagation');

      component.onDragLeave(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.stopPropagation).toHaveBeenCalled();
      expect(component.isDragOver()).toBeFalse();
    });
  });

  describe('image preview lifetime', () => {
    // Two iOS captures are both image.jpg. Each is a row of its own, so each
    // keeps a preview of its own: the second pick takes nothing from the
    // first, and the first's blob is still the one its row shows.
    it('gives each of two same-named photos its own preview, and releases neither', () => {
      const first = image('receipt.jpg');
      const second = image('receipt.jpg');
      select(first);
      const firstPreview = component.getFilePreview(first);
      const revoke = spyOn(URL, 'revokeObjectURL');

      select(second);

      expect(firstPreview).withContext('the first photo\'s preview').toMatch(/^blob:/);
      expect(component.getFilePreview(first)).withContext('the first photo\'s preview, after the second pick').toBe(firstPreview);
      expect(component.getFilePreview(second)).withContext('the second photo\'s preview').toMatch(/^blob:/);
      expect(component.getFilePreview(second)).withContext('the second photo\'s preview').not.toBe(firstPreview);
      expect(revoke).withContext('a blob a row still shows').not.toHaveBeenCalled();
    });

    // PIN: passes before the fix, and has to keep passing after it. Mutation
    // run and seen failing: the single-mode revoke skipped.
    it('releases what it displaces when only one file is allowed', () => {
      component.multiple = false;
      const first = image('first.jpg');
      select(first);
      const firstPreview = component.getFilePreview(first);
      const revoke = spyOn(URL, 'revokeObjectURL');

      select(image('second.jpg'));

      expect(revoke).toHaveBeenCalledOnceWith(firstPreview);
      expect(component.selectedFiles().map(f => f.name)).toEqual(['second.jpg']);
    });

    // Single mode lists one photo of a pick, so it mints one preview: a blob
    // for a photo it leaves off the list would live until the zone goes.
    it('mints a preview only for the photo it keeps when only one file is allowed', () => {
      component.multiple = false;
      const first = image('first.jpg');
      const second = image('second.jpg');
      const mint = spyOn(URL, 'createObjectURL').and.callThrough();

      select(first, second);

      // By identity: two empty Files are equal to toEqual.
      expect(mint.calls.count()).withContext('the previews minted').toBe(1);
      expect(mint.calls.argsFor(0)[0]).withContext('the photo previewed').toBe(first);
      expect(component.getFilePreview(second)).withContext('the photo left off the list').toBe('');
      expect(component.selectedFiles().length).withContext('the list').toBe(1);
      expect(component.selectedFiles()[0]).withContext('the file listed').toBe(first);
    });

    // The same File taken again gets a new preview, and the blob it had is
    // released: nothing points at it once its entry is overwritten.
    // A pin. Mutation: the revokePreview before the preview is set removed.
    it('releases the old preview when the same file is taken again', () => {
      component.multiple = false;
      const photo = image('photo.jpg');
      select(photo);
      const firstPreview = component.getFilePreview(photo);
      const revoke = spyOn(URL, 'revokeObjectURL');

      select(photo);

      expect(firstPreview).withContext('the first preview').toMatch(/^blob:/);
      expect(revoke).withContext('the old blob').toHaveBeenCalledOnceWith(firstPreview);
      expect(component.getFilePreview(photo)).withContext('the new preview').toMatch(/^blob:/);
      expect(component.getFilePreview(photo)).withContext('the new preview').not.toBe(firstPreview);
    });

    // PIN: passes before the fix, and has to keep passing after it. Mutation
    // run and seen failing: the map left uncleared in ngOnDestroy.
    it('releases every preview when the component is destroyed', () => {
      const a = image('a.jpg');
      select(a, image('b.jpg'));
      const urls = component.selectedFiles().map(f => component.getFilePreview(f));
      const revoke = spyOn(URL, 'revokeObjectURL');

      component.ngOnDestroy();

      expect(revoke.calls.allArgs().flat().sort()).toEqual(urls.sort());
      expect(component.getFilePreview(a)).toBe('');
    });
  });

  // The wizard drops photos the offline queue has stored from its own
  // selection, and this list has to drop them too: every change here emits
  // the whole list, so a photo left on it returns with the next one.
  describe('forget', () => {
    it('takes out exactly the named files, releasing their previews, without emitting', () => {
      const first = image('first.jpg');
      const kept = image('kept.jpg');
      const third = image('third.jpg');
      select(first, csv('ledger.csv'), kept, third, csv('last.csv'));
      const released = [first, third].map(f => component.getFilePreview(f));
      const keptPreview = component.getFilePreview(kept);
      const revoke = spyOn(URL, 'revokeObjectURL');
      const emit = spyOn(component.filesSelected, 'emit');

      component.forget([first, third]);

      expect(names(component.selectedFiles())).toEqual(['kept.jpg', 'ledger.csv', 'last.csv']);
      expect(revoke.calls.allArgs().flat().sort()).toEqual(released.sort());
      expect(component.getFilePreview(first)).withContext('a forgotten preview').toBe('');
      expect(component.getFilePreview(kept)).withContext('a kept preview').toBe(keptPreview);
      // The host already holds the list it wants; an emit would run its
      // selection handler again over the one it just wrote.
      expect(emit).not.toHaveBeenCalled();
    });

    it('leaves the forgotten files out of what the next add emits', () => {
      const queued = image('queued.jpg');
      select(queued, csv('ledger.csv'));
      component.forget([queued]);
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));

      select(image('next.jpg'));

      expect(emitted.map(names)).toEqual([['next.jpg', 'ledger.csv']]);
    });

    // Two iOS captures are both image.jpg. Each photo owns its own preview,
    // so the forgotten one's blob is released and the later one keeps its
    // own, whatever their names.
    it('releases the forgotten photo\'s own preview and keeps a later one\'s of the same name', () => {
      const queued = image('image.jpg');
      const later = image('image.jpg');
      select(queued);
      const queuedPreview = component.getFilePreview(queued);
      select(later);
      const laterPreview = component.getFilePreview(later);
      const revoke = spyOn(URL, 'revokeObjectURL');

      component.forget([queued]);

      // By identity: two empty Files of one name are equal to toEqual.
      expect(component.selectedFiles().length).withContext('the list').toBe(1);
      expect(component.selectedFiles()[0]).withContext('the file kept').toBe(later);
      expect(laterPreview).withContext('the later photo\'s preview').toMatch(/^blob:/);
      expect(component.getFilePreview(later)).withContext('the later photo\'s preview').toBe(laterPreview);
      expect(revoke).withContext('the forgotten photo\'s blob').toHaveBeenCalledOnceWith(queuedPreview);
    });
  });

  // A file shared into the app reaches the wizard, not this zone, so the
  // wizard hands it here: it joins the list a pick would have joined, and
  // a file the share gate refused is named in this zone's own banner.
  describe('adopt', () => {
    it('takes files its host received elsewhere onto the list, previews minted, without emitting', () => {
      select(csv('ledger.csv'));
      const emit = spyOn(component.filesSelected, 'emit');
      const shared = image('shared.jpg');

      const taken = component.adopt([shared]);

      expect(taken.length).withContext('the files taken').toBe(1);
      expect(taken[0]).withContext('the file taken').toBe(shared);
      expect(names(component.selectedFiles())).toEqual(['shared.jpg', 'ledger.csv']);
      expect(component.getFilePreview(shared)).toMatch(/^blob:/);
      // The host is the one asking, and writes its selection from this list
      // once the call returns; an emit would run its handler a second time.
      expect(emit).not.toHaveBeenCalled();
    });

    it('hands the next pick the adopted files with it', () => {
      component.adopt([image('shared.jpg')]);
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));

      select(csv('ledger.csv'));

      expect(emitted.map(names)).toEqual([['shared.jpg', 'ledger.csv']]);
    });

    it('names the files a gate upstream refused in its banner, in its own words and ahead of its own refusals', () => {
      const big = new File(['x'], 'big.png', { type: 'image/png' });
      Object.defineProperty(big, 'size', { value: component.maxFileSize + 1 });
      const refused: RefusedShare[] = [
        { file: big, reason: 'tooLarge' },
        { file: new File([], 'empty.pdf', { type: 'application/pdf' }), reason: 'empty' },
        { file: new File(['{}'], 'backup.json', { type: 'application/json' }), reason: 'backup' },
      ];

      const taken = component.adopt([image('ok.jpg'), new File(['x'], 'notes.txt')], refused);

      expect(names(taken)).toEqual(['ok.jpg']);
      expect(component.hasError()).toBeTrue();
      expect(component.errorMessage()).toBe([
        'import.fileTooLarge:{"name":"big.png","limit":"10 MB"}',
        'import.fileEmpty:{"name":"empty.pdf"}',
        'import.shareBackup:{"name":"backup.json"}',
        'import.fileTypeUnsupported:{"name":"notes.txt"}',
      ].join('. '));
    });

    // A share can land while the banner still names a file the user picked:
    // that refusal is still true, so the share's is added to it, not put in
    // its place.
    it('keeps a refusal the user\'s own pick put in the banner, and adds the share\'s after it', () => {
      select(new File(['hi'], 'notes.txt', { type: 'text/plain' }));

      component.adopt([], [{ file: new File([], 'empty.pdf', { type: 'application/pdf' }), reason: 'empty' }]);

      expect(component.hasError()).toBeTrue();
      expect(component.errorMessage()).toBe(
        ['import.fileTypeUnsupported:{"name":"notes.txt"}', 'import.fileEmpty:{"name":"empty.pdf"}']
          .join('. ')
      );
    });

    it('takes the first file only when one is allowed, and releases what it displaces', () => {
      component.multiple = false;
      const first = image('first.jpg');
      select(first);
      const firstPreview = component.getFilePreview(first);
      const revoke = spyOn(URL, 'revokeObjectURL');
      const a = image('a.jpg');
      const b = image('b.jpg');

      const taken = component.adopt([a, b]);

      // By identity: two empty Files are equal to toEqual.
      expect(taken.length).withContext('the files taken').toBe(1);
      expect(taken[0]).withContext('the file taken').toBe(a);
      expect(component.selectedFiles().length).withContext('the list').toBe(1);
      expect(component.selectedFiles()[0]).withContext('the file listed').toBe(a);
      expect(revoke).withContext('the displaced file\'s blob').toHaveBeenCalledOnceWith(firstPreview);
    });

    // The host reaches the zone after an await, so the zone can be gone by
    // the time it is asked; a preview minted then has no destroy left to
    // release it.
    // A pin. Mutation: `if (this.destroyRef.destroyed) return [];` removed from adopt.
    it('takes nothing once it is destroyed, so it mints no preview no destroy is left to release', () => {
      fixture.destroy();
      const mint = spyOn(URL, 'createObjectURL');

      const taken = component.adopt([image('late.jpg')]);

      expect(taken).toEqual([]);
      expect(component.selectedFiles()).toEqual([]);
      expect(mint).not.toHaveBeenCalled();
    });

    it('takes a file it already lists, or one repeated in the batch, once', () => {
      const mint = spyOn(URL, 'createObjectURL').and.callThrough();
      const s = image('s.jpg');
      const t = image('t.jpg');

      component.adopt([s]);
      const again = component.adopt([s]);
      const repeated = component.adopt([t, t]);

      expect(again).withContext('a file already listed').toEqual([]);
      expect(repeated.length).withContext('a file repeated in the batch').toBe(1);
      expect(repeated[0]).withContext('the repeated file').toBe(t);
      expect(component.selectedFiles().length).withContext('the list').toBe(2);
      expect(component.selectedFiles()[0]).withContext('the first file listed').toBe(s);
      expect(component.selectedFiles()[1]).withContext('the second file listed').toBe(t);
      expect(mint.calls.count()).withContext('the previews minted').toBe(2);
      expect(mint.calls.argsFor(0)[0]).withContext('the first preview').toBe(s);
      expect(mint.calls.argsFor(1)[0]).withContext('the second preview').toBe(t);
    });
  });

  describe('file type validation', () => {
    it('should return correct icon for CSV files', () => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      expect(component.getFileIcon(file)).toBe('table_chart');
    });

    it('should return correct icon for PDF files', () => {
      const file = new File([''], 'test.pdf', { type: 'application/pdf' });
      expect(component.getFileIcon(file)).toBe('picture_as_pdf');
    });

    it('should return correct icon for image files', () => {
      const file = new File([''], 'test.png', { type: 'image/png' });
      expect(component.getFileIcon(file)).toBe('image');
    });

    it('should return default icon for unknown files', () => {
      const file = new File([''], 'test.xyz', { type: 'application/octet-stream' });
      expect(component.getFileIcon(file)).toBe('insert_drive_file');
    });

    it('returns the backup icon for a json file', () => {
      const file = new File([''], 'backup.json', { type: 'application/json' });
      expect(component.getFileIcon(file)).toBe('backup');
    });

    it('should identify image files correctly', () => {
      const imageFile = new File([''], 'test.png', { type: 'image/png' });
      const nonImageFile = new File([''], 'test.csv', { type: 'text/csv' });

      expect(component.isImageFile(imageFile)).toBeTrue();
      expect(component.isImageFile(nonImageFile)).toBeFalse();
    });

    it('treats an octet-stream jpg as an image', () => {
      // A photo shared from another iOS app arrives with a generic MIME
      // type; the extension is what says it is an image.
      const shared = new File([''], 'photo.jpg', { type: 'application/octet-stream' });
      expect(component.isImageFile(shared)).toBeTrue();
    });

    it('takes a .json typed application/json', () => {
      spyOn(component.filesSelected, 'emit');
      const file = new File(['{}'], 'backup.json', { type: 'application/json' });

      component.onFileSelect({ target: { files: [file], value: 'x' } } as unknown as Event);

      expect(component.filesSelected.emit).toHaveBeenCalled();
      expect(component.hasError()).toBeFalse();
    });

    it('takes a .json with a blank type on its extension', () => {
      // A backup file dragged from Finder or a Files app share carries no
      // MIME type at all; the extension has to carry the whole decision.
      spyOn(component.filesSelected, 'emit');
      const file = new File(['{}'], 'backup.json', { type: '' });

      component.onFileSelect({ target: { files: [file], value: 'x' } } as unknown as Event);

      expect(component.filesSelected.emit).toHaveBeenCalled();
      expect(component.hasError()).toBeFalse();
    });

    it('still refuses a .txt', () => {
      const file = new File(['hi'], 'notes.txt', { type: 'text/plain' });

      component.onFileSelect({ target: { files: [file], value: 'x' } } as unknown as Event);

      expect(component.hasError()).toBeTrue();
      // The refusal is read from the catalog, keyed and parameterised — the
      // stub echoes key and params, so this is the whole rendered sentence.
      expect(component.errorMessage()).toBe('import.fileTypeUnsupported:{"name":"notes.txt"}');
    });

    // A pick that adds nothing leaves the list as it was, so the host has
    // nothing new to hear.
    // A pin. Mutation: processFiles emitting after take() whatever it took.
    it('emits nothing for a pick it refuses whole', () => {
      const emit = spyOn(component.filesSelected, 'emit');

      select(new File(['hi'], 'notes.txt', { type: 'text/plain' }));

      expect(component.hasError()).toBeTrue();
      expect(emit).not.toHaveBeenCalled();
    });

    it('refuses an oversized file from the catalog too', () => {
      const file = new File(['x'], 'huge.png', { type: 'image/png' });
      Object.defineProperty(file, 'size', { value: component.maxFileSize + 1 });

      component.onFileSelect({ target: { files: [file], value: 'x' } } as unknown as Event);

      expect(component.hasError()).toBeTrue();
      expect(component.errorMessage()).toBe(
        'import.fileTooLarge:{"name":"huge.png","limit":"10 MB"}'
      );
    });
  });

  describe('file size formatting', () => {
    it('should format 0 bytes', () => {
      expect(component.formatFileSize(0)).toBe('common.fileSizeBytes:{"size":"0"}');
    });

    it('should format bytes', () => {
      expect(component.formatFileSize(500)).toBe('common.fileSizeBytes:{"size":"500"}');
    });

    it('should format kilobytes', () => {
      expect(component.formatFileSize(1024)).toBe('1 kB');
      expect(component.formatFileSize(2048)).toBe('2 kB');
    });

    it('should format megabytes', () => {
      expect(component.formatFileSize(1048576)).toBe('1 MB');
      expect(component.formatFileSize(5242880)).toBe('5 MB');
    });
  });

  describe('getFileTypeClass', () => {
    it('should return csv class for CSV files', () => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      expect(component.getFileTypeClass(file)).toBe('csv');
    });

    it('should return pdf class for PDF files', () => {
      const file = new File([''], 'test.pdf', { type: 'application/pdf' });
      expect(component.getFileTypeClass(file)).toBe('pdf');
    });

    it('should return image class for image files', () => {
      const file = new File([''], 'test.jpg', { type: 'image/jpeg' });
      expect(component.getFileTypeClass(file)).toBe('image');
    });
  });

  describe('getFileTypeLabel', () => {
    it('should return uppercase extension', () => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      expect(component.getFileTypeLabel(file)).toBe('CSV');
    });

    it('should return FILE for files without extension', () => {
      const file = new File([''], 'test', { type: 'application/octet-stream' });
      expect(component.getFileTypeLabel(file)).toBe('TEST');
    });
  });
});

/**
 * The alert's sentences as the catalogs write them. The zone joins one
 * sentence a file with the reader's own stop, so the separator is each
 * catalog's, and none of the sentences may bring a stop of its own.
 */
describe('FileDropzoneComponent, the sentences its alert joins', () => {
  const CATALOGS = [['en', en], ['ja', ja], ['tc', tc]] as const;

  it('joins them with a Latin stop and a space in en, and 。 alone in ja and tc', () => {
    expect(CATALOGS.map(([, catalog]) => (catalog.common as Record<string, string>)['sentenceSeparator']))
      .toEqual(['. ', '。', '。']);
  });

  // A sentence ending in its own stop would be read out with two once the
  // separator follows it.
  // A pin. Mutations: 。 added to the end of ja's import.fileEmpty; a key in
  // KEYS renamed to one no catalog holds, which the first expectation names.
  it('ends none of the four sentences with a stop of its own, in any catalog', () => {
    const KEYS = ['fileTooLarge', 'fileTypeUnsupported', 'fileEmpty', 'shareBackup'];
    const sentences = CATALOGS.flatMap(([code, catalog]) =>
      KEYS.map(key => [`${code} import.${key}`, (catalog.import as unknown as Record<string, unknown>)[key]] as const));
    expect(sentences.filter(([, sentence]) => typeof sentence !== 'string').map(([name]) => name))
      .withContext('a sentence the case reads is missing from its catalog')
      .toEqual([]);
    expect(sentences.filter(([, sentence]) => /[.。]\s*$/.test(String(sentence))).map(([name]) => name))
      .toEqual([]);
  });
});

/**
 * Every case above overrides the template to `<div></div>`, so none of them
 * touches the zone a user actually drops on: the empty state's one control
 * and what it is described by, the per-file row, the reorder controls
 * that only exist for a multi-image pick, or the error banner. This is the
 * one place the real template renders and its controls are clicked.
 */
/** The zone inside a link of the page's own, which is no control of the zone's. */
@Component({
  imports: [FileDropzoneComponent],
  template: '<a class="page-link"><app-file-dropzone /></a>',
})
class ZoneInsideALink {}

describe('FileDropzoneComponent, through its own template', () => {
  let fixture: ComponentFixture<FileDropzoneComponent>;
  let component: FileDropzoneComponent;

  keepThePageWhereFound();

  const imageFile = (name: string) => new File(['x'], name, { type: 'image/png' });
  const csvFile = (name = 'rows.csv') => new File(['a,b'], name, { type: 'text/csv' });

  /** A real `drop`, the way the browser delivers one. */
  function dropFiles(files: File[]): void {
    const transfer = new DataTransfer();
    files.forEach(file => transfer.items.add(file));
    const zone = fixture.nativeElement.querySelector('.dropzone') as HTMLElement;
    zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true }));
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const all = (selector: string) => Array.from(el().querySelectorAll(selector)) as HTMLElement[];
  /** The hidden input whose own click is the picker. */
  const fileInput = () => el().querySelector('input[type="file"]') as HTMLInputElement;
  const rowNames = () => all('.file-name').map(n => n.textContent?.trim());
  /** The up and down arrows of the row at `row`, in that order. */
  const arrows = (row: number) =>
    Array.from(all('.file-item')[row]?.querySelectorAll<HTMLButtonElement>('.reorder-btn') ?? []);
  const focusedName = () =>
    document.activeElement instanceof HTMLButtonElement ? accessibleName(document.activeElement) : null;

  /**
   * Enter on a focused button, or with `key` absent a click in Chrome, which
   * focuses a button before it presses too; then the render the press asks
   * for and its render hooks, where a focus request lands. A tap on WebKit,
   * or a click in Safari, presses a button it does not focus.
   */
  function pressFocused(button: HTMLButtonElement | null | undefined, key?: 'Enter'): void {
    expect(button).withContext('the button pressed').toBeTruthy();
    if (!button) return;
    button.focus();
    expect(document.activeElement).withContext('the button, focused before the press').toBe(button);
    if (key) pressKey(button, key);
    else button.click();
    fixture.detectChanges();
    TestBed.tick();
  }

  /** The listed row that shows `name`; never the slot or the preview a drag leaves. */
  const rowOf = (name: string) => fileRowOf(el(), name);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FileDropzoneComponent],
      providers: [
        { provide: TranslationService, useValue: createTranslationStub() },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(FileDropzoneComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    // The component mints blob URLs for image previews and releases them in
    // ngOnDestroy; without the destroy every image case leaks one.
    fixture.destroy();
  });

  // A role="button" zone around Browse made Browse, the hint and the file
  // types a button's presentational children, axe's nested-interactive, and
  // gave the keyboard two stops that did one thing. The zone is a plain frame
  // now, as the transaction row's wrapper is: the host answers a pointer
  // click on it, and Browse is the one control a keyboard or a screen reader
  // meets, with the hint read as its description.
  it('offers Browse as the empty zone\'s one control, described by the hint', () => {
    fixture.detectChanges();

    const zone = fixture.debugElement.query(By.css('.dropzone'));
    const frame = zone.nativeElement as HTMLElement;
    expect(frame.getAttribute('role')).withContext('not a button').toBeNull();
    expect(frame.getAttribute('tabindex')).withContext('not a tab stop').toBeNull();
    expect(frame.getAttribute('aria-label')).withContext('no name of its own').toBeNull();
    expect(zone.listeners.map(listener => listener.name))
      .withContext('the pointer is answered on the host, the keyboard by Browse')
      .toEqual([]);

    const browse = el().querySelector('.browse-btn') as HTMLElement;
    expect(accessibleName(browse)).withContext('Browse, by its own words').toBe('import.browseFiles');
    expect(accessibleDescription(browse)).withContext('Browse, described by the hint').toBe('import.dropzoneHint');
    expect(text('.title')).toBe('import.dropzoneTitle');
    expect(text('.hint')).toBe('import.dropzoneHint');
    expect(all('.file-type').length).toBe(4);
  });

  it('shows the file list in the empty zone\'s place once a file is picked', () => {
    fixture.detectChanges();
    dropFiles([csvFile()]);

    const zone = el().querySelector('.dropzone') as HTMLElement;
    expect(zone.getAttribute('role')).toBeNull();
    expect(zone.getAttribute('tabindex')).toBeNull();
    expect(el().querySelector('.dropzone-content')).toBeNull();
    expect(el().querySelector('.selected-files')).not.toBeNull();
  });

  // Tab met the zone and then Browse, two stops that opened the same picker.
  it('keeps one tab stop on the empty zone, Browse', () => {
    fixture.detectChanges();
    const checker = TestBed.inject(InteractivityChecker);
    const stop = (node: HTMLElement) =>
      node.classList.contains('dropzone') ? 'zone' : node.classList.contains('browse-btn') ? 'browse' : node.outerHTML;

    const stops = Array.from(el().querySelectorAll<HTMLElement>('*'))
      .filter(node => checker.isFocusable(node) && checker.isTabbable(node))
      .map(stop);
    expect(stops).toEqual(['browse']);
  });

  it('leaves the drag handle out of the tab order and each arrow and remove in it', () => {
    fixture.detectChanges();
    dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png'), csvFile()]);
    const checker = TestBed.inject(InteractivityChecker);
    const handles = all('.drag-handle');
    expect(handles.length).withContext('a handle on each photo').toBe(3);

    const stops = all('*')
      .filter(node => checker.isFocusable(node) && checker.isTabbable(node))
      .map(node => (node.classList.contains('drag-handle') ? 'a drag handle' : accessibleName(node)));
    expect(stops)
      .withContext('the handle is pointer-only; the arrows are its keyboard path, the ends disabled')
      .toEqual([
        'import.movePhotoDownLabel:{"position":1,"name":"a.png"}',
        'import.removePhotoLabel:{"position":1,"name":"a.png"}',
        'import.movePhotoUpLabel:{"position":2,"name":"b.png"}',
        'import.movePhotoDownLabel:{"position":2,"name":"b.png"}',
        'import.removePhotoLabel:{"position":2,"name":"b.png"}',
        'import.movePhotoUpLabel:{"position":3,"name":"c.png"}',
        'import.removePhotoLabel:{"position":3,"name":"c.png"}',
        'import.removeFileLabel:{"position":1,"name":"rows.csv"}',
        'import.addMoreFiles',
      ]);
  });

  describe('a key pressed on Browse', () => {
    let browse: HTMLElement;
    let picker: jasmine.Spy;

    beforeEach(() => {
      fixture.detectChanges();
      browse = el().querySelector('.browse-btn') as HTMLElement;
      picker = spyOn(fileInput(), 'click');
    });

    // The zone's own keydown handler opened the picker, and then Browse's
    // press opened it again: one Enter, two requests.
    it('opens the picker once for Enter', () => {
      const keydown = pressKey(browse, 'Enter');
      expect(picker).withContext('picker requests').toHaveBeenCalledTimes(1);
      expect(keydown.defaultPrevented).withContext('the key left to Browse').toBeFalse();
    });

    // The zone cancelled Space on its way out and opened the picker itself,
    // so Browse never pressed: the key was the zone's, not the button's.
    it('opens the picker once for Space, through Browse\'s own press', () => {
      const keydown = pressKey(browse, ' ');
      expect(picker).withContext('picker requests').toHaveBeenCalledTimes(1);
      expect(keydown.defaultPrevented).withContext('the key left to Browse').toBeFalse();
    });
  });

  // A pin. Mutation: onZoneClick's guard against a click from inside a
  // button dropped, so Browse's click reaches the host and asks again.
  it('opens the picker once for a click on Browse', () => {
    fixture.detectChanges();
    const picker = spyOn(fileInput(), 'click');

    for (const selector of ['.browse-btn', '.browse-btn mat-icon']) {
      const before = picker.calls.count();
      (el().querySelector(selector) as HTMLElement).click();
      expect(picker.calls.count() - before).withContext(`picker requests from ${selector}`).toBe(1);
    }
  });

  // The picker is the input's own click, and that click bubbles: out through
  // the zone to the host that asked for it, which would ask again. The spy
  // lets it through here, so the click the input dispatches is real.
  // Mutation: onZoneClick's guard against a click from inside an input
  // dropped.
  it('asks the input once a click, though the input\'s own click bubbles back out through the zone', () => {
    fixture.detectChanges();
    const picker = spyOn(fileInput(), 'click').and.callThrough();

    (el().querySelector('.title') as HTMLElement).click();
    expect(picker).withContext('from the zone').toHaveBeenCalledTimes(1);
    (el().querySelector('.browse-btn') as HTMLElement).click();
    expect(picker).withContext('from the zone, then Browse').toHaveBeenCalledTimes(2);
  });

  // The banner sits beside the zone, inside the frame a file is dropped on:
  // it is read, not pressed. A pin. Mutation: onZoneClick's guard that the
  // click came from inside .dropzone dropped.
  it('opens nothing from the refusal banner', () => {
    fixture.detectChanges();
    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    expect(component.selectedFiles().length).withContext('nothing picked').toBe(0);
    expect(el().querySelector('.error-banner')).withContext('the banner').not.toBeNull();
    const picker = spyOn(fileInput(), 'click');

    for (const selector of ['.error-banner', '.error-message', '.error-banner mat-icon']) {
      (el().querySelector(selector) as HTMLElement).click();
    }
    expect(picker).not.toHaveBeenCalled();
  });

  // A click from inside a control is that control's own, but only a control
  // inside the zone: a zone rendered inside a link of the page's own met
  // that link on every click and opened nothing. Browse still opens it once.
  it('opens the picker from a zone rendered inside a link of the page\'s own', () => {
    const page = TestBed.createComponent(ZoneInsideALink);
    page.detectChanges();
    const root = page.nativeElement as HTMLElement;
    expect(root.querySelector('a.page-link app-file-dropzone .title')).withContext('the zone, inside the link').toBeTruthy();
    const picker = spyOn(root.querySelector('input[type="file"]') as HTMLInputElement, 'click');

    (root.querySelector('.title') as HTMLElement).click();
    expect(picker).withContext('from the zone\'s title').toHaveBeenCalledTimes(1);
    (root.querySelector('.browse-btn') as HTMLElement).click();
    expect(picker).withContext('from the title, then Browse').toHaveBeenCalledTimes(2);
  });

  // The zone is no control, so it is never :focus-visible itself, and the
  // ring styles.scss draws would go round Browse alone. What a keyboard user
  // is choosing is the zone, so the ring goes round it while Browse has
  // keyboard focus, at the 2px outline and 2px offset of every other ring (3px
  // under high contrast, which styles.scss widens by :focus-visible alone):
  // the room the wizard leaves round its step, 5px, is cut to that ring.
  // Browse's own ring is cleared, and so is the focus indicator styles.scss
  // has every Material button draw inside itself, so one ring shows.
  it('rings the zone while Browse has keyboard focus, 3px under high contrast, and clears Browse\'s own', () => {
    fixture.detectChanges();
    const rules = styleRules()
      .filter(({ media }) => media === null)
      .map(({ rule }) => rule);
    // The zone itself, its own attribute and then :has( at once: a ring on
    // anything inside it (.dropzone-content, or a bare :has() nested in
    // .dropzone without &) goes round that instead. Angular scopes nothing
    // inside :has(), so Browse in it carries no attribute.
    const zoneRing = rules.filter(rule =>
      /(?:^|[\s,])\.dropzone\[_ngcontent-[^\]]+\]:has\(\.browse-btn(?:\[_ngcontent-[^\]]+\])?:focus-visible\)/
        .test(rule.selectorText));
    const plain = zoneRing.filter(rule => !rule.selectorText.includes('.high-contrast'));
    const wide = zoneRing.filter(rule => rule.selectorText.includes('.high-contrast'));
    const browseRing = rules.filter(rule => /^\.browse-btn\[_ngcontent-[^\]]+\]:focus-visible$/.test(rule.selectorText));

    expectOneRule(plain);
    // A shorthand holding a var() leaves its longhands unread in the CSSOM,
    // so the ring is read whole.
    expect([plain[0]?.style.outline, plain[0]?.style.outlineOffset])
      .withContext('the zone\'s ring, then its offset')
      .toEqual(['2px solid var(--color-primary)', '2px']);
    expectOneRule(wide);
    expect(wide[0]?.style.outlineWidth).withContext('the zone\'s ring under high contrast').toBe('3px');
    expectOneRule(browseRing);
    expect(browseRing[0]?.style.outlineStyle).withContext('Browse\'s own ring').toBe('none');
    expect(browseRing[0]?.style.getPropertyValue('--mat-focus-indicator-display').trim())
      .withContext('Browse\'s own focus indicator')
      .toBe('none');
  });

  it('renders a dropped file as a row carrying its name, size and type', () => {
    fixture.detectChanges();
    dropFiles([csvFile('statement.csv')]);

    expect(all('.file-item').length).toBe(1);
    expect(text('.file-name')).toBe('statement.csv');
    expect(text('.file-size')).toBe('common.fileSizeBytes:{"size":"3"}');
    expect(text('.file-type-label')).toBe('CSV');
    expect(text('.file-icon-wrapper mat-icon')).toBe('table_chart');
  });

  // A Japanese reader read "281 Bytes" beside each file, the one English
  // word on the row. The byte step is the catalog's, its figure the locale's.
  it('writes a small file\'s size in the reader\'s words', () => {
    const stub = TestBed.inject(TranslationService) as unknown as TranslationStub;
    const echo = stub.t;
    stub.t = (key, params) => (key === 'common.fileSizeBytes' ? `${params?.['size']} バイト` : echo(key, params));
    fixture.detectChanges();

    dropFiles([new File(['x'.repeat(281)], 'receipt.csv', { type: 'text/csv' })]);

    expect(text('.file-size')).toBe('281 バイト');
  });

  it('gives an image a thumbnail rather than an icon', () => {
    fixture.detectChanges();
    dropFiles([imageFile('receipt.png')]);

    const thumb = el().querySelector('.file-thumbnail img') as HTMLImageElement;
    expect(thumb).not.toBeNull();
    expect(thumb.src).toContain('blob:');
    expect(thumb.alt).toBe('receipt.png');
    expect(el().querySelector('.file-icon-wrapper')).toBeNull();
  });

  it('removes a row when its remove button is clicked', () => {
    const emitted: File[][] = [];
    component.filesSelected.subscribe(files => emitted.push(files));
    fixture.detectChanges();
    dropFiles([csvFile('one.csv'), csvFile('two.csv')]);

    (all('.file-item')[0].querySelector('.remove-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(all('.file-name').map(n => n.textContent?.trim())).toEqual(['two.csv']);
    expect(emitted[emitted.length - 1].map(f => f.name)).toEqual(['two.csv']);
  });

  // Two iOS captures are both image.jpg. Each is a row with a thumbnail of
  // its own, and removing one leaves the other's where it was.
  it('gives two photos of one name a row and a thumbnail each, and keeps the first one\'s when the second goes', () => {
    const thumbnails = () => all('.file-thumbnail img').map(img => img.getAttribute('src'));
    fixture.detectChanges();
    dropFiles([imageFile('image.jpg'), imageFile('image.jpg')]);

    const [first, second] = thumbnails();
    expect(all('.file-item').length).withContext('the rows').toBe(2);
    expect(thumbnails().length).withContext('the thumbnails').toBe(2);
    expect(first).withContext('the first thumbnail').toMatch(/^blob:/);
    expect(second).withContext('the second thumbnail').toMatch(/^blob:/);
    expect(second).withContext('the second thumbnail').not.toBe(first);

    const remove = all('.file-item')[1]?.querySelector<HTMLButtonElement>('.remove-btn');
    expect(remove).withContext('the second row\'s remove button').toBeTruthy();
    remove?.click();
    fixture.detectChanges();

    expect(thumbnails()).withContext('the thumbnails left').toEqual([first]);
  });

  it('keeps the reorder controls out of a single-image pick', () => {
    fixture.detectChanges();
    dropFiles([imageFile('only.png')]);

    expect(el().querySelector('.reorder-controls')).toBeNull();
    expect(el().querySelector('.image-number')).toBeNull();
    expect(el().querySelector('.multi-image-hint')).toBeNull();
  });

  it('numbers and reorders a multi-image pick from the template', () => {
    fixture.detectChanges();
    dropFiles([imageFile('first.png'), imageFile('second.png')]);

    expect(text('.multi-image-hint span')).toBe('import.multiImageHint');
    expect(all('.image-number').map(n => n.textContent?.trim())).toEqual(['1', '2']);

    const firstRow = all('.file-item')[0];
    const [up, down] = Array.from(
      firstRow.querySelectorAll('.reorder-btn')
    ) as HTMLButtonElement[];
    expect(up.disabled).toBeTrue();
    expect(down.disabled).toBeFalse();

    down.click();
    fixture.detectChanges();

    expect(all('.file-name').map(n => n.textContent?.trim())).toEqual(['second.png', 'first.png']);
  });

  // Two iOS captures are both image.jpg. Each row's buttons name the file
  // they act on by its place and its name, the way the badge and the
  // thumbnail tell the rows apart by sight: "Remove", "Move up" and "Move
  // down" alone gave every row the same three names. A photo's place is its
  // number among the photos, the badge's; any other file's is its number
  // among the other files, so two CSVs of one name stay apart too.
  it('names each row\'s remove and move buttons by the file\'s place and name', () => {
    fixture.detectChanges();
    dropFiles([imageFile('image.jpg'), imageFile('image.jpg'), csvFile('rows.csv')]);
    const labels = (selector: string) => all(selector).map(b => b.getAttribute('aria-label'));

    expect(labels('.remove-btn')).withContext('the remove buttons').toEqual([
      'import.removePhotoLabel:{"position":1,"name":"image.jpg"}',
      'import.removePhotoLabel:{"position":2,"name":"image.jpg"}',
      'import.removeFileLabel:{"position":1,"name":"rows.csv"}',
    ]);
    expect(labels('.reorder-btn')).withContext('the move buttons').toEqual([
      'import.movePhotoUpLabel:{"position":1,"name":"image.jpg"}',
      'import.movePhotoDownLabel:{"position":1,"name":"image.jpg"}',
      'import.movePhotoUpLabel:{"position":2,"name":"image.jpg"}',
      'import.movePhotoDownLabel:{"position":2,"name":"image.jpg"}',
    ]);
  });

  it('renames a row\'s buttons when its file moves', () => {
    fixture.detectChanges();
    dropFiles([imageFile('first.png'), imageFile('second.png')]);

    (all('.file-item')[0].querySelectorAll('.reorder-btn')[1] as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(all('.remove-btn').map(b => b.getAttribute('aria-label'))).toEqual([
      'import.removePhotoLabel:{"position":1,"name":"second.png"}',
      'import.removePhotoLabel:{"position":2,"name":"first.png"}',
    ]);
  });

  describe('a pick that mixes photos and a CSV', () => {
    const badges = () => all('.image-number').map(n => n.textContent?.trim());

    it('with a CSV picked first, the badges read 1 and 2 and the first photo\'s up arrow is disabled', () => {
      fixture.detectChanges();
      dropFiles([csvFile(), imageFile('a.png'), imageFile('b.png')]);

      expect(badges()).withContext('the badges').toEqual(['1', '2']);
      const [up, down] = arrows(0);
      expect(up).withContext('the first photo\'s up arrow').toBeDefined();
      expect(up?.disabled).withContext('the first photo\'s up arrow, disabled').toBeTrue();
      expect(down?.disabled).withContext('the first photo\'s down arrow, disabled').toBeFalse();
    });

    it('with two photos before a CSV, the second photo\'s down arrow is disabled', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), csvFile()]);

      expect(badges()).withContext('the badges').toEqual(['1', '2']);
      const [up, down] = arrows(1);
      expect(down).withContext('the second photo\'s down arrow').toBeDefined();
      expect(up?.disabled).withContext('the second photo\'s up arrow, disabled').toBeFalse();
      expect(down?.disabled).withContext('the second photo\'s down arrow, disabled').toBeTrue();
    });

    it('lists a pick\'s photos above a CSV picked between them, in the order picked, and badges and names each photo by its row among them', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png'), imageFile('c.png')]);

      expect(all('.file-list > .file-item').map(row => [
        row.querySelector('.file-name')?.textContent?.trim(),
        row.querySelector('.image-number')?.textContent?.trim() ?? null,
        row.querySelector('.remove-btn')?.getAttribute('aria-label'),
      ])).withContext('each row from a pick of a, the CSV, b and c: its name, its badge and its remove button\'s name').toEqual([
        ['a.png', '1', 'import.removePhotoLabel:{"position":1,"name":"a.png"}'],
        ['b.png', '2', 'import.removePhotoLabel:{"position":2,"name":"b.png"}'],
        ['c.png', '3', 'import.removePhotoLabel:{"position":3,"name":"c.png"}'],
        ['rows.csv', null, 'import.removeFileLabel:{"position":1,"name":"rows.csv"}'],
      ]);
    });

    it('disables the up arrow of the first photo and the down arrow of the last at the ends of the photos, a CSV picked between them listed below with no arrows', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      expect(all('.file-list > .file-item').map(row => [
        row.querySelector('.file-name')?.textContent?.trim(),
        Array.from(row.querySelectorAll<HTMLButtonElement>('.reorder-btn'), arrow => arrow.disabled),
      ])).withContext('each row from a pick of a, the CSV and b: its name, then its up and down arrows, disabled').toEqual([
        ['a.png', [true, false]],
        ['b.png', [false, true]],
        ['rows.csv', []],
      ]);
    });

    it('lists a later pick\'s photos above the CSV an earlier pick listed, and its CSV below that one, each kind in the order picked', () => {
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));
      fixture.detectChanges();
      dropFiles([csvFile('first.csv'), imageFile('a.png')]);
      dropFiles([imageFile('b.png'), csvFile('second.csv'), imageFile('c.png')]);

      expect(rowNames()).withContext('the rows, after the second pick')
        .toEqual(['a.png', 'b.png', 'c.png', 'first.csv', 'second.csv']);
      expect(badges()).withContext('the badges, after the second pick').toEqual(['1', '2', '3']);
      expect(emitted.map(files => files.map(f => f.name))).withContext('what the zone emits for each pick').toEqual([
        ['a.png', 'first.csv'],
        ['a.png', 'b.png', 'c.png', 'first.csv', 'second.csv'],
      ]);
    });

    it('lists a photo removed and picked again at the end of the photos, above the CSV, and badges it there', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png'), imageFile('c.png')]);
      rowOf('b.png')?.querySelector<HTMLButtonElement>('.remove-btn')?.click();
      fixture.detectChanges();
      expect(rowNames()).withContext('the rows, b removed').toEqual(['a.png', 'c.png', 'rows.csv']);

      dropFiles([imageFile('b.png')]);

      expect(rowNames()).withContext('the rows, b picked again').toEqual(['a.png', 'c.png', 'b.png', 'rows.csv']);
      expect(badges()).withContext('the badges, b picked again').toEqual(['1', '2', '3']);
      expect(rowOf('b.png')?.querySelector('.image-number')?.textContent?.trim())
        .withContext('b\'s badge, picked again').toBe('3');
    });

    it('moves nothing when the last photo\'s Move down or the first one\'s Move up is called past its disabled arrow, a CSV after the photos', () => {
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), csvFile()]);
      const [a, b] = component.selectedFiles();
      const before = emitted.length;

      component.moveFileDown(b, new MouseEvent('click'));
      component.moveFileUp(a, new MouseEvent('click'));
      fixture.detectChanges();

      expect(rowNames()).withContext('the rows, b moved down and a moved up').toEqual(['a.png', 'b.png', 'rows.csv']);
      expect(emitted.length - before).withContext('what the zone emits for the two moves').toBe(0);
    });

    it('a photo\'s arrow swaps it with the photo beside it, a CSV picked between them kept below the photos', () => {
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      const up = arrows(1)[0];
      expect(up).withContext('b\'s up arrow').toBeDefined();
      up?.click();
      fixture.detectChanges();

      expect(rowNames()).withContext('the rows, b moved up').toEqual(['b.png', 'a.png', 'rows.csv']);
      expect(emitted.at(-1)?.map(f => f.name)).withContext('what the zone emits, b moved up')
        .toEqual(['b.png', 'a.png', 'rows.csv']);
      expect(badges()).withContext('the badges, b moved up').toEqual(['1', '2']);

      arrows(0)[1]?.click();
      fixture.detectChanges();

      expect(rowNames()).withContext('the rows, b moved back down').toEqual(['a.png', 'b.png', 'rows.csv']);
      expect(emitted.at(-1)?.map(f => f.name)).withContext('what the zone emits, b moved back down')
        .toEqual(['a.png', 'b.png', 'rows.csv']);
    });

    // Only a photo's row is a drag item, so CDK counts the photos alone: a
    // drop reports where the dragged photo started and where it landed among
    // the photos. The zone moves it there among the photos and writes them
    // back into the photos' own rows; every other file keeps its row.
    it('a drop reorders photos among themselves', () => {
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      component.onFileDrop({ previousIndex: 1, currentIndex: 0 } as CdkDragDrop<File[]>);
      fixture.detectChanges();

      expect(rowNames()).withContext('the rows').toEqual(['b.png', 'a.png', 'rows.csv']);
      expect(emitted.at(-1)?.map(f => f.name)).withContext('what the zone emits').toEqual(['b.png', 'a.png', 'rows.csv']);
    });

    it('a downward drop reorders photos among themselves', () => {
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      component.onFileDrop({ previousIndex: 0, currentIndex: 1 } as CdkDragDrop<File[]>);
      fixture.detectChanges();

      expect(rowNames()).withContext('the rows').toEqual(['b.png', 'a.png', 'rows.csv']);
      expect(emitted.at(-1)?.map(f => f.name)).withContext('what the zone emits').toEqual(['b.png', 'a.png', 'rows.csv']);
    });

    // A photo held over the CSV's row passes no other photo, so CDK reports
    // the same place twice (the real drag below shows it does), and the list
    // stays as it was.
    it('a drop on the CSV\'s row leaves the list as it was', () => {
      const emitted: File[][] = [];
      component.filesSelected.subscribe(files => emitted.push(files));
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      component.onFileDrop({ previousIndex: 1, currentIndex: 1 } as CdkDragDrop<File[]>);
      fixture.detectChanges();

      expect(rowNames()).withContext('the rows').toEqual(['a.png', 'b.png', 'rows.csv']);
      expect(emitted.at(-1)?.map(f => f.name)).withContext('what the zone emits').toEqual(['a.png', 'b.png', 'rows.csv']);
    });

    // A disabled cdkDrag is still one of the list's items, and CDK slides
    // every item a drag passes: the CSV's row is no drag item at all.
    it('offers no drag on a non-photo row', () => {
      const drags = () => fixture.debugElement.queryAll(By.directive(CdkDrag));
      const dragged = () =>
        drags().map(row => (row.nativeElement as HTMLElement).querySelector('.file-name')?.textContent?.trim());
      const disabled = () => drags().map(row => row.injector.get(CdkDrag).disabled);
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      expect(dragged()).withContext('the drag items, two photos and a CSV').toEqual(['a.png', 'b.png']);
      expect(disabled()).withContext('the photos\' drags, two photos and a CSV').toEqual([false, false]);
      expect(rowOf('rows.csv')?.classList.contains('cdk-drag'))
        .withContext('the CSV\'s row, a cdk-drag, two photos and a CSV').toBeFalse();

      arrows(1)[0]?.click();
      fixture.detectChanges();
      all('.file-item')[1]?.querySelector<HTMLButtonElement>('.remove-btn')?.click();
      fixture.detectChanges();

      expect(rowNames()).withContext('the rows left').toEqual(['b.png', 'rows.csv']);
      expect(dragged()).withContext('the drag items, one photo and a CSV').toEqual(['b.png']);
      expect(disabled()).withContext('the photo\'s drag, one photo and a CSV').toEqual([true]);
      expect(rowOf('rows.csv')?.classList.contains('cdk-drag'))
        .withContext('the CSV\'s row, a cdk-drag, one photo and a CSV').toBeFalse();
    });

    it('keeps a CSV\'s row below the photos while a photo is dragged onto the one above it', async () => {
      const list = () => el().querySelector('.file-list') as HTMLElement;
      /** Where the row that shows `name` is drawn, from the list's top: what a user sees move. */
      const offsetOf = (name: string) =>
        (rowOf(name)?.getBoundingClientRect().top ?? NaN) - list().getBoundingClientRect().top;
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);
      const before = offsetOf('rows.csv');
      const aBefore = offsetOf('a.png');

      await dragByHandle(fixture, 'b.png', 'a.png', () => {
        expect(rowOf('rows.csv')?.style.transform).withContext('the CSV\'s transform, mid-drag').toBe('');
        expect(offsetOf('rows.csv')).withContext('the CSV\'s offset from the list, mid-drag').toBe(before);
        expect(el().querySelector('.cdk-drag-placeholder')).withContext('the dragged photo\'s slot').not.toBeNull();
        expect(rowOf('a.png')?.style.transform).withContext('a, slid aside for b').toContain('translate3d');
        expect(offsetOf('a.png')).withContext('a, drawn lower where it slid').toBeGreaterThan(aBefore);
        const csvTop = rowOf('rows.csv')?.getBoundingClientRect().top ?? NaN;
        for (const [what, node] of [
          ['a', rowOf('a.png')],
          ['b\'s slot', el().querySelector('.file-list > .cdk-drag-placeholder')],
        ] as const) {
          expect(node?.getBoundingClientRect().bottom ?? NaN)
            .withContext(`${what}'s bottom, mid-drag, against the CSV's top: drawn above it, where a CSV listed between the photos has a slide past it to below`)
            .toBeLessThanOrEqual(csvTop);
        }
      });

      expect(rowNames()).withContext('the rows, b dropped on a').toEqual(['b.png', 'a.png', 'rows.csv']);
    });

    it('reorders photos by a touch drag on the handle, the CSV held still', async () => {
      const drop = spyOn(component, 'onFileDrop').and.callThrough();
      const list = () => el().querySelector('.file-list') as HTMLElement;
      /** Where the row that shows `name` is drawn, from the list's top: what a user sees move. */
      const offsetOf = (name: string) =>
        (rowOf(name)?.getBoundingClientRect().top ?? NaN) - list().getBoundingClientRect().top;
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), csvFile()]);
      const handle = rowOf('b.png')?.querySelector<HTMLElement>('.drag-handle');
      expect(handle ? getComputedStyle(handle).touchAction : null)
        .withContext('b\'s handle, where a finger drags the row rather than panning the page, as CDK sets on a handle it can drag by')
        .toBe('none');
      const before = offsetOf('rows.csv');
      const moves: boolean[] = [];
      const onMove = (event: Event) => {
        moves.push(event.defaultPrevented);
      };
      window.addEventListener('touchmove', onMove);

      try {
        await dragByTouch(fixture, 'b.png', 'a.png', () => {
          expect(moves)
            .withContext('each move of the finger, cancelled by CDK so the page does not pan under it mid-drag')
            .toEqual([true, true]);
          expect(rowOf('rows.csv')?.style.transform).withContext('the CSV\'s transform, mid-drag').toBe('');
          expect(offsetOf('rows.csv')).withContext('the CSV\'s offset from the list, mid-drag').toBe(before);
          expect(rowOf('a.png')?.style.transform).withContext('a, slid aside for b').toContain('translate3d');
        });
      } finally {
        window.removeEventListener('touchmove', onMove);
      }

      expect(rowNames()).withContext('the rows, b dropped on a').toEqual(['b.png', 'a.png', 'rows.csv']);
      expect(badges()).withContext('the badges, b dropped on a').toEqual(['1', '2']);
      expect(drop).withContext('the drops').toHaveBeenCalledTimes(1);
      expect(drop.calls.mostRecent()?.args[0].event.type)
        .withContext('the event CDK took the drop from: a finger lifted, which CDK listens for only after a drag a touch began')
        .toBe('touchend');

      const atRest = offsetOf('rows.csv');
      await dragByTouch(fixture, 'a.png', 'rows.csv', () => {
        expect(rowOf('rows.csv')?.style.transform)
          .withContext('the CSV\'s transform, a held on its row, where a CSV row CDK held as a drag item would slide up out of a\'s way')
          .toBe('');
        expect(offsetOf('rows.csv')).withContext('the CSV\'s offset from the list, a held on its row').toBe(atRest);
      });

      expect(rowNames()).withContext('the rows, a dropped on the CSV').toEqual(['b.png', 'a.png', 'rows.csv']);
      expect(drop).withContext('the drops, a dropped on the CSV too').toHaveBeenCalledTimes(2);
      const landed = drop.calls.mostRecent()?.args[0];
      expect(landed?.currentIndex).withContext('where a landed on the CSV, against where it started').toBe(landed?.previousIndex);
    });

    it('moves nothing for a photo dropped on the CSV\'s row', async () => {
      const drop = spyOn(component, 'onFileDrop').and.callThrough();
      // The preview, which follows the pointer, is no listed row; the slot is
      // one, and a slot that is offset shows a sort.
      const offset = () =>
        all('.file-list > .file-item:not(.cdk-drag-preview)')
          .filter(row => row.style.transform !== '')
          .map(row => row.querySelector('.file-name')?.textContent?.trim());
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      await dragByHandle(fixture, 'b.png', 'rows.csv', () => {
        expect(el().querySelector('.cdk-drag-placeholder')).withContext('the dragged photo\'s slot').not.toBeNull();
        expect(offset())
          .withContext('the rows offset, mid-drag, where a CSV row CDK held as a drag item would slide up out of b\'s way')
          .toEqual([]);
      });

      expect(rowNames()).withContext('the rows, b dropped on the CSV').toEqual(['a.png', 'b.png', 'rows.csv']);
      expect(drop).withContext('the drops').toHaveBeenCalledTimes(1);
      const landed = drop.calls.mostRecent()?.args[0];
      expect(landed?.currentIndex).withContext('where b landed, against where it started').toBe(landed?.previousIndex);
    });

    // The drag helper drags as a mouse does, so it refuses a handle a pointer
    // could not press, and a drag that never started, rather than reading
    // either as a drag.
    it('refuses to drag by a handle the pointer cannot press', async () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png')]);
      const handle = rowOf('b.png')?.querySelector<HTMLElement>('.drag-handle');
      expect(handle).withContext("b's drag handle").toBeTruthy();
      if (!handle) return;
      handle.style.pointerEvents = 'none';

      for (const [how, drag] of [['by mouse', dragByHandle], ['by touch', dragByTouch]] as const) {
        const during = jasmine.createSpy('during');
        await expectAsync(drag(fixture, 'b.png', 'a.png', during)).withContext(how).toBeRejectedWithError(/presses/);
        expect(during).withContext(`the reading mid-drag, ${how}`).not.toHaveBeenCalled();
        expect(rowNames()).withContext(`the rows, nothing dropped ${how}`).toEqual(['a.png', 'b.png']);
      }
    });

    it('refuses a drag that never started', async () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png')]);
      const rowB = rowOf('b.png');
      const drag = fixture.debugElement
        .queryAll(By.directive(CdkDrag))
        .find(debug => debug.nativeElement === rowB)
        ?.injector.get(CdkDrag);
      expect(drag).withContext("b's drag").toBeTruthy();
      if (!drag) return;
      drag.disabled = true;

      for (const [how, dragBy] of [['by mouse', dragByHandle], ['by touch', dragByTouch]] as const) {
        const during = jasmine.createSpy('during');
        await expectAsync(dragBy(fixture, 'b.png', 'a.png', during)).withContext(how).toBeRejectedWithError(/did not start/);
        expect(during).withContext(`the reading mid-drag, ${how}`).not.toHaveBeenCalled();
      }
    });

    // A pin. Mutation: otherNumber counting every file listed, so the second
    // CSV, behind the photo, is numbered 3. The CSVs are numbered among the
    // files that are not photos, so two of one name stay apart, and the photo
    // among the photos.
    it('names two CSVs of one name apart, and the photo among the photos', () => {
      fixture.detectChanges();
      dropFiles([csvFile('rows.csv'), imageFile('image.jpg'), csvFile('rows.csv')]);

      expect(all('.remove-btn').map(b => b.getAttribute('aria-label'))).toEqual([
        'import.removePhotoLabel:{"position":1,"name":"image.jpg"}',
        'import.removeFileLabel:{"position":1,"name":"rows.csv"}',
        'import.removeFileLabel:{"position":2,"name":"rows.csv"}',
      ]);
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names carry the badge's number in ${locale}`, () => {
        const stub = TestBed.inject(TranslationService) as unknown as TranslationStub;
        const words = catalogTranslationStub(locale);
        stub.t = words.t;
        stub.currentLocale.set(words.currentLocale());
        const t = catalogTranslator(locale, { strict: true });
        fixture.detectChanges();
        dropFiles([csvFile('rows.csv'), imageFile('image.jpg'), imageFile('image.jpg')]);

        expect(badges()).withContext('the badges').toEqual(['1', '2']);
        const photo = (position: number) => ({ position, name: 'image.jpg' });
        expect(all('.reorder-btn, .remove-btn').map(button => accessibleName(button))).toEqual([
          t('import.movePhotoUpLabel', photo(1)),
          t('import.movePhotoDownLabel', photo(1)),
          t('import.removePhotoLabel', photo(1)),
          t('import.movePhotoUpLabel', photo(2)),
          t('import.movePhotoDownLabel', photo(2)),
          t('import.removePhotoLabel', photo(2)),
          t('import.removeFileLabel', { position: 1, name: 'rows.csv' }),
        ]);
      });
    }
  });

  // An arrow is disabled once its photo reaches that end of the list, and a
  // disabled button cannot hold focus: a keyboard user who moved a photo to
  // either end was left on the page itself, and with two photos every move
  // ends at an end. Focus stays with the moved photo: on the arrow pressed
  // while the photo can still go that way, on its other arrow once it cannot.
  describe('focus after a photo moves', () => {
    it('hands focus to Move up when Enter moves a photo to the last place', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);

      pressFocused(arrows(0)[1], 'Enter');

      expect(rowNames()).withContext('the rows, first moved down').toEqual(['second.png', 'first.png']);
      const [up, down] = arrows(1);
      expect(down?.disabled).withContext('the moved photo\'s down arrow').toBeTrue();
      expect(document.activeElement).withContext('focus, on the moved photo\'s up arrow').toBe(up ?? null);
      expect(focusedName()).withContext('the focused control\'s name')
        .toBe('import.movePhotoUpLabel:{"position":2,"name":"first.png"}');
    });

    it('hands focus to Move down when Enter moves a photo to the first place', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);

      pressFocused(arrows(1)[0], 'Enter');

      expect(rowNames()).withContext('the rows, second moved up').toEqual(['second.png', 'first.png']);
      const [up, down] = arrows(0);
      expect(up?.disabled).withContext('the moved photo\'s up arrow').toBeTrue();
      expect(document.activeElement).withContext('focus, on the moved photo\'s down arrow').toBe(down ?? null);
      expect(focusedName()).withContext('the focused control\'s name')
        .toBe('import.movePhotoDownLabel:{"position":1,"name":"second.png"}');
    });

    // A pin. Mutation: the moved photo's other arrow asked for before the one pressed.
    it('keeps focus on Move down while the photo can still go down', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png')]);

      pressFocused(arrows(0)[1], 'Enter');

      expect(rowNames()).withContext('the rows, a moved down').toEqual(['b.png', 'a.png', 'c.png']);
      const [, down] = arrows(1);
      expect(down?.disabled).withContext('the moved photo\'s down arrow').toBeFalse();
      expect(document.activeElement).withContext('focus, on the moved photo\'s down arrow').toBe(down ?? null);
      expect(focusedName()).withContext('the focused control\'s name')
        .toBe('import.movePhotoDownLabel:{"position":2,"name":"a.png"}');
    });

    // @for swaps two neighbouring rows by taking the lower one out of the
    // page and putting it back above the other, and a button taken out of
    // the page loses focus: a photo moved up lost it with its arrow enabled.
    it('keeps focus on Move up while the photo can still go up', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png')]);

      pressFocused(arrows(2)[0], 'Enter');

      expect(rowNames()).withContext('the rows, c moved up').toEqual(['a.png', 'c.png', 'b.png']);
      const [up] = arrows(1);
      expect(up?.disabled).withContext('the moved photo\'s up arrow').toBeFalse();
      expect(document.activeElement).withContext('focus, on the moved photo\'s up arrow').toBe(up ?? null);
      expect(focusedName()).withContext('the focused control\'s name')
        .toBe('import.movePhotoUpLabel:{"position":2,"name":"c.png"}');
    });

    it('follows a photo a click moves to the first place, a CSV picked between the photos', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      pressFocused(arrows(1)[0]);

      expect(rowNames()).withContext('the rows, b moved up').toEqual(['b.png', 'a.png', 'rows.csv']);
      const [up, down] = arrows(0);
      expect(up?.disabled).withContext('the moved photo\'s up arrow').toBeTrue();
      expect(document.activeElement).withContext('focus, on the moved photo\'s down arrow').toBe(down ?? null);
      expect(focusedName()).withContext('the focused control\'s name')
        .toBe('import.movePhotoDownLabel:{"position":1,"name":"b.png"}');
    });

    // A held Enter's repeats reach the arrow focus landed on, and a photo at
    // an end hands focus to its other arrow: each repeat sent it back the
    // way it came, to one end and back for as long as the key was held.
    it('moves a photo one place for an Enter held down on its arrow', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);

      pressFocused(arrows(1)[0], 'Enter');
      expect(rowNames()).withContext('the rows, second moved up').toEqual(['second.png', 'first.png']);

      for (const n of [1, 2, 3]) {
        const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true });
        fixture.detectChanges();
        TestBed.tick();
        expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
        expect(rowNames()).withContext(`the rows, after repeat ${n}`).toEqual(['second.png', 'first.png']);
      }
      expect(focusedName()).withContext('the focused control\'s name')
        .toBe('import.movePhotoDownLabel:{"position":1,"name":"second.png"}');
    });
  });

  describe('focus after a row is removed', () => {
    /** The remove button of the row at `row`, or null once there is no such row. */
    const removeOf = (row: number) =>
      all('.file-item')[row]?.querySelector<HTMLButtonElement>('.remove-btn') ?? null;

    /**
     * A tap on WebKit: a click on a remove that does not hold focus, with
     * focus outside the zone as it lands; then the render the press asks for
     * and its render hooks, where a focus request lands.
     */
    function tap(button: HTMLButtonElement | null): void {
      expect(button).withContext('the remove tapped').toBeTruthy();
      if (!button) return;
      expect(el().contains(document.activeElement))
        .withContext('focus inside the zone as the tap lands, which a WebKit tap never puts there')
        .toBeFalse();
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
      TestBed.tick();
    }

    it('moves no focus when an unfocused remove is pressed, as a WebKit tap leaves it', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png')]);
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
      expect(document.activeElement)
        .withContext('focus before the tap, on the page: nothing held it')
        .toBe(document.body);

      tap(removeOf(0));

      expect(rowNames()).withContext('the rows, a removed').toEqual(['b.png', 'c.png']);
      expect(document.activeElement)
        .withContext('focus after a tap removed a row above another, where it was and on no remove')
        .toBe(document.body);

      tap(removeOf(1));
      tap(removeOf(0));

      expect(all('.file-item').length).withContext('the rows left').toBe(0);
      expect(el().querySelector('.browse-btn')).withContext('Browse, back with the empty zone').not.toBeNull();
      expect(document.activeElement)
        .withContext('focus after a tap removed the only file, where it was and not on Browse')
        .toBe(document.body);
    });

    it('moves no focus from an arrow the zone still shows when an unfocused remove is pressed', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png')]);
      const down = arrows(0)[1] ?? null;
      down?.focus();
      expect(document.activeElement).withContext('focus before the press, on a\'s down arrow').toBe(down);

      const remove = removeOf(2);
      expect(remove).withContext('c\'s remove').toBeTruthy();
      remove?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
      TestBed.tick();

      expect(rowNames()).withContext('the rows, c removed').toEqual(['a.png', 'b.png']);
      expect(down?.isConnected).withContext('a\'s down arrow, still shown').toBeTrue();
      expect(down?.disabled).withContext('a\'s down arrow, still enabled').toBeFalse();
      expect(document.activeElement)
        .withContext('focus, still on a\'s down arrow: the press dropped nothing, so nothing lands on b\'s remove')
        .toBe(down);
    });

    it('hands focus to the next row\'s remove when Enter removes a row between two', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png')]);

      pressFocused(removeOf(1), 'Enter');

      expect(rowNames()).withContext('the rows, b removed').toEqual(['a.png', 'c.png']);
      expect(document.activeElement).withContext('focus, on c\'s remove, in b\'s place').toBe(removeOf(1));
      expect(focusedName()).withContext('the focused control\'s name')
        .toBe('import.removePhotoLabel:{"position":2,"name":"c.png"}');
    });

    it('hands focus to the row before when a click on a focused remove, as a click in Chrome leaves it, removes the last row', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), csvFile(), imageFile('b.png')]);

      pressFocused(removeOf(2));

      expect(rowNames()).withContext('the rows, the CSV removed').toEqual(['a.png', 'b.png']);
      expect(document.activeElement).withContext('focus, on b\'s remove, the row before').toBe(removeOf(1));
      expect(focusedName()).withContext('the focused control\'s name, the CSV removed')
        .toBe('import.removePhotoLabel:{"position":2,"name":"b.png"}');

      pressFocused(removeOf(1));

      expect(rowNames()).withContext('the rows, b removed').toEqual(['a.png']);
      expect(el().querySelector('.reorder-controls')).withContext('one photo left, no arrows').toBeNull();
      expect(document.activeElement)
        .withContext('focus, on a\'s remove, the row before: the one control a row keeps once the arrows go')
        .toBe(removeOf(0));
      expect(focusedName()).withContext('the focused control\'s name, b removed')
        .toBe('import.removePhotoLabel:{"position":1,"name":"a.png"}');
    });

    it('hands focus on from a removed photo\'s focused remove, clicked, to the remove of the CSV that takes its place', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), csvFile()]);

      pressFocused(removeOf(1));

      expect(rowNames()).withContext('the rows, b removed').toEqual(['a.png', 'rows.csv']);
      expect(document.activeElement)
        .withContext('focus, on the CSV\'s remove, in b\'s place: the CSV\'s row found by its place as a photo\'s is')
        .toBe(removeOf(1));
      expect(focusedName()).withContext('the focused control\'s name, b removed')
        .toBe('import.removeFileLabel:{"position":1,"name":"rows.csv"}');
    });

    it('hands focus to Browse when Enter removes the only file', () => {
      fixture.detectChanges();
      dropFiles([csvFile()]);

      pressFocused(removeOf(0), 'Enter');

      expect(all('.file-item').length).withContext('the rows left').toBe(0);
      const browse = el().querySelector<HTMLButtonElement>('.browse-btn');
      expect(browse).withContext('Browse, back with the empty zone').not.toBeNull();
      expect(document.activeElement).withContext('focus, on Browse').toBe(browse);
      expect(focusedName()).withContext('the focused control\'s name').toBe('import.browseFiles');
    });

    it('hands focus to Browse when a click on the only file\'s focused remove, as a click in Chrome leaves it, removes it', () => {
      fixture.detectChanges();
      dropFiles([imageFile('only.png')]);

      pressFocused(removeOf(0));

      expect(all('.file-item').length).withContext('the rows left').toBe(0);
      const browse = el().querySelector<HTMLButtonElement>('.browse-btn');
      expect(browse).withContext('Browse, back with the empty zone').not.toBeNull();
      expect(document.activeElement).withContext('focus, on Browse, as the remove that held it went').toBe(browse);
    });

    // A held Enter's repeats reach the remove focus landed on: each removed
    // the next file, down to Browse, and the next repeat opened the picker.
    it('removes one file for an Enter held down on a remove', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png')]);
      const picker = spyOn(fileInput(), 'click');

      pressFocused(removeOf(0), 'Enter');
      expect(rowNames()).withContext('the rows, a removed').toEqual(['b.png', 'c.png']);

      for (const n of [1, 2, 3]) {
        const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true });
        fixture.detectChanges();
        TestBed.tick();
        expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
        expect(rowNames()).withContext(`the rows, after repeat ${n}`).toEqual(['b.png', 'c.png']);
      }
      expect(picker).withContext('the picker').not.toHaveBeenCalled();
      expect(document.activeElement).withContext('focus, on b\'s remove').toBe(removeOf(0));
    });

    // A pin. Mutation: the held key's guard never lets go, so it cancels a
    // fresh Enter as it does a repeat.
    it('removes the next file on a fresh Enter once the held one is let go (pin)', () => {
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), imageFile('c.png')]);

      pressFocused(removeOf(0), 'Enter');
      document.activeElement!.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
      pressFocused(removeOf(0), 'Enter');

      expect(rowNames()).withContext('the rows, a and then b removed').toEqual(['c.png']);
      expect(document.activeElement).withContext('focus, on c\'s remove').toBe(removeOf(0));
    });
  });

  describe('focus after a pick', () => {
    /** A pick through the hidden input as the picker ends one: its files, its change, then the render and its hooks. */
    function pick(...files: File[]): void {
      const transfer = new DataTransfer();
      files.forEach(file => transfer.items.add(file));
      const input = fileInput();
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      TestBed.tick();
    }

    it('hands focus to Add more once a pick through a focused Browse lists its files', () => {
      fixture.detectChanges();
      const browse = el().querySelector<HTMLButtonElement>('.browse-btn');
      expect(browse).withContext('Browse').toBeTruthy();
      browse?.focus();
      expect(document.activeElement).withContext('focus, on Browse as the picker opens').toBe(browse);

      pick(csvFile('picked.csv'));

      expect(rowNames()).withContext('the rows').toEqual(['picked.csv']);
      expect(el().querySelector('.browse-btn')).withContext('Browse, gone with the empty zone').toBeNull();
      const addMore = el().querySelector<HTMLButtonElement>('.add-more-btn');
      expect(addMore).withContext('Add more').toBeTruthy();
      expect(document.activeElement).withContext('focus, on Add more').toBe(addMore);
      expect(focusedName()).withContext('the focused control\'s name').toBe('import.addMoreFiles');
    });

    it('hands focus to Add more for a pick through a Browse a mouse press focused, as Chromium focuses the button it presses', () => {
      fixture.detectChanges();
      const browse = el().querySelector<HTMLButtonElement>('.browse-btn');
      expect(browse).withContext('Browse').toBeTruthy();
      if (!browse) return;
      const picker = spyOn(fileInput(), 'click');

      browse.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, buttons: 1, detail: 1 }));
      browse.focus();
      browse.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, detail: 1 }));
      browse.click();
      expect(picker).withContext('the picker, asked once by the press').toHaveBeenCalledTimes(1);
      expect(document.activeElement).withContext('focus, on Browse as the picker opens').toBe(browse);
      expect(browse.classList)
        .withContext('Browse, focused by the mouse press and not by a key')
        .toContain('cdk-mouse-focused');

      pick(csvFile('picked.csv'));

      expect(rowNames()).withContext('the rows').toEqual(['picked.csv']);
      const addMore = el().querySelector<HTMLButtonElement>('.add-more-btn');
      expect(addMore).withContext('Add more').toBeTruthy();
      expect(document.activeElement)
        .withContext('focus, on Add more, as after a pick through a Browse a key focused')
        .toBe(addMore);
    });

    it('a pick with body focused moves nothing', () => {
      fixture.detectChanges();
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
      expect(document.activeElement)
        .withContext('focus, on the page, where a pointer click on the zone or a tap on WebKit leaves it')
        .toBe(document.body);

      pick(csvFile('picked.csv'));

      expect(rowNames()).withContext('the rows').toEqual(['picked.csv']);
      expect(document.activeElement).withContext('focus, left on the page').toBe(document.body);
    });

    it('moves no focus for a drop, for a pick that finds focus outside the zone, or for one whose host moves focus as the files are emitted', () => {
      fixture.detectChanges();
      const outside = document.createElement('button');
      outside.textContent = 'outside';
      document.body.appendChild(outside);
      try {
        const browse = el().querySelector<HTMLButtonElement>('.browse-btn');
        browse?.focus();
        expect(document.activeElement).withContext('focus, on Browse before the drop').toBe(browse);
        dropFiles([csvFile('dropped.csv')]);
        TestBed.tick();
        expect(rowNames()).withContext('the rows, after the drop').toEqual(['dropped.csv']);
        expect(document.activeElement)
          .withContext('focus after a drop with Browse focused falls to the page as Browse goes, a known gap: a drop hands no focus on')
          .toBe(document.body);

        outside.focus();
        pick(csvFile('outside.csv'));
        expect(rowNames()).withContext('the rows, after a pick with focus outside the zone')
          .toEqual(['dropped.csv', 'outside.csv']);
        expect(document.activeElement).withContext('focus after a pick that found it outside the zone').toBe(outside);

        const addMore = el().querySelector<HTMLButtonElement>('.add-more-btn');
        addMore?.focus();
        expect(document.activeElement).withContext('focus, on Add more before the pick').toBe(addMore);
        const told = component.filesSelected.subscribe(() => outside.focus());
        try {
          pick(csvFile('moved.csv'));
        } finally {
          told.unsubscribe();
        }
        expect(rowNames()).withContext('the rows, after a pick whose host moved focus')
          .toEqual(['dropped.csv', 'outside.csv', 'moved.csv']);
        expect(document.activeElement).withContext('focus, where the host put it as the files were emitted').toBe(outside);
      } finally {
        outside.remove();
      }
    });
  });

  it('shows the error banner when a dropped file is refused', () => {
    fixture.detectChanges();
    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);

    expect(el().querySelector('.error-banner')).not.toBeNull();
    expect(text('.error-message')).toBe('import.fileTypeUnsupported:{"name":"notes.txt"}');
    expect(el().querySelector('.dropzone')?.classList).toContain('error');
  });

  // The banner is the only thing that says a file was refused. It is inserted
  // by `@if`, so as an alert its arrival is spoken; without the role a
  // screen-reader user dropped a file and heard nothing at all.
  it('announces an oversized file it refuses', () => {
    fixture.detectChanges();
    const big = new File(['x'], 'big-statement.csv', { type: 'text/csv' });
    // A DataTransfer copies the file and drops an overridden size, so this
    // one goes in through the input's handler rather than a drop.
    Object.defineProperty(big, 'size', { value: component.maxFileSize + 1 });
    component.onFileSelect({ target: { files: [big], value: 'x' } } as unknown as Event);
    fixture.detectChanges();

    const banner = el().querySelector('.error-banner') as HTMLElement;
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.textContent).toContain('import.fileTooLarge:{"name":"big-statement.csv","limit":"10 MB"}');
    expect(banner.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');

    // A refusal leaves nothing picked, the state the zone was a role="button"
    // in, and a button's children are presentational: an alert inside one is
    // each engine's to keep or prune. No role="button" stands anywhere now.
    expect(el().querySelector('[role="button"]')).withContext('a role="button" in the zone').toBeNull();
  });

  // Beside the zone, the banner still sits inside the frame that takes the
  // drop, so a file dropped on it is read rather than opened by the browser.
  it('takes a file dropped on the refusal banner', () => {
    fixture.detectChanges();
    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    const banner = el().querySelector('.error-banner') as HTMLElement;

    const transfer = new DataTransfer();
    transfer.items.add(csvFile('statement.csv'));
    banner.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true }));
    fixture.detectChanges();

    expect(text('.file-name')).toBe('statement.csv');
    expect(el().querySelector('.error-banner')).toBeNull();
  });

  it('announces an unsupported file it refuses, and the next refusal in the same alert', () => {
    fixture.detectChanges();
    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);

    const banner = el().querySelector('.error-banner') as HTMLElement;
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.textContent).toContain('import.fileTypeUnsupported:{"name":"notes.txt"}');
    expect(banner.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');

    // processFiles clears and sets the error in one handler, so a second
    // refusal never unmounts the banner: its new text lands in the same
    // alert, and a change to an alert's text is spoken too.
    dropFiles([new File(['x'], 'tool.exe', { type: 'application/octet-stream' })]);
    expect(el().querySelector('.error-banner'))
      .withContext('the same alert: one handler clears and sets the refusals, so the banner stays, and a change to an alert\'s text is spoken too')
      .toBe(banner);
    expect(banner.textContent).toContain('import.fileTypeUnsupported:{"name":"tool.exe"}');
  });

  // ja and tc end a sentence with 。 and put no space after it, and the alert
  // joined every language's sentences with the Latin ". ". The separator is
  // the catalog's.
  it('joins the files it refuses with the reader\'s own stop', () => {
    const stub = TestBed.inject(TranslationService) as unknown as TranslationStub;
    const echo = stub.t;
    stub.t = (key, params) => (key === 'common.sentenceSeparator' ? '。' : echo(key, params));
    fixture.detectChanges();

    dropFiles([
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
      new File(['x'], 'tool.exe', { type: 'application/octet-stream' }),
    ]);

    expect(text('.error-message')).toBe(
      'import.fileTypeUnsupported:{"name":"notes.txt"}。import.fileTypeUnsupported:{"name":"tool.exe"}'
    );
  });

  // Below the zone, the banner sat just under the fold of a 768px window,
  // where the zone fills the first screen: a sighted user who dropped the
  // file saw nothing change. The scroll waits for the render that inserts
  // or rewrites the banner, so it runs on the tick, and it moves the page
  // only: an alert is announced where it is, never focused.
  it('brings a refused file\'s message into view, and again when the next refusal rewrites it', () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    fixture.detectChanges();
    const focused = document.activeElement;

    const big = new File(['x'], 'big-statement.csv', { type: 'text/csv' });
    Object.defineProperty(big, 'size', { value: component.maxFileSize + 1 });
    component.onFileSelect({ target: { files: [big], value: 'x' } } as unknown as Event);
    fixture.detectChanges();
    TestBed.tick();

    const banner = el().querySelector('.error-banner') as HTMLElement;
    expect(scroll).toHaveBeenCalledOnceWith({ block: 'nearest' });
    expect(scroll.calls.mostRecent().object).toBe(banner);
    expect(document.activeElement).toBe(focused);

    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    TestBed.tick();

    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll.calls.mostRecent().object).toBe(banner);
  });

  it('scrolls nothing for a file it takes', () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    fixture.detectChanges();

    dropFiles([csvFile('statement.csv')]);
    TestBed.tick();

    expect(text('.file-name')).toBe('statement.csv');
    expect(scroll).not.toHaveBeenCalled();
  });

  it('renders an adopted file as a row with its thumbnail', () => {
    fixture.detectChanges();

    component.adopt([imageFile('shared.png')]);
    fixture.detectChanges();

    expect(all('.file-name').map(n => n.textContent?.trim())).toEqual(['shared.png']);
    const thumb = el().querySelector('.file-thumbnail img') as HTMLImageElement | null;
    expect(thumb).withContext('the thumbnail').not.toBeNull();
    expect(thumb?.getAttribute('src') ?? '').toMatch(/^blob:/);
    expect(el().querySelector('.dropzone')?.getAttribute('role')).toBeNull();
  });

  // A share the gate refused is said where a refused pick is said: the
  // same alert, scrolled into view the same way.
  it('announces a share the gate refused in the same alert, brought into view', () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    fixture.detectChanges();

    component.adopt([], [{ file: new File([], 'empty.pdf', { type: 'application/pdf' }), reason: 'empty' }]);
    fixture.detectChanges();
    TestBed.tick();

    const banner = el().querySelector('.error-banner') as HTMLElement | null;
    expect(banner).withContext('the banner').not.toBeNull();
    expect(banner?.getAttribute('role')).toBe('alert');
    expect(text('.error-message')).toBe('import.fileEmpty:{"name":"empty.pdf"}');
    expect(scroll).toHaveBeenCalledOnceWith({ block: 'nearest' });
    expect(scroll.calls.mostRecent()?.object).withContext('the element scrolled').toBe(banner as HTMLElement);
  });

  // The zone keeps what it refused and why, and writes the sentences as it
  // renders: a reader who switches language with a refusal standing reads it
  // in the new one, as every other line on the page is.
  it('rewrites a standing refusal in the language the reader switches to', () => {
    const stub = TestBed.inject(TranslationService) as unknown as TranslationStub;
    stub.t = (key, params) => `${stub.currentLocale()}|${key}${params ? `:${JSON.stringify(params)}` : ''}`;
    fixture.detectChanges();
    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    expect(text('.error-message')).withContext('as refused')
      .toBe('en|import.fileTypeUnsupported:{"name":"notes.txt"}');

    stub.currentLocale.set('ja');
    fixture.detectChanges();

    expect(text('.error-message')).withContext('after the switch')
      .toBe('ja|import.fileTypeUnsupported:{"name":"notes.txt"}');
  });

  // A switch rewrites the words, not what was refused: the page stays where
  // the reader has it.
  // A pin. Mutation: the scroll effect reading errorMessage() in place of the refusals.
  it('brings nothing into view when the language changes under a standing refusal', () => {
    const stub = TestBed.inject(TranslationService) as unknown as TranslationStub;
    stub.t = (key, params) => `${stub.currentLocale()}|${key}${params ? `:${JSON.stringify(params)}` : ''}`;
    fixture.detectChanges();
    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    TestBed.tick();
    const scroll = spyOn(Element.prototype, 'scrollIntoView');

    stub.currentLocale.set('ja');
    fixture.detectChanges();
    TestBed.tick();

    expect(text('.error-message')).withContext('the banner after the switch').toContain('import.fileTypeUnsupported');
    expect(scroll).not.toHaveBeenCalled();
  });

  // Dropping the same file again is a second refusal, though its sentence is
  // the first one's word for word: the banner is brought into view again,
  // and stays the same alert.
  // A pin. Mutation: take() no longer clearing the refusals before a fresh pick's.
  it('brings the banner into view again when the same file is refused a second time', () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    fixture.detectChanges();
    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    TestBed.tick();
    const banner = el().querySelector('.error-banner') as HTMLElement;
    expect(scroll).withContext('the first refusal').toHaveBeenCalledTimes(1);

    dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    TestBed.tick();

    expect(el().querySelector('.error-banner')).withContext('the same alert').toBe(banner);
    expect(text('.error-message')).toBe('import.fileTypeUnsupported:{"name":"notes.txt"}');
    expect(scroll).withContext('the second refusal').toHaveBeenCalledTimes(2);
    expect(scroll.calls.mostRecent().object).withContext('the element scrolled').toBe(banner);
  });

  it('marks the zone while a drag is over it', () => {
    fixture.detectChanges();
    const zone = el().querySelector('.dropzone') as HTMLElement;

    zone.dispatchEvent(new DragEvent('dragover', { bubbles: true }));
    fixture.detectChanges();
    expect(zone.classList).toContain('dragover');

    zone.dispatchEvent(new DragEvent('dragleave', { bubbles: true }));
    fixture.detectChanges();
    expect(zone.classList).not.toContain('dragover');
  });

  // A pointer still opens the picker from anywhere on the empty zone. Once
  // files are picked, the list of rows must not re-open it on every stray
  // click; adding more is Add more's. A pin. Mutations: onZoneClick's guard
  // that nothing is picked dropped; the host's click binding removed.
  it('opens the picker once for a click anywhere on the empty zone, and not from the file list', () => {
    fixture.detectChanges();
    const picker = spyOn(fileInput(), 'click');

    const empty = ['.dropzone', '.dropzone-content', '.icon-container', '.upload-icon', '.title', '.hint', '.file-type'];
    for (const selector of empty) {
      const before = picker.calls.count();
      (el().querySelector(selector) as HTMLElement).click();
      expect(picker.calls.count() - before).withContext(`picker requests from ${selector}`).toBe(1);
    }

    dropFiles([csvFile()]);
    for (const selector of ['.dropzone', '.selected-files', '.file-item', '.file-name']) {
      (el().querySelector(selector) as HTMLElement).click();
    }
    expect(picker.calls.count()).withContext('none from the file list').toBe(empty.length);
  });

  // Add more's click bubbles out through the zone to the host, as Browse's
  // does, and the input's own click after it. A pin. Mutation: onZoneClick's
  // guard that nothing is picked and its guard against a click from inside a
  // button both dropped.
  it('opens the picker once for a click on Add more', () => {
    fixture.detectChanges();
    dropFiles([csvFile()]);
    const picker = spyOn(fileInput(), 'click').and.callThrough();

    for (const selector of ['.add-more-btn', '.add-more-btn mat-icon']) {
      const before = picker.calls.count();
      const node = el().querySelector<HTMLElement>(selector);
      expect(node).withContext(selector).toBeTruthy();
      node?.click();
      expect(picker.calls.count() - before).withContext(`picker requests from ${selector}`).toBe(1);
    }
  });

  it('takes a file through the hidden input the browse button reaches', () => {
    fixture.detectChanges();
    const input = el().querySelector('input[type="file"]') as HTMLInputElement;
    const transfer = new DataTransfer();
    transfer.items.add(csvFile('picked.csv'));
    input.files = transfer.files;

    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(text('.file-name')).toBe('picked.csv');
    // The handler clears the input so the same file can be picked twice.
    expect(input.value).toBe('');
  });

  /**
   * What the pointer is told over the zone, read from the CSSOM: Karma can
   * neither hover nor press. The list's dragging class is the one CDK's drop
   * list binds while a photo is held, set here by hand; the real drags below
   * show CDK sets it.
   */
  describe('the pointer over the upload area', () => {
    /**
     * The list as it is while a photo is held: the dragging class CDK's drop
     * list binds then, set by hand, since Karma can neither hover nor press.
     * A real drag under *at a phone's width* shows CDK sets it.
     */
    function whileHeld(fn: () => void): void {
      const list = el().querySelector('.file-list') as HTMLElement;
      list.classList.add('cdk-drop-list-dragging');
      try {
        fn();
      } finally {
        list.classList.remove('cdk-drop-list-dragging');
      }
    }

    /**
     * The `cursor` each `:active` rule that styles `node` declares, as
     * declared: a selector counts when `node` matches it with every `:active`
     * taken to hold. A rule's list is split at its top-level commas only, as
     * hoverValue splits it, so a selector written inside `:is()` or `:not()`
     * is read whole.
     */
    function cursorsWhenPressed(node: Element): string[] {
      const found = new Set<string>();
      for (const { rule } of styleRules()) {
        const cursor = rule.style.getPropertyValue('cursor').trim();
        if (!cursor || !rule.selectorText.includes(':active')) continue;
        for (const selector of selectorsOf(rule.selectorText)) {
          if (selector.includes(':active') && node.matches(selector.replace(/:active/g, ':is(*)'))) found.add(cursor);
        }
      }
      return [...found];
    }

    // Mutations: the zone's own cursor kept on a zone that holds files; the
    // handle's :active rule dropped; the dragging rule written for the list
    // alone, so the rows' own default and the buttons' pointer show through.
    it('shows grab on a handle, grabbing once it is pressed and across the list while a photo is held, and no pointer on a zone that holds files', () => {
      fixture.detectChanges();
      const zone = () => el().querySelector('.dropzone') as HTMLElement;
      expect(getComputedStyle(zone()).cursor).withContext('the empty zone, which opens the picker').toBe('pointer');

      dropFiles([imageFile('first.png'), csvFile(), imageFile('second.png')]);
      expect(getComputedStyle(zone()).cursor).withContext('the zone that holds files, which opens nothing').toBe('default');
      const handle = rowOf('first.png')?.querySelector<HTMLElement>('.drag-handle') as HTMLElement;
      expect(handle).withContext('the first photo\'s handle').toBeTruthy();
      expect(getComputedStyle(handle).cursor).withContext('the handle').toBe('grab');
      expect(cursorsWhenPressed(handle)).withContext('the handle, pressed').toEqual(['grabbing']);

      whileHeld(() => {
        const across: [string, Element | null | undefined][] = [
          ['the list', el().querySelector('.file-list')],
          ['a photo\'s row', rowOf('second.png')],
          ['the CSV\'s row', rowOf('rows.csv')],
          ['a move arrow', rowOf('second.png')?.querySelector('.reorder-btn')],
          ['a remove button', rowOf('rows.csv')?.querySelector('.remove-btn')],
        ];
        for (const [what, node] of across) {
          expect(node).withContext(what).toBeTruthy();
          if (node) expect(getComputedStyle(node).cursor).withContext(`${what}, while a photo is held`).toBe('grabbing');
        }
      });
    });

    // A row that cannot move does not answer the pointer as if it could: a
    // CSV, and a photo with no other photo to change places with. Nothing
    // lifts while a photo is held either: a row CDK slides aside passes under
    // the held pointer and would flash the lift mid-glide; the slot itself
    // takes no pointer (CDK sets pointer-events: none on it). Mutations: the
    // lift keyed on .file-item alone (the CSV lifts); the
    // :not(.cdk-drop-list-dragging) clause dropped (a photo lifts while one
    // is held).
    it('lifts a row under the pointer only when it can move, and none while a photo is held', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), csvFile(), imageFile('second.png')]);
      const lift = (row: Element | undefined) => (row ? hoverValue(row, '.file-item', 'box-shadow') : null);
      const edge = (row: Element | undefined) => (row ? hoverValue(row, '.file-item', 'border-color') : null);

      expect(lift(rowOf('first.png'))).withContext('a photo of two, its shadow').toBe('var(--shadow-sm)');
      expect(edge(rowOf('first.png'))).withContext('a photo of two, its edge').toBe('var(--color-primary)');
      expect(() => lift(rowOf('rows.csv'))).withContext('the CSV, its shadow').toThrowError(/no :hover rule/);
      expect(() => edge(rowOf('rows.csv'))).withContext('the CSV, its edge').toThrowError(/no :hover rule/);
      whileHeld(() => {
        expect(() => lift(rowOf('first.png'))).withContext('a photo of two while one is held').toThrowError(/no :hover rule/);
      });

      rowOf('second.png')?.querySelector<HTMLButtonElement>('.remove-btn')?.click();
      fixture.detectChanges();
      expect(rowNames()).withContext('the rows left').toEqual(['first.png', 'rows.csv']);
      expect(() => lift(rowOf('first.png'))).withContext('a lone photo, its shadow').toThrowError(/no :hover rule/);
      expect(() => edge(rowOf('first.png'))).withContext('a lone photo, its edge').toThrowError(/no :hover rule/);
    });

    it('repaints only the empty zone under the pointer', () => {
      fixture.detectChanges();
      const zone = () => el().querySelector('.dropzone') as HTMLElement;
      const fill = () => hoverValue(zone(), '.dropzone', 'background');
      const fillAsColor = () => hoverValue(zone(), '.dropzone', 'background-color');
      const edge = () => hoverValue(zone(), '.dropzone', 'border-color');
      const drag = (type: 'dragover' | 'dragleave') => {
        zone().dispatchEvent(new DragEvent(type, { bubbles: true }));
        fixture.detectChanges();
      };

      expect(fill()).withContext('the empty zone, which opens the picker, its fill').toBe('var(--surface-hover)');
      expect(edge()).withContext('the empty zone, its edge').toBe('var(--color-primary)');

      drag('dragover');
      expect(zone().classList).withContext('the empty zone, dragged over').toContain('dragover');
      expect(fill).withContext('the dragged-over zone, whose own tint stands, its fill').toThrowError(/no :hover rule/);
      expect(fillAsColor).withContext('the dragged-over zone, its fill as a longhand').toThrowError(/no :hover rule/);
      expect(edge()).withContext('the dragged-over zone, its edge').toBe('var(--color-primary)');
      drag('dragleave');

      dropFiles([imageFile('first.png'), imageFile('second.png')]);
      const hint = el().querySelector('.multi-image-hint') as HTMLElement;
      expect(hint).withContext('the multi-image hint').toBeTruthy();
      expect(fill).withContext('the zone that holds files, which opens nothing, its fill').toThrowError(/no :hover rule/);
      expect(fillAsColor).withContext('the zone that holds files, its fill as a longhand').toThrowError(/no :hover rule/);
      expect(() => hoverValue(hint, '.multi-image-hint', 'background'))
        .withContext('the hint on the zone that holds files, its fill')
        .toThrowError(/no :hover rule/);
      expect(() => hoverValue(hint, '.multi-image-hint', 'background-color'))
        .withContext('the hint on the zone that holds files, its fill as a longhand')
        .toThrowError(/no :hover rule/);
      settleAnimations(document);
      expect(getComputedStyle(zone()).borderColor)
        .withContext('the zone that holds files, its success edge, which its own rule, as specific as the hover rule and after it, keeps under the pointer')
        .toBe(tokenValue('--color-success'));

      drag('dragover');
      settleAnimations(document);
      expect(getComputedStyle(zone()).borderColor)
        .withContext('the zone that holds files, dragged over, its edge: a drop is all that zone takes from a pointer, so the dragged-over rule, after the success edge, gives it the primary edge the empty zone takes, beside a tint of 1.12:1 in light')
        .toBe(tokenValue('--color-primary'));
      drag('dragleave');

      dropFiles([new File(['hi'], 'notes.txt', { type: 'text/plain' })]);
      expect(zone().classList).withContext('the zone that holds files, a refusal standing').toContain('error');
      drag('dragover');
      settleAnimations(document);
      expect(getComputedStyle(zone()).borderColor)
        .withContext('the zone that holds files and a refusal, dragged over, its error edge, which the error rule, as specific as the dragged-over rule and after it, keeps as it does on the empty zone')
        .toBe(tokenValue('--color-error'));
    });
  });

  describe('at a phone\'s width', () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    function narrow(widthPx: number): void {
      const host = el();
      host.style.display = 'block';
      host.style.width = `${widthPx}px`;
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
    }

    const box = (row: HTMLElement, selector: string) =>
      (row.querySelector(selector) as HTMLElement).getBoundingClientRect();

    /** The boxes of the lines `text` is laid out on, read from a Range over it. */
    const linesOf = (text: HTMLElement) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      return Array.from(range.getClientRects()).filter(line => line.width > 0);
    };

    /**
     * Where each line of `text` starts, top line first. A sentence of the
     * other direction lays a fragment apart from its line, as the full stop
     * that ends an English or a Chinese sentence under a right-to-left page,
     * so the fragments are grouped by the line they sit on and a line starts
     * at the start-most edge among them.
     */
    const lineStarts = (text: HTMLElement, direction: 'ltr' | 'rtl') => {
      const lines: { top: number; bottom: number; start: number }[] = [];
      for (const fragment of linesOf(text)) {
        const edge = direction === 'ltr' ? fragment.left : fragment.right;
        const middle = (fragment.top + fragment.bottom) / 2;
        const line = lines.find(known => middle > known.top && middle < known.bottom);
        if (!line) lines.push({ top: fragment.top, bottom: fragment.bottom, start: edge });
        else line.start = direction === 'ltr' ? Math.min(line.start, edge) : Math.max(line.start, edge);
      }
      return lines.sort((a, b) => a.top - b.top).map(line => line.start);
    };

    it('gives a multi-image row\'s name a column it reads in, and keeps the size and type inside it', () => {
      narrow(303);
      fixture.detectChanges();
      dropFiles([imageFile('e2e-109-shared.png'), imageFile('image.jpg')]);

      const rows = all('.file-item');
      expect(rows.length).withContext('the rows').toBe(2);
      for (const row of rows) {
        const name = row.querySelector('.file-name') as HTMLElement;
        const label = name.textContent?.trim();
        const info = box(row, '.file-info');
        const edges = row.getBoundingClientRect();

        expect(info.width).withContext(`${label}: the name's column`).toBeGreaterThanOrEqual(100);
        expect(textLines(name)).withContext(`${label}: the name's lines`).toBeLessThanOrEqual(2);
        for (const part of ['.file-size', '.file-type-label']) {
          expect(box(row, part).right)
            .withContext(`${label}: ${part} right edge vs the name's column`)
            .toBeLessThanOrEqual(info.right + 1);
        }
        for (const [selector, what] of [
          ['.reorder-controls', 'the arrows'],
          ['.remove-btn', 'remove'],
          ['.drag-handle', 'the handle'],
        ] as const) {
          const control = box(row, selector);
          const overlaps = control.left < info.right - 1 && control.right > info.left + 1
            && control.top < info.bottom - 1 && control.bottom > info.top + 1;
          expect(overlaps).withContext(`${label}: ${what} over the name's column`).toBeFalse();
          expect(control.left).withContext(`${label}: ${what} left edge vs the row`)
            .toBeGreaterThanOrEqual(edges.left - 1);
          expect(control.right).withContext(`${label}: ${what} right edge vs the row`)
            .toBeLessThanOrEqual(edges.right + 1);
        }
      }
    });

    // Tab reaches a row's buttons in their template order, the arrows and
    // then remove, so on screen they read in that order too: no button
    // stands before, or on a line above, the one Tab reaches before it.
    it('lays a multi-image row\'s buttons out in the order Tab reaches them', () => {
      narrow(303);
      fixture.detectChanges();
      dropFiles([imageFile('e2e-109-shared.png'), imageFile('image.jpg'), imageFile('third.png')]);

      for (const row of all('.file-item')) {
        const label = row.querySelector('.file-name')?.textContent?.trim();
        const buttons = Array.from(row.querySelectorAll<HTMLElement>('button'));
        expect(buttons.length).withContext(`${label}: the buttons`).toBe(3);
        for (let i = 1; i < buttons.length; i++) {
          const before = buttons[i - 1].getBoundingClientRect();
          const after = buttons[i].getBoundingClientRect();
          const sameLine = after.top < before.bottom - 1 && after.bottom > before.top + 1;
          const inOrder = sameLine ? after.left >= before.right - 1 : after.top >= before.bottom - 1;
          const key = (button: HTMLElement) => button.getAttribute('aria-label')?.split(':')[0];
          expect(inOrder)
            .withContext(`${label}: ${key(buttons[i])} after ${key(buttons[i - 1])}`)
            .toBeTrue();
        }
      }
    });

    // A pin. Mutation: the grid rule written outside the @container, so a
    // wide list takes it too.
    it('keeps a multi-image row on one line where the list has room', () => {
      narrow(600);
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);

      const row = all('.file-item')[0];
      const info = box(row, '.file-info');
      const controls = box(row, '.reorder-controls');
      expect(getComputedStyle(row).display).withContext('the row').toBe('flex');
      expect(controls.top < info.bottom && controls.bottom > info.top)
        .withContext('the arrows beside the name').toBeTrue();
    });

    // A pin. Mutation: the rule keyed on .file-item rather than .file-item.reorderable.
    it('leaves a lone photo\'s row on one line at a phone\'s width', () => {
      narrow(303);
      fixture.detectChanges();
      dropFiles([imageFile('e2e-109-shared.png')]);

      const row = all('.file-item')[0];
      expect(getComputedStyle(row).display).withContext('the row').toBe('flex');
      expect(box(row, '.file-info').width).withContext('the name\'s column').toBeGreaterThanOrEqual(100);
    });

    it('starts a wrapped file name at the start of its column, as its size and type are, in either direction', () => {
      narrow(303);
      fixture.detectChanges();
      const photo = 'receipt-from-the-corner-shop-on-the-high-street-photographed-twice.png';
      const sheet = 'statement-from-the-bank-on-the-high-street-for-the-whole-year.csv';
      dropFiles([imageFile(photo), imageFile('b.png'), csvFile(sheet)]);

      for (const direction of ['ltr', 'rtl'] as const) {
        el().setAttribute('dir', direction);
        const start = (edges: DOMRect) => (direction === 'ltr' ? edges.left : edges.right);
        for (const file of [photo, sheet]) {
          const row = rowOf(file) as HTMLElement;
          const column = start(box(row, '.file-info'));
          const lines = linesOf(row.querySelector('.file-name') as HTMLElement);
          expect(lines.length)
            .withContext(`${direction}, ${file}: the lines its name is laid out on, two or more, or the reading below holds however a line is aligned`)
            .toBeGreaterThanOrEqual(2);
          expect(start(box(row, '.file-meta')))
            .withContext(`${direction}, ${file}: where its size and type start, against the start of the name's column`)
            .toBeCloseTo(column, 0);
          lines.forEach((line, i) => {
            expect(start(line))
              .withContext(`${direction}, ${file}: where line ${i + 1} of ${lines.length} of its name starts, against the start of its column`)
              .toBeCloseTo(column, 0);
          });
        }
      }
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`starts each line of the photo hint above the list at the start of its text, in either direction, in ${locale}`, () => {
        const stub = TestBed.inject(TranslationService) as unknown as TranslationStub;
        const words = catalogTranslationStub(locale);
        stub.t = words.t;
        stub.currentLocale.set(words.currentLocale());
        narrow(303);
        fixture.detectChanges();
        dropFiles([imageFile('a.png'), imageFile('b.png')]);
        const hint = el().querySelector('.multi-image-hint span') as HTMLElement;
        expect(hint.textContent?.trim()).withContext('the hint, in the catalog\'s words').toBe(catalogTranslator(locale, { strict: true })('import.multiImageHint'));

        for (const direction of ['ltr', 'rtl'] as const) {
          el().setAttribute('dir', direction);
          const start = (edges: DOMRect) => (direction === 'ltr' ? edges.left : edges.right);
          const edge = start(hint.getBoundingClientRect());
          const starts = lineStarts(hint, direction);
          expect(starts.length)
            .withContext(`${direction}: the lines the hint is laid out on, two or more, or the reading below holds however a line is aligned`)
            .toBeGreaterThanOrEqual(2);
          starts.forEach((lineStart, i) => {
            expect(lineStart)
              .withContext(`${direction}: where line ${i + 1} of ${starts.length} of the hint starts, against the start of its text`)
              .toBeCloseTo(edge, 0);
          });
        }
      });
    }

    // The lifted row is drawn inside the list, where the list's query
    // reaches it, so a phone's two-line row is lifted as it lay rather than
    // squeezed onto one line at the page's end. It has no transition on its
    // transform, so it keeps up with the pointer, and it moves up and down
    // only: a sideways move leaves it where it is. The list, which CDK marks
    // as dragging, says grabbing. Mutations: the row's
    // `transition: all` back (the preview trails the pointer by 200ms);
    // the preview container attribute dropped (the preview is a one-line
    // flex row at the end of the page); the axis attribute dropped.
    it('lifts a dragged photo in its own two-line row, on the pointer and on the up-and-down axis', async () => {
      narrow(303);
      fixture.detectChanges();
      dropFiles([imageFile('e2e-109-shared.png'), imageFile('image.jpg')]);
      const list = el().querySelector('.file-list') as HTMLElement;
      const dragged = rowOf('image.jpg') as HTMLElement;
      const handle = box(dragged, '.drag-handle');
      const onto = (rowOf('e2e-109-shared.png') as HTMLElement).getBoundingClientRect();
      const left = dragged.getBoundingClientRect().left;

      await dragByHandle(fixture, 'image.jpg', 'e2e-109-shared.png', () => {
        const preview = document.querySelector<HTMLElement>('.cdk-drag-preview');
        expect(preview).withContext('the lifted row').not.toBeNull();
        if (!preview) return;
        expect(preview.parentElement).withContext('the lifted row\'s parent').toBe(list);
        expect(getComputedStyle(preview).display).withContext('the lifted row, at a 303px list').toBe('grid');
        const transitioned = getComputedStyle(preview).transitionProperty.split(',').map(part => part.trim());
        expect(transitioned).withContext('what the lifted row transitions').not.toContain('all');
        expect(transitioned).withContext('what the lifted row transitions').not.toContain('transform');
        expect(preview.querySelector('.image-number')).withContext('the lifted row\'s badge').not.toBeNull();
        expect(getComputedStyle(preview).overflow)
          .withContext('the lifted row, a popover the browser\'s own rule gives overflow auto, so its badge 6px past its corner is drawn whole')
          .toBe('visible');
        const resets = styleRules()
          .map(({ rule }) => rule)
          .filter(rule => rule.parentRule instanceof CSSLayerBlockRule && rule.parentRule.name === 'cdk-resets'
            && rule.selectorText.includes('.cdk-drag-preview') && rule.style.getPropertyValue('overflow') !== '');
        expect(resets.length)
          .withContext('CDK\'s cdk-resets rules that set the lifted row\'s overflow, taken out for the next reading')
          .toBeGreaterThan(0);
        const kept = resets.map(rule => [rule.style.getPropertyValue('overflow'), rule.style.getPropertyPriority('overflow')] as const);
        resets.forEach(rule => rule.style.removeProperty('overflow'));
        try {
          expect(getComputedStyle(preview).overflow)
            .withContext('the lifted row with CDK\'s internal reset setting no overflow, held visible by the dropzone\'s own rule over the browser\'s auto')
            .toBe('visible');
        } finally {
          resets.forEach((rule, i) => rule.style.setProperty('overflow', kept[i][0], kept[i][1]));
        }
        expect(getComputedStyle(list).cursor).withContext('the list, while the photo is held').toBe('grabbing');

        // Where the harness holds the pointer, 60px to the side.
        mouse(document, 'mousemove', handle.left + handle.width / 2 + 60, onto.top + onto.height / 2);
        expect(preview.getBoundingClientRect().left).withContext('the lifted row, moved sideways').toBeCloseTo(left, 0);
      });
    });

    // A 40px target for the handle, the app's floor; each arrow's touch
    // target held to the arrow's own 28px, since Material's 48px one reached
    // 10px over the other arrow. Mutations: the handle back to its glyph and
    // 4px padding (26px); the arrows' touch target left at Material's size.
    it('gives the drag handle a 40px box and keeps each arrow\'s touch target off the other arrow, at 303px and 600px', () => {
      narrow(303);
      fixture.detectChanges();
      dropFiles([imageFile('e2e-109-shared.png'), imageFile('image.jpg'), imageFile('third.png')]);

      for (const width of [303, 600]) {
        narrow(width);
        for (const row of all('.file-item')) {
          const label = `${width}px, ${row.querySelector('.file-name')?.textContent?.trim()}`;
          const handle = box(row, '.drag-handle');
          expect(handle.width).withContext(`${label}: the handle's width`).toBeGreaterThanOrEqual(40);
          expect(handle.height).withContext(`${label}: the handle's height`).toBeGreaterThanOrEqual(40);

          const [up, down] = Array.from(row.querySelectorAll<HTMLElement>('.reorder-btn'));
          for (const [arrow, other, what] of [[up, down, 'up'], [down, up, 'down']] as const) {
            const target = arrow.querySelector('.mat-mdc-button-touch-target')?.getBoundingClientRect();
            expect(target).withContext(`${label}: the ${what} arrow's touch target`).toBeTruthy();
            if (!target) continue;
            const own = arrow.getBoundingClientRect();
            const theOther = other.getBoundingClientRect();
            expect(target.left <= own.left + 0.5 && target.right >= own.right - 0.5
              && target.top <= own.top + 0.5 && target.bottom >= own.bottom - 0.5)
              .withContext(`${label}: the ${what} arrow's touch target covers the arrow`).toBeTrue();
            const overlaps = Math.min(target.right, theOther.right) - Math.max(target.left, theOther.left) > 0.5
              && Math.min(target.bottom, theOther.bottom) - Math.max(target.top, theOther.top) > 0.5;
            expect(overlaps).withContext(`${label}: the ${what} arrow's touch target over the other arrow`).toBeFalse();
          }
        }
      }
    });

    /**
     * Mid-drag, the rectangle of every photo still listed and of the dragged
     * photo's slot against the CSV's row: none may meet it. The lifted row is
     * left out, since it is drawn wherever the pointer holds it.
     */
    function expectPhotosOffTheCsv(listed: number): void {
      const csv = rowOf('rows.csv')?.getBoundingClientRect();
      expect(csv).withContext('the CSV\'s row, mid-drag').toBeDefined();
      if (!csv) return;
      const photos = all('.file-list > .file-item.image-file:not(.cdk-drag-placeholder):not(.cdk-drag-preview)');
      const slots = all('.file-list > .cdk-drag-placeholder');
      expect(photos.length).withContext('the photos still listed, mid-drag').toBe(listed);
      expect(slots.length).withContext('the dragged photo\'s slot, mid-drag').toBe(1);
      const drawn = [
        ...photos.map(row => [row.querySelector('.file-name')?.textContent?.trim() ?? '', row] as const),
        ...slots.map(slot => ['the slot', slot] as const),
      ];
      for (const [what, node] of drawn) {
        const r = node.getBoundingClientRect();
        const meets = Math.min(r.bottom, csv.bottom) - Math.max(r.top, csv.top) > 0
          && Math.min(r.right, csv.right) - Math.max(r.left, csv.left) > 0;
        expect(meets)
          .withContext(`${what}, drawn from ${Math.round(r.top)} to ${Math.round(r.bottom)}px, against the CSV's row from ${Math.round(csv.top)} to ${Math.round(csv.bottom)}px`)
          .toBeFalse();
      }
    }

    it('keeps every photo and the slot off the CSV\'s row while a shorter photo is dragged onto a taller one', async () => {
      narrow(303);
      fixture.detectChanges();
      const tall = 'receipt-from-the-corner-shop-on-the-high-street-photographed-twice.png';
      dropFiles([imageFile(tall), csvFile(), imageFile('b.png')]);
      const gap = parseFloat(getComputedStyle(el().querySelector('.file-list') as HTMLElement).rowGap);
      const taller = rowOf(tall)?.getBoundingClientRect().height ?? NaN;
      const shorter = rowOf('b.png')?.getBoundingClientRect().height ?? NaN;
      expect(taller - shorter)
        .withContext(`the long-named photo's row, ${taller}px, against b's, ${shorter}px: a difference past the list's ${gap}px gap, or the drag below reads nothing`)
        .toBeGreaterThan(gap);
      const list = fixture.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
      const sorts: (readonly [number, number])[] = [];
      const sorted = list.sorted.subscribe(({ previousIndex, currentIndex }) => sorts.push([previousIndex, currentIndex]));

      try {
        await dragByHandle(fixture, 'b.png', tall, () => {
          expect(sorts)
            .withContext('the places CDK moved b by among the photos, onto the long-named photo: from the second to the first, so the taller row slides down, or the reading below holds with nothing moved')
            .toEqual([[1, 0]]);
          expectPhotosOffTheCsv(1);
        });
      } finally {
        sorted.unsubscribe();
      }
    });

    it('keeps every photo and the slot off the CSV\'s row while a taller photo is dragged onto a shorter one', async () => {
      narrow(303);
      fixture.detectChanges();
      const tall = 'receipt-from-the-corner-shop-on-the-high-street-photographed-twice.png';
      dropFiles([imageFile('b.png'), csvFile(), imageFile(tall)]);
      const gap = parseFloat(getComputedStyle(el().querySelector('.file-list') as HTMLElement).rowGap);
      const taller = rowOf(tall)?.getBoundingClientRect().height ?? NaN;
      const shorter = rowOf('b.png')?.getBoundingClientRect().height ?? NaN;
      expect(taller - shorter)
        .withContext(`the long-named photo's row, ${taller}px, against b's, ${shorter}px: a difference past the list's ${gap}px gap, or the slot below, opened at b's top, ends above a CSV listed right after b, and the reading holds under any order`)
        .toBeGreaterThan(gap);
      const list = fixture.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
      const sorts: (readonly [number, number])[] = [];
      const sorted = list.sorted.subscribe(({ previousIndex, currentIndex }) => sorts.push([previousIndex, currentIndex]));

      try {
        await dragByHandle(fixture, tall, 'b.png', () => {
          expect(sorts)
            .withContext('the places CDK moved the long-named photo by among the photos, onto b: from the second to the first, so its slot opens at b\'s top, or the reading below holds with nothing moved')
            .toEqual([[1, 0]]);
          expectPhotosOffTheCsv(1);
        });
      } finally {
        sorted.unsubscribe();
      }
    });

    it('keeps every photo and the slot off the CSV\'s row while a photo jumps two rows in one move', async () => {
      narrow(303);
      fixture.detectChanges();
      dropFiles([imageFile('a.png'), imageFile('b.png'), csvFile(), imageFile('c.png')]);
      const list = fixture.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
      const sorts: (readonly [number, number])[] = [];
      const sorted = list.sorted.subscribe(({ previousIndex, currentIndex }) => sorts.push([previousIndex, currentIndex]));

      try {
        await dragByHandle(fixture, 'c.png', 'a.png', () => {
          expect(sorts)
            .withContext('the places CDK moved c by among the photos, in the one move onto a: from the third to the first, past two rows')
            .toEqual([[2, 0]]);
          expectPhotosOffTheCsv(2);
        });
      } finally {
        sorted.unsubscribe();
      }
    });
  });

  describe('colours, as painted', () => {
    const THEMES = ['light', 'dark'] as const;

    // A glyph is a graphic, so its floor is 3:1 (WCAG 1.4.11). An image never
    // reaches the wrapper: it gets a thumbnail (the case above).
    it('paints a CSV\'s and a PDF\'s icon in a status token at 3:1 or better on its wrapper, in both themes', () => {
      fixture.detectChanges();
      dropFiles([csvFile('rows.csv'), new File(['%PDF'], 'statement.pdf', { type: 'application/pdf' })]);
      const [csv, pdf] = all('.file-icon-wrapper mat-icon');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(csv, '--color-success-text', `${theme} CSV icon`, 3);
          expectPainted(pdf, '--color-error-text', `${theme} PDF icon`, 3);
        });
      }
    });

    /**
     * The upload glyph sits on its own pulsing bubble, a gradient between
     * two tints that the walk up the parents cannot see. Each end of it is
     * laid on the glyph's container in turn, at full strength, over the zone
     * as the pointer leaves it and as the zone's own :hover rule paints it.
     */
    it('holds the upload glyph at 3:1 or better over either end of its bubble, at rest and hovered, in both themes', () => {
      fixture.detectChanges();
      const zone = el().querySelector('.dropzone') as HTMLElement;
      const container = el().querySelector('.icon-container') as HTMLElement;
      const glyph = el().querySelector('.upload-icon') as HTMLElement;
      const bubble = el().querySelector('.icon-bg') as HTMLElement;
      const hovered = hoverValue(zone, '.dropzone', 'background');
      expect(hovered).withContext('the hover rule').toBe('var(--surface-hover)');

      for (const theme of THEMES) {
        withTheme(theme, () => {
          const stops = getComputedStyle(bubble).backgroundImage.match(/(?:rgba?|color)\([^()]*\)/g) ?? [];
          expect(stops.length)
            .withContext(`${theme} the bubble's two ends, each laid on the glyph's container in turn at full strength: the bubble is a sibling's gradient under the glyph, which a walk up its parents never reads`)
            .toBe(2);
          for (const zoneFill of ['', hovered]) {
            zone.style.background = zoneFill;
            try {
              for (const stop of stops) {
                container.style.backgroundColor = stop;
                expectPainted(glyph, '--color-primary-text', `${theme} glyph ${zoneFill ? 'hovered' : 'at rest'} over ${stop}`, 3);
              }
            } finally {
              container.style.backgroundColor = '';
              zone.style.background = '';
            }
          }
        });
      }
    });

    // The message sits on its banner's 10% error tint over whatever is below
    // the zone, not on a card, and the zone fades between its states, so the
    // page is settled first.
    it('reads a refused file\'s message in --color-error-text at AA on its banner, in both themes', () => {
      fixture.detectChanges();
      dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(el().querySelector('.error-banner .error-message'), '--color-error-text', `${theme} message`);
        });
      }
    });

    // A glyph, held here to text's 4.5:1 rather than a graphic's 3:1: that is
    // the bar docs/accessibility.md sets for a glyph at rest, since Karma
    // serves no icon font and axe scores the ligature as text, at 4.5:1. The
    // error fill read 3.04:1 on the banner's tint in light. The glyph takes
    // the message's text step, as the review step's notices take the
    // warning's.
    it('paints a refused file\'s glyph in --color-error-text at text\'s 4.5:1 on its banner, as axe scores its ligature, in both themes', () => {
      fixture.detectChanges();
      dropFiles([new File(['x'], 'notes.txt', { type: 'text/plain' })]);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(el().querySelector('.error-banner mat-icon'), '--color-error-text', `${theme} glyph`);
        });
      }
    });

    it('paints the multi-image hint\'s icon in --color-ai at 3:1 and its text at AA, in both themes', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);
      const hint = el().querySelector('.multi-image-hint') as HTMLElement;

      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(hint.querySelector('mat-icon'), '--color-ai', `${theme} hint icon`, 3);
          expectPainted(hint.querySelector('span'), '--text-primary', `${theme} hint text`);
        });
      }
    });

    it('keeps the multi-image hint 8% --color-ai over the zone\'s own fill at rest and dragged over, the two fills a zone that holds files paints, in both themes', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);
      const zone = el().querySelector('.dropzone') as HTMLElement;
      const hint = el().querySelector('.multi-image-hint') as HTMLElement;
      const label = hint.querySelector('span') as HTMLElement;
      const drag = (type: 'dragover' | 'dragleave') => {
        zone.dispatchEvent(new DragEvent(type, { bubbles: true }));
        fixture.detectChanges();
      };
      const states = [
        { name: 'at rest, as under the pointer', enter: () => undefined, leave: () => undefined },
        { name: 'dragged over', enter: () => drag('dragover'), leave: () => drag('dragleave') },
      ];

      for (const theme of THEMES) {
        withTheme(theme, () => {
          const ai = channels(tokenValue('--color-ai')).rgb;
          for (const state of states) {
            state.enter();
            try {
              const under = paintedBackground(zone);
              const painted = paintedBackground(hint);
              painted.forEach((value, i) => {
                expect(Math.abs(value - (0.08 * ai[i] + 0.92 * under[i])))
                  .withContext(`${theme} hint ${state.name}, channel ${i}`)
                  .toBeLessThanOrEqual(1);
              });
              expect(ratio(paintedColor(label), painted))
                .withContext(`${theme} hint text ${state.name}`)
                .toBeGreaterThanOrEqual(4.5);
            } finally {
              state.leave();
            }
          }
        });
      }
    });

    /**
     * A row's move arrows, drag handle and remove button are glyphs, owed a
     * graphic's 3:1 (WCAG 1.4.11). Karma serves no icon font, so axe scores
     * each ligature as text, and a resting glyph is held to text's 4.5:1
     * here as elsewhere. A fade by opacity would leave the handle at 2.3:1,
     * so each rests at full strength in --text-muted. An arrow with nowhere
     * to move is disabled, which no contrast bar covers (WCAG 1.4.3, and axe
     * skips it), and stays fainter than one that moves.
     */
    it('rests a two-photo pick\'s move arrows, drag handles and remove buttons in --text-muted at AA on the row, in both themes', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);
      const [first, second] = all('.file-item');
      const icon = (control: Element | null | undefined) => control?.querySelector<HTMLElement>('mat-icon') ?? null;
      const contrast = (glyph: HTMLElement) => ratio(paintedColor(glyph), paintedBackground(glyph));
      const [firstUp, firstDown] = arrows(0);
      const [secondUp, secondDown] = arrows(1);
      expect([firstUp?.disabled, firstDown?.disabled, secondUp?.disabled, secondDown?.disabled])
        .withContext('the arrows with nowhere to move')
        .toEqual([true, false, false, true]);

      const resting: [string, HTMLElement | null][] = [
        ['the first photo\'s down arrow', icon(firstDown)],
        ['the second photo\'s up arrow', icon(secondUp)],
        ['the first photo\'s drag handle', icon(first.querySelector('.drag-handle'))],
        ['the second photo\'s drag handle', icon(second.querySelector('.drag-handle'))],
        ['the first photo\'s remove button', icon(first.querySelector('.remove-btn'))],
        ['the second photo\'s remove button', icon(second.querySelector('.remove-btn'))],
      ];
      const disabled: [string, HTMLElement, HTMLElement][] = [
        ['the first photo\'s up arrow', icon(firstUp) as HTMLElement, icon(firstDown) as HTMLElement],
        ['the second photo\'s down arrow', icon(secondDown) as HTMLElement, icon(secondUp) as HTMLElement],
      ];

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const [label, glyph] of resting) {
            expectPainted(glyph, '--text-muted', `${theme} ${label} at rest`);
          }
          for (const [label, glyph, moving] of disabled) {
            expect(contrast(glyph))
              .withContext(`${theme} ${label}, disabled, against the arrow that moves`)
              .toBeLessThan(contrast(moving));
          }
        });
      }
    });

    /**
     * Under the pointer each control takes a colour of its own: the arrows
     * and the handle --text-primary, the remove button the error colour.
     * Karma cannot hover, so each :hover rule's colour is set on what it
     * styles and the glyph is measured against itself at rest. A hovered
     * glyph is held to a graphic's 3:1; axe never hovers.
     */
    it('turns a hovered move arrow and drag handle --text-primary and a hovered remove button --color-error, apart from their resting colour, in both themes', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);
      const row = all('.file-item')[1];
      const arrow = row.querySelector<HTMLElement>('.reorder-btn:not(:disabled)') as HTMLElement;
      const handle = row.querySelector<HTMLElement>('.drag-handle mat-icon') as HTMLElement;
      const remove = row.querySelector<HTMLElement>('.remove-btn') as HTMLElement;
      const controls = [
        { label: 'move arrow', styled: arrow, glyph: arrow.querySelector<HTMLElement>('mat-icon') as HTMLElement, hovered: hoverValue(arrow, '.reorder-btn', 'color') },
        { label: 'drag handle', styled: handle, glyph: handle, hovered: hoverValue(handle, '.drag-handle', 'color') },
        { label: 'remove button', styled: remove, glyph: remove.querySelector<HTMLElement>('mat-icon') as HTMLElement, hovered: hoverValue(remove, '.remove-btn', 'color') },
      ];
      expect(controls.map(({ hovered }) => hovered))
        .withContext('the arrow\'s, the handle\'s and the remove button\'s hover rules')
        .toEqual(['var(--text-primary)', 'var(--text-primary)', 'var(--color-error)']);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          for (const { label, styled, glyph, hovered } of controls) {
            const resting = paintedColor(glyph);
            styled.style.color = hovered;
            try {
              const shown = paintedColor(glyph);
              expect(shown).withContext(`${theme} the ${label} hovered, against itself at rest`).not.toEqual(resting);
              expect(ratio(shown, paintedBackground(glyph)))
                .withContext(`${theme} the ${label} hovered, on the row`)
                .toBeGreaterThanOrEqual(3);
            } finally {
              styled.style.color = '';
            }
          }
        });
      }
    });

    // A lone file's row has no arrows or handle; its remove button rests as a
    // photo's does, and its name, size and type read at text's bar.
    it('rests a lone file\'s remove button in --text-muted at AA, and reads its name, size and type at AA, in both themes', () => {
      fixture.detectChanges();
      dropFiles([csvFile('rows.csv')]);
      const row = all('.file-item')[0];

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(row.querySelector<HTMLElement>('.remove-btn mat-icon'), '--text-muted', `${theme} the remove button at rest`);
          expectPainted(row.querySelector<HTMLElement>('.file-name'), '--text-primary', `${theme} the name`);
          expectPainted(row.querySelector<HTMLElement>('.file-size'), '--text-muted', `${theme} the size`);
          expectPainted(row.querySelector<HTMLElement>('.file-type-label'), '--text-muted', `${theme} the type`);
        });
      }
    });

    /**
     * The slot a dragged photo will land in is an empty outline, dashed in
     * the primary's text step, which a graphic's 3:1 holds on the zone it
     * shows through: at rest, as under a finger, and hovered, as under a
     * mouse. The lifted row carries the overlay shadow and the same edge.
     * Mutations: the slot back to a faded copy of the row (0.3 opacity on
     * --surface-hover); the 0.3 opacity alone, on the clear fill; the
     * preview's edge left --border-primary.
     */
    it('outlines a dragged photo\'s slot, empty and dashed, in --color-primary-text at 3:1 on the zone, and edges the lifted row alike over the overlay shadow, in the four palettes', async () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);
      const zone = el().querySelector('.dropzone') as HTMLElement;

      await dragByHandle(fixture, 'second.png', 'first.png', () => {
        const slot = el().querySelector<HTMLElement>('.file-list > .cdk-drag-placeholder');
        const preview = document.querySelector<HTMLElement>('.cdk-drag-preview');
        expect(slot).withContext('the slot').not.toBeNull();
        expect(preview).withContext('the lifted row').not.toBeNull();
        if (!slot || !preview) return;

        for (const { name, classes } of PALETTES) {
          inPalette(classes, () => {
            settleAnimations(document);
            const edge = tokenValue('--color-primary-text');
            const outline = getComputedStyle(slot);
            expect(outline.borderStyle).withContext(`${name}: the slot's edge`).toBe('dashed');
            expect(outline.borderColor).withContext(`${name}: the slot's edge colour`).toBe(edge);
            expect(getComputedStyle(slot.querySelector('.file-name') as HTMLElement).visibility)
              .withContext(`${name}: the slot's file name`).toBe('hidden');
            // The edge is read as painted: for the reading the slot takes the
            // edge's colour as its text colour, so paintedColor composites
            // that colour's alpha, the slot's own opacity and every
            // ancestor's over the zone. A faded slot on a clear fill still
            // shows the zone through, so what is under it cannot catch the
            // fade; only the edge's own reading can.
            const drawn = outline.borderColor;
            const state = 'at rest, as under a finger or a mouse';
            slot.style.color = drawn;
            try {
              const under = paintedBackground(slot);
              expect(under).withContext(`${name}, ${state}: what shows through the slot`).toEqual(paintedBackground(zone));
              expect(ratio(paintedColor(slot), under))
                .withContext(`${name}, ${state}: the slot's edge on the zone`)
                .toBeGreaterThanOrEqual(3);
            } finally {
              slot.style.color = '';
            }

            const lifted = getComputedStyle(preview);
            expect(lifted.boxShadow).withContext(`${name}: the lifted row's shadow`)
              .toBe(tokenValue('--shadow-overlay', 'box-shadow'));
            expect(lifted.borderColor).withContext(`${name}: the lifted row's edge colour`).toBe(edge);
          });
        }
      });
    });

    // The rest of a photo's row reads in tokens that clear text's bar; the
    // closest is the type chip on its own --surface-hover fill, 4.6:1 in dark.
    it('reads a photo row\'s name, size, type and number at AA, in both themes', () => {
      fixture.detectChanges();
      dropFiles([imageFile('first.png'), imageFile('second.png')]);
      const row = all('.file-item')[0];

      for (const theme of THEMES) {
        withTheme(theme, () => {
          settleAnimations(document);
          expectPainted(row.querySelector<HTMLElement>('.file-name'), '--text-primary', `${theme} the name`);
          expectPainted(row.querySelector<HTMLElement>('.file-size'), '--text-muted', `${theme} the size`);
          expectPainted(row.querySelector<HTMLElement>('.file-type-label'), '--text-muted', `${theme} the type`);
          expectPainted(row.querySelector<HTMLElement>('.image-number'), '--text-inverse', `${theme} the number`);
        });
      }
    });
  });
});
