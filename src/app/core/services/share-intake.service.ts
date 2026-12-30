import { Injectable, effect, inject, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { filter } from 'rxjs';

import { AppLockService } from './app-lock.service';
import { AuthService } from './auth.service';
import { NativeShareService } from './native-share.service';
import {
  NOTICE_MS_PER_EXTRA_SENTENCE,
  NOTIFICATION_DURATION_MS,
  NotificationService,
  NotificationTone
} from './notification.service';
import { SHARE_CLAIM_WINDOW_MS, ShareStashStore, StashedShare } from './share-stash.store';
import { TranslationService } from './translation.service';
import { SharedIntakeFile } from '../plugins/share-intake.plugin';
import { countSentences, joinSentences } from '../utils/import-review.utils';
import {
  clearLostShareNote,
  dropForeignLostShareNote,
  isLostShareArrival,
  lostShareNoted,
  noteLostShare
} from '../utils/lost-share.utils';
import { swallowed } from '../utils/swallowed.utils';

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

/** The import wizard's own address, the page a share is taken on. */
const WIZARD_PATH = '/import/file';

/** Why the share gate turns a file away. */
export type ShareRefusalReason = 'tooLarge' | 'backup' | 'type' | 'empty';
/** A shared file the gate turned away, and why. */
export interface RefusedShare { file: File; reason: ShareRefusalReason; }
/**
 * One drain of the share source: the files the wizard takes, the ones it
 * refuses with their reasons, and how many were let go unread since the last
 * drain because they had waited past the claim window. Those are counted and
 * never named.
 */
export interface ConsumedShares { accepted: File[]; refused: RefusedShare[]; expired: number; }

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
  private appLock = inject(AppLockService);
  private router = inject(Router);
  private stash = inject(ShareStashStore);
  private nativeShare = inject(NativeShareService);
  private notifications = inject(NotificationService);
  private translation = inject(TranslationService);
  /** Shares let go past the claim window that nobody has been told of yet. */
  private unsaidExpired = 0;
  /** The native ids already counted as expired: two reads can meet one file before either completes it. */
  private expiredIds = new Set<string>();
  /**
   * How many files the native container gave when it was last read, and the
   * claim clock they were read by. While a review stops that clock the answer
   * cannot change until the container does. The files are counted and not the
   * listing before them, since the read itself removes an entry it cannot
   * make out.
   */
  private counted: { total: number; clock: number; waiting: number } | null = null;
  /** Drains still reading the source, each of which says what it finds expired. */
  private drains = 0;
  /** The account last signed in, to tell a sign-out or a change of account from a session starting. */
  private lastUserId: string | null = null;

  constructor() {
    effect(() => {
      const userId = this.authService.userId();
      untracked(() => {
        if (this.lastUserId && this.lastUserId !== userId) this.forgetUnsaid();
        if (userId) dropForeignLostShareNote(userId);
        this.lastUserId = userId;
        void this.navigateIfPending();
      });
    });

    this.router.events
      .pipe(filter(event => event instanceof NavigationEnd))
      .subscribe(({ urlAfterRedirects }) => this.onLanding(urlAfterRedirects));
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
   * past the claim window is in neither list and only counted: it may be
   * another account's, and its name is not this session's to read. Once they are read the claim
   * window runs again; a source that could not be read leaves it held.
   *
   * A drain whose session ended while it read hands over nothing and tells
   * nothing, a failure included: who is signed in by then is not who asked.
   */
  async consumeAll(): Promise<ConsumedShares> {
    const session = this.authService.userId();
    let files: File[] = [];
    this.drains += 1;
    try {
      files = Capacitor.isNativePlatform() ? await this.consumeNative(session) : await this.consumeWeb();
    } catch (error) {
      if (this.stands(session)) throw error;
      swallowed(error, 'the session that asked for the files has ended, so nobody is told they were lost');
    } finally {
      this.drains -= 1;
    }
    if (!this.stands(session)) return { accepted: [], refused: [], expired: 0 };
    this.stash.releaseClaimWindow();
    const consumed: ConsumedShares = { accepted: [], refused: [], expired: this.takeExpired() };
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
   * the window runs on. A share past the window is not among those counted
   * but let go, and is the caller's to say (`takeExpired`), whether or not
   * others wait.
   */
  async holdPending(): Promise<number> {
    this.stash.holdClaimWindow();
    const waiting = Capacitor.isNativePlatform()
      ? await this.waitingNative()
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
    await this.navigateIfPending();
  }

  /**
   * Notes a lost share for this account, to be said by the wizard it arrived
   * at, by that wizard once the page is loaded again, or, where the wizard
   * closes first, on the page the reader lands on. A session that has ended
   * leaves nothing: the next one may be another account's.
   */
  sayLostShareLater(): void {
    const userId = this.authService.userId();
    if (userId) noteLostShare(userId);
  }

  /** Whether the account signed in is still the one a read began for: what it finds is that account's alone. */
  private stands(session: string | null): boolean {
    return this.authService.userId() === session;
  }

  /**
   * Takes back the expired shares a drain counted for a wizard that had closed
   * by the time it answered, to be said on the next page the reader lands on.
   * A session that has ended leaves nothing, as with a lost share.
   */
  sayExpiredLater(count: number): void {
    if (this.authService.userId()) this.unsaidExpired += count;
  }

  /**
   * How many of the files the native container lists are inside the claim
   * window. They are read to learn their age, all of them and whole, so a
   * count taken by the same stopped clock over as many files is not taken
   * again. Those past the window are completed here and counted as expired:
   * where they are all there is, no drain follows to do it, and beside a
   * share that waits, a drain that found them only after an import would say
   * so over what became of that import. A container that can be listed and not read
   * answers how many it lists, where the caller passes `orListed`. A session
   * that ends meanwhile leaves the files as they are: nothing waits for it.
   */
  private async waitingNative(orListed = false): Promise<number> {
    const session = this.authService.userId();
    const { count: listed } = await this.nativeShare.checkPendingShares();
    if (listed === 0 || !this.stands(session)) return 0;
    const clock = this.stash.claimClock();
    if (this.counted?.total === listed && this.counted.clock === clock) return this.counted.waiting;
    let files: SharedIntakeFile[];
    try {
      ({ files } = await this.nativeShare.consumePendingShares());
    } catch (error) {
      if (!orListed) throw error;
      swallowed(error, 'the wizard reads the container again and says what it could not read');
      return listed;
    }
    if (!this.stands(session)) return 0;
    const claimable = this.claimable(files);
    const expired = files.filter(file => !claimable.includes(file));
    const waiting = claimable.length;
    let total = files.length;
    try {
      await this.completeNative(expired, [], session);
      total = waiting;
    } catch (error) {
      if (waiting === 0) throw error;
      swallowed(error, 'the drain of the shares that wait completes the expired ones beside them');
    }
    if (!this.stands(session)) return 0;
    if (waiting > 0) this.counted = { total, clock, waiting };
    return waiting;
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
    return Capacitor.isNativePlatform() ? this.pendingNativeCount() : this.stash.count();
  }

  /**
   * How many native shares the wizard would find to take. A container that
   * can be counted and not read answers its own count, so the wizard opens
   * and says the share was lost.
   */
  private pendingNativeCount(): Promise<number> {
    return this.waitingNative(true);
  }

  /** Lets every file read off the container go, and counts those that were not claimed, for the session that read them. */
  private async completeNative(
    files: readonly SharedIntakeFile[],
    claimed: readonly SharedIntakeFile[],
    session: string | null
  ): Promise<void> {
    if (files.length === 0) return;
    this.counted = null;
    await this.nativeShare.completePendingShares({ ids: files.map(f => f.id) });
    for (const { id } of files.filter(file => !claimed.includes(file))) {
      if (this.expiredIds.has(id)) continue;
      this.expiredIds.add(id);
      if (this.stands(session)) this.unsaidExpired += 1;
    }
  }

  /** What was still to be said of a share, dropped: the account it would be said to is gone. */
  private forgetUnsaid(): void {
    clearLostShareNote();
    this.takeExpired();
  }

  /** The expired shares nobody has been told of, from both pipelines, told to this caller only. */
  takeExpired(): number {
    const expired = this.unsaidExpired + this.stash.takeExpired();
    this.unsaidExpired = 0;
    return expired;
  }

  /**
   * Says once that a share waited past its window, where no wizard is opened
   * to say it. A reader on their way to a page, or not yet past the sign-in
   * or the lock, is told on the page they land on, and a drain still reading
   * tells it itself.
   */
  private sayExpired(): void {
    if (this.drains > 0) return;
    if (this.router.currentNavigation() || !this.isInside(this.router.url)) return;
    this.sayLetGo(false);
  }

  /** Whether the reader is signed in and past the lock, on a page of the app itself. */
  private isInside(url: string): boolean {
    return !!this.authService.userId() && !this.appLock.isLocked()
      && !url.startsWith('/login') && !url.startsWith('/lock');
  }

  /**
   * The first page past the sign-in and the lock says what could not be said
   * before them: a lost share the guard noted as it turned its arrival away,
   * and one that expired. The wizard says both itself, in one notice with
   * what its own turn at the source finds, so a landing there says nothing.
   * A note of another account is dropped here too, since a landing can come
   * before the session's own start has been heard.
   */
  private onLanding(url: string): void {
    const userId = this.authService.userId();
    if (userId) dropForeignLostShareNote(userId);
    if (!this.isInside(url) || url.split(/[?#]/)[0] === WIZARD_PATH) return;
    const lost = lostShareNoted();
    if (lost) clearLostShareNote();
    this.sayLetGo(lost);
  }

  /** One notice for a lost share and an expired one, since a second would take the first off the screen. */
  private sayLetGo(lost: boolean): void {
    const t = (key: string, params?: Record<string, string | number>): string => this.translation.t(key, params);
    const count = this.takeExpired();
    const expired = count > 0 ? t('import.shareExpired', { count }) : '';
    if (lost) {
      this.say('error', joinSentences(t, t('import.shareLost'), expired));
    } else if (expired) {
      this.say('info', expired);
    }
  }

  /** Raises a notice for the tone's own time and `NOTICE_MS_PER_EXTRA_SENTENCE` more for each sentence past the first. */
  private say(tone: NotificationTone, message: string): void {
    const extra = Math.max(0, countSentences(message) - 1);
    this.notifications[tone](message, {
      durationMs: NOTIFICATION_DURATION_MS[tone] + extra * NOTICE_MS_PER_EXTRA_SENTENCE
    });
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
   *
   * Where that arrival, or the page this leaves, is at the address that says
   * files were lost, the wizard takes its place in the browser's history, or
   * Back would say it again. It takes its own place too where it is already
   * the page shown, a review held in it say: pushed there, every share that
   * arrived left one more entry of the same page, and the first Back of each
   * changed nothing. A Back on its way out of the wizard has already moved the
   * browser to the entry before, so that one is not written over.
   *
   * Without a session nothing is read: the reader could not be told what the
   * count let go, and the sign-in asks again. A count whose session ended
   * before it answered opens nothing, for the same reason.
   */
  private async navigateIfPending(): Promise<void> {
    const session = this.authService.userId();
    if (!session) return;
    try {
      if ((await this.pendingCount()) === 0) {
        this.stash.releaseClaimWindow();
        this.sayExpired();
        return;
      }
    } catch {
      return;
    }
    if (!this.stands(session)) return;
    const onItsWay = this.router.currentNavigation();
    const arriving = onItsWay?.extractedUrl.queryParamMap;
    const lost = !!arriving && isLostShareArrival(arriving);
    const standing = isLostShareArrival(this.router.parseUrl(this.router.url).queryParamMap);
    const open = this.router.url.split(/[?#]/)[0] === WIZARD_PATH && onItsWay?.trigger !== 'popstate';
    await this.router.navigate([WIZARD_PATH], {
      queryParams: lost ? { source: 'share', error: '1' } : { source: 'share' },
      ...(lost || standing || open ? { replaceUrl: true } : {})
    });
  }

  private async consumeWeb(): Promise<File[]> {
    const rows = await this.stash.consume();
    return rows.map((row: StashedShare) => new File([row.blob], row.name, { type: row.type }));
  }

  private async consumeNative(session: string | null): Promise<File[]> {
    const { files } = await this.nativeShare.consumePendingShares();
    if (!this.stands(session)) return [];
    const claimed = this.claimable(files);
    await this.completeNative(files, claimed, session);
    return claimed.map((file: SharedIntakeFile) => {
      const bytes = Uint8Array.from(atob(file.base64), char => char.charCodeAt(0));
      return new File([bytes], file.name, { type: file.mimeType });
    });
  }

  /** Everything, both pipelines and what was still to be said of them — the account-deletion cascade's door. */
  async clearAll(): Promise<void> {
    this.forgetUnsaid();
    this.counted = null;
    if (Capacitor.isNativePlatform()) {
      await this.nativeShare.clearPendingShares();
      return;
    }
    await this.stash.clearAll();
  }
}
