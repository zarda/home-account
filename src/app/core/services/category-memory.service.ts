import { Injectable, inject, signal, computed } from '@angular/core';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CategoryMemoryEntry } from '../../models';
import { merchantKeyForStorage, normalizeMerchantKey } from '../utils/merchant-key.utils';

/**
 * What the user has already decided about a merchant.
 *
 * Every import used to re-ask the model how to categorize STARBUCKS, ignoring
 * that the user had corrected it the last three times — which costs tokens and,
 * worse, produces a different answer on different runs. The correction was
 * already visible in the preview (`updateCategory` stamps confidence 1.0) and
 * was simply thrown away when the import finished.
 *
 * Lookups are synchronous against a warm map so the categorization path can
 * consult memory before deciding whether it needs the model at all.
 */
@Injectable({ providedIn: 'root' })
export class CategoryMemoryService {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);

  private entries = signal<CategoryMemoryEntry[]>([]);
  private loadedForUser: string | null = null;

  /** Everything remembered, most-confirmed first. For the settings screen. */
  readonly remembered = computed(() =>
    [...this.entries()].sort((a, b) => b.count - a.count)
  );

  readonly rememberedCount = computed(() => this.entries().length);

  private get memoryPath(): string {
    const userId = this.authService.userId();
    if (!userId) throw new Error('User not authenticated');
    return `users/${userId}/categoryMemory`;
  }

  /**
   * Load the map once per signed-in user.
   *
   * Idempotent, because the import path calls it on every run and a batch of
   * twenty rows must not cost twenty reads. Signing out clears the map so one
   * account's merchants can never surface for the next sign-in on a shared
   * device — the same reason search history clears itself.
   *
   * A failed read is not an error: memory only saves asking the model, so the
   * map stays empty and unloaded, and the next call reads again.
   */
  async ensureLoaded(): Promise<void> {
    const userId = this.authService.userId();

    if (!userId) {
      this.entries.set([]);
      this.loadedForUser = null;
      return;
    }
    if (this.loadedForUser === userId) {
      return;
    }

    try {
      const stored = await this.firestoreService.getCollection<CategoryMemoryEntry>(
        this.memoryPath
      );
      this.entries.set(stored);
      this.loadedForUser = userId;
    } catch (error) {
      // Memory is an optimization. Failing to read it means asking the model,
      // which is what the app did before this existed.
      console.warn('[CategoryMemory] Could not load remembered categories:', error);
      this.entries.set([]);
    }
  }

  /**
   * The category this merchant was last filed under, or null if it is new.
   *
   * Synchronous by design: the caller has already awaited `ensureLoaded`, and a
   * per-row await here would serialize a batch that is otherwise one pass.
   */
  lookup(description: string): string | null {
    const key = normalizeMerchantKey(description);
    if (!key) return null;
    return this.entries().find(e => e.merchantKey === key)?.categoryId ?? null;
  }

  /**
   * Record what the user chose for a merchant.
   *
   * Writing under the merchant key means a correction replaces the previous
   * answer rather than competing with it, and `count` records how settled the
   * choice is.
   */
  async remember(description: string, categoryId: string): Promise<void> {
    const key = merchantKeyForStorage(description);
    if (!key || !categoryId) {
      return;
    }
    if (!this.authService.userId()) {
      return;
    }

    const existing = this.entries().find(e => e.merchantKey === key);
    const entry: CategoryMemoryEntry = {
      merchantKey: key,
      categoryId,
      sampleDescription: description,
      count: existing && existing.categoryId === categoryId ? existing.count + 1 : 1,
    };

    // Update the map first: the preview should reflect the correction even if
    // the write is still in flight or the device is offline.
    this.entries.update(current => [
      ...current.filter(e => e.merchantKey !== key),
      entry,
    ]);

    try {
      await this.firestoreService.setDocument(`${this.memoryPath}/${key}`, entry, true);
    } catch (error) {
      console.warn('[CategoryMemory] Could not save a remembered category:', error);
    }
  }

  /**
   * Record the corrections from a confirmed import.
   *
   * A merchant the batch categorized two different ways is skipped rather than
   * resolved. Picking the first or the last would be arbitrary, and recording
   * either one invents a preference the user never expressed — which then
   * quietly mis-categorizes that merchant on every future import. Ambiguity is
   * better left unremembered.
   */
  async rememberAll(entries: { description: string; categoryId: string }[]): Promise<void> {
    const byKey = new Map<string, { description: string; categoryId: string } | null>();

    for (const { description, categoryId } of entries) {
      const key = merchantKeyForStorage(description);
      if (!key || !categoryId) continue;

      if (!byKey.has(key)) {
        byKey.set(key, { description, categoryId });
        continue;
      }
      const seen = byKey.get(key);
      if (seen && seen.categoryId !== categoryId) {
        byKey.set(key, null);
      }
    }

    for (const chosen of byKey.values()) {
      if (chosen) {
        await this.remember(chosen.description, chosen.categoryId);
      }
    }
  }

  /**
   * Write one remembered merchant back from a backup, at its own key.
   *
   * `remember` is the wrong door for this: it *increments* `count`, so
   * restoring the same file twice would claim the user confirmed each merchant
   * once more than they did, and a restore into an account that already knows
   * the merchant would compound the two histories.
   *
   * The write carries only the five fields categoryMemoryValid allows.
   * `merchantKey` is the document id as well as a stored field and the rules
   * require them to agree, so the key is taken from the entry rather than from
   * the id the read injected — which is also why that id is dropped. `userId`
   * is not written at all: the `hasOnly()` list forbids it, unlike the three
   * collections that key on it.
   *
   * `setDocument` stamps `updatedAt` from today; the field is allowed and
   * optional, and it is the one thing here that is not the file's own.
   *
   * The loaded map is updated as well as the document: it is read once per
   * user and never again, so a restore that only wrote would leave the
   * settings screen showing the old memory until the next sign-in.
   */
  async restore(entry: CategoryMemoryEntry): Promise<void> {
    if (!this.authService.userId()) return;

    const stored: CategoryMemoryEntry = {
      merchantKey: entry.merchantKey,
      categoryId: entry.categoryId,
      sampleDescription: entry.sampleDescription,
      count: entry.count,
    };

    // The map is loaded once per user and never re-read, so a restore that
    // only wrote would leave the settings screen showing the pre-restore
    // memory until the next sign-in.
    this.entries.update(current => [
      ...current.filter(e => e.merchantKey !== stored.merchantKey),
      stored,
    ]);

    await this.firestoreService.setDocument(
      `${this.memoryPath}/${stored.merchantKey}`,
      stored,
      true
    );
  }

  /** Forget one merchant. */
  async forget(merchantKey: string): Promise<void> {
    if (!merchantKey || !this.authService.userId()) return;
    this.entries.update(current => current.filter(e => e.merchantKey !== merchantKey));
    await this.firestoreService.deleteDocument(`${this.memoryPath}/${merchantKey}`);
  }

  /** Forget everything this session has loaded. */
  async clear(): Promise<void> {
    if (!this.authService.userId()) return;
    const keys = this.entries().map(e => e.merchantKey);
    this.entries.set([]);
    for (const key of keys) {
      await this.firestoreService.deleteDocument(`${this.memoryPath}/${key}`);
    }
  }

  /**
   * One-shot read of every remembered merchant, for the backup export.
   * Server-only: a cache-served subset is safe for the app but not for a file
   * the user is offered before deleting the account.
   *
   * Not the `entries` signal — on a session that never ran an import it holds
   * nothing at all, and a backup of nothing is the failure this section
   * exists to prevent.
   */
  async exportAll(): Promise<CategoryMemoryEntry[]> {
    if (!this.authService.userId()) return [];
    return this.firestoreService.getCollectionFromServer<CategoryMemoryEntry>(this.memoryPath);
  }

  /**
   * Remove every stored memory row, for account deletion. Enumerates the
   * collection rather than the loaded entries — clear() only forgets what
   * this session happened to load, which on a fresh session is nothing.
   */
  async deleteAll(): Promise<number> {
    if (!this.authService.userId()) return 0;
    const rows = await this.firestoreService.getCollection<{ id: string }>(this.memoryPath);
    this.entries.set([]);
    for (const row of rows) {
      await this.firestoreService.deleteDocument(`${this.memoryPath}/${row.id}`);
    }
    return rows.length;
  }
}
