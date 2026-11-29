import { Injectable, signal, computed } from '@angular/core';
import { Capacitor } from '@capacitor/core';

/** A connection that cannot answer within this counts as unusable. */
const REACHABILITY_TIMEOUT_MS = 4000;

/**
 * Backoff for re-probing while the probe — not the OS — is the only thing
 * claiming we are offline. Bounded and self-cancelling so a connection that
 * comes back without an `online` event still recovers, without a timer
 * running while everything is healthy.
 */
const REACHABILITY_RETRY_MIN_MS = 5000;
const REACHABILITY_RETRY_MAX_MS = 60000;

/** Chromium's install prompt event, which lib.dom does not declare. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

/**
 * Reachability, platform detection and the install prompt.
 *
 * Confirms the connection actually carries traffic (not just that the OS
 * reports an interface), detects standalone/iOS so callers can adapt their
 * UI, and holds the browser's install prompt so the app can offer it. The
 * service worker's messages are not read here: the share-target worker posts
 * notification routes, and NotificationTapService listens for them itself.
 */
@Injectable({ providedIn: 'root' })
export class PwaService {
  /**
   * The writable state behind `isOnline`: the `offline` event clears it at
   * once, and the `online` event sets it at once and leaves the reachability
   * probe to confirm or demote it.
   */
  private _isOnline = signal<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  private _isStandalone = signal<boolean>(false);
  private _isIOS = signal<boolean>(false);
  private _installPrompt = signal<BeforeInstallPromptEvent | null>(null);

  /** The probe now running, shared by every caller that asks while it runs; null between probes. */
  private probeInFlight: Promise<boolean> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelayMs = 0;

  /** Whether the connection carries traffic, not only whether the device has a network interface. */
  isOnline = computed(() => this._isOnline());
  isStandalone = computed(() => this._isStandalone());
  isIOS = computed(() => this._isIOS());
  canPromptInstall = computed(() => this._installPrompt() !== null);

  constructor() {
    if (typeof window !== 'undefined') {
      this._isStandalone.set(this.checkStandaloneMode());
      this._isIOS.set(this.checkIsIOS());
      this.initializeListeners();
    }
  }

  private initializeListeners(): void {
    window.addEventListener('online', () => {
      this.setOnline(true);
      void this.refreshOnlineStatus();
    });
    window.addEventListener('offline', () => {
      this._isOnline.set(false);
      this.cancelReachabilityRetry();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.refreshOnlineStatus();
      }
    });

    window.addEventListener('appinstalled', () => {
      this._isStandalone.set(true);
      this._installPrompt.set(null);
    });

    if (!Capacitor.isNativePlatform()) {
      window.addEventListener('beforeinstallprompt', (event) => {
        this._installPrompt.set(event as BeforeInstallPromptEvent);
      });
    }
  }

  private checkStandaloneMode(): boolean {
    if (Capacitor.isNativePlatform()) return true;

    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true ||
      document.referrer.includes('android-app://')
    );
  }

  private checkIsIOS(): boolean {
    const userAgent = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(userAgent) && !(window as Window & { MSStream?: unknown }).MSStream) {
      return true;
    }
    return userAgent.includes('macintosh') && window.navigator.maxTouchPoints > 1;
  }

  /**
   * Confirm the connection actually carries traffic and update `isOnline`.
   *
   * `navigator.onLine` only reports that the device has a network interface.
   * On hotel wifi, an airport portal or a connection that has been throttled
   * to nothing it stays true, so every caller gated on `isOnline()` took the
   * online branch and requests hung instead of queueing. Callers that are
   * about to do something expensive can await this first; everyone else keeps
   * reading the signal, which the probe updates behind them.
   */
  async refreshOnlineStatus(): Promise<boolean> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this._isOnline.set(false);
      this.cancelReachabilityRetry();
      return false;
    }

    if (!this.probeInFlight) {
      this.probeInFlight = this.probeReachability();
      void this.probeInFlight.finally(() => {
        this.probeInFlight = null;
      });
    }
    return this.probeInFlight;
  }

  private async probeReachability(): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REACHABILITY_TIMEOUT_MS);

    try {
      const response = await fetch(this.reachabilityUrl(), {
        method: 'HEAD',
        cache: 'no-store',
        redirect: 'manual',
        signal: controller.signal,
      });
      const reachable = response.type !== 'opaqueredirect';
      this.setOnline(reachable);
      if (!reachable) {
        this.scheduleReachabilityRetry();
      }
      return reachable;
    } catch {
      this.setOnline(false);
      this.scheduleReachabilityRetry();
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private reachabilityUrl(): string {
    return new URL(`favicon.ico?_probe=${Date.now()}`, document.baseURI).toString();
  }

  private setOnline(online: boolean): void {
    this._isOnline.set(online);
    if (online) {
      this.cancelReachabilityRetry();
    }
  }

  private scheduleReachabilityRetry(): void {
    if (this.retryTimer) return;

    this.retryDelayMs = this.retryDelayMs
      ? Math.min(this.retryDelayMs * 2, REACHABILITY_RETRY_MAX_MS)
      : REACHABILITY_RETRY_MIN_MS;

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.refreshOnlineStatus();
    }, this.retryDelayMs);
  }

  private cancelReachabilityRetry(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.retryDelayMs = 0;
  }

  /**
   * Show the install prompt the browser handed over, if it handed one over.
   *
   * Never rejects. An event prompts once (a second `prompt()` on it is
   * refused), so it is let go before prompting; the browser sends a new
   * `beforeinstallprompt` when it is willing to ask again.
   */
  async promptInstall(): Promise<void> {
    const event = this._installPrompt();
    if (!event) return;
    this._installPrompt.set(null);
    try {
      await event.prompt();
    } catch (error) {
      console.warn('[PWA] The install prompt was refused:', error);
    }
  }
}
