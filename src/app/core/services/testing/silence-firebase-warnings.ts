import { setLogLevel, LogLevel } from '@angular/fire';
import { getApps } from '@angular/fire/app';

/**
 * Silences AngularFire's injection-context lines for the whole Karma run (#355, ADR 0088): the per-call
 * ones by log level, and the one-time advisory, which dev mode prints whatever the level, by tripping its
 * flag with one `getApps()` call while a stand-in `console.warn` drops it, the original put back in
 * `finally`. Idempotent, so every file that reaches a zone-wrapped call outside an injector calls it at
 * module scope for itself, and no spec asserts that either line prints, so silencing the run hides nothing.
 */
export function silenceFirebaseWarnings(): void {
  setLogLevel(LogLevel.SILENT);
  const warn = console.warn;
  try {
    console.warn = (...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].includes('outside of an Injection context')) return;
      warn.apply(console, args as []);
    };
    getApps();
  } finally {
    console.warn = warn;
  }
}
