import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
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
 * read as one family.
 */
@Component({
  selector: 'app-offline-line',
  standalone: true,
  imports: [MatIconModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.offline-line-shown]': '!isOnline()' },
  template: `<p class="offline-line" role="status">@if (!isOnline()) {<mat-icon aria-hidden="true">cloud_off</mat-icon><span>{{ 'shell.offline' | translate }}</span>}</p>`,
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
      padding: 12px 16px;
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

  /** Whether the connection carries traffic, as PwaService reports it. */
  readonly isOnline = this.pwa.isOnline;
}
