import { Injectable, inject } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { AnalyticsService } from './analytics.service';
import { ImportHistoryService } from './import-history.service';
import { AuthService } from './auth.service';
import { PwaService } from './pwa.service';
import { ProviderKeyService } from './provider-key.service';
import { ReceiptAttemptDiagnostics } from './ai-types';
import { AnalyticsEventParams } from '../config/analytics-events';
import {
  AI_CLOUD_UNAVAILABLE,
  AI_NO_PROVIDER,
  AI_QUEUED_OFFLINE,
  ReceiptProcessingError,
  parseAIError,
} from '../utils/ai-error.utils';
import {
  ImportHistory,
  ImportProvenance,
  ReceiptDoor,
  ReceiptFailureClass,
} from '../../models';

/** The three failures the pipeline decides itself, with no error to classify. */
export type ReceiptFailureReason = 'no_provider' | 'nothing_extracted' | 'queue_write';

const REASON_MESSAGES: Record<ReceiptFailureReason, string> = {
  no_provider: 'No AI provider is configured.',
  nothing_extracted: 'No transaction could be read from the image.',
  queue_write: 'The image could not be saved for later processing.',
};

function isReason(value: unknown): value is ReceiptFailureReason {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(REASON_MESSAGES, value);
}

type ReceiptImportPayload = AnalyticsEventParams<'receipt_import'>;
type ReceiptConfirmPayload = AnalyticsEventParams<'receipt_confirm'>;

/**
 * One receipt attempt, from the moment a door decides to run it to the one
 * branch that settles it.
 *
 * `succeeded` and `queued` send the event; `failed` writes the failed record
 * and sends it. Only the first call does anything — the camera dialog has
 * five terminal branches, two of them inside helpers, and the guard is what
 * makes counting an attempt twice structurally impossible rather than a
 * thing each door has to be careful about.
 */
export interface ReceiptAttempt {
  succeeded(result: { diagnostics?: ReceiptAttemptDiagnostics }): void;
  failed(errorOrReason: unknown): void;
  queued(): void;
}

/**
 * The analytics payload for one settled attempt — every dimension filled.
 *
 * `door` excludes 'queue' in its type, not just its convention: the queue
 * door never sends — ReceiptAttemptService.begin's `send` returns behind an
 * `if (door === 'queue') return;` guard before it ever calls this, so the
 * call site's `door` is already narrowed to `Exclude<ReceiptDoor, 'queue'>`
 * by the time it gets here.
 */
export function buildReceiptImportPayload(
  door: Exclude<ReceiptDoor, 'queue'>,
  outcome: ReceiptImportPayload['outcome'],
  diagnostics: ReceiptAttemptDiagnostics | null,
  failure: ReceiptFailureClass | null
): ReceiptImportPayload {
  return {
    outcome,
    path: door,
    engine: engineOf(diagnostics),
    provider: diagnostics?.provider ?? 'none',
    failure: failure ?? 'none',
    duration: durationBucket(diagnostics?.durationMs),
  };
}

/**
 * The analytics payload for one confirmed receipt review: the import wizard's
 * batch holding a receipt, its record read back, or the transaction form's
 * save of a new transaction its scan filled, counted off that one row (no
 * record is written there). It names the door whose review was confirmed, the
 * engine that read it, named as `receipt_import` names it, and how many of the
 * types its reader flagged landed and how many were flipped, each as a bucket
 * rather than the count.
 *
 * `door` excludes 'queue' as `buildReceiptImportPayload`'s does: the drain
 * confirms nothing a reviewer saw. It is the only compile-time guard on
 * `path`, which the taxonomy's derived type reads as a plain string.
 */
export function buildReceiptConfirmPayload(
  door: Exclude<ReceiptDoor, 'queue'>,
  diagnostics: ReceiptAttemptDiagnostics | null,
  counts: Pick<ImportHistory, 'typesFlagged' | 'typesFlipped'>
): ReceiptConfirmPayload {
  return {
    path: door,
    engine: engineOf(diagnostics),
    type_flagged: countBucket(counts.typesFlagged),
    type_flipped: countBucket(counts.typesFlipped),
  };
}

/** A record leaves a zero count out, so an absent count reads as none. */
function countBucket(count: number | undefined): ReceiptConfirmPayload['type_flagged'] {
  if (count === undefined || count < 1) return 'none';
  return count === 1 ? 'one' : 'several';
}

function engineOf(diagnostics: ReceiptAttemptDiagnostics | null): ReceiptImportPayload['engine'] {
  if (!diagnostics) return 'none';
  if (diagnostics.fellBackFrom === 'native') return 'cloud_after_native';
  if (diagnostics.fellBackFrom === 'cloud') return 'native_after_cloud';
  return diagnostics.engine;
}

function durationBucket(durationMs: number | undefined): ReceiptImportPayload['duration'] {
  if (durationMs === undefined) return 'none';
  if (durationMs < 5000) return 'under_5s';
  if (durationMs < 15000) return '5s_to_15s';
  if (durationMs < 60000) return '15s_to_60s';
  return 'over_60s';
}

/**
 * What a failure was, from whichever shape the door caught.
 *
 * The no-provider sentinel is filed as `no_provider` here even though
 * parseAIError calls it `auth` — that classification exists so the wizard
 * can offer the key hint; for the record and the report the honest class is
 * that nothing was configured.
 *
 * The cloud sentinel is filed the same way when the caller knows no provider
 * is set (`context.providerAbsent`): a drain that ran online with no key
 * never reached a provider, and filed as network it would read as a
 * connection problem. It takes the no-provider sentence and drops the
 * diagnostics, which describe a cloud pass that never named a provider.
 * Without that knowledge — offline, or before the keys were read — the
 * sentinel stays network, since the cause could be either.
 */
export function classifyReceiptFailure(errorOrReason: unknown, context?: { providerAbsent?: boolean }): {
  failure: ReceiptFailureClass;
  diagnostics: ReceiptAttemptDiagnostics | null;
  message: string;
} {
  if (isReason(errorOrReason)) {
    return { failure: errorOrReason, diagnostics: null, message: REASON_MESSAGES[errorOrReason] };
  }
  const raw = errorOrReason instanceof Error ? errorOrReason.message : String(errorOrReason);
  if (raw === AI_CLOUD_UNAVAILABLE && context?.providerAbsent) {
    return { failure: 'no_provider', diagnostics: null, message: REASON_MESSAGES.no_provider };
  }
  const diagnostics = errorOrReason instanceof ReceiptProcessingError ? errorOrReason.diagnostics : null;
  const parsed = parseAIError(errorOrReason);
  const failure: ReceiptFailureClass = raw === AI_NO_PROVIDER
    ? 'no_provider'
    : (diagnostics?.errorType ?? parsed.type);
  return { failure, diagnostics, message: parsed.message };
}

/** The record slots for an attempt — absent where nothing is known (ADR 0059). */
export function provenanceOf(
  door: ReceiptDoor,
  diagnostics: ReceiptAttemptDiagnostics | null | undefined,
  failure?: ReceiptFailureClass
): ImportProvenance {
  return {
    door,
    ...(diagnostics ? { engine: diagnostics.engine, durationMs: diagnostics.durationMs } : {}),
    ...(diagnostics?.fellBackFrom ? { fellBackFrom: diagnostics.fellBackFrom } : {}),
    ...(diagnostics?.provider ? { provider: diagnostics.provider } : {}),
    ...(failure ? { errorType: failure } : {}),
  };
}

/**
 * Records a receipt attempt where it runs.
 *
 * The only caller of AnalyticsService.trackReceiptImport, and the only
 * writer of a failed-attempt record: four doors run the same pipeline and
 * each used to report differently or not at all. The queue door records and
 * never sends — `queued_offline` was terminal for the attempt when the image
 * was captured, and a second event on the drain would double the denominator
 * (docs/analytics.md). An attempt record is never allowed to be a
 * precondition for the user's receipt — `once` catches whatever its terminal
 * throws, so a broken analytics call can't turn a working scan into an error.
 */
@Injectable({ providedIn: 'root' })
export class ReceiptAttemptService {
  private analytics = inject(AnalyticsService);
  private importHistory = inject(ImportHistoryService);
  private authService = inject(AuthService);
  private pwa = inject(PwaService);
  private providerKeys = inject(ProviderKeyService);

  /**
   * Open one attempt's handle, whose `failed` takes the `AI_QUEUED_OFFLINE`
   * sentinel as `queued()` would. The receipt doors raise it outside any `try`
   * that could call `queued()`, so this one chokepoint sends `queued_offline`
   * for a kept capture and writes it no failure record.
   */
  begin(door: ReceiptDoor, kind: 'receipt_image' | 'screenshot', files: File[]): ReceiptAttempt {
    let settled = false;
    const once = (settle: () => void): void => {
      if (settled) return;
      settled = true;
      try {
        settle();
      } catch (error) {
        console.warn(`[ReceiptAttempt] The ${door} attempt's terminal threw:`, error);
      }
    };
    const send = (
      outcome: ReceiptImportPayload['outcome'],
      diagnostics: ReceiptAttemptDiagnostics | null,
      failure: ReceiptFailureClass | null
    ): void => {
      if (door === 'queue') return;
      this.analytics.trackReceiptImport(
        buildReceiptImportPayload(door, outcome, diagnostics, failure)
      );
    };

    return {
      succeeded: result => once(() => {
        send('ok', result.diagnostics ?? null, null);
      }),
      queued: () => once(() => {
        send('queued_offline', null, null);
      }),
      // The receipt doors raise AI_QUEUED_OFFLINE from outside any try block
      // that could call queued() — the statement door never raises it, since
      // the drain would read a statement page as a receipt — so the sentinel
      // arrives here, at the one chokepoint every door's failed() runs
      // through, and all four are covered by translating it once. A queued
      // image is a queue outcome, not a failure kind: it takes the same path
      // queued() takes, not a failure class of its own, and no failure record
      // is written for a capture that was kept.
      failed: errorOrReason => once(() => {
        if (errorOrReason instanceof Error && errorOrReason.message === AI_QUEUED_OFFLINE) {
          send('queued_offline', null, null);
          return;
        }
        const { failure, diagnostics, message } = classifyReceiptFailure(errorOrReason, {
          providerAbsent: this.providerAbsent(),
        });
        void this.recordFailure(door, kind, files, provenanceOf(door, diagnostics, failure), message);
        send('failed', diagnostics, failure);
      }),
    };
  }

  /**
   * Whether no provider is known to be set, read when the attempt fails, so a
   * key load that lands while the attempt runs is seen. The queue's drain
   * waits for the account's providers, whose bring-up reads the keys first,
   * before it opens its attempt, so a drain stays network only when that read
   * itself failed. Only an online device whose keys were read and hold none
   * can say so; keys not loaded, or a read that failed, say nothing either way.
   */
  private providerAbsent(): boolean {
    const keys = this.providerKeys.keys();
    return this.pwa.isOnline()
      && keys !== null
      && !this.providerKeys.loadFailed()
      && !keys.gemini && !keys.openai && !keys.claude;
  }

  private async recordFailure(
    door: ReceiptDoor,
    kind: 'receipt_image' | 'screenshot',
    files: File[],
    provenance: ImportProvenance,
    message: string
  ): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) return;

    const record: Omit<ImportHistory, 'id'> = {
      userId,
      importedAt: Timestamp.now(),
      source: 'image',
      fileType: kind,
      fileName: files[0]?.name ?? '',
      fileSize: files.reduce((sum, f) => sum + f.size, 0),
      transactionCount: 0,
      successCount: 0,
      skippedCount: 0,
      errorCount: 1,
      totalIncome: 0,
      totalExpenses: 0,
      status: 'failed',
      duplicatesSkipped: 0,
      errors: [{ message }],
      ...provenance,
    };

    try {
      await this.importHistory.saveImportHistory(record);
    } catch (error) {
      console.warn(`[ReceiptAttempt] Could not record a failed ${door} attempt:`, error);
    }
  }
}
