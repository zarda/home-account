import { Injectable, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';

import { AuthService } from './auth.service';
import { NativeShareService } from './native-share.service';
import { SHARE_CLAIM_WINDOW_MS, ShareStashStore, StashedShare } from './share-stash.store';
import { SharedIntakeFile } from '../plugins/share-intake.plugin';

/**
 * What a share may hand the import wizard — the dropzone's accepted set
 * (`file-dropzone.component.ts`) less the JSON backup, expressed as MIME
 * types with an extension fallback for the platforms that share CSVs with a
 * blank or vendor type. A backup is never imported through a share: the
 * gate names it ('backup'), so the user picks it in the upload area; this
 * door also validates nothing past "`transactions` is an array", and the
 * share target (`public/manifest.json`) lags behind on every installed
 * client, so widening it here would promise a path this app cannot open.
 */
export const SHARED_FILE_ACCEPT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/csv'
];
export const SHARED_FILE_ACCEPT_EXTENSIONS = ['.csv', '.pdf', '.png', '.jpg', '.jpeg', '.webp'];

/**
 * The intake ceiling: the largest original (CSV, PDF, JSON or image) the app
 * will read, shared in or picked from the dropzone. It is not the stored-photo
 * ceiling — `MAX_RECEIPT_BYTES` in storage.service.ts is 2 MB and applies after
 * a receipt photo has been compressed.
 */
export const IMPORT_FILE_MAX_BYTES = 10 * 1024 * 1024;

/** Why the share gate turns a file away. */
export type ShareRefusalReason = 'tooLarge' | 'backup' | 'type' | 'empty';
/** A shared file the gate turned away, and why. */
export interface RefusedShare { file: File; reason: ShareRefusalReason; }
/** One drain of the share source: the files the wizard takes, and the rest with their reasons. */
export interface ConsumedShares { accepted: File[]; refused: RefusedShare[]; }

/**
 * Pure gate for one shared file: why it is refused, or null when the wizard
 * may take it; exported for the spec. Size, then type, is the dropzone's own
 * order, so a file both gates refuse gets the reason the dropzone would give.
 * A JSON backup is named as one before the type check, and a file of an
 * accepted type is called empty last.
 */
export function shareRefusal(file: File): ShareRefusalReason | null {
  if (file.size > IMPORT_FILE_MAX_BYTES) return 'tooLarge';
  const name = file.name.toLowerCase();
  if (file.type === 'application/json' || name.endsWith('.json')) return 'backup';
  const accepted = SHARED_FILE_ACCEPT_TYPES.includes(file.type)
    || SHARED_FILE_ACCEPT_EXTENSIONS.some(ext => name.endsWith(ext));
  if (!accepted) return 'type';
  if (file.size === 0) return 'empty';
  return null;
}

/**
 * The receiving end of both share pipelines.
 *
 * Web: the share-target service worker stashes the POSTed files into
 * IndexedDB and redirects to the wizard; this service registers that worker
 * and, for shares that arrived while the app was closed or signed out,
 * navigates to the wizard once a session exists.
 *
 * Native iOS: the Share Extension saves files into the App Group container;
 * the ShareIntake plugin surfaces them, and app activation re-checks.
 *
 * Either way the wizard calls consumeAll(): the files shareRefusal() lets
 * through enter the normal import flow, and the ones it refuses come back
 * beside them, each with its reason.
 */
@Injectable({ providedIn: 'root' })
export class ShareIntakeService {
  private authService = inject(AuthService);
  private router = inject(Router);
  private stash = inject(ShareStashStore);
  private nativeShare = inject(NativeShareService);

  constructor() {
    effect(() => {
      const userId = this.authService.userId();
      if (!userId) return;
      untracked(() => void this.navigateIfPending());
    });
  }

  /**
   * Called once at startup from an app initializer. A worker registration
   * that fails is logged and let go: without the worker the share target
   * 404s, but the app itself is fine, and startup must never break over it.
   */
  async init(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      void this.nativeShare.addListener('pendingSharesChanged', () => {
        void this.navigateIfPending();
      });
      return;
    }

    if ('serviceWorker' in navigator) {
      try {
        await navigator.serviceWorker.register('/share-target-sw.js');
      } catch (error) {
        console.warn('[ShareIntake] Service worker registration failed:', error);
      }
    }
  }

  /**
   * Every waiting shared file, sorted by shareRefusal() into the accepted and
   * the refused with their reasons; clears the source either way. A share
   * past the claim window is in neither list: it may be another account's,
   * and its name is not this session's to read. Once they are read the claim
   * window runs again; a source that could not be read leaves it held.
   */
  async consumeAll(): Promise<ConsumedShares> {
    const files = Capacitor.isNativePlatform()
      ? await this.consumeNative()
      : await this.consumeWeb();
    this.stash.releaseClaimWindow();
    const consumed: ConsumedShares = { accepted: [], refused: [] };
    for (const file of files) {
      const reason = shareRefusal(file);
      if (reason === null) {
        consumed.accepted.push(file);
      } else {
        consumed.refused.push({ file, reason });
      }
    }
    return consumed;
  }

  /**
   * For a share the wizard cannot take yet: stops the claim window, then says
   * how many shares wait, none of them taken. Stopped first, since the web
   * stash deletes what is past the window as it counts. Where nothing waits
   * the window runs on. A share past the window is not among those counted,
   * though the native container still lists it.
   */
  async holdPending(): Promise<number> {
    this.stash.holdClaimWindow();
    const waiting = Capacitor.isNativePlatform()
      ? await this.claimableNativeCount()
      : await this.stash.count();
    if (waiting === 0) this.stash.releaseClaimWindow();
    return waiting;
  }

  /**
   * Opens the wizard on a share left waiting by one that has closed. The
   * caller waits for the navigation that closed it to end: this one would
   * otherwise replace it. A session that has signed out is left where it is.
   */
  async openIfPending(): Promise<void> {
    if (!this.authService.userId()) return;
    await this.navigateIfPending();
  }

  /** The files are read to learn their age: the container's own count is of every file it holds. */
  private async claimableNativeCount(): Promise<number> {
    if ((await this.nativeShare.checkPendingShares()).count === 0) return 0;
    const { files } = await this.nativeShare.consumePendingShares();
    return this.claimable(files).length;
  }

  private claimable(files: readonly SharedIntakeFile[]): SharedIntakeFile[] {
    const now = this.stash.claimClock();
    return files.filter(file => {
      const receivedAt = Number(file.receivedAt);
      return Number.isFinite(receivedAt) && receivedAt > 0
        && now - receivedAt <= SHARE_CLAIM_WINDOW_MS;
    });
  }

  private async pendingCount(): Promise<number> {
    if (Capacitor.isNativePlatform()) {
      return (await this.nativeShare.checkPendingShares()).count;
    }
    return this.stash.count();
  }

  /**
   * Sends a session that finds a share waiting to the wizard. On a cold load
   * the count usually answers while the worker's redirect is still held at
   * its guard, so this navigation replaces that arrival before the wizard has
   * read it: when the navigation on its way is a share's and says files were
   * lost (`error=1`), the flag is carried, or the lost notice would never be
   * said (ADR 0289). Any other navigation on its way, the wizard's own strip
   * of the flags among them, hands on nothing, so the notice is said once.
   * The arrival is read from the navigation in flight, not merged from the
   * settled address: that address is still empty during a first navigation,
   * and on any other page it would carry that page's parameters into the
   * wizard.
   */
  private async navigateIfPending(): Promise<void> {
    try {
      if ((await this.pendingCount()) === 0) {
        this.stash.releaseClaimWindow();
        return;
      }
    } catch {
      return;
    }
    const arriving = this.router.currentNavigation()?.extractedUrl.queryParamMap;
    const lost = arriving?.get('source') === 'share' && arriving.get('error') === '1';
    await this.router.navigate(['/import/file'], {
      queryParams: lost ? { source: 'share', error: '1' } : { source: 'share' }
    });
  }

  private async consumeWeb(): Promise<File[]> {
    const rows = await this.stash.consume();
    return rows.map((row: StashedShare) => new File([row.blob], row.name, { type: row.type }));
  }

  private async consumeNative(): Promise<File[]> {
    const { files } = await this.nativeShare.consumePendingShares();
    const claimed = this.claimable(files);
    if (files.length > 0) {
      await this.nativeShare.completePendingShares({ ids: files.map(f => f.id) });
    }
    return claimed.map((file: SharedIntakeFile) => {
      const bytes = Uint8Array.from(atob(file.base64), char => char.charCodeAt(0));
      return new File([bytes], file.name, { type: file.mimeType });
    });
  }

  /** Everything, both pipelines — the account-deletion cascade's door. */
  async clearAll(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await this.nativeShare.clearPendingShares();
      return;
    }
    await this.stash.clearAll();
  }
}
