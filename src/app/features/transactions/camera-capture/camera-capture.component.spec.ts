import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CameraCaptureComponent } from './camera-capture.component';
import { AIImportService } from '../../../core/services/ai-import.service';
import { AIStrategyService } from '../../../core/services/ai-strategy.service';
import { ReceiptAttempt, ReceiptAttemptService } from '../../../core/services/receipt-attempt.service';
import { PwaService } from '../../../core/services/pwa.service';
import { OfflineQueueService } from '../../../core/services/offline-queue.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { TranslationService } from '../../../core/services/translation.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  AI_CLOUD_UNAVAILABLE,
  AI_NO_PROVIDER,
  AI_QUEUE_WRITE_FAILED,
  AI_QUEUE_WRITE_PARTIAL,
  AI_QUEUED_OFFLINE,
} from '../../../core/utils/ai-error.utils';
import { ImportResult } from '../../../models';
import { ProcessingResult } from '../../../core/services/ai-strategy.service';
import { NOTIFICATION_DURATION_MS, NotificationService } from '../../../core/services/notification.service';
import { DuplicateDetectionService } from '../../../core/services/duplicate-detection.service';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  expectBusyArcRecorded,
  expectBusyControl,
  accessibleName,
  catalogTranslator,
  channels,
  echoKey,
  expectPainted,
  expectTapsWithin,
  inPalette,
  keepThePageWhereFound,
  PALETTES,
  paintedBackground,
  paintedColor,
  pressKey,
  provideNoMotion,
  ratio,
  styleRules,
  textLines,
  withTheme,
  actionRowLook,
  expectSharedRow,
  expectStacked,
  readDialogActions,
  stackedLook,
  expectEdgeFirmInHighContrast,
  expectActionWordsHeld,
} from '../../../core/services/testing';

function attemptStub() {
  const handle = jasmine.createSpyObj<ReceiptAttempt>('ReceiptAttempt', ['succeeded', 'failed', 'queued']);
  const service = jasmine.createSpyObj<ReceiptAttemptService>('ReceiptAttemptService', ['begin']);
  service.begin.and.returnValue(handle);
  return { service, handle };
}

describe('CameraCaptureComponent', () => {
  let importService: jasmine.SpyObj<AIImportService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let strategyService: jasmine.SpyObj<AIStrategyService>;
  let pwaService: jasmine.SpyObj<PwaService>;
  let offlineQueue: jasmine.SpyObj<OfflineQueueService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let translationService: jasmine.SpyObj<TranslationService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<CameraCaptureComponent>>;
  let router: jasmine.SpyObj<Router>;
  let duplicateService: jasmine.SpyObj<DuplicateDetectionService>;
  let attempts: ReturnType<typeof attemptStub>;

  const importResult: ImportResult = {
    source: 'image', fileType: 'receipt_image', fileName: 'a.jpg', fileSize: 1,
    transactions: [{ id: 't1', description: 'X', amount: 1, currency: 'USD', date: new Date(), type: 'expense', suggestedCategoryId: 'other_expense', categoryConfidence: 1, isDuplicate: false, selected: true }],
    confidence: 1, warnings: [], duplicates: [],
  };

  function file(name = 'r.jpg') {
    return new File(['x'], name, { type: 'image/jpeg' });
  }

  function build() {
    const fixture = TestBed.createComponent(CameraCaptureComponent);
    fixture.componentInstance.ngOnInit();
    return fixture;
  }

  beforeEach(async () => {
    spyOn(URL, 'createObjectURL').and.returnValue('blob:fake');
    spyOn(URL, 'revokeObjectURL');

    importService = jasmine.createSpyObj('AIImportService', ['importFromImage', 'importFromMultipleImages', 'convertStrategyResultToCategories']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    importService.importFromImage.and.resolveTo(importResult);
    importService.importFromMultipleImages.and.resolveTo(importResult);
    importService.convertStrategyResultToCategories.and.callFake((result: ProcessingResult) =>
      result.transactions.map((tx, i) => ({
        id: `row-${i}`, description: tx.description, amount: tx.amount, currency: tx.currency,
        date: tx.date, type: tx.type, suggestedCategoryId: tx.suggestedCategoryId ?? 'other_expense',
        categoryConfidence: tx.confidence, isDuplicate: false, selected: true,
        ...(tx.currencyFellBack ? { currencyFellBack: true } : {}),
        ...(tx.receiptCountry ? { receiptCountry: tx.receiptCountry } : {}),
      })));
    strategyService = jasmine.createSpyObj('AIStrategyService', [
      'canUseNative', 'canUseCloud', 'processReceipt', 'processMultipleImages', 'platform', 'preferences',
    ]);
    strategyService.preferences.and.returnValue({ autoSync: true });
    strategyService.canUseNative.and.returnValue(false);
    strategyService.canUseCloud.and.returnValue(true);
    strategyService.platform.and.returnValue('web');
    strategyService.processReceipt.and.resolveTo({ transactions: [{ description: 'X', amount: 1, currency: 'USD', date: new Date(), type: 'expense', confidence: 1 }], confidence: 1 } as never);
    strategyService.processMultipleImages.and.resolveTo({ transactions: [{ description: 'X', amount: 1, currency: 'USD', date: new Date(), type: 'expense', confidence: 1 }], confidence: 1 } as never);
    pwaService = jasmine.createSpyObj('PwaService', ['isIOS', 'isStandalone', 'isOnline']);
    pwaService.isIOS.and.returnValue(false);
    pwaService.isStandalone.and.returnValue(false);
    pwaService.isOnline.and.returnValue(true);
    offlineQueue = jasmine.createSpyObj('OfflineQueueService', ['queueImage']);
    offlineQueue.queueImage.and.resolveTo(undefined as never);
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    translationService = jasmine.createSpyObj('TranslationService', ['t']);
    translationService.t.and.callFake((key: string) => key);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    router = jasmine.createSpyObj('Router', ['navigate']);
    duplicateService = jasmine.createSpyObj('DuplicateDetectionService', ['checkDuplicates', 'markDuplicates']);
    duplicateService.checkDuplicates.and.resolveTo([]);
    duplicateService.markDuplicates.and.callFake(transactions => transactions);
    attempts = attemptStub();

    await TestBed.configureTestingModule({
      imports: [CameraCaptureComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: AIImportService, useValue: importService },
        { provide: AIStrategyService, useValue: strategyService },
        { provide: ReceiptAttemptService, useValue: attempts.service },
        { provide: PwaService, useValue: pwaService },
        { provide: OfflineQueueService, useValue: offlineQueue },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: AnnouncerService, useValue: announcer },
        { provide: TranslationService, useValue: translationService },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: Router, useValue: router },
        { provide: DuplicateDetectionService, useValue: duplicateService },
      ],
    })
      .overrideComponent(CameraCaptureComponent, { set: { imports: [], template: '' } })
      .compileComponents();
  });

  function withImages(component: CameraCaptureComponent, n: number) {
    component.capturedImages.set(
      Array.from({ length: n }, (_, i) => ({ id: `i${i}`, file: file(`f${i}.jpg`), previewUrl: 'blob:fake' })),
    );
  }

  it('should create and detect platform on init', () => {
    const component = build().componentInstance;
    expect(component).toBeTruthy();
    expect(component.isOnline()).toBeTrue();
  });

  describe('computed signals', () => {
    it('reflects image presence and count limits', () => {
      const component = build().componentInstance;
      expect(component.hasImages()).toBeFalse();
      withImages(component, 3);
      expect(component.hasImages()).toBeTrue();
      expect(component.imageCount()).toBe(3);
      expect(component.canAddMore()).toBeTrue();
      withImages(component, 10);
      expect(component.canAddMore()).toBeFalse();
    });

    it('resolves each capture status name through the catalog', () => {
      const component = build().componentInstance;
      expect(component.processingStatusText()).toBe('');

      component.processingStatus.set({ name: 'analyzing' });
      expect(component.processingStatusText()).toBe('ai.scanning');

      component.processingStatus.set({ name: 'processingImages', count: 2 });
      expect(component.processingStatusText()).toBe('import.processingMultipleImages');
      expect(translationService.t).toHaveBeenCalledWith('import.processingMultipleImages', { count: 2 });

      component.processingStatus.set({ name: 'queueing' });
      expect(component.processingStatusText()).toBe('import.savingForLater');

      component.processingStatus.set(null);
      expect(component.processingStatusText()).toBe('');
    });

    it('reads connectivity from PwaService rather than a local copy', () => {
      const component = build().componentInstance;
      expect(component.isOnline()).toBeTrue();

      pwaService.isOnline.and.returnValue(false);
      expect(component.isOnline()).toBeFalse();
      expect(component.willUseCloudAI()).toBeFalse();
    });

    it('exposes legacy single-image accessors', () => {
      const component = build().componentInstance;
      expect(component.capturedImage()).toBeNull();
      expect(component.previewUrl()).toBeNull();
      withImages(component, 1);
      expect(component.capturedImage()).toBeTruthy();
      expect(component.previewUrl()).toBe('blob:fake');
    });
  });

  describe('image management', () => {
    it('onImageCaptured compresses and adds the image', async () => {
      const component = build().componentInstance;
      spyOn(component as unknown as { compressImage: (f: File) => Promise<File> }, 'compressImage').and.resolveTo(file());
      await component.onImageCaptured({ target: { files: [file()], value: '' } } as unknown as Event);
      expect(component.imageCount()).toBe(1);
    });

    it('onImageCaptured falls back to the original file on compression error', async () => {
      const component = build().componentInstance;
      spyOn(component as unknown as { compressImage: (f: File) => Promise<File> }, 'compressImage').and.rejectWith(new Error('x'));
      await component.onImageCaptured({ target: { files: [file()], value: '' } } as unknown as Event);
      expect(component.imageCount()).toBe(1);
    });

    it('onImageCaptured ignores an empty selection', async () => {
      const component = build().componentInstance;
      await component.onImageCaptured({ target: { files: [], value: '' } } as unknown as Event);
      expect(component.imageCount()).toBe(0);
    });

    it('onImageCaptured adds every file of a multi-selection in order', async () => {
      const component = build().componentInstance;
      spyOn(component as unknown as { compressImage: (f: File) => Promise<File> }, 'compressImage')
        .and.callFake((f: File) => Promise.resolve(f));
      await component.onImageCaptured({
        target: { files: [file('a.jpg'), file('b.jpg'), file('c.jpg')], value: '' },
      } as unknown as Event);
      expect(component.imageCount()).toBe(3);
      expect(component.capturedImages().map(i => i.file.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(component.error()).toBeNull();
    });

    it('onImageCaptured truncates at the photo cap and reports it', async () => {
      const component = build().componentInstance;
      spyOn(component as unknown as { compressImage: (f: File) => Promise<File> }, 'compressImage')
        .and.callFake((f: File) => Promise.resolve(f));
      withImages(component, 9);
      await component.onImageCaptured({
        target: { files: [file('a.jpg'), file('b.jpg')], value: '' },
      } as unknown as Event);
      expect(component.imageCount()).toBe(10);
      expect(component.error()).toBe('import.maxPhotosReached');
      expect(translationService.t).toHaveBeenCalledWith('import.maxPhotosReached', { count: 10 });
    });

    it('onImageCaptured leaves processingStatus untouched', async () => {
      const component = build().componentInstance;
      spyOn(component as unknown as { compressImage: (f: File) => Promise<File> }, 'compressImage').and.resolveTo(file());
      await component.onImageCaptured({ target: { files: [file()], value: '' } } as unknown as Event);
      expect(component.processingStatus()).toBeNull();
    });

    it('removeImage removes by id and revokes its url', () => {
      const component = build().componentInstance;
      withImages(component, 2);
      component.removeImage('i0');
      expect(component.imageCount()).toBe(1);
      expect(URL.revokeObjectURL).toHaveBeenCalled();
    });

    it('moveImageUp / moveImageDown reorder with boundaries', () => {
      const component = build().componentInstance;
      withImages(component, 3);
      component.moveImageUp(0);
      component.moveImageDown(2);
      component.moveImageUp(1);
      expect(component.capturedImages()[0].id).toBe('i1');
      component.moveImageDown(0);
      expect(component.capturedImages()[1].id).toBe('i1');
    });

    it('onImageDrop reorders via moveItemInArray', () => {
      const component = build().componentInstance;
      withImages(component, 3);
      component.onImageDrop(
        { previousIndex: 0, currentIndex: 2 } as unknown as Parameters<typeof component.onImageDrop>[0],
      );
      expect(component.capturedImages()[2].id).toBe('i0');
    });

    it('retake clears all images', () => {
      const component = build().componentInstance;
      withImages(component, 2);
      component.retake();
      expect(component.imageCount()).toBe(0);
    });
  });

  describe('processImage', () => {
    it('returns early when there are no images', async () => {
      const component = build().componentInstance;
      await component.processImage();
      expect(strategyService.processMultipleImages).not.toHaveBeenCalled();
    });

    it('queues images when offline', async () => {
      pwaService.isOnline.and.returnValue(false);
      const component = build().componentInstance;
      withImages(component, 2);
      await component.processImage();
      expect(offlineQueue.queueImage).toHaveBeenCalledTimes(2);
      expect(dialogRef.close).toHaveBeenCalledWith(jasmine.objectContaining({ queued: true }));
      expect(translationService.t).toHaveBeenCalledWith('import.queuedForLater', { count: 2 });
      expect(notifications.success).toHaveBeenCalledWith('import.queuedForLater');
    });

    it('says the queued images wait for Sync Now while Auto-sync is off, and stays up for its second sentence', async () => {
      translationService.t.and.callFake(echoKey);
      strategyService.preferences.and.returnValue({ autoSync: false });
      pwaService.isOnline.and.returnValue(false);
      const component = build().componentInstance;
      withImages(component, 2);

      await component.processImage();

      expect(notifications.success).toHaveBeenCalledTimes(1);
      const [message, options] = notifications.success.calls.mostRecent().args;
      expect(message).toBe('import.queuedForLater. import.waitsForSyncNow');
      expect(options?.durationMs).toBeGreaterThan(NOTIFICATION_DURATION_MS.success);
      expect(dialogRef.close).toHaveBeenCalledWith(jasmine.objectContaining({ queued: true }));
    });

    it('shows an error when no AI provider is available', async () => {
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      const component = build().componentInstance;
      withImages(component, 1);
      await component.processImage();
      expect(component.error()).toBe('import.errorNoProvider');
    });

    it('processes a single image through the multi-image pipeline and navigates to review', async () => {
      const component = build().componentInstance;
      withImages(component, 1);
      await component.processImage();
      expect(strategyService.processMultipleImages).toHaveBeenCalled();
      expect(strategyService.processReceipt).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(
        ['/import/file'],
        jasmine.objectContaining({ onSameUrlNavigation: 'reload' })
      );
    });

    it('hands the strategy result to the shared converter and carries its rows, marks included, to review', async () => {
      const strategyResult = {
        transactions: [{
          description: 'Cafe', amount: 1200, currency: 'TWD', currencyFellBack: true, receiptCountry: 'JP',
          date: new Date(), type: 'expense', confidence: 0.9, source: 'cloud',
        }],
        source: 'cloud', confidence: 0.9, processingTimeMs: 1,
      } as ProcessingResult;
      strategyService.processMultipleImages.and.resolveTo(strategyResult);
      const component = build().componentInstance;
      withImages(component, 2);
      await component.processImage();

      expect(importService.convertStrategyResultToCategories).toHaveBeenCalledWith(strategyResult);
      const navState = (router.navigate.calls.mostRecent().args[1] as {
        state: { importResult: ImportResult };
      }).state;
      const [row] = navState.importResult.transactions;
      expect(row.currencyFellBack).toBeTrue();
      expect(row.receiptCountry).toBe('JP');
      expect(navState.importResult.sourceFiles?.length).toBe(2);
      expect(navState.importResult.fileType).toBe('receipt_image');
    });

    it('still runs duplicate detection over the converted rows', async () => {
      const component = build().componentInstance;
      withImages(component, 1);
      await component.processImage();
      expect(duplicateService.checkDuplicates).toHaveBeenCalledWith(
        jasmine.arrayContaining([jasmine.objectContaining({ description: 'X' })])
      );
      expect(duplicateService.markDuplicates).toHaveBeenCalled();
    });

    it('falls back to the import service when strategy yields nothing', async () => {
      strategyService.processMultipleImages.and.resolveTo({ transactions: [], confidence: 0 } as never);
      const component = build().componentInstance;
      withImages(component, 1);
      await component.processImage();
      expect(importService.importFromMultipleImages).toHaveBeenCalled();
    });

    it('falls back to the import service when strategy throws', async () => {
      strategyService.processMultipleImages.and.rejectWith(new Error('boom'));
      const component = build().componentInstance;
      withImages(component, 1);
      await component.processImage();
      expect(importService.importFromMultipleImages).toHaveBeenCalled();
    });

    it('processes multiple images', async () => {
      const component = build().componentInstance;
      withImages(component, 2);
      await component.processImage();
      expect(strategyService.processMultipleImages).toHaveBeenCalled();
    });

    it('hands over a result of several photos named by the first and counted, in no language of its own', async () => {
      const component = build().componentInstance;
      withImages(component, 2);

      await component.processImage();

      const state = router.navigate.calls.mostRecent().args[1]?.state as { importResult: ImportResult };
      expect(state.importResult.fileName).toBe('f0.jpg');
      expect(state.importResult.imageCount).toBe(2);
    });

    it('counts no photos on a result of one', async () => {
      const component = build().componentInstance;
      withImages(component, 1);

      await component.processImage();

      const state = router.navigate.calls.mostRecent().args[1]?.state as { importResult: ImportResult };
      expect(state.importResult.fileName).toBe('f0.jpg');
      expect(state.importResult.imageCount).toBeUndefined();
    });

    it('falls back for multiple images when strategy throws', async () => {
      strategyService.processMultipleImages.and.rejectWith(new Error('boom'));
      const component = build().componentInstance;
      withImages(component, 2);
      await component.processImage();
      expect(importService.importFromMultipleImages).toHaveBeenCalled();
    });

    it('surfaces an error when no transactions are found', async () => {
      strategyService.processMultipleImages.and.resolveTo({ transactions: [], confidence: 0 } as never);
      importService.importFromMultipleImages.and.resolveTo({ ...importResult, transactions: [] });
      const component = build().componentInstance;
      withImages(component, 1);
      await component.processImage();
      expect(component.error()).toBe('import.noTransactionsInImages');
      expect(translationService.t).toHaveBeenCalledWith('import.noTransactionsInImages', { count: 1 });
    });

    describe('the attempt record', () => {
      it('opens one handle per run over the files it will process', async () => {
        const component = build().componentInstance;
        withImages(component, 2);
        await component.processImage();
        expect(attempts.service.begin).toHaveBeenCalledTimes(1);
        const [door, kind, files] = attempts.service.begin.calls.mostRecent().args;
        expect(door).toBe('camera');
        expect(kind).toBe('receipt_image');
        expect(files.map(f => f.name)).toEqual(['f0.jpg', 'f1.jpg']);
      });

      it('reports queued when offline, and queue_write when the queue refuses', async () => {
        pwaService.isOnline.and.returnValue(false);
        const component = build().componentInstance;
        withImages(component, 1);
        await component.processImage();
        expect(attempts.handle.queued).toHaveBeenCalled();

        offlineQueue.queueImage.and.rejectWith(new Error('quota'));
        const again = build().componentInstance;
        withImages(again, 1);
        await again.processImage();
        expect(attempts.handle.failed).toHaveBeenCalledWith('queue_write');
        expect(again.error()).toBe('import.errorQueueWrite');
      });

      it('reports no_provider when no engine is configured', async () => {
        strategyService.canUseCloud.and.returnValue(false);
        strategyService.canUseNative.and.returnValue(false);
        const component = build().componentInstance;
        withImages(component, 1);
        await component.processImage();
        expect(attempts.handle.failed).toHaveBeenCalledWith('no_provider');
      });

      it('reports nothing_extracted when both pipelines read nothing', async () => {
        strategyService.processMultipleImages.and.resolveTo({ transactions: [], confidence: 0 } as never);
        importService.importFromMultipleImages.and.resolveTo({ ...importResult, transactions: [] });
        const component = build().componentInstance;
        withImages(component, 1);
        await component.processImage();
        expect(attempts.handle.failed).toHaveBeenCalledWith('nothing_extracted');
      });

      it('reports success with the diagnostics the strategy produced', async () => {
        const diagnostics = { engine: 'native' as const, provider: null, durationMs: 900 };
        strategyService.processMultipleImages.and.resolveTo({
          transactions: [{ description: 'X', amount: 1, currency: 'USD', date: new Date(), type: 'expense', confidence: 1 }],
          confidence: 1, diagnostics,
        } as never);
        const logSpy = spyOn(console, 'log');
        const component = build().componentInstance;
        withImages(component, 1);
        await component.processImage();
        expect(attempts.handle.succeeded).toHaveBeenCalledWith(jasmine.objectContaining({ diagnostics }));
        const navState = (router.navigate.calls.mostRecent().args[1] as { state: { importResult: ImportResult } }).state;
        expect(navState.importResult.diagnostics).toEqual(diagnostics);
        expect(logSpy).not.toHaveBeenCalledWith(jasmine.stringContaining('[Camera] Processed'));
      });

      it('reports the error when both the strategy and the fallback throw', async () => {
        const failure = new Error('503 service unavailable');
        strategyService.processMultipleImages.and.rejectWith(new Error('boom'));
        importService.importFromMultipleImages.and.rejectWith(failure);
        const component = build().componentInstance;
        withImages(component, 1);
        await component.processImage();
        expect(attempts.handle.failed).toHaveBeenCalledWith(failure);
        expect(component.error()).toBe('503 service unavailable');
      });
    });

    describe('the error line', () => {
      async function failWith(failure: Error): Promise<string | null> {
        spyOn(console, 'warn');
        strategyService.processMultipleImages.and.rejectWith(new Error('boom'));
        importService.importFromMultipleImages.and.rejectWith(failure);
        const component = build().componentInstance;
        withImages(component, 1);
        await component.processImage();
        return component.error();
      }

      const sentinels: [string, string, boolean][] = [
        [AI_NO_PROVIDER, 'import.errorNoProvider', true],
        [AI_CLOUD_UNAVAILABLE, 'import.errorCloudUnavailable', true],
        [AI_QUEUED_OFFLINE, 'import.errorQueuedOffline', true],
        [AI_QUEUE_WRITE_FAILED, 'import.errorQueueWrite', false],
        [AI_QUEUE_WRITE_PARTIAL, 'import.errorQueueWritePartial', false],
      ];
      for (const [code, key, pin] of sentinels) {
        it(`says ${code} as ${key}${pin ? ' (pin)' : ''}`, async () => {
          expect(await failWith(new Error(code))).toBe(key);
        });
      }

      for (const [code, key] of sentinels) {
        const waits = code === AI_QUEUED_OFFLINE || code === AI_QUEUE_WRITE_PARTIAL;
        it(`${waits ? 'follows' : 'does not follow'} ${code} with the wait for Sync Now while Auto-sync is off`, async () => {
          translationService.t.and.callFake(echoKey);
          strategyService.preferences.and.returnValue({ autoSync: false });

          expect(await failWith(new Error(code))).toBe(waits ? `${key}. import.waitsForSyncNow` : key);
        });
      }

      it('says a rejected key as import.errorInvalidKey rather than the provider\'s wording', async () => {
        expect(await failWith(new Error('401 Unauthorized'))).toBe('import.errorInvalidKey');
      });

      it('says an unreadable answer as import.errorAnswerIncomplete rather than the parser\'s wording', async () => {
        expect(await failWith(new SyntaxError("Expected ']' at position 502"))).toBe('import.errorAnswerIncomplete');
      });

      it('shows a failure the classifier has no key for as the provider wrote it (pin)', async () => {
        expect(await failWith(new Error('The upstream answered with something odd'))).toBe(
          'The upstream answered with something odd',
        );
      });

      it('falls back to the generic key when the failure carries no text (pin)', async () => {
        expect(await failWith(new Error(''))).toBe('import.errorProcessingFailed');
      });
    });
  });

  it('cancel revokes urls and closes the dialog', () => {
    const component = build().componentInstance;
    withImages(component, 1);
    component.cancel();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('ngOnDestroy revokes preview urls', () => {
    const fixture = build();
    withImages(fixture.componentInstance, 1);
    fixture.destroy();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('registers no window connectivity listeners', () => {
    const addEventListener = spyOn(window, 'addEventListener').and.callThrough();
    const fixture = build();
    fixture.destroy();

    const events = addEventListener.calls.allArgs().map(args => args[0]);
    expect(events).not.toContain('online');
    expect(events).not.toContain('offline');
  });
});

describe('CameraCaptureComponent processing overlay', () => {
  let fixture: ComponentFixture<CameraCaptureComponent>;
  let component: CameraCaptureComponent;

  /**
   * A real one-pixel image, not the other suite's fake `blob:fake` URL: this
   * suite renders the real img, and a browser that loads an invalid blob URL
   * logs a resource error.
   */
  const onePixelGif = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';

  beforeEach(async () => {
    const translationService = jasmine.createSpyObj('TranslationService', ['t']);
    translationService.t.and.callFake((key: string) => key);

    const strategyService = jasmine.createSpyObj('AIStrategyService', [
      'canUseNative', 'canUseCloud', 'processReceipt', 'processMultipleImages', 'platform', 'receiptProvider', 'preferences',
    ]);
    strategyService.preferences.and.returnValue({ autoSync: true });
    strategyService.canUseNative.and.returnValue(false);
    strategyService.canUseCloud.and.returnValue(false);
    strategyService.receiptProvider.and.returnValue('openai');

    const pwaService = jasmine.createSpyObj('PwaService', ['isIOS', 'isStandalone', 'isOnline']);
    pwaService.isIOS.and.returnValue(false);
    pwaService.isStandalone.and.returnValue(false);
    pwaService.isOnline.and.returnValue(true);

    await TestBed.configureTestingModule({
      imports: [CameraCaptureComponent],
      providers: [
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: AIImportService, useValue: jasmine.createSpyObj('AIImportService', ['importFromImage', 'importFromMultipleImages', 'convertStrategyResultToCategories']) },
        { provide: AIStrategyService, useValue: strategyService },
        { provide: ReceiptAttemptService, useValue: attemptStub().service },
        { provide: PwaService, useValue: pwaService },
        { provide: OfflineQueueService, useValue: jasmine.createSpyObj('OfflineQueueService', ['queueImage']) },
        { provide: TranslationService, useValue: translationService },
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: DuplicateDetectionService, useValue: jasmine.createSpyObj('DuplicateDetectionService', ['checkDuplicates', 'markDuplicates']) },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CameraCaptureComponent);
    component = fixture.componentInstance;
    component.capturedImages.set([
      { id: 'i0', file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), previewUrl: onePixelGif },
    ]);
  });

  function statusParagraph(): HTMLParagraphElement | null {
    return fixture.nativeElement.querySelector('.processing-overlay p');
  }

  it('renders the resolved status text while processing', () => {
    component.isProcessing.set(true);
    component.processingStatus.set({ name: 'analyzing' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.processing-overlay')).withContext('overlay present').toBeTruthy();
    expect(statusParagraph()?.textContent?.trim()).toBe('ai.scanning');
  });

  it('renders no status paragraph for a null status, rather than an empty one', () => {
    component.isProcessing.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.processing-overlay')).withContext('overlay present').toBeTruthy();
    expect(statusParagraph()).toBeNull();
  });

  for (const autoSync of [true, false]) {
    it(`says what offline means for a photo, ${autoSync ? 'and no more, while Auto-sync is on' : 'and that it waits for Sync Now, while Auto-sync is off'}`, () => {
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(echoKey);
      (TestBed.inject(AIStrategyService) as jasmine.SpyObj<AIStrategyService>).preferences.and.returnValue({ autoSync });
      (TestBed.inject(PwaService) as jasmine.SpyObj<PwaService>).isOnline.and.returnValue(false);
      fixture.detectChanges();

      const line = (fixture.nativeElement as HTMLElement).querySelector('.mode-indicator.offline span');
      expect(line?.textContent?.trim()).toBe(autoSync ? 'import.offlineMode' : 'import.offlineMode. import.waitsForSyncNow');
    });
  }

  it('binds the thumbnail alt to the shared receipt-image key', () => {
    fixture.detectChanges();

    const thumbnail = fixture.nativeElement.querySelector('img.thumbnail') as HTMLImageElement;
    expect(thumbnail.alt).toBe('receiptImages.imageNumber');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each photo's move menu and remove by the photo's number, and shows the menu's two moves in the catalog's words, in ${locale}`, () => {
      const translations = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translations.t.and.callFake(catalogTranslator(locale));
      const t = catalogTranslator(locale, { strict: true });
      component.capturedImages.set(['i0', 'i1'].map(id => ({
        id, file: new File(['x'], `${id}.jpg`, { type: 'image/jpeg' }), previewUrl: onePixelGif,
      })));
      fixture.detectChanges();

      const buttons = Array.from(fixture.nativeElement.querySelectorAll('.image-actions button')) as HTMLButtonElement[];
      expect(buttons.map(button => accessibleName(button))).toEqual([1, 2].flatMap(index => [
        t('receiptImages.moveImageMenu', { index }),
        t('receiptImages.removeImageNumber', { index }),
      ]));
      expect(new Set(buttons.map(button => accessibleName(button))).size).withContext('no two alike').toBe(4);

      buttons[0].click();
      fixture.detectChanges();
      const panel = document.getElementById(buttons[0].getAttribute('aria-controls') ?? '');
      const items = Array.from(panel?.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]') ?? []);
      expect(items.map(item => item.querySelector('.mat-mdc-menu-item-text')?.textContent?.trim()))
        .toEqual([t('common.moveUp'), t('common.moveDown')]);
      expect(items.map(item => item.disabled)).withContext("the first photo's Move up, and its Move down").toEqual([true, false]);
      const hint = fixture.nativeElement.querySelector('.sequence-hint span')?.textContent?.trim() ?? '';
      expect(hint).withContext(hint).toContain(t('common.moveUp'));
      expect(hint).withContext(hint).toContain(t('common.moveDown'));
    });
  }

  it('gives a lone photo no move menu, and hides each badge, whose buttons say the number, from a screen reader', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.move-menu-btn')).withContext('one photo has nowhere to go').toBeNull();
    expect(fixture.nativeElement.querySelector('.image-number')?.getAttribute('aria-hidden')).toBe('true');
  });

  it("hides the process button's own spinner behind the overlay's", () => {
    component.isProcessing.set(true);
    fixture.detectChanges();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('mat-dialog-actions button')
    ) as HTMLButtonElement[];
    const button = buttons.find((b) => b.querySelector('mat-spinner')) as HTMLButtonElement;
    expect(button.querySelector('mat-spinner')?.getAttribute('aria-hidden')).toBe('true');
  });

  const processButton = () =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('mat-dialog-actions button')[1];

  it('names the process button with its idle key while busy, and carries neither while idle', () => {
    component.isProcessing.set(true);
    fixture.detectChanges();
    expect(processButton().getAttribute('aria-busy')).toBe('true');
    expect(processButton().getAttribute('aria-label')).toBe('import.processWithAI');

    component.isProcessing.set(false);
    fixture.detectChanges();
    expect(processButton().getAttribute('aria-busy')).not.toBe('true');
    expect(processButton().hasAttribute('aria-label')).toBeFalse();
  });

  it('says the process button is busy while it reads the photo, its spinner taking no focus', async () => {
    fixture.detectChanges();
    expect(processButton().getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

    component.isProcessing.set(true);
    fixture.detectChanges();

    await expectBusyControl(processButton(), 'import.processWithAI', 'the process button');
  }, BUSY_CONTROL_TIMEOUT_MS);

  it("draws the process button's arc on the disabled fill at the contrast recorded for it", () => {
    (fixture.nativeElement as HTMLElement).style.backgroundColor = 'var(--mat-sys-surface)';
    component.isProcessing.set(true);
    fixture.detectChanges();

    expectBusyArcRecorded(
      TestBed.inject(ThemeService),
      processButton() as HTMLButtonElement,
      () => fixture.detectChanges(),
      'the process button',
      { light: 4.82, dark: 8.17 }
    );
  });

  function installHintOnIPhone(standalone: boolean): HTMLElement | null {
    const pwaService = TestBed.inject(PwaService) as jasmine.SpyObj<PwaService>;
    pwaService.isIOS.and.returnValue(true);
    pwaService.isStandalone.and.returnValue(standalone);
    component.capturedImages.set([]);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.ios-hint');
  }

  it('asks an iPhone browser tab to add the app to the Home Screen', () => {
    expect(installHintOnIPhone(false)?.textContent).toContain('import.iosInstallHint');
  });

  it('asks nothing of an app that is already installed', () => {
    expect(installHintOnIPhone(true)).toBeNull();
  });

  for (const scale of ['1', '1.3'] as const) {
    it(`keeps Take photo at Material's 40 px beside Select from library at scale ${scale}`, () => {
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      const host = fixture.nativeElement as HTMLElement;
      document.documentElement.style.setProperty('--app-font-scale', scale);
      try {
        host.style.fontFamily = face;
        for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
          host.style.setProperty(token, face);
        }
        component.capturedImages.set([]);
        fixture.detectChanges();

        for (const name of ['capture-button', 'library-button']) {
          const button = host.querySelector(`.${name}`) as HTMLElement | null;
          expect(button).withContext(name).toBeTruthy();
          if (!button) continue;
          expect(textLines(button.querySelector('.mdc-button__label') as HTMLElement)).withContext(`${name}: label lines`).toBe(1);
          expect(button.getBoundingClientRect().height).withContext(`${name}: height, px`).toBe(40);
        }
      } finally {
        document.documentElement.style.removeProperty('--app-font-scale');
      }
    });
  }

  for (const mode of ['native', 'cloud'] as const) {
    it(`holds the ${mode} scan badge's label at AA on a fill of its own, in both themes`, () => {
      const strategyService = TestBed.inject(AIStrategyService) as jasmine.SpyObj<AIStrategyService>;
      strategyService.canUseNative.and.returnValue(mode === 'native');
      strategyService.canUseCloud.and.returnValue(true);
      fixture.detectChanges();

      const badge = fixture.nativeElement.querySelector(`.mode-indicator.${mode}`) as HTMLElement | null;
      expect(badge).withContext(`the ${mode} badge renders`).not.toBeNull();
      const label = badge!.querySelector('span') as HTMLElement;
      const glyph = badge!.querySelector('mat-icon') as HTMLElement;

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const style = getComputedStyle(badge!);
          expect(style.backgroundImage).withContext(`${theme} no gradient`).toBe('none');
          expect(channels(style.backgroundColor).alpha).withContext(`${theme} an opaque fill`).toBe(1);
          expect(ratio(paintedColor(label), paintedBackground(label)))
            .withContext(`${theme} ${mode} label on its badge`)
            .toBeGreaterThanOrEqual(4.5);
          expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
            .withContext(`${theme} ${mode} glyph on its badge`)
            .toBeGreaterThanOrEqual(3);
        });
      }
    });
  }

  it("holds the drag handle's glyph at AA over a white receipt, on a veil with no rest fade, in both themes", () => {
    fixture.detectChanges();
    const item = fixture.nativeElement.querySelector('.image-item') as HTMLElement;
    const handle = item.querySelector('.drag-handle') as HTMLElement;
    const glyph = handle.querySelector('mat-icon') as HTMLElement;
    item.style.background = 'rgb(255, 255, 255)';

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        const veil = channels(getComputedStyle(handle).backgroundColor);
        expect(veil.rgb).withContext(`${theme} the veil is black`).toEqual([0, 0, 0]);
        expect(veil.alpha).withContext(`${theme} the veil's strength`).toBeGreaterThanOrEqual(0.6);
        expect(getComputedStyle(handle).opacity).withContext(`${theme} no rest fade`).toBe('1');
        expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
          .withContext(`${theme} glyph over white paper`)
          .toBeGreaterThanOrEqual(4.5);
      });
    }
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`wraps the offline line's two sentences inside its box, in a 320px phone's 256px content box at the largest text size, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator(locale));
      (TestBed.inject(AIStrategyService) as jasmine.SpyObj<AIStrategyService>).preferences.and.returnValue({ autoSync: false });
      (TestBed.inject(PwaService) as jasmine.SpyObj<PwaService>).isOnline.and.returnValue(false);
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = '256px';
      host.style.fontFamily = "Verdana, 'DejaVu Sans', sans-serif";
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      try {
        fixture.detectChanges();
        (host.querySelector('mat-dialog-content') as HTMLElement).style.display = 'block';

        const box = host.querySelector('.mode-indicator.offline') as HTMLElement;
        const words = box.querySelector('span') as HTMLElement;
        const icon = (box.querySelector('mat-icon') as HTMLElement).getBoundingClientRect();
        expect(words.textContent).toContain(t('import.waitsForSyncNow'));
        expect(textLines(words)).withContext('lines').toBeGreaterThan(1);
        const edges = box.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(words);
        const line = range.getBoundingClientRect();
        expect(edges.width).withContext('the box in the content box, px').toBeLessThanOrEqual(256);
        expect(line.left).withContext("the text's start inside the box, px").toBeGreaterThanOrEqual(edges.left);
        expect(line.right).withContext("the text's end inside the box, px").toBeLessThanOrEqual(edges.right);
        expect(icon.width).withContext("the icon's width against its height, px").toBeCloseTo(icon.height, 0);
      } finally {
        document.documentElement.style.removeProperty('--app-font-scale');
      }
    });
  }

  describe('in a 500px dialog', () => {
    const contentBox = 452;

    function pinFonts(host: HTMLElement): void {
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
    }

    /** Every rule of every stylesheet naming the container, with the media condition it sits under. */
    const containerRules = () =>
      styleRules().filter(({ rule }) => rule.selectorText.includes('.camera-capture-container'));

    it("finds the container's rule in the stylesheet, so the next case reads something", () => {
      fixture.detectChanges();
      const heights = containerRules().map(({ rule }) => rule.style.minHeight).filter((h) => h !== '');
      expect(heights).toContain('200px');
    });

    it('sets no min-width on the container at any width', () => {
      fixture.detectChanges();
      const offenders = containerRules()
        .filter(({ rule }) => rule.style.minWidth !== '' || rule.style.minInlineSize !== '')
        .map(({ media, rule }) =>
          `${media ? `@media ${media} ` : ''}min-width: ${rule.style.minWidth || rule.style.minInlineSize}`
        );
      expect(offenders)
        .withContext('the dialog is 500px wide with a 452px content box, so its own width decides')
        .toEqual([]);
    });

    it("keeps its content inside a 500px dialog's 452px content box", () => {
      const strategyService = TestBed.inject(AIStrategyService) as jasmine.SpyObj<AIStrategyService>;
      strategyService.canUseCloud.and.returnValue(true);
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${contentBox}px`;
      pinFonts(host);
      fixture.detectChanges();
      (host.querySelector('mat-dialog-content') as HTMLElement).style.display = 'block';

      const photo = (id: string) => ({
        id,
        file: new File(['x'], `${id}.jpg`, { type: 'image/jpeg' }),
        previewUrl: onePixelGif,
      });
      const states = [
        { name: 'no photo yet', images: [] as ReturnType<typeof photo>[] },
        { name: 'four photos', images: ['a', 'b', 'c', 'd'].map(photo) },
      ];

      for (const state of states) {
        component.capturedImages.set(state.images);
        fixture.detectChanges();

        const container = host.querySelector('.camera-capture-container') as HTMLElement | null;
        expect(container).withContext(`${state.name}: the container renders`).not.toBeNull();
        if (!container) continue;
        const badge = container.querySelector('.mode-indicator');
        expect(badge).withContext(`${state.name}: the scan badge renders`).not.toBeNull();

        const hostRight = host.getBoundingClientRect().right;
        const pastTheEdge = Array.from(host.querySelectorAll('*'))
          .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > hostRight + 1)
          .map((el) => el.className || el.tagName.toLowerCase());
        expect(container.getBoundingClientRect().width)
          .withContext(`${state.name}: the container's width, px, in a mat-dialog-content set to block by hand, since Karma never loads the dialog container's stylesheet that makes it one`)
          .toBeLessThanOrEqual(contentBox);
        expect(container.scrollWidth)
          .withContext(`${state.name}: the container's scroll width, px`)
          .toBeLessThanOrEqual(contentBox);
        expect(pastTheEdge).withContext(`${state.name}: elements ending past the content box`).toEqual([]);
        expect(host.scrollWidth)
          .withContext(`${state.name}: the body scrolls sideways`)
          .toBeLessThanOrEqual(host.clientWidth + 1);
      }
    });
  });

  describe("each photo's move menu and remove, which Material wraps in a 48px touch span each, at the widths the dialog gives a photo (real template)", () => {
    keepThePageWhereFound();

    const widths = [
      { name: "a 500px dialog's 452px content box, three photos to a row under a 768px window", contentBox: 452, photo: 142.67 },
      { name: "a 375px phone's 308px content box, two to a row", contentBox: 308, photo: 148 },
      { name: 'a 292px content box, where each photo is 140px, the narrowest the grid makes one', contentBox: 292, photo: 140 },
      { name: "a 320px phone's 256px content box, one to a row", contentBox: 256, photo: 256 },
    ] as const;

    for (const { name, contentBox, photo } of widths) {
      it(`keeps each 40px or more inside its photo, its touch span clear of the next one's, an enabled one taking a tap across its own 40px, in ${name}`, () => {
        const host = fixture.nativeElement as HTMLElement;
        host.style.display = 'block';
        host.style.width = `${contentBox}px`;
        host.style.margin = '24px';
        component.capturedImages.set(['i0', 'i1'].map(id => ({
          id, file: new File(['x'], `${id}.jpg`, { type: 'image/jpeg' }), previewUrl: onePixelGif,
        })));
        fixture.detectChanges();
        (host.querySelector('mat-dialog-content') as HTMLElement).style.display = 'block';

        const box = (node: Element) => node.getBoundingClientRect();
        const items = Array.from(host.querySelectorAll<HTMLElement>('.image-item'));
        expect(items.length).withContext('two photos').toBe(2);
        for (const item of items) {
          expect(box(item).width).withContext('the photo the grid makes, px').toBeCloseTo(photo, 0);
          const buttons = Array.from(item.querySelectorAll<HTMLButtonElement>('.image-actions button'));
          expect(buttons.length).withContext('the move menu and remove').toBe(2);
          for (const button of buttons) {
            const label = button.getAttribute('aria-label');
            expect(box(button).width).withContext(`${label}: width vs the 40px floor`).toBeGreaterThanOrEqual(40);
            expect(box(button).height).withContext(`${label}: height vs the 40px floor`).toBeGreaterThanOrEqual(40);
            expect(box(button).left).withContext(`${label}: inside its photo's left edge`).toBeGreaterThanOrEqual(box(item).left - 0.5);
            expect(box(button).right).withContext(`${label}: inside its photo's right edge`).toBeLessThanOrEqual(box(item).right + 0.5);
          }
          const span = (button: HTMLElement) => box(button.querySelector('.mat-mdc-button-touch-target')!);
          for (const [before, after] of [[buttons[0], buttons[1]]]) {
            expect(span(before).right)
              .withContext(`${before.getAttribute('aria-label')}: its touch span ends where ${after.getAttribute('aria-label')}'s begins, or before`)
              .toBeLessThanOrEqual(span(after).left + 0.5);
          }
          for (const button of buttons.filter(each => !each.disabled)) {
            expectTapsWithin(button, 40);
          }
        }
      });
    }
  });

  describe("the capture area's two hints and the on-device reader's limit, text once painted in Material's outline, a colour made for edges (real template)", () => {
    it("paints each in --text-muted at 4.5:1 or better on the dialog's surface, in every palette", () => {
      const strategyService = TestBed.inject(AIStrategyService) as jasmine.SpyObj<AIStrategyService>;
      strategyService.canUseNative.and.returnValue(true);
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.background = 'var(--mat-sys-surface)';
      component.capturedImages.set([]);
      fixture.detectChanges();

      const hints = [
        ['the framing hint', host.querySelector<HTMLElement>('.capture-hint:not(.multi-snap-hint)')],
        ['the long receipt hint', host.querySelector<HTMLElement>('.capture-hint.multi-snap-hint')],
        ["the on-device reader's limit", host.querySelector<HTMLElement>('.mode-limitation-hint')],
      ] as const;
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          for (const [label, node] of hints) {
            expectPainted(node, '--text-muted', `${name}: ${label}`);
          }
        });
      }
    });
  });

  describe("the camera screen's two outlined boxes, the install hint and a photo's tile, each drawn in Material's outline-variant (real template)", () => {
    it('keeps each at the colour it was in light and dark, and at 3:1 on the surface under it and 1px thick in both high-contrast palettes', () => {
      const pwaService = TestBed.inject(PwaService) as jasmine.SpyObj<PwaService>;
      pwaService.isIOS.and.returnValue(true);
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.background = 'var(--mat-sys-surface)';
      document.body.appendChild(host);
      try {
        component.capturedImages.set([]);
        fixture.detectChanges();
        const hint = host.querySelector<HTMLElement>('.ios-hint');
        expect(hint).withContext('the install hint, on iOS in a browser tab').not.toBeNull();
        if (hint) expectEdgeFirmInHighContrast(hint, 'border-top-color', "the install hint's border", '--mat-sys-outline-variant');

        component.capturedImages.set([
          { id: 'i0', file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), previewUrl: onePixelGif },
        ]);
        fixture.detectChanges();
        const tile = host.querySelector<HTMLElement>('.image-item');
        expect(tile).withContext("a photo's tile").not.toBeNull();
        if (tile) expectEdgeFirmInHighContrast(tile, 'border-top-color', "a photo tile's border", '--mat-sys-outline-variant');
      } finally {
        host.remove();
      }
    });
  });

  describe("focus after a photo moves or goes: a move is chosen in the photo's menu, which returns focus to its button, and a remove goes with its photo (real template)", () => {
    const t = catalogTranslator('en', { strict: true });
    const host = () => fixture.nativeElement as HTMLElement;
    const order = () => component.capturedImages().map(image => image.id);
    const tile = (photo: number) => host().querySelectorAll<HTMLElement>('.image-item')[photo];
    const menuButton = (photo: number) => tile(photo)?.querySelector<HTMLButtonElement>('.move-menu-btn') ?? null;
    const removeOf = (photo: number) => tile(photo)?.querySelector<HTMLButtonElement>('.remove-btn') ?? null;
    /** The items of the menu `button` has open, Move up and then Move down, read from the panel it says it controls. */
    const menuItems = (button: HTMLButtonElement | null): HTMLButtonElement[] => {
      const panel = document.getElementById(button?.getAttribute('aria-controls') ?? '');
      return Array.from(panel?.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]') ?? []);
    };
    const focusedName = () =>
      document.activeElement instanceof HTMLButtonElement ? accessibleName(document.activeElement) : null;

    beforeEach(() => {
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator('en'));
    });

    function photos(ids: readonly string[]): void {
      component.capturedImages.set(ids.map(id => ({
        id, file: new File(['x'], `${id}.jpg`, { type: 'image/jpeg' }), previewUrl: onePixelGif,
      })));
      fixture.detectChanges();
    }

    /**
     * Enter on a focused button, or with `key` absent a pointer click, which
     * focuses a button before it presses too; then the render the press asks
     * for and its render hooks, where a focus request lands.
     */
    function pressFocused(button: HTMLButtonElement | null | undefined, key?: 'Enter'): void {
      expect(button).withContext('the button pressed').toBeTruthy();
      if (!button) return;
      button.focus();
      expect(document.activeElement).withContext('the button, focused before the press').toBe(button);
      if (key) pressKey(button, key, { legacyKeyCode: true });
      else button.click();
      fixture.detectChanges();
      TestBed.tick();
    }

    /** Chooses Move up or Move down from the menu of the photo at `photo`, by Enter twice or by two clicks. */
    function chooseMove(photo: number, direction: 'up' | 'down', key?: 'Enter'): void {
      const button = menuButton(photo);
      pressFocused(button, key);
      expect(button?.getAttribute('aria-expanded')).withContext('the menu, open').toBe('true');
      pressFocused(menuItems(button)[direction === 'up' ? 0 : 1], key);
    }

    it("returns focus to the moved photo's menu button when Enter moves the second of two up to the first place, its Move up then disabled", () => {
      photos(['a', 'b']);

      chooseMove(1, 'up', 'Enter');

      expect(order()).withContext('the photos, b moved up').toEqual(['b', 'a']);
      expect(document.activeElement).withContext("focus, on the moved photo's menu button").toBe(menuButton(0));
      expect(focusedName()).toBe(t('receiptImages.moveImageMenu', { index: 1 }));
      pressFocused(menuButton(0), 'Enter');
      expect(menuItems(menuButton(0)).map(item => item.disabled)).withContext('Move up and Move down, at the first place').toEqual([true, false]);
    });

    it("returns focus to the moved photo's menu button when Enter moves the first of two down to the last place, its Move down then disabled", () => {
      photos(['a', 'b']);

      chooseMove(0, 'down', 'Enter');

      expect(order()).withContext('the photos, a moved down').toEqual(['b', 'a']);
      expect(document.activeElement).withContext("focus, on the moved photo's menu button").toBe(menuButton(1));
      expect(focusedName()).toBe(t('receiptImages.moveImageMenu', { index: 2 }));
      pressFocused(menuButton(1), 'Enter');
      expect(menuItems(menuButton(1)).map(item => item.disabled)).withContext('Move up and Move down, at the last place').toEqual([false, true]);
    });

    it("keeps focus on the moved photo's menu button through a move among three, the button named by the photo's new number", () => {
      photos(['a', 'b', 'c']);

      chooseMove(2, 'up', 'Enter');

      expect(order()).withContext('the photos, c moved up').toEqual(['a', 'c', 'b']);
      expect(document.activeElement).withContext("focus, on the moved photo's menu button").toBe(menuButton(1));
      expect(focusedName()).toBe(t('receiptImages.moveImageMenu', { index: 2 }));
    });

    it('follows a photo two clicks move to the first place', () => {
      photos(['a', 'b']);

      chooseMove(1, 'up');

      expect(order()).withContext('the photos, b moved up').toEqual(['b', 'a']);
      expect(document.activeElement).withContext("focus, on the moved photo's menu button").toBe(menuButton(0));
    });

    it('moves a photo one place for an Enter held down on a move, and opens the menu no second time', () => {
      photos(['a', 'b', 'c']);
      const button = menuButton(2);
      pressFocused(button, 'Enter');
      const item = menuItems(button)[0];
      item?.focus();

      pressKey(item!, 'Enter', { repeat: true, legacyKeyCode: true });
      fixture.detectChanges();
      TestBed.tick();
      expect(order()).withContext('the photos, c moved up once').toEqual(['a', 'c', 'b']);

      for (const n of [2, 3, 4]) {
        const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true, legacyKeyCode: true });
        fixture.detectChanges();
        TestBed.tick();
        expect(repeat.defaultPrevented).withContext(`repeat ${n}, cancelled`).toBeTrue();
        expect(order()).withContext(`the photos, after repeat ${n}`).toEqual(['a', 'c', 'b']);
      }
      expect(menuButton(1)?.getAttribute('aria-expanded')).withContext('the menu, not opened again').toBe('false');
    });

    it('moves nothing when a move is called past its disabled item', () => {
      photos(['a', 'b']);

      component.moveImageUp(0);
      component.moveImageDown(1);

      expect(order()).toEqual(['a', 'b']);
    });

    it("hands focus to the remove of the photo that takes the removed one's place when Enter removes the first of two", () => {
      photos(['a', 'b']);

      pressFocused(removeOf(0), 'Enter');

      expect(order()).withContext('the photos, a removed').toEqual(['b']);
      expect(document.activeElement).withContext("focus, on b's remove, in a's place").toBe(removeOf(0));
      expect(focusedName()).toBe(t('receiptImages.removeImageNumber', { index: 1 }));
    });

    it('hands focus to the remove of the photo before when a click removes the last photo', () => {
      photos(['a', 'b', 'c']);

      pressFocused(removeOf(2));

      expect(order()).withContext('the photos, c removed').toEqual(['a', 'b']);
      expect(document.activeElement).withContext("focus, on b's remove, the photo before").toBe(removeOf(1));
      expect(focusedName()).toBe(t('receiptImages.removeImageNumber', { index: 2 }));
    });

    it('hands focus to Take Photo, back with the empty capture area, when Enter removes the only photo', () => {
      photos(['a']);

      pressFocused(removeOf(0), 'Enter');

      expect(order()).withContext('the photos left').toEqual([]);
      const takePhoto = host().querySelector<HTMLButtonElement>('.capture-button');
      expect(takePhoto).withContext('Take Photo, back with the capture area').not.toBeNull();
      expect(document.activeElement).withContext('focus, on Take Photo').toBe(takePhoto);
      expect(focusedName()).toBe(t('import.takePhoto'));
    });

    describe('after a press that held no focus in the photos, as a tap on WebKit', () => {
      function tapRemove(photo: number): void {
        const remove = removeOf(photo);
        expect(remove).withContext('the remove tapped').toBeTruthy();
        remove?.click();
        fixture.detectChanges();
        TestBed.tick();
      }

      beforeEach(() => (document.activeElement as HTMLElement | null)?.blur());

      for (const { title, ids, photo, left } of [
        { title: 'the first of two', ids: ['a', 'b'], photo: 0, left: ['b'] },
        { title: 'the last of two', ids: ['a', 'b'], photo: 1, left: ['a'] },
        { title: 'the only photo', ids: ['a'], photo: 0, left: [] },
      ]) {
        it(`leaves focus on the page itself when ${title} is removed`, () => {
          photos(ids);
          expect(document.activeElement).withContext('precondition: focus on the page').toBe(document.body);

          tapRemove(photo);

          expect(order()).withContext('the photos left').toEqual(left);
          expect(document.activeElement).toBe(document.body);
        });
      }

      it("leaves focus standing on the dialog's container", () => {
        photos(['a', 'b']);
        const container = document.createElement('div');
        container.tabIndex = -1;
        host().before(container);
        container.appendChild(host());
        container.focus();
        expect(document.activeElement).withContext('precondition: focus on the container').toBe(container);

        tapRemove(0);

        expect(order()).withContext('the photos, a removed').toEqual(['b']);
        expect(document.activeElement).toBe(container);
        container.remove();
      });
    });

    it("leaves focus on another photo's menu button, which held it through the press and was not dropped", () => {
      photos(['a', 'b', 'c']);
      const menu = menuButton(0);
      menu?.focus();
      expect(document.activeElement).withContext("precondition: focus on a's menu button").toBe(menu);

      removeOf(1)?.click();
      fixture.detectChanges();
      TestBed.tick();

      expect(order()).withContext('the photos, b removed').toEqual(['a', 'c']);
      expect(document.activeElement).toBe(menu);
    });
  });

  it('gives its actions the shared row, and stacks them on one edge under the phone rule', async () => {
    await readDialogActions(CameraCaptureComponent, {}, container => {
      expectSharedRow(actionRowLook(container), 'the camera, a photo taken');
      expectStacked(stackedLook(container), 'the camera, a photo taken');
    }, camera =>
      camera.capturedImages.set([{ id: 'i0', file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), previewUrl: onePixelGif }])
    );
  });

  for (const locale of ['ja', 'tc'] as const) {
    it(`holds its stroked Cancel, alone, and its stroked ways out beside the filled Process to their words in ${locale}, in the runner's own CJK face: on one line of the row above 480px, and in a 320px window`, async () => {
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator(locale));
      await readDialogActions(CameraCaptureComponent, {}, container => {
        expect(actionRowLook(container).buttons.map(button => button.text)).toEqual([catalogTranslator(locale, { strict: true })('common.cancel')]);
        expectActionWordsHeld(container, `the camera, no image, ${locale}`);
      });
      await readDialogActions(CameraCaptureComponent, {}, container => {
        expect(actionRowLook(container).buttons.length).withContext('an image taken').toBeGreaterThan(1);
        expectActionWordsHeld(container, `the camera, an image taken, ${locale}`);
      }, camera =>
        camera.capturedImages.set([{ id: 'i0', file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), previewUrl: onePixelGif }])
      );
    });
  }

  it('holds its way out stroked: Cancel alone with no image, Retake beside the filled Process with one', async () => {
    await readDialogActions(CameraCaptureComponent, {}, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).withContext('no image').toEqual(['stroked']);
    });
    await readDialogActions(CameraCaptureComponent, {}, container => {
      expect(actionRowLook(container).buttons.map(button => button.kind)).withContext('an image taken').toEqual(['stroked', 'filled']);
    }, camera =>
      camera.capturedImages.set([{ id: 'i0', file: new File(['x'], 'r.jpg', { type: 'image/jpeg' }), previewUrl: onePixelGif }])
    );
  });
});
