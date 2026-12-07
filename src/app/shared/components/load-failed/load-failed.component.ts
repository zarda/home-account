import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** Counts the instances made, so each sentence has an id of its own. */
let made = 0;

/**
 * What a page shows in place of its content when the read behind it failed
 * (#564): a sentence, announced as an alert, and a *Retry* that asks the page
 * to run the read again. Shaped as the transaction list's failed row, so a
 * failed read looks the same wherever it happens and never like an account
 * with nothing in it.
 *
 * The caller passes `message` already translated, as `app-empty-state` takes
 * its title. The button is described by the sentence, so its name stays the
 * one word and a screen reader still hears what would be retried. The host
 * carries `load-failed` and the button `load-failed-retry`, for the page's
 * own layout and for specs.
 */
@Component({
  selector: 'app-load-failed',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'load-failed' },
  template: `
    <span class="load-failed-message" role="alert" [id]="messageId">{{ message() }}</span>
    @if (showAction()) {
      <button
        mat-stroked-button
        type="button"
        class="load-failed-retry"
        [attr.aria-describedby]="messageId"
        (click)="retry.emit()"
      >
        @if (actionIcon()) {
          <mat-icon>{{ actionIcon() }}</mat-icon>
        }
        {{ actionLabel() ?? ('common.retry' | translate) }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      box-sizing: border-box;
      max-width: 100%;
      padding: 32px 16px;
      color: var(--text-muted);
      text-align: center;
    }

    .load-failed-message {
      min-width: 0;
      max-width: 100%;
      overflow-wrap: anywhere;
    }

    .load-failed-retry {
      max-width: 100%;
    }
  `,
})
export class LoadFailedComponent {
  /** The sentence that says which read failed, already translated. */
  readonly message = input.required<string>();
  /** The button's words, already translated; the catalog's `common.retry` when not given. */
  readonly actionLabel = input<string>();
  /** The button's icon; null or an empty name shows none. */
  readonly actionIcon = input<string | null>('refresh');
  /** False where the page has no way to run the read again. */
  readonly showAction = input(true);
  /** The button was pressed: the page runs its read again. */
  readonly retry = output<void>();

  /** The sentence's id, unique to this instance, that the button is described by. */
  readonly messageId = `load-failed-message-${++made}`;
}
