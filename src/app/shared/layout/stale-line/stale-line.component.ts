import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, effect, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { PwaService } from '../../../core/services/pwa.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../utils/focus-when-rendered';

/** The page's heading as `app-page-header` draws it, then any other first heading. */
const PAGE_HEADINGS = ['h1.page-title', 'h1'] as const;

/**
 * The shell's one word on rows that have stopped updating (#642): while a
 * live read that had answered stands stopped, a line under the header saying
 * that some of what is shown may be out of date, with a *Refresh* that opens
 * the stopped reads again, on every page the shell frames. The press opens
 * with them any read the page itself says failed, as the page's *Retry* opens
 * the marked ones (`StaleReadsService.reopenStopped`).
 *
 * The paragraph is a polite status region that is always in the page and
 * empty while nothing is marked, as the offline line's is, and for the same
 * reason. The button stands outside it, so the region's announcement is the
 * sentence alone, and is described by it. Its look hangs on the host's
 * `stale-line-shown` class, which the shell reads too, to stand the line off
 * the header.
 *
 * Offline it is empty: the offline line already says what is shown may be
 * out of date, and a refresh could not answer. It is back with the
 * connection if the mark still stands.
 *
 * While a refresh is out the button is busy and a press asks for nothing; it
 * is never disabled outright, which would drop the focus it holds. A spinner
 * stands where its icon stood for as long, in a slot of the icon's size, so
 * the wait shows and nothing moves; it is hidden from a screen reader and
 * loses Material's tabindex, which would nest a focusable thing in the
 * button. A refresh that failed again changes the sentence to say so.
 *
 * Once the Firestore client has shut down (#638) no read can answer, so the
 * button reads *Reload page* and reloads. In the native app, where there is
 * no page to reload, there is no button and the sentence goes on, on a line
 * of its own, to say to close the app and open it again. The line speaks then
 * with no read marked: a shutdown ends each listener `aborted`, which marks
 * nothing, and the page keeps rows that nothing will update. A page whose
 * failed state already carries the way out does not get the line as well
 * (`ClientGoneService.wayOutOffered`).
 *
 * The box draws an edge in the colour of its words, as the offline line's
 * does: the fill alone reads 1.02:1 against the page in light, and no fill
 * is painted at all in forced colours, where a border still is.
 *
 * When the button leaves while it holds focus, focus goes to the page's
 * heading in place of the document, without scrolling the page up to it;
 * focus the reader had put anywhere else stays there.
 */
@Component({
  selector: 'app-stale-line',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.stale-line-shown]': 'shown()' },
  template: `<div class="stale-line-box"><p class="stale-line" role="status" [id]="wordsId">@if (shown()) {<mat-icon aria-hidden="true">sync_problem</mat-icon><span>{{ (failedAgain() ? 'shell.staleStill' : 'shell.stale') | translate }}@if (reopens()) {<span class="stale-line-reopen">{{ 'common.reopenApp' | translate }}</span>}</span>}</p>@if (acts()) {<button
        mat-stroked-button
        type="button"
        class="stale-line-action"
        [attr.aria-describedby]="wordsId"
        [attr.aria-busy]="busy() ? 'true' : null"
        [attr.aria-disabled]="busy() ? 'true' : null"
        (click)="act()"
      ><span matButtonIcon class="stale-line-cue">@if (busy()) {<mat-spinner [diameter]="16" [attr.tabindex]="null" aria-hidden="true" />} @else {<mat-icon aria-hidden="true">refresh</mat-icon>}</span>{{ (reloads() ? 'common.reloadPage' : 'common.refresh') | translate }}</button>}</div>`,
  styles: `
    :host {
      display: block;
    }

    .stale-line {
      margin: 0;
    }

    :host(.stale-line-shown) .stale-line-box {
      display: flex;
      flex-flow: row wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 11px 15px;
      border: 1px solid var(--color-warning-text);
      border-radius: var(--radius-md);
      background: var(--color-warning-light);
      color: var(--color-warning-text);
      font-size: var(--text-sm);
    }

    :host(.stale-line-shown) .stale-line {
      display: flex;
      flex: 1 1 14em;
      align-items: center;
      gap: 8px 12px;
      min-width: min(14em, 100%);
    }

    mat-icon {
      flex: none;
      font-size: var(--text-xl);
      width: 1em;
      height: 1em;
    }

    .stale-line > span {
      flex: 1 1 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .stale-line-reopen {
      display: block;
    }

    .stale-line-action {
      --mat-button-outlined-label-text-color: var(--color-warning-text);
      --mat-button-outlined-outline-color: var(--color-warning-text);
      --mat-button-outlined-state-layer-color: var(--color-warning-text);
      --mat-button-outlined-ripple-color: transparent;
      --mat-progress-spinner-active-indicator-color: var(--color-warning-text);
      flex: none;
      max-width: 100%;
    }

    .stale-line-cue {
      display: inline-grid;
      flex: none;
      place-items: center;
      inline-size: var(--text-lg);
      block-size: var(--text-lg);
      margin-inline: -8px 8px;
    }

    .stale-line-cue mat-icon {
      font-size: var(--text-lg);
    }
  `,
})
export class StaleLineComponent {
  private reads = inject(StaleReadsService);
  private client = inject(ClientGoneService);
  private pwa = inject(PwaService);
  private document = inject(DOCUMENT);
  private host: HTMLElement = inject(ElementRef).nativeElement;
  private focus: FocusContext = {
    host: this.document.body,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /** The sentence's id, which the button is described by. The shell holds one line, so one id. */
  readonly wordsId = 'stale-line-words';

  /**
   * The line speaks, with the connection up: for a held read that stands
   * stopped, or, on a client that has shut down, for whatever the page still
   * shows, unless a failed state on it already carries the way out.
   */
  protected readonly shown = computed(() => {
    if (!this.pwa.isOnline()) return false;
    return this.client.gone() ? !this.client.wayOutOffered() : this.reads.stale();
  });
  /** A refresh is out on a client that is running: the button is busy. */
  protected readonly busy = computed(() => this.reads.refreshing() && !this.client.gone());
  /** The last refresh came back failed and none is out. */
  protected readonly failedAgain = computed(() => this.reads.refreshFailed() && !this.reads.refreshing());
  /** The client has shut down and the page can be reloaded: the button reloads it. */
  protected readonly reloads = computed(() => this.client.gone() && this.client.canReload);
  /** The client has shut down in the native app: no button, and the sentence says to open the app again. */
  protected readonly reopens = computed(() => this.client.gone() && !this.client.canReload);
  /** The line shows its button. */
  protected readonly acts = computed(() => this.shown() && !this.reopens());

  constructor() {
    let drawn = false;
    effect(() => {
      const draws = this.acts();
      if (drawn && !draws && this.holdsFocus()) this.landOnHeading();
      drawn = draws;
    });
  }

  /**
   * The button's press: a reload once the client has shut down, else every
   * read that stopped opened again, one the page says failed included, unless
   * a refresh is out.
   */
  protected act(): void {
    if (this.reloads()) this.client.reload();
    else if (!this.busy()) this.reads.reopenStopped();
  }

  /** Whether focus is on the line's button, read before the render that removes it. */
  private holdsFocus(): boolean {
    const button = this.host.querySelector('.stale-line-action');
    return !!button && button === this.document.activeElement;
  }

  /**
   * Hands focus to the page's heading once the button is gone, if the
   * document is where its going left focus. A heading that cannot take
   * focus is made able to from code, as `app-page-header`'s already is.
   */
  private landOnHeading(): void {
    for (const selector of PAGE_HEADINGS) {
      const heading = this.document.body.querySelector<HTMLElement>(selector);
      if (!heading) continue;
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      break;
    }
    focusWhenRendered(this.focus, PAGE_HEADINGS, { onlyIfDropped: true, preventScroll: true });
  }
}
