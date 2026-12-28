import { setLogLevel, LogLevel } from '@angular/fire';
import { getApps } from '@angular/fire/app';

/** What `console.warn` was handed while one `silenceFirebaseWarnings()` call spent the advisory. */
export interface Silencing {
  /** The lines the stand-in took for the advisory and dropped. */
  dropped: string[];
  /** Every other line, each passed on to the console. */
  passed: string[];
}

let first: Silencing | null = null;

/**
 * The record of the bundle's first `silenceFirebaseWarnings()` call, the one
 * that spends the one-time advisory, or null before any call. Every file
 * calls the helper at module scope, so the advisory is gone before a spec can
 * spy on the console: this is where a case reads what was printed then. A
 * wording the stand-in no longer knows shows as nothing dropped and a line
 * passed (#621).
 */
export function firstSilencing(): Silencing | null {
  return first;
}

/**
 * Silences AngularFire's injection-context lines for the whole Karma run (#355, ADR 0088): the per-call
 * ones by log level, and the one-time advisory, which dev mode prints whatever the level, by tripping its
 * flag with one `getApps()` call while a stand-in `console.warn` drops it, the original put back in
 * `finally`. Idempotent, so every file that reaches a zone-wrapped call outside an injector calls it at
 * module scope for itself, and no spec asserts that either line prints, so silencing the run hides nothing.
 * The first call keeps what the stand-in saw (`firstSilencing`).
 */
export function silenceFirebaseWarnings(): void {
  setLogLevel(LogLevel.SILENT);
  const warn = console.warn;
  const seen: Silencing = { dropped: [], passed: [] };
  try {
    console.warn = (...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].includes('outside of an Injection context')) {
        seen.dropped.push(args[0]);
        return;
      }
      seen.passed.push(args.map(String).join(' '));
      warn.apply(console, args as []);
    };
    getApps();
  } finally {
    console.warn = warn;
    first ??= seen;
  }
}
