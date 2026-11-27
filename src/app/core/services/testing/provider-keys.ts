import { environment } from '../../../../environments/environment';

/**
 * Deletes `environment.geminiApiKey`, the one provider key the app reads from the build-time
 * environment, so a smoke run on a machine whose local environment holds a real key stays as silent as
 * CI's (#424, ADR 0134). Call it at module scope beside `silenceFirebaseWarnings()` in every smoke file
 * that can construct a provider service, and never restore the key: every module loads before jasmine
 * starts, so one call covers the whole run, and a restore would hand the key back to the specs after it.
 */
export function stripProviderKeys(): void {
  delete (environment as { geminiApiKey?: string }).geminiApiKey;
}
