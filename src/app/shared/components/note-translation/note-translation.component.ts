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
  model,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { NoteTranslation } from '../../../core/services/llm-provider.interface';
import { NoteTranslationService } from '../../../core/services/note-translation.service';
import { uniqueElementId } from '../../../core/utils/element-id.utils';
import { LoadingSpinnerComponent } from '../loading-spinner/loading-spinner.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { FocusContext, FocusOptions, focusWhenRendered } from '../../utils/focus-when-rendered';

/** Marks the reset effect's first pass, before any note has been observed. */
const NOTE_UNSEEN = Symbol('note not yet observed');

/**
 * The translation lens for one note: a button that reads the note back in the
 * app's language, and the panel showing what came back.
 *
 * Reusable rather than built into a screen because the same note is read from
 * three places (the list, the detail dialog, the edit form) and the lens has
 * to behave identically in each. It owns the request and the failure, and
 * reports only whether the translation is currently standing in for the note:
 * a host that shows the original itself hides it while `showingTranslation`.
 *
 * Nothing is written anywhere. The translation lives in this component and in
 * the service's session cache, and both are gone when the page reloads.
 *
 * The translated text keeps the note's own line breaks, since a receipt read
 * line by line is unreadable as one paragraph, and is never cut short: a
 * translation the reader cannot finish is worse than the note they could not
 * read.
 */
@Component({
  selector: 'app-note-translation',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, LoadingSpinnerComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './note-translation.component.html',
  styleUrl: './note-translation.component.scss',
})
export class NoteTranslationComponent {
  private noteTranslation = inject(NoteTranslationService);

  /**
   * Focus goes to the control that takes the place of the one just pressed.
   * Each direction removes its own button in the same tick as the click:
   * Translate goes as soon as the request starts, and Show original goes
   * with the panel holding it. Focus would land on `<body>`, so a keyboard
   * reader would have to walk the whole surface again to get back to the
   * note they were reading. An answer can land after the view is gone (the
   * form's lens is inside a dialog the user can close mid-request), and then
   * nothing moves.
   */
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /**
   * A model can take seconds to answer, and the lens sits beside an editable
   * note: whoever is typing in that textarea when the answer lands keeps the
   * caret. Only focus this lens abandoned, on `<body>` because the pressed
   * button was just removed or still somewhere inside this host, is focus
   * this lens may move.
   */
  private readonly abandoned: FocusOptions = { onlyIfDropped: true, from: this.focus.host };

  readonly note = input.required<string>();

  /** Two-way, because the host hides its own copy of the note while this is true. */
  readonly showingTranslation = model(false);

  readonly translation = signal<NoteTranslation | null>(null);
  readonly isLoading = signal(false);
  readonly errorKey = signal<string | null>(null);

  readonly available = this.noteTranslation.available;

  /** What a held Translate or Retry points its description at: the list, a dialog and the form can each hold a lens at once. */
  readonly hintId = uniqueElementId('note-translation-hint');

  /** A note with no text in it has nothing to translate, so the lens stays away. */
  readonly hasNote = computed(() => this.note().trim().length > 0);

  readonly shownTranslation = computed(() =>
    this.showingTranslation() ? this.translation() : null
  );

  /** The note last seen by the reset effect, to tell an edit from its first run. */
  private lastSeenNote: string | typeof NOTE_UNSEEN = NOTE_UNSEEN;

  /**
   * Bumped by every request that starts and by every reset, so an `await`
   * resuming after either can tell whether it is still the one anyone asked
   * for. Requests are otherwise indistinguishable by note text alone: editing
   * away and back asks the same question twice.
   */
  private requestToken = 0;

  /**
   * Resets the lens when the note is edited, so no translation of text that
   * is no longer there is left standing. The effect's first run comes on the
   * first change-detection pass, not on an edit, so it only records the note:
   * resetting then would discard a `showingTranslation` the host bound before
   * it ran.
   */
  constructor() {
    effect(() => {
      const note = this.note();
      if (this.lastSeenNote === NOTE_UNSEEN) {
        this.lastSeenNote = note;
        return;
      }
      if (note === this.lastSeenNote) {
        return;
      }
      this.lastSeenNote = note;
      this.reset();
    });
  }

  /**
   * Ask for the translation, or put an answered one back on screen.
   *
   * Re-showing costs nothing — the answer is still here — which is what makes
   * flipping between the note and its translation worth offering at all.
   */
  async translateNote(): Promise<void> {
    if (this.isLoading() || !this.available()) {
      return;
    }
    if (this.translation()) {
      this.showingTranslation.set(true);
      focusWhenRendered(this.focus, '.show-original-button', this.abandoned);
      return;
    }

    const asked = this.note();
    const token = ++this.requestToken;
    this.errorKey.set(null);
    this.isLoading.set(true);
    try {
      const translated = await this.noteTranslation.translate(asked);
      if (token !== this.requestToken) {
        return;
      }
      this.translation.set(translated);
      this.showingTranslation.set(true);
      focusWhenRendered(this.focus, '.show-original-button', this.abandoned);
    } catch (error) {
      if (token !== this.requestToken) {
        return;
      }
      this.errorKey.set(this.noteTranslation.failureKey(error));
      focusWhenRendered(this.focus, '.retry-button', this.abandoned);
    } finally {
      if (token === this.requestToken) {
        this.isLoading.set(false);
      }
    }
  }

  /** Back to the note as written; the translation is kept for an instant re-show. */
  showOriginal(): void {
    this.showingTranslation.set(false);
    focusWhenRendered(this.focus, '.translate-button', this.abandoned);
  }

  private reset(): void {
    this.requestToken++;
    this.translation.set(null);
    this.errorKey.set(null);
    this.isLoading.set(false);
    this.showingTranslation.set(false);
  }
}
