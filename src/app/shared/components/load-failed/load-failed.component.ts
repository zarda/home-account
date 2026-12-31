import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslationService } from '../../../core/services/translation.service';
import { sentenceLead } from '../../../core/utils/import-review.utils';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FocusContext, focusWhenRendered, holdsFocus } from '../../utils/focus-when-rendered';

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
 *
 * Once the Firestore client has shut down (#638) no read can answer, so the
 * button reads *Reload page* and reloads, and `retry` is not emitted. In the
 * native app, where there is no page to reload, the button is not drawn and
 * the alert goes on to say to close the app and open it again. A state with
 * `showAction` false says its sentence alone either way. One with an action
 * tells `ClientGoneService` that the way out is offered here, so the shell's
 * stale line leaves it to this state while it is in sight. A page whose own
 * sentence says the way out, given with no action, tells the service itself.
 *
 * `load-failed-landing` marks where a page hands focus after a retry that
 * failed again: the button, or, on a gone client in the native app, the
 * sentence itself, focusable from code, with an action or without. A button
 * that held focus as it left there hands it to that sentence.
 */
@Component({
  selector: 'app-load-failed',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'load-failed' },
  template: `
    <span
      class="load-failed-message"
      role="alert"
      [id]="messageId"
      [class.load-failed-landing]="unreachable()"
      [attr.tabindex]="unreachable() ? -1 : null"
    >{{ sentence() }}@if (reopens()) {<span class="load-failed-reopen">{{ 'common.reopenApp' | translate }}</span>}</span>
    @if (showAction() && !reopens()) {
      <button
        mat-stroked-button
        type="button"
        class="load-failed-retry load-failed-landing"
        [attr.aria-describedby]="messageId"
        (click)="act()"
      >
        @if (actionIcon()) {
          <mat-icon>{{ actionIcon() }}</mat-icon>
        }
        {{ reloads() ? ('common.reloadPage' | translate) : (actionLabel() ?? ('common.retry' | translate)) }}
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

    .load-failed-reopen {
      display: block;
    }

    .load-failed-retry {
      max-width: 100%;
    }
  `,
})
export class LoadFailedComponent {
  private client = inject(ClientGoneService);
  private translation = inject(TranslationService);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /** The sentence that says which read failed, already translated. */
  readonly message = input.required<string>();
  /** The button's words, already translated; the catalog's `common.retry` when not given. */
  readonly actionLabel = input<string>();
  /** The button's icon; null or an empty name shows none. */
  readonly actionIcon = input<string | null>('refresh');
  /** False where the page has no way to run the read again. */
  readonly showAction = input(true);
  /** The button was pressed on a client that is running: the page runs its read again. */
  readonly retry = output<void>();

  /** The sentence's id, unique to this instance, that the button is described by. */
  readonly messageId = `load-failed-message-${++made}`;

  /** The client has shut down and the page can be reloaded: the button reloads it. */
  protected readonly reloads = computed(() => this.client.gone() && this.client.canReload);
  /** The client has shut down in the native app: nothing here can bring it back, so the sentence is the landing. */
  protected readonly unreachable = computed(() => this.client.gone() && !this.client.canReload);
  /** The same, where the page offered an action: no button, and the alert says to open the app again. */
  protected readonly reopens = computed(() => this.showAction() && this.unreachable());

  /**
   * The message as the alert draws it: as given, or, where the alert goes on
   * to say to open the app again, with the stop the catalog puts between two
   * sentences (sentenceLead).
   */
  protected readonly sentence = computed(() => {
    if (!this.reopens()) return this.message();
    const t = (key: string, params?: Record<string, string | number>): string => this.translation.t(key, params);
    return sentenceLead(t, this.message(), t('common.reopenApp'));
  });

  constructor() {
    this.client.offersWayOut(this.showAction);
    effect(() => {
      if (this.unreachable()) untracked(() => this.focusSentenceInPlaceOfButton());
    });
  }

  /** The button's press: a reload once the client has shut down, the page's retry until then. */
  protected act(): void {
    if (this.reloads()) this.client.reload();
    else this.retry.emit();
  }

  /**
   * Hands focus from the button to the sentence as the button leaves. Where
   * focus stands is read as the change is first seen, before the render that
   * takes the button away: focus anywhere else, or nowhere, stays.
   */
  private focusSentenceInPlaceOfButton(): void {
    if (!holdsFocus(this.focus.host.querySelector('button'))) return;
    focusWhenRendered(this.focus, '.load-failed-landing', { onlyIfDropped: true });
  }
}
