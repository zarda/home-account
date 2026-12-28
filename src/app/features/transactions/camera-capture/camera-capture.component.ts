import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';

import { CaptureStatus } from '../../../models';
import { AIImportService } from '../../../core/services/ai-import.service';
import { AIStrategyService } from '../../../core/services/ai-strategy.service';
import { parseAIError } from '../../../core/utils/ai-error.utils';
import { aiFailureLine, queuedReceiptLine } from '../../../core/utils/import-review.utils';
import { PwaService } from '../../../core/services/pwa.service';
import { OfflineQueueService } from '../../../core/services/offline-queue.service';
import { TranslationService } from '../../../core/services/translation.service';
import { DuplicateDetectionService } from '../../../core/services/duplicate-detection.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { DialogHeaderComponent } from '../../../shared/components/dialog-header/dialog-header.component';
import { compressImage as compressImageUtil } from '../../../shared/utils/image-compression';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from '../../../core/services/notification.service';
import { LLM_PROVIDER_NAMES } from '../../../core/config/llm-providers';
import { ReceiptAttempt, ReceiptAttemptService } from '../../../core/services/receipt-attempt.service';
import { FocusContext, dropRepeatsOfHeldKey, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';

interface CapturedImage {
  id: string;
  file: File;
  previewUrl: string;
  compressedFile?: File;
}

/**
 * Takes or picks receipt photos and reads them, on the device or through the
 * cloud provider, or queues them while offline.
 *
 * The camera and the library are two file inputs, because `multiple` and
 * `capture` do not combine reliably on mobile browsers: the camera stays
 * single-shot, and several photos are picked through the library's input,
 * which carries no capture attribute.
 *
 * A photo's drag handle sits on a 60% black veil that never fades at rest:
 * over a white receipt only the veil holds the white glyph at 5.74:1, and a
 * phone has no hover to bring a faded one back.
 */
@Component({
  selector: 'app-camera-capture',
  standalone: true,
  imports: [
    LoadingSpinnerComponent,
    DialogHeaderComponent,
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatMenuModule,
    DragDropModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './camera-capture.component.html',
  styleUrl: './camera-capture.component.scss',
})
export class CameraCaptureComponent implements OnInit, OnDestroy {
  private notifications = inject(NotificationService);
  private dialogRef = inject(MatDialogRef<CameraCaptureComponent>);
  private importService = inject(AIImportService);
  private strategyService = inject(AIStrategyService);
  private pwaService = inject(PwaService);
  private offlineQueue = inject(OfflineQueueService);
  private translationService = inject(TranslationService);
  private duplicateService = inject(DuplicateDetectionService);
  private router = inject(Router);
  private receiptAttempts = inject(ReceiptAttemptService);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  private readonly t = (key: string, params?: Record<string, string | number>) => this.translationService.t(key, params);

  /** Support for multiple captured images */
  capturedImages = signal<CapturedImage[]>([]);
  isProcessing = signal(false);
  processingStatus = signal<CaptureStatus | null>(null);
  error = signal<string | null>(null);

  /**
   * PwaService's answer, read as the dialog opens: on an iPhone or iPad that
   * has not installed the app, the capture area suggests adding it to the Home
   * Screen for the camera.
   */
  isIOS = signal(false);
  isStandalone = signal(false);

  /**
   * Connectivity comes straight from PwaService.
   *
   * The local copy this replaced was fed by window listeners the component
   * could not remove — `.bind(this)` returns a new function every call, so
   * removeEventListener never matched what had been registered and every
   * opened dialog left a live pair behind. It also read `navigator.onLine`,
   * which reports a network interface rather than a usable connection, so on a
   * captive portal this screen went on believing it was online while
   * PwaService's reachability probe knew better.
   */
  isOnline = this.pwaService.isOnline;

  /**
   * True once a photo is held: the dialog then shows the photos, Retake and
   * the process button in place of the capture area and Cancel.
   */
  hasImages = computed(() => this.capturedImages().length > 0);
  imageCount = computed(() => this.capturedImages().length);
  canAddMore = computed(() => this.capturedImages().length < this.MAX_IMAGES);

  /**
   * The capture step's line, resolved from the name this component set.
   *
   * A switch of literal keys rather than a lookup table, for the same reason
   * as the wizard's processingStepText (ADR 0118): check-i18n.mjs walks
   * literal `t(` arguments and is blind to a key held in a variable.
   */
  processingStatusText = computed(() => {
    const status = this.processingStatus();
    switch (status?.name) {
      case 'analyzing': return this.translationService.t('ai.scanning');
      case 'processingImages': return this.translationService.t('import.processingMultipleImages', { count: status.count });
      case 'queueing': return this.translationService.t('import.savingForLater');
      default: return '';
    }
  });

  /** The mode line while offline. */
  offlineModeText = computed(() =>
    queuedReceiptLine(this.t, this.t('import.offlineMode'), this.strategyService.preferences().autoSync)
  );

  /** Show if a cloud provider is available and will be used */
  willUseCloudAI = computed(() => {
    if (!this.isOnline()) return false;
    return this.strategyService.canUseCloud();
  });

  /**
   * The provider the chip names, as it brands itself.
   *
   * The chip used to say "Gemini Vision" whenever any provider was configured,
   * so a user running only OpenAI or Claude was told the wrong thing about
   * where their receipt was going. Brand names are not translated.
   */
  cloudProviderLabel = computed(() => {
    const provider = this.strategyService.receiptProvider();
    return provider ? LLM_PROVIDER_NAMES[provider] : '';
  });

  /** Show if native OCR is available (iOS) */
  willUseNativeAI = computed(() => this.strategyService.canUseNative());

  /** Legacy single image support for backward compatibility */
  capturedImage = computed(() => {
    const images = this.capturedImages();
    return images.length > 0 ? images[0].file : null;
  });

  previewUrl = computed(() => {
    const images = this.capturedImages();
    return images.length > 0 ? images[0].previewUrl : null;
  });

  /** Image compression settings for iOS */
  readonly MAX_IMAGES = 10;
  private readonly MAX_IMAGE_SIZE = 1920;
  private readonly JPEG_QUALITY = 0.85;

  ngOnInit(): void {
    this.isIOS.set(this.pwaService.isIOS());
    this.isStandalone.set(this.pwaService.isStandalone());
  }

  ngOnDestroy(): void {
    this.capturedImages().forEach(img => {
      URL.revokeObjectURL(img.previewUrl);
    });
  }

  async onImageCaptured(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);

    if (files.length > 0) {
      const room = Math.max(0, this.MAX_IMAGES - this.capturedImages().length);
      const accepted = files.slice(0, room);
      this.error.set(
        accepted.length < files.length
          ? this.translationService.t('import.maxPhotosReached', { count: this.MAX_IMAGES })
          : null
      );

      if (accepted.length > 0) {
        for (const file of accepted) {
          await this.addCapturedImage(file);
        }
      }
    }

    input.value = '';
  }

  private async addCapturedImage(file: File): Promise<void> {
    const id = `img_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    try {
      const compressedFile = await this.compressImage(file);
      this.capturedImages.update(images => [...images, {
        id,
        file: compressedFile,
        previewUrl: URL.createObjectURL(compressedFile),
        compressedFile,
      }]);
    } catch (err) {
      console.error('Image compression error:', err);
      this.capturedImages.update(images => [...images, {
        id,
        file,
        previewUrl: URL.createObjectURL(file),
      }]);
    }
  }

  /**
   * Compress image for optimal processing performance.
   * This is especially important on iOS where camera images can be very large.
   */
  private compressImage(file: File): Promise<File> {
    return compressImageUtil(file, {
      maxDimension: this.MAX_IMAGE_SIZE,
      quality: this.JPEG_QUALITY,
    });
  }

  /**
   * The remove pressed goes with its photo, and a focused button taken out of
   * the page drops focus to the page itself; the last photo's remove takes
   * every photo's controls with it. So when focus stood in the photos as the
   * remove was pressed, it goes on to the remove of the photo that takes this
   * one's place, else of the photo before it, and to Take Photo, back with the
   * empty capture area, once no photo is left, as the upload area's remove
   * hands it on. Whether it did is read before the list changes, and the
   * landing is made only if the render finds focus dropped: focus on a control
   * still shown stays. A tap on WebKit, or a click in Safari, presses the
   * remove without focusing it, so nothing moves.
   */
  removeImage(imageId: string): void {
    const held = this.focus.host.querySelector('.image-grid')?.contains(document.activeElement) ?? false;
    const listed = this.capturedImages();
    const at = listed.findIndex(img => img.id === imageId);
    const neighbour = at < 0 ? undefined : (listed[at + 1] ?? listed[at - 1]);
    this.capturedImages.update(images => {
      const imageToRemove = images.find(img => img.id === imageId);
      if (imageToRemove) {
        URL.revokeObjectURL(imageToRemove.previewUrl);
      }
      return images.filter(img => img.id !== imageId);
    });
    if (at < 0 || !held) return;

    const landing = neighbour ? this.capturedImages().indexOf(neighbour) : -1;
    focusWhenRendered(this.focus, [
      ...(landing >= 0 ? [`[data-photo="${landing}"] .remove-btn`] : []),
      '.capture-button',
    ], { onlyIfDropped: true });
  }

  moveImageUp(index: number): void {
    if (index <= 0) return;
    this.capturedImages.update(images => {
      const newImages = [...images];
      [newImages[index - 1], newImages[index]] = [newImages[index], newImages[index - 1]];
      return newImages;
    });
    this.followMovedPhoto(index - 1);
  }

  moveImageDown(index: number): void {
    const images = this.capturedImages();
    if (index >= images.length - 1) return;
    this.capturedImages.update(imgs => {
      const newImages = [...imgs];
      [newImages[index], newImages[index + 1]] = [newImages[index + 1], newImages[index]];
      return newImages;
    });
    this.followMovedPhoto(index + 1);
  }

  /**
   * A photo's moves stand in a menu its tile opens, as the upload area's
   * rows have them (`FileDropzoneComponent.swapWithPhoto`): Move up and Move
   * down, each disabled at its end, in place of two arrow buttons a tile.
   * The menu takes focus while it is open and returns it to the button it
   * was opened from as it closes, and that button moves with its photo. So
   * the hand-off acts only when the render that moves the photo drops that
   * focus to the page, and then puts it back on the moved photo's menu
   * button, now at `at`. The repeats of a held key are dropped here for the
   * reason they are there: an Enter held on an item would go on to press the
   * button the menu returned focus to, and move the photo again.
   */
  private followMovedPhoto(at: number): void {
    dropRepeatsOfHeldKey(this.focus);
    focusWhenRendered(this.focus, `[data-photo="${at}"] .move-menu-btn`, { onlyIfDropped: true });
  }

  onImageDrop(event: CdkDragDrop<CapturedImage[]>): void {
    this.capturedImages.update(images => {
      const newImages = [...images];
      moveItemInArray(newImages, event.previousIndex, event.currentIndex);
      return newImages;
    });
  }

  retake(): void {
    this.capturedImages().forEach(img => {
      URL.revokeObjectURL(img.previewUrl);
    });
    this.capturedImages.set([]);
    this.error.set(null);
  }

  async processImage(): Promise<void> {
    const images = this.capturedImages();
    if (images.length === 0) return;

    this.isProcessing.set(true);
    this.error.set(null);

    const files = images.map(img => img.compressedFile || img.file);
    const attempt = this.receiptAttempts.begin('camera', 'receipt_image', files);

    try {
      if (!this.pwaService.isOnline()) {
        await this.queueForLaterProcessing(files, attempt);
        return;
      }

      if (!this.strategyService.canUseCloud() && !this.strategyService.canUseNative()) {
        this.error.set(this.translationService.t('import.errorNoProvider'));
        attempt.failed('no_provider');
        return;
      }

      const multiImage = files.length > 1;
      this.processingStatus.set(
        multiImage ? { name: 'processingImages', count: files.length } : { name: 'analyzing' }
      );

      try {
        const strategyResult = await this.strategyService.processMultipleImages(files);

        if (strategyResult.transactions.length === 0) {
          const result = await this.importService.importFromMultipleImages(files);
          this.handleImportResult(result, files.length, attempt);
          return;
        }

        const importResult = await this.convertStrategyResult(strategyResult, files);
        this.handleImportResult(importResult, files.length, attempt);
      } catch (strategyErr) {
        console.warn('[Camera] Strategy processing failed, falling back:', strategyErr);
        const result = await this.importService.importFromMultipleImages(files);
        this.handleImportResult(result, files.length, attempt);
      }
    } catch (err) {
      this.error.set(this.describeError(err));
      attempt.failed(err);
    } finally {
      this.isProcessing.set(false);
      this.processingStatus.set(null);
    }
  }

  /**
   * Turn a failure into something worth reading.
   *
   * The classifier the import wizard reads decides which failures have a line
   * in the user's language (the sentinel codes, a rejected key, an answer cut
   * short); anything else is a provider's own wording, which cannot be
   * translated and is shown as-is.
   */
  private describeError(err: unknown): string {
    const key = parseAIError(err).messageKey;
    if (key) {
      return aiFailureLine(this.t, key, this.strategyService.preferences().autoSync);
    }
    const raw = err instanceof Error ? err.message : '';
    return raw || this.translationService.t('import.errorProcessingFailed');
  }

  /**
   * Queue images for later processing when offline.
   */
  private async queueForLaterProcessing(files: File[], attempt: ReceiptAttempt): Promise<void> {
    this.processingStatus.set({ name: 'queueing' });

    try {
      for (const file of files) {
        await this.offlineQueue.queueImage(file);
      }

      const { autoSync } = this.strategyService.preferences();
      const message = queuedReceiptLine(this.t, this.t('import.queuedForLater', { count: files.length }), autoSync);
      if (autoSync) {
        this.notifications.success(message);
      } else {
        this.notifications.success(message, { durationMs: NOTIFICATION_DURATION_MS.success + NOTICE_MS_PER_EXTRA_SENTENCE });
      }

      attempt.queued();
      this.dialogRef.close({ success: true, queued: true, count: files.length });
    } catch {
      this.error.set(this.translationService.t('import.errorQueueWrite'));
      attempt.failed('queue_write');
    } finally {
      this.isProcessing.set(false);
      this.processingStatus.set(null);
    }
  }

  /**
   * Convert strategy service result to import result format.
   *
   * The rows come from the same converter the wizard uses, so currencyFellBack,
   * location, receiptCountry and the currency offer survive into the review
   * card; this dialog's own copy used to drop every one of them.
   *
   * The strategy path never goes through the wizard's import doors, so the
   * rows get the duplicate check those doors run before review.
   */
  private async convertStrategyResult(
    strategyResult: import('../../../core/services/ai-strategy.service').ProcessingResult,
    files: File[]
  ): Promise<import('../../../models').ImportResult> {
    const transactions = this.importService.convertStrategyResultToCategories(strategyResult);

    const duplicates = await this.duplicateService.checkDuplicates(transactions);
    const marked = this.duplicateService.markDuplicates(transactions, duplicates);

    return {
      source: 'image',
      fileType: 'receipt_image',
      fileName: files.length === 1 ? files[0].name : `${files.length} images`,
      fileSize: files.reduce((sum, f) => sum + f.size, 0),
      transactions: marked,
      confidence: strategyResult.confidence,
      warnings: [],
      duplicates,
      sourceFiles: files,
      ...(strategyResult.diagnostics ? { diagnostics: strategyResult.diagnostics } : {}),
    };
  }

  /**
   * Handle import result - navigate to review page or show error.
   */
  private handleImportResult(
    result: import('../../../models').ImportResult,
    imageCount: number,
    attempt: ReceiptAttempt
  ): void {
    if (result.transactions.length === 0) {
      this.error.set(this.translationService.t('import.noTransactionsInImages', { count: imageCount }));
      this.isProcessing.set(false);
      attempt.failed('nothing_extracted');
      return;
    }

    attempt.succeeded(result);
    this.dialogRef.close({ success: true, result });
    this.router.navigate(['/import/file'], {
      onSameUrlNavigation: 'reload',
      state: {
        importResult: result,
        fromCamera: true,
        door: 'camera',
        multiImage: imageCount > 1,
      }
    });
  }

  cancel(): void {
    this.capturedImages().forEach(img => {
      URL.revokeObjectURL(img.previewUrl);
    });
    this.dialogRef.close();
  }
}
