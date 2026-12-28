import { TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import {
  ReceiptAttemptService,
  buildReceiptConfirmPayload,
  buildReceiptImportPayload,
  classifyReceiptFailure,
  provenanceOf,
} from './receipt-attempt.service';
import { AnalyticsService } from './analytics.service';
import { ImportHistoryService } from './import-history.service';
import { AuthService } from './auth.service';
import { PwaService } from './pwa.service';
import { ProviderKeyService } from './provider-key.service';
import { ReceiptAttemptDiagnostics } from './ai-types';
import { ImportHistory, ProviderSecrets } from '../../models';
import {
  AI_CLOUD_UNAVAILABLE,
  AI_NO_PROVIDER,
  AI_QUEUED_OFFLINE,
  ReceiptProcessingError,
} from '../utils/ai-error.utils';

describe('ReceiptAttemptService', () => {
  const cloud: ReceiptAttemptDiagnostics = { engine: 'cloud', provider: 'gemini', durationMs: 3200 };

  /**
   * What the strategy raises when no cloud provider can be reached: the
   * sentinel, wrapped with the diagnostics of a cloud pass that never named a
   * provider.
   */
  const cloudUnavailable = (): ReceiptProcessingError => new ReceiptProcessingError(
    { engine: 'cloud', provider: null, durationMs: 1, errorType: 'network', retryable: true },
    new Error(AI_CLOUD_UNAVAILABLE)
  );

  describe('buildReceiptImportPayload', () => {
    it('fills every dimension with none when nothing ran', () => {
      expect(buildReceiptImportPayload('camera', 'failed', null, 'no_provider')).toEqual({
        outcome: 'failed', path: 'camera', engine: 'none', provider: 'none',
        failure: 'no_provider', duration: 'none',
      });
    });

    it('names a plain engine, and the fallback pair when one fell back', () => {
      expect(buildReceiptImportPayload('wizard', 'ok', cloud, null).engine).toBe('cloud');
      expect(buildReceiptImportPayload('wizard', 'ok', { ...cloud, engine: 'native', provider: null }, null).engine)
        .toBe('native');
      expect(buildReceiptImportPayload('wizard', 'ok', { ...cloud, fellBackFrom: 'native' }, null).engine)
        .toBe('cloud_after_native');
      expect(buildReceiptImportPayload('wizard', 'ok', { engine: 'native', fellBackFrom: 'cloud', provider: 'openai', durationMs: 1 }, null).engine)
        .toBe('native_after_cloud');
    });

    it('reports the provider as none when no cloud request was made', () => {
      expect(buildReceiptImportPayload('form', 'ok', { ...cloud, provider: null }, null).provider).toBe('none');
      expect(buildReceiptImportPayload('form', 'ok', { ...cloud, provider: 'claude' }, null).provider).toBe('claude');
    });

    it('buckets the duration at 5, 15 and 60 seconds', () => {
      const at = (durationMs: number) =>
        buildReceiptImportPayload('camera', 'ok', { ...cloud, durationMs }, null).duration;
      expect(at(0)).toBe('under_5s');
      expect(at(4999)).toBe('under_5s');
      expect(at(5000)).toBe('5s_to_15s');
      expect(at(14999)).toBe('5s_to_15s');
      expect(at(15000)).toBe('15s_to_60s');
      expect(at(59999)).toBe('15s_to_60s');
      expect(at(60000)).toBe('over_60s');
    });

    it('sends failure none on success and the class on failure', () => {
      expect(buildReceiptImportPayload('camera', 'ok', cloud, null).failure).toBe('none');
      expect(buildReceiptImportPayload('camera', 'failed', cloud, 'rate_limit').failure).toBe('rate_limit');
      expect(buildReceiptImportPayload('camera', 'queued_offline', null, null)).toEqual({
        outcome: 'queued_offline', path: 'camera', engine: 'none', provider: 'none',
        failure: 'none', duration: 'none',
      });
    });
  });

  describe('buildReceiptConfirmPayload', () => {
    it('buckets each count as none, one or several', () => {
      const at = (count: number | undefined) => {
        const payload = buildReceiptConfirmPayload('camera', cloud, { typesFlagged: count, typesFlipped: count });
        return [payload.type_flagged, payload.type_flipped];
      };
      expect(at(undefined)).toEqual(['none', 'none']);
      expect(at(0)).toEqual(['none', 'none']);
      expect(at(1)).toEqual(['one', 'one']);
      expect(at(2)).toEqual(['several', 'several']);
      expect(at(17)).toEqual(['several', 'several']);
      expect(buildReceiptConfirmPayload('wizard', cloud, { typesFlagged: 3, typesFlipped: 1 })).toEqual({
        path: 'wizard', engine: 'cloud', type_flagged: 'several', type_flipped: 'one',
      });
    });

    it('names the engine as receipt_import does, the fallback pair included', () => {
      const ran: ReceiptAttemptDiagnostics[] = [
        cloud,
        { ...cloud, engine: 'native', provider: null },
        { ...cloud, fellBackFrom: 'native' },
        { engine: 'native', fellBackFrom: 'cloud', provider: 'openai', durationMs: 1 },
      ];
      const confirmed = ran.map(diagnostics => buildReceiptConfirmPayload('form', diagnostics, {}).engine);
      expect(confirmed).toEqual(['cloud', 'native', 'cloud_after_native', 'native_after_cloud']);
      expect(confirmed)
        .withContext('the two events name one attempt alike')
        .toEqual(ran.map(diagnostics => buildReceiptImportPayload('form', 'ok', diagnostics, null).engine));
    });

    it('reports the engine as none when nothing was timed', () => {
      expect(buildReceiptConfirmPayload('camera', null, {})).toEqual({
        path: 'camera', engine: 'none', type_flagged: 'none', type_flipped: 'none',
      });
    });
  });

  describe('classifyReceiptFailure', () => {
    it('takes a pipeline reason as its own class', () => {
      expect(classifyReceiptFailure('nothing_extracted').failure).toBe('nothing_extracted');
      expect(classifyReceiptFailure('queue_write').failure).toBe('queue_write');
      expect(classifyReceiptFailure('no_provider').diagnostics).toBeNull();
    });

    it('reads a ReceiptProcessingError by its diagnostics', () => {
      const error = new ReceiptProcessingError(
        { ...cloud, errorType: 'timeout', retryable: true },
        new Error('Request was aborted')
      );
      const classified = classifyReceiptFailure(error);
      expect(classified.failure).toBe('timeout');
      expect(classified.diagnostics).toBe(error.diagnostics);
    });

    it('classifies a bare error with parseAIError', () => {
      expect(classifyReceiptFailure(new Error('429 too many requests')).failure).toBe('rate_limit');
      expect(classifyReceiptFailure(new Error('something odd')).failure).toBe('unknown');
    });

    it('does not take a prototype property as a pipeline reason', () => {
      expect(classifyReceiptFailure('constructor').failure).toBe('unknown');
      expect(classifyReceiptFailure('toString').failure).toBe('unknown');
    });

    it('files the no-provider sentinel under no_provider, not auth', () => {
      expect(classifyReceiptFailure(new Error(AI_NO_PROVIDER)).failure).toBe('no_provider');
    });

    it('files the no-provider sentinel under no_provider whatever diagnostics it arrives wrapped in', () => {
      const wrapped = new ReceiptProcessingError(
        { engine: 'cloud', provider: null, durationMs: 1, errorType: 'auth', retryable: false },
        new Error(AI_NO_PROVIDER)
      );

      expect(classifyReceiptFailure(wrapped).failure).toBe('no_provider');
    });

    it('still files a refused key under auth', () => {
      expect(classifyReceiptFailure(new Error('401 Unauthorized')).failure).toBe('auth');
    });

    it('files the cloud sentinel under no_provider, with no diagnostics, when no provider is known to be set', () => {
      for (const error of [new Error(AI_CLOUD_UNAVAILABLE), cloudUnavailable()]) {
        expect(classifyReceiptFailure(error, { providerAbsent: true }))
          .withContext(error.name)
          .toEqual({ failure: 'no_provider', diagnostics: null, message: 'No AI provider is configured.' });
      }
    });

    it('keeps the cloud sentinel under network while the provider is not known to be absent (pin)', () => {
      const wrapped = cloudUnavailable();
      for (const error of [new Error(AI_CLOUD_UNAVAILABLE), wrapped]) {
        expect(classifyReceiptFailure(error).failure).withContext(`${error.name}, no context`).toBe('network');
        expect(classifyReceiptFailure(error, { providerAbsent: false }).failure)
          .withContext(`${error.name}, providerAbsent false`)
          .toBe('network');
      }
      expect(classifyReceiptFailure(wrapped, { providerAbsent: false }).diagnostics).toBe(wrapped.diagnostics);
    });

    it('keeps a real connection failure under network when no provider is set (pin)', () => {
      expect(classifyReceiptFailure(new Error('Failed to fetch'), { providerAbsent: true }).failure).toBe('network');
    });
  });

  describe('provenanceOf', () => {
    it('spreads only what is known', () => {
      expect(provenanceOf('wizard', null)).toEqual({ door: 'wizard' });
      expect(provenanceOf('camera', cloud)).toEqual({
        door: 'camera', engine: 'cloud', provider: 'gemini', durationMs: 3200,
      });
      expect(provenanceOf('form', { ...cloud, provider: null, fellBackFrom: 'native' }, 'timeout')).toEqual({
        door: 'form', engine: 'cloud', fellBackFrom: 'native', durationMs: 3200, errorType: 'timeout',
      });
    });
  });

  describe('the handle', () => {
    let service: ReceiptAttemptService;
    let analytics: jasmine.SpyObj<AnalyticsService>;
    let history: jasmine.SpyObj<ImportHistoryService>;
    let pwa: { isOnline: WritableSignal<boolean> };
    let providerKeys: { keys: WritableSignal<ProviderSecrets | null>; loadFailed: WritableSignal<boolean> };
    const files = [
      new File(['aaaa'], 'first.jpg', { type: 'image/jpeg' }),
      new File(['bb'], 'second.jpg', { type: 'image/jpeg' }),
    ];

    beforeEach(() => {
      analytics = jasmine.createSpyObj<AnalyticsService>('AnalyticsService', ['trackReceiptImport']);
      history = jasmine.createSpyObj<ImportHistoryService>('ImportHistoryService', ['saveImportHistory']);
      history.saveImportHistory.and.resolveTo('hist-1');
      pwa = { isOnline: signal(true) };
      providerKeys = { keys: signal<ProviderSecrets | null>({}), loadFailed: signal(false) };
      TestBed.configureTestingModule({
        providers: [
          ReceiptAttemptService,
          { provide: AnalyticsService, useValue: analytics },
          { provide: ImportHistoryService, useValue: history },
          { provide: AuthService, useValue: { userId: signal<string | null>('user-1') } },
          { provide: PwaService, useValue: pwa },
          { provide: ProviderKeyService, useValue: providerKeys },
        ],
      });
      service = TestBed.inject(ReceiptAttemptService);
    });

    /** The one record a queued scan's failed drain writes. */
    async function drainFails(): Promise<Omit<ImportHistory, 'id'>> {
      history.saveImportHistory.calls.reset();
      service.begin('queue', 'receipt_image', files).failed(cloudUnavailable());
      await Promise.resolve();
      expect(history.saveImportHistory).toHaveBeenCalledTimes(1);
      return history.saveImportHistory.calls.mostRecent().args[0];
    }

    it('files a drain that failed online with no provider set as no_provider, with no engine slots', async () => {
      const written = await drainFails();

      expect(written).toEqual(jasmine.objectContaining({
        door: 'queue',
        status: 'failed',
        errorType: 'no_provider',
        errors: [{ message: 'No AI provider is configured.' }],
      }));
      for (const slot of ['engine', 'durationMs', 'provider', 'fellBackFrom']) {
        expect(slot in written).withContext(slot).toBeFalse();
      }
      expect(analytics.trackReceiptImport).not.toHaveBeenCalled();
    });

    it('reads the keys when the attempt fails, not when it begins', async () => {
      providerKeys.keys.set(null);
      const attempt = service.begin('queue', 'receipt_image', files);
      providerKeys.keys.set({});
      attempt.failed(cloudUnavailable());
      await Promise.resolve();

      expect(history.saveImportHistory).toHaveBeenCalledWith(
        jasmine.objectContaining({ door: 'queue', errorType: 'no_provider' })
      );
    });

    it('keeps a drain under network, with its engine slots, while the provider\'s absence is not known (pin)', async () => {
      const unknowns: [string, () => void][] = [
        ['offline', () => pwa.isOnline.set(false)],
        ['keys still loading', () => providerKeys.keys.set(null)],
        ['keys could not be read', () => providerKeys.loadFailed.set(true)],
        ['a Gemini key', () => providerKeys.keys.set({ gemini: 'gemini-key' })],
        ['an OpenAI key', () => providerKeys.keys.set({ openai: 'openai-key' })],
        ['a Claude key', () => providerKeys.keys.set({ claude: 'claude-key' })],
        ['an OpenRouter key', () => providerKeys.keys.set({ openrouter: 'openrouter-key' })],
      ];
      for (const [state, arrange] of unknowns) {
        pwa.isOnline.set(true);
        providerKeys.keys.set({});
        providerKeys.loadFailed.set(false);
        arrange();

        expect(await drainFails()).withContext(state).toEqual(jasmine.objectContaining({
          door: 'queue',
          errorType: 'network',
          engine: 'cloud',
          durationMs: 1,
          errors: [{ message: 'Cloud AI is not reachable.' }],
        }));
      }
    });

    it('sends exactly one event per handle, whichever branch settles it first', () => {
      const attempt = service.begin('camera', 'receipt_image', files);
      attempt.failed('nothing_extracted');
      attempt.succeeded({ diagnostics: cloud });
      attempt.queued();
      attempt.failed(new Error('boom'));

      expect(analytics.trackReceiptImport).toHaveBeenCalledTimes(1);
      expect(analytics.trackReceiptImport).toHaveBeenCalledWith(
        jasmine.objectContaining({ outcome: 'failed', failure: 'nothing_extracted' })
      );
    });

    it('sends ok with the result diagnostics and writes no record', () => {
      service.begin('wizard', 'receipt_image', files).succeeded({ diagnostics: { ...cloud, fellBackFrom: 'native' } });

      expect(analytics.trackReceiptImport).toHaveBeenCalledWith({
        outcome: 'ok', path: 'wizard', engine: 'cloud_after_native', provider: 'gemini',
        failure: 'none', duration: 'under_5s',
      });
      expect(history.saveImportHistory).not.toHaveBeenCalled();
    });

    it('names OpenRouter on the event when the attempt routed to it', () => {
      service.begin('wizard', 'receipt_image', files).succeeded({ diagnostics: { ...cloud, provider: 'openrouter' } });

      expect(analytics.trackReceiptImport).toHaveBeenCalledWith(
        jasmine.objectContaining({ outcome: 'ok', engine: 'cloud', provider: 'openrouter' })
      );
    });

    it('writes a failed record named after the first file and sized by all of them', async () => {
      const error = new ReceiptProcessingError(
        { ...cloud, errorType: 'timeout', retryable: true }, new Error('Request was aborted')
      );
      service.begin('camera', 'receipt_image', files).failed(error);
      await Promise.resolve();

      expect(history.saveImportHistory).toHaveBeenCalledWith(jasmine.objectContaining({
        userId: 'user-1',
        source: 'image', fileType: 'receipt_image', fileName: 'first.jpg', fileSize: 6,
        status: 'failed', errorCount: 1, successCount: 0, transactionCount: 0,
        door: 'camera', engine: 'cloud', provider: 'gemini', durationMs: 3200, errorType: 'timeout',
        errors: [{ message: 'AI processing timed out. Try with a clearer image or fewer files.' }],
      }));
      expect('fellBackFrom' in history.saveImportHistory.calls.mostRecent().args[0]).toBeFalse();
    });

    it('keeps the count of the photos on a failed record of several, and none on a record of one', async () => {
      service.begin('camera', 'receipt_image', files).failed('no_provider');
      await Promise.resolve();

      expect(files.length).toBeGreaterThan(1);
      expect(history.saveImportHistory.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({ fileName: files[0].name, imageCount: files.length })
      );

      service.begin('camera', 'receipt_image', [files[0]]).failed('no_provider');
      await Promise.resolve();

      const single = history.saveImportHistory.calls.mostRecent().args[0];
      expect(single.fileName).toBe(files[0].name);
      expect('imageCount' in single).toBeFalse();
    });

    it('records a reason with no engine slots at all', async () => {
      service.begin('camera', 'receipt_image', files).failed('no_provider');
      await Promise.resolve();

      const written = history.saveImportHistory.calls.mostRecent().args[0];
      expect(written.errorType).toBe('no_provider');
      expect('engine' in written).toBeFalse();
      expect('provider' in written).toBeFalse();
      expect('durationMs' in written).toBeFalse();
    });

    it('sends queued_offline and writes nothing', () => {
      service.begin('camera', 'receipt_image', files).queued();

      expect(analytics.trackReceiptImport).toHaveBeenCalledWith(
        jasmine.objectContaining({ outcome: 'queued_offline', engine: 'none' })
      );
      expect(history.saveImportHistory).not.toHaveBeenCalled();
    });

    it('takes the offline sentinel as queued, not failed, when it reaches failed()', async () => {
      const attempt = service.begin('camera', 'receipt_image', files);
      attempt.failed(new Error(AI_QUEUED_OFFLINE));
      await Promise.resolve();

      expect(analytics.trackReceiptImport).toHaveBeenCalledWith(
        jasmine.objectContaining({ outcome: 'queued_offline', engine: 'none' })
      );
      expect(history.saveImportHistory).not.toHaveBeenCalled();

      attempt.succeeded({ diagnostics: cloud });
      expect(analytics.trackReceiptImport).toHaveBeenCalledTimes(1);
    });

    it('writes nothing and sends nothing for the offline sentinel on the queue door', async () => {
      service.begin('queue', 'receipt_image', files).failed(new Error(AI_QUEUED_OFFLINE));
      await Promise.resolve();

      expect(analytics.trackReceiptImport).not.toHaveBeenCalled();
      expect(history.saveImportHistory).not.toHaveBeenCalled();
    });

    it('records but never sends for the queue door', async () => {
      const attempt = service.begin('queue', 'receipt_image', files);
      attempt.failed(new Error('503 service unavailable'));
      await Promise.resolve();

      expect(analytics.trackReceiptImport).not.toHaveBeenCalled();
      expect(history.saveImportHistory).toHaveBeenCalledWith(
        jasmine.objectContaining({ door: 'queue', errorType: 'server' })
      );

      service.begin('queue', 'receipt_image', files).succeeded({ diagnostics: cloud });
      expect(analytics.trackReceiptImport).not.toHaveBeenCalled();
    });

    it('does not let a throwing terminal escape, and still counts as settled', () => {
      analytics.trackReceiptImport.and.throwError('boom');
      const attempt = service.begin('camera', 'receipt_image', files);

      expect(() => attempt.succeeded({ diagnostics: cloud })).not.toThrow();
      expect(analytics.trackReceiptImport).toHaveBeenCalledTimes(1);

      attempt.failed(new Error('x'));
      expect(history.saveImportHistory)
        .withContext('the guard was set before the throw, so a later terminal is a no-op')
        .not.toHaveBeenCalled();
    });

    it('still writes the record when the analytics call throws', async () => {
      analytics.trackReceiptImport.and.throwError('boom');

      expect(() => service.begin('camera', 'receipt_image', files).failed(new Error('x'))).not.toThrow();
      await Promise.resolve();

      expect(history.saveImportHistory).toHaveBeenCalled();
    });

    it('never throws when the record cannot be written', async () => {
      history.saveImportHistory.and.rejectWith(new Error('permission-denied'));
      expect(() => service.begin('form', 'receipt_image', files).failed(new Error('x'))).not.toThrow();
      await Promise.resolve();
      expect(analytics.trackReceiptImport).toHaveBeenCalledTimes(1);
    });

    it('writes no record when nobody is signed in', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ReceiptAttemptService,
          { provide: AnalyticsService, useValue: analytics },
          { provide: ImportHistoryService, useValue: history },
          { provide: AuthService, useValue: { userId: signal<string | null>(null) } },
          { provide: PwaService, useValue: pwa },
          { provide: ProviderKeyService, useValue: providerKeys },
        ],
      });
      TestBed.inject(ReceiptAttemptService).begin('form', 'receipt_image', files).failed(new Error('x'));
      await Promise.resolve();
      expect(history.saveImportHistory).not.toHaveBeenCalled();
      expect(analytics.trackReceiptImport).toHaveBeenCalledTimes(1);
    });
  });
});
