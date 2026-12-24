/**
 * Classification of a provider or pipeline failure.
 *
 * A pure function rather than a service method: AIStrategyService needs it
 * to stamp an error class onto its diagnostics, and AIImportService already
 * depends on the strategy service — so this is the one place both can reach
 * without a cycle. The sentinel codes live here for the same reason.
 */

import type { ReceiptAttemptDiagnostics } from '../services/ai-types';

export interface AIErrorInfo {
  /** English, for logs and for the cases only a provider can describe. */
  message: string;
  /** Present when the app raised this itself and the screen can translate it. */
  messageKey?: string;
  type:
    | 'rate_limit'
    | 'auth'
    | 'network'
    | 'quota'
    | 'server'
    | 'timeout'
    | 'incomplete'
    | 'no_provider'
    | 'unknown';
  retryable: boolean;
}

/**
 * Thrown when no AI provider is configured at all.
 *
 * A code rather than a sentence, so the screen can say it in the user's
 * language. parseAIError used to recognize these throws by substring-matching
 * English prose, which meant rewording one silently reclassified it as an
 * unknown failure.
 */
export const AI_NO_PROVIDER = 'AI_NO_PROVIDER';

/** Thrown when an image was queued instead of processed, having no connection. */
export const AI_QUEUED_OFFLINE = 'AI_QUEUED_OFFLINE';

/**
 * Thrown when a capture had nowhere to go and the queue kept none of it.
 *
 * Nothing was stored, so the files are still wherever the caller holds them
 * and a second attempt costs nothing: this code says the capture is lost
 * unless the user makes one.
 */
export const AI_QUEUE_WRITE_FAILED = 'AI_QUEUE_WRITE_FAILED';

/**
 * Thrown when the queue kept some pages of a capture and refused the rest.
 *
 * Its own code rather than the one above, because the two need opposite
 * advice: the queue keys nothing on a photo's content, so a second attempt
 * would store the kept pages again and the drain would write their rows
 * twice. Never retryable, for that reason.
 */
export const AI_QUEUE_WRITE_PARTIAL = 'AI_QUEUE_WRITE_PARTIAL';

/**
 * The sentences for the two codes that leave photos in the queue, each of
 * which promises they are processed once the device is back online. That
 * holds only while Auto-sync is on, so a screen that reports the failure as
 * it happens shows one through `aiFailureLine`. Import History shows
 * `import.errorQueueWritePartial` without it, since its line is a dated record
 * of a capture gone by.
 */
export const QUEUED_RECEIPT_KEYS: ReadonlySet<string> = new Set([
  'import.errorQueuedOffline',
  'import.errorQueueWritePartial',
]);

/**
 * Thrown when no cloud provider can be reached for a request that needs one.
 *
 * A code rather than a sentence, following the receipt-to-note errors: the
 * message used to be English prose that AIImportService recognized by
 * substring and passed straight to the screen, so it could never be
 * translated, and rewording it would silently have reclassified the error.
 */
export const AI_CLOUD_UNAVAILABLE = 'AI_CLOUD_UNAVAILABLE';

/**
 * Thrown when a model's answer could not be read: cut off before its first
 * complete row, or never the list the prompt asked for.
 *
 * A class of its own rather than `unknown`, because it is the one failure the
 * app can act on itself — it means the answer outgrew the output budget the
 * prompt declared, and the record of how often it happens is what says whether
 * that budget is still right (#331).
 */
export const AI_ANSWER_INCOMPLETE = 'AI_ANSWER_INCOMPLETE';

/**
 * A receipt pipeline failure that carries what was learned before it failed.
 *
 * The message is the cause's own, so a caller comparing it against a sentinel
 * code or showing a provider's wording sees exactly what it saw before the
 * diagnostics existed; `cause` is kept for parseAIError, which reads the
 * error's name as well as its message. `override` because lib.es2022 already
 * declares `cause` on Error and tsconfig sets noImplicitOverride.
 */
export class ReceiptProcessingError extends Error {
  constructor(
    readonly diagnostics: ReceiptAttemptDiagnostics,
    override readonly cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'ReceiptProcessingError';
  }
}

/**
 * Parse raw AI API errors into user-friendly messages with error type classification.
 *
 * An answer that could not be read, `AI_ANSWER_INCOMPLETE` from
 * parseModelJsonArray or a bare SyntaxError from any other JSON path (#331), is
 * classed `incomplete` before any status test. Each status test is a substring
 * test, and a SyntaxError names the offset it stopped at, so `in JSON at
 * position 502` would otherwise read as the server branch's 502.
 */
export function parseAIError(error: unknown): AIErrorInfo {
  const source = error instanceof ReceiptProcessingError ? error.cause : error;
  const raw = source instanceof Error ? source.message : String(source);
  const lower = raw.toLowerCase();

  if (raw === AI_ANSWER_INCOMPLETE || source instanceof SyntaxError) {
    return {
      message: 'The AI answer was cut short and could not be read in full.',
      messageKey: 'import.errorAnswerIncomplete',
      type: 'incomplete',
      retryable: true
    };
  }

  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('resource_exhausted') || lower.includes('too many requests') || lower.includes('quota exceeded')) {
    return {
      message: 'AI rate limit reached. Please wait a moment and try again.',
      type: 'rate_limit',
      retryable: true
    };
  }

  if (lower.includes('401') || lower.includes('403') || lower.includes('unauthorized') || lower.includes('forbidden') || lower.includes('invalid api key') || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return {
      message: 'AI API key is invalid or expired.',
      messageKey: 'import.errorInvalidKey',
      type: 'auth',
      retryable: false
    };
  }

  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('net::') || lower.includes('econnrefused') || lower.includes('enotfound') || lower.includes('cors') || lower.includes('dns')) {
    return {
      message: 'Network error. Please check your internet connection and try again.',
      type: 'network',
      retryable: true
    };
  }

  if (lower.includes('402') || lower.includes('billing') || lower.includes('insufficient_quota') || lower.includes('payment required') || lower.includes('credit')) {
    return {
      message: 'AI service quota exceeded or billing issue. Please check your API account.',
      type: 'quota',
      retryable: false
    };
  }

  if (lower.includes('500') || lower.includes('502') || lower.includes('503') || lower.includes('internal server error') || lower.includes('service unavailable') || lower.includes('bad gateway') || lower.includes('overloaded')) {
    return {
      message: 'AI service is temporarily unavailable. Please try again shortly.',
      type: 'server',
      retryable: true
    };
  }

  const aborted = source instanceof Error && source.name === 'AbortError';
  if (aborted || lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort') || lower.includes('deadline_exceeded')) {
    return {
      message: 'AI processing timed out. Try with a clearer image or fewer files.',
      type: 'timeout',
      retryable: true
    };
  }

  if (raw === AI_NO_PROVIDER) {
    return {
      message: 'No AI provider is configured.',
      messageKey: 'import.errorNoProvider',
      type: 'no_provider',
      retryable: false
    };
  }
  if (raw === AI_CLOUD_UNAVAILABLE) {
    return {
      message: 'Cloud AI is not reachable.',
      messageKey: 'import.errorCloudUnavailable',
      type: 'network',
      retryable: true
    };
  }
  if (raw === AI_QUEUED_OFFLINE) {
    return {
      message: 'Image queued for processing when back online.',
      messageKey: 'import.errorQueuedOffline',
      type: 'network',
      retryable: false
    };
  }
  if (raw === AI_QUEUE_WRITE_FAILED) {
    return {
      message: 'The capture could not be stored for later.',
      messageKey: 'import.errorQueueWrite',
      type: 'unknown',
      retryable: false
    };
  }
  if (raw === AI_QUEUE_WRITE_PARTIAL) {
    return {
      message: 'Only part of the capture could be stored for later.',
      messageKey: 'import.errorQueueWritePartial',
      type: 'unknown',
      retryable: false
    };
  }

  return {
    message: `AI processing failed: ${raw}`,
    type: 'unknown',
    retryable: true
  };
}
