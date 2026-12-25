import { Directive, ElementRef, Injector, NgZone, afterNextRender, contentChild, effect, inject } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';

/**
 * Opens the sentence of a hidden flag when the keyboard reaches the control
 * that holds it, and closes it when focus leaves.
 *
 * A flag on a doubted reading can stand inside the control it marks: a
 * `mat-icon` with `aria-hidden="true"` and a `matTooltip`, in a button or a
 * `mat-button-toggle` whose own name already leads with the flag's sentence.
 * MatTooltip opens for a pointer over its own element and for keyboard focus
 * of its own element, and a hidden icon takes no focus, so the sentence
 * opened for a mouse and a long press and never for a reader who came by
 * Tab. The tooltip stays on the icon; this goes on the control:
 *
 *     <button appOpenFlagTooltip [attr.aria-label]="name()">
 *       @if (doubted()) {
 *         <mat-icon [matTooltip]="sentence()" aria-hidden="true">error_outline</mat-icon>
 *       }
 *     </button>
 *
 * Whose focus opens it is told by `:focus-visible` on the focused element
 * inside the host, the test the phone header makes for its own tooltips, and
 * not by the focus monitor's origin, which Material itself goes by. The two
 * differ for a focus that code moves after a key press: the monitor may
 * answer `program` where the browser draws its focus indicator. The review
 * card has three such arrivals on a flagged control (the date picker closed
 * by Escape, a dismissed currency offer, a held Continue press), each with
 * an indicator, and each opens the sentence. A focus that draws no
 * indicator, as a tap leaves one, opens nothing.
 *
 * A flag can arrive while focus already rests on the control. It is opened
 * then too, after the render that carries its bound message to the tooltip:
 * `show()` returns at once while the message is empty, and the message of an
 * icon in an `@if` arm is set by a later pass than the one that tells the
 * query the icon is there. A flag that leaves takes its tooltip with it.
 *
 * Escape is left to MatTooltip: its overlay takes the key, closes, and stops
 * the press there, with focus still on the control. Nothing reopens it until
 * focus arrives again or another flag does.
 *
 * Nothing a screen reader reads changes. The CDK's description stays on the
 * hidden icon, where nothing reads it, the open tooltip's own element is
 * hidden, and the control gains no `aria-describedby`, no role and no tab
 * stop: its name says the sentence once, as it did.
 *
 * `npm run icon-labels:check` holds a hidden tooltip icon inside a control to
 * this attribute on that control. It reads the attribute and not the imports
 * of the component, so a component whose template carries the attribute
 * lists this directive, and its spec, rendered with its own imports, is what
 * fails one that does not.
 */
@Directive({
  selector: '[appOpenFlagTooltip]',
  host: {
    '(focusin)': 'openForKeyboard()',
    '(focusout)': 'closeWhenFocusLeaves($event)',
  },
})
export class OpenFlagTooltipDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly ngZone = inject(NgZone);

  /** The tooltip of the flag the control holds, at any depth, or undefined while it holds none. */
  private readonly flag = contentChild(MatTooltip, { descendants: true });

  constructor() {
    effect(() => {
      if (this.flag() === undefined) return;
      afterNextRender(() => this.ngZone.run(() => this.openForKeyboard()), { injector: this.injector });
    });
  }

  /** Opens the flag's tooltip where the control holds a focus the browser draws its indicator for. */
  protected openForKeyboard(): void {
    if (this.holdsKeyboardFocus()) this.flag()?.show();
  }

  /** Closes the flag's tooltip at once, unless focus only moved to another element inside the control. */
  protected closeWhenFocusLeaves(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && this.host.nativeElement.contains(next)) return;
    this.flag()?.hide(0);
  }

  /** Whether the focused element is the host or inside it and matches `:focus-visible`. */
  private holdsKeyboardFocus(): boolean {
    const active = this.host.nativeElement.ownerDocument.activeElement;
    return active !== null && this.host.nativeElement.contains(active) && active.matches(':focus-visible');
  }
}
