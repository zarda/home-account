import { Injectable, computed, inject, signal } from '@angular/core';
import { deleteField } from '@angular/fire/firestore';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import {
  LLMProvider,
  LegacyProviderApiKeys,
  ProviderSecrets,
  UserPreferences
} from '../../models';

/**
 * Keep only the provider fields: FirestoreService.getDocument also returns the
 * document id and the updatedAt stamp. Exported as a pure seam for the spec.
 */
export function pickProviderSecrets(data: Record<string, unknown> | null): ProviderSecrets {
  const secrets: ProviderSecrets = {};
  if (!data) return secrets;

  for (const provider of ['gemini', 'openai', 'claude'] as const) {
    const value = data[provider];
    if (typeof value === 'string' && value.trim() !== '') {
      secrets[provider] = value;
    }
  }
  return secrets;
}

/**
 * The signed-in user's AI provider keys, held at users/{uid}/secrets/providers.
 *
 * They used to live on UserPreferences, which the app subscribes to wholesale,
 * so every snapshot of the user document carried them. Here they are read once
 * per session by the code that actually needs them.
 */
@Injectable({ providedIn: 'root' })
export class ProviderKeyService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);

  private cache = signal<ProviderSecrets | null>(null);
  private cachedUserId = signal<string | null>(null);
  private failed = signal<boolean>(false);
  private inFlight: Promise<ProviderSecrets> | null = null;
  private inFlightFor: string | null = null;

  /** Last loaded keys, or null before the first load / after an account switch. */
  readonly keys = computed<ProviderSecrets | null>(() =>
    this.authService.userId() === this.cachedUserId() ? this.cache() : null
  );

  /**
   * True when the signed-in account's most recent key load rejected: its read
   * (offline with a cold cache, or refused) or the legacy-key migration's
   * writes. A load that settles after its account left changes nothing; a
   * saved key's write-through and clearCache() reset it.
   */
  readonly loadFailed = computed(() => this.failed());

  private secretsPath(userId: string): string {
    return `users/${userId}/secrets/providers`;
  }

  /** Load once per session and return the signed-in user's provider keys. */
  async resolve(): Promise<ProviderSecrets> {
    const userId = this.authService.userId();
    if (!userId) {
      this.clearCache();
      return {};
    }

    const cached = this.keys();
    if (cached) return cached;

    // Dedupe concurrent AI calls racing a cold cache, but only for the account
    // that started the load: on a shared device the previous user's load can
    // still be pending when the next one signs in, and handing them that
    // promise would initialize the providers with someone else's key.
    if (this.inFlight && this.inFlightFor === userId) return this.inFlight;

    const pending = this.load(userId);
    this.inFlight = pending;
    this.inFlightFor = userId;
    void pending.finally(() => {
      if (this.inFlight === pending) {
        this.inFlight = null;
        this.inFlightFor = null;
      }
    });
    return pending;
  }

  /**
   * Read the account's keys and move any legacy ones over. The account can
   * change during either await, the read or the migration's write, so it is
   * compared after both and again on failure: a departed account's keys never
   * become the cache, and its outcome never touches the next account's failure
   * flag.
   */
  private async load(userId: string): Promise<ProviderSecrets> {
    try {
      const raw = await this.firestoreService.getDocument<Record<string, unknown>>(
        this.secretsPath(userId)
      );
      const stored = await this.migrateFromPreferences(userId, pickProviderSecrets(raw));

      // The account can change during either await: the read, or the
      // migration's own write. A departed account's keys must not become the
      // cache, and its outcome must not touch the next account's failure flag.
      if (this.authService.userId() !== userId) return {};

      this.cache.set(stored);
      this.cachedUserId.set(userId);
      this.failed.set(false);
      return stored;
    } catch (error) {
      // A departed account's failure says nothing about the account signed
      // in now: leave that account's flag as its own read set it.
      if (this.authService.userId() !== userId) return {};

      // Offline with a cold persistent cache: getDoc rejects rather than
      // returning nothing. Leave the cache unpopulated so the next call
      // retries once a connection is back.
      console.warn('[ProviderKey] Keys unavailable:', error);
      this.failed.set(true);
      return {};
    }
  }

  /** One provider's key, or undefined when unset. */
  async getKey(provider: LLMProvider): Promise<string | undefined> {
    return (await this.resolve())[provider];
  }

  /**
   * Store or clear one provider's key; writes through to the cache.
   *
   * With no authoritative read yet it clears the cache instead, since one saved
   * key says nothing about the others. A cache built from it would show the
   * rest unset and let the settings page, which saves a field when focus
   * leaves it, delete a key that was only unread.
   */
  async setKey(provider: LLMProvider, apiKey: string | undefined): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');

    const value = apiKey?.trim() || undefined;
    await this.firestoreService.setDocument(
      this.secretsPath(userId),
      // Firestore rejects a literal undefined; deleteField() is how a merge
      // write removes a field.
      { [provider]: value ?? deleteField() },
      true
    );

    // The write landed in the account that started it. If another account is
    // signed in by now, the cache, the in-flight read and the failure flag
    // are that account's: neither the write-through nor the reset below may
    // touch them.
    if (this.authService.userId() !== userId) return;

    const known = this.keys();
    if (!known) {
      // Never had an authoritative read, so one saved key says nothing about
      // the others. Inventing a cache here would make the rest look unset and
      // let a later blur delete a key that was only ever unread.
      this.clearCache();
      return;
    }

    const next = { ...known };
    if (value) {
      next[provider] = value;
    } else {
      delete next[provider];
    }
    this.cache.set(next);
    this.cachedUserId.set(userId);
    this.failed.set(false);
  }

  /**
   * Move keys an older build left on the preferences map into the secrets
   * document, then clear them from preferences.
   *
   * Driven by state rather than a migration marker: once preferences hold no
   * keys this returns immediately, and an older client that writes a key back
   * onto preferences is cleaned up on the next load instead of being stranded
   * behind a one-shot flag.
   *
   * It acts for the account the caller captured before its read, not whoever
   * is signed in now, and abandons when the two differ: acting for a session
   * that switched during the read would merge one account's keys with the next
   * one's preferences and write them into the next one's secrets, where the
   * first could not revoke them in the app. The secrets write is acknowledged
   * before preferences are cleared, so there is no moment when the key looks
   * lost.
   */
  async migrateFromPreferences(userId: string, stored: ProviderSecrets): Promise<ProviderSecrets> {
    // Pinned to the account the caller captured before its Firestore round
    // trip, not re-read here: `stored` holds that account's keys, and if the
    // session switched during the read, a re-read would merge account A's
    // keys with account B's preferences and write them into B's secrets —
    // readable and usable by B, with no way for A to revoke them in the app.
    if (this.authService.userId() !== userId) return stored;

    const prefs = this.authService.currentUser()?.preferences as
      | (UserPreferences & LegacyProviderApiKeys)
      | undefined;
    if (!prefs) return stored;

    const legacy: ProviderSecrets = {};
    if (prefs.geminiApiKey?.trim()) legacy.gemini = prefs.geminiApiKey.trim();
    if (prefs.openaiApiKey?.trim()) legacy.openai = prefs.openaiApiKey.trim();
    if (prefs.claudeApiKey?.trim()) legacy.claude = prefs.claudeApiKey.trim();

    if (Object.keys(legacy).length === 0) return stored;

    // Stored wins: the secrets document is the source of truth, so a stale
    // preferences copy on another device cannot overwrite a rotated key.
    const merged: ProviderSecrets = { ...legacy, ...stored };

    // The account can also switch while awaiting inside this method; abandon
    // rather than write into the wrong account.
    if (this.authService.userId() !== userId) return stored;

    // Write the new location and wait for the acknowledgement BEFORE clearing
    // the old one, so there is no window where the key looks lost.
    await this.firestoreService.setDocument(this.secretsPath(userId), merged, true);

    // clearStoredProviderApiKeys strips whoever is signed in NOW — re-check
    // once more so a switch during the write above cannot strip account B's
    // preferences over account A's migration.
    if (this.authService.userId() !== userId) return merged;
    await this.authService.clearStoredProviderApiKeys();

    return merged;
  }

  /** Remove the stored key document, for account deletion. */
  async deleteAll(): Promise<void> {
    const userId = this.authService.userId();
    if (!userId) return;
    await this.firestoreService.deleteDocument(this.secretsPath(userId));
    this.clearCache();
  }

  /** Forget the cached keys (sign-out on a shared device). */
  clearCache(): void {
    this.cache.set(null);
    this.cachedUserId.set(null);
    this.inFlight = null;
    this.inFlightFor = null;
    this.failed.set(false);
  }
}
