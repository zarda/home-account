import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { PwaService } from '../../../core/services/pwa.service';
import { TranslatePipe } from '../../pipes/translate.pipe';

/**
 * The shell's one word on the connection (#588): while the app is offline, a
 * line under the header saying so and what it means for the reader, on every
 * page the shell frames.
 *
 * The paragraph is a polite status region that is always in the page and
 * empty while online. A screen reader announces what arrives in a region it
 * already knows, and can miss a region that arrives with its words in it, so
 * the words come and go inside it. Empty, it takes no room: its look hangs
 * on the host's `offline-line-shown` class, which the host carries only
 * while offline and which the shell reads too, to stand the line off the
 * header. It looks as the household page's own offline line does, so the two
 * read as one family, but for an edge round its box in the colour of its
 * words: the fill alone reads 1.02:1 against the page in light, and no fill
 * is painted at all in forced colours, where a border still is.
 *
 * The sentence ends by saying that changes are saved when the connection
 * returns, which is not so on every page: the household page's changes need
 * a connection (#641). A route that carries `offlineWrites: false` in its
 * data, or stands under one that does, is shown the sentence without that
 * promise, and the words follow a navigation made while offline.
 */
@Component({
  selector: 'app-offline-line',
  standalone: true,
  imports: [MatIconModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.offline-line-shown]': '!isOnline()' },
  template: `<p class="offline-line" role="status">@if (!isOnline()) {<mat-icon aria-hidden="true">cloud_off</mat-icon><span>{{ wordsKey() | translate }}</span>}</p>`,
  styles: `
    :host {
      display: block;
    }

    .offline-line {
      margin: 0;
    }

    :host(.offline-line-shown) .offline-line {
      display: flex;
      align-items: center;
      gap: 8px 12px;
      padding: 11px 15px;
      border: 1px solid var(--color-warning-text);
      border-radius: var(--radius-md);
      background: var(--color-warning-light);
      color: var(--color-warning-text);
      font-size: var(--text-sm);
    }

    mat-icon {
      flex: none;
      font-size: var(--text-xl);
      width: 1em;
      height: 1em;
    }

    span {
      flex: 1 1 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class OfflineLineComponent {
  private pwa = inject(PwaService);

  private router = inject(Router);

  /** Whether the connection carries traffic, as PwaService reports it. */
  readonly isOnline = this.pwa.isOnline;

  /** Whether the page on screen saves a change made offline once the connection returns. */
  private readonly savesOffline = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => savesOffline(this.router.routerState.snapshot.root))
    ),
    { initialValue: savesOffline(this.router.routerState.snapshot.root) }
  );

  /** The catalog key of the sentence: the full one, or the one that promises no save. */
  protected readonly wordsKey = computed(() => (this.savesOffline() ? 'shell.offline' : 'shell.offlineNoSave'));
}

/**
 * False when any route on the way down to the page shown carries
 * `offlineWrites: false`. The whole chain is read, not the last route's
 * data: the router hands a parent's data down only from a route with no
 * path or no component, and `/household/:hid` stands under a route that has
 * both.
 */
function savesOffline(root: ActivatedRouteSnapshot): boolean {
  for (let route: ActivatedRouteSnapshot | null = root; route; route = route.firstChild) {
    if (route.data['offlineWrites'] === false) return false;
  }
  return true;
}
