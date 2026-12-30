import {
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  NgZone,
  Renderer2,
  afterNextRender,
  contentChild,
  effect,
  inject,
} from '@angular/core';
import { MAT_TOOLTIP_DEFAULT_OPTIONS, MatTooltip } from '@angular/material/tooltip';

/**
 * How long MatTooltip waits on a held finger before it opens, in
 * milliseconds, where its default options name no `touchLongPressShowDelay`:
 * the `DEFAULT_LONGPRESS_DELAY` its touchstart listener declares for itself
 * and exports nowhere.
 */
const MAT_TOOLTIP_LONG_PRESS_FALLBACK_MS = 500;

/**
 * Opens the sentence of a hidden flag when the keyboard reaches the control
 * that holds it, closes it when focus leaves, and keeps the long press that
 * opens it on a phone from pressing the control.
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
 * On a phone MatTooltip opens the sentence for a finger held on the icon
 * past its long-press delay, and the browser then takes the lift for a tap
 * on the control the icon stands in. Read on an iPhone simulator, on the
 * review card of a scanned refund: a press held 1.5 s on the type flag
 * turned Income into Expense at its lift and took the flag with it, where
 * one held 3 s or longer left the sentence standing and the type alone. The
 * press made to read why the scan doubted its answer changed the answer. So
 * the lift of a touch that began on the flag's own icon and was held at
 * least MatTooltip's delay has its default prevented where the browser
 * allows it: the click is the default action of that lift, and the control
 * is not pressed. The count is kept as MatTooltip keeps its timer: it starts
 * again at each touch that lands on the icon and is spent by the first lift
 * or cancelled touch there, read from the events' own `timeStamp`. A quick
 * tap on the flag still presses the control it is part of, a long press
 * anywhere else in the control is the control's own, and MatTooltip opens
 * and closes the sentence as it did. The prevented lift also moves no focus
 * to the control: focus rests where it was, as after any press that pressed
 * nothing. A flag that leaves under the finger takes the rest of that touch
 * with it, the lift going to the removed icon and never reaching the
 * control, and the count goes too: the flag that comes back starts its own.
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
    '(touchend)': 'keepLongPressFromPressing($event)',
    '(touchcancel)': 'forgetTouch($event)',
  },
})
export class OpenFlagTooltipDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly ngZone = inject(NgZone);
  private readonly tooltipDefaults = inject(MAT_TOOLTIP_DEFAULT_OPTIONS, { optional: true });

  /** The tooltip of the flag the control holds, at any depth, or undefined while it holds none. */
  private readonly flag = contentChild(MatTooltip, { descendants: true });

  /** That flag's own element, the icon MatTooltip listens on. */
  private readonly flagIcon = contentChild<MatTooltip, ElementRef<HTMLElement>>(MatTooltip, {
    descendants: true,
    read: ElementRef,
  });

  /** The `timeStamp` of the last touch that landed on the flag and has not yet lifted or been cancelled, dropped when that flag leaves. */
  private flagTouchedAt: number | undefined;

  /**
   * The touchstart is only read, so it is listened to passively, as
   * MatTooltip listens to its own: a host listener is never passive, and a
   * scroll that begins on the control would wait for one. The lift is heard
   * by a host listener, which can prevent its default.
   *
   * The effect runs when the control's flag arrives, leaves or is another
   * one, so a touch start it finds is of a flag that is gone, and is dropped.
   */
  constructor() {
    const stopListening = inject(Renderer2).listen(
      this.host.nativeElement,
      'touchstart',
      (event: TouchEvent) => this.noteTouch(event),
      { passive: true }
    );
    inject(DestroyRef).onDestroy(stopListening);
    effect(() => {
      const flag = this.flag();
      this.flagTouchedAt = undefined;
      if (flag === undefined) return;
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

  /** Starts the count for a finger that lands on the flag. */
  private noteTouch(event: TouchEvent): void {
    if (this.isOnFlag(event)) this.flagTouchedAt = event.timeStamp;
  }

  /**
   * Prevents the default of a lift that ends a touch held on the flag for at
   * least MatTooltip's long-press delay, the press that opened the sentence,
   * so the browser sends the control no click for it. The delay is read
   * where MatTooltip reads it.
   */
  protected keepLongPressFromPressing(event: TouchEvent): void {
    if (!this.isOnFlag(event)) return;
    const since = this.flagTouchedAt;
    this.flagTouchedAt = undefined;
    if (since === undefined || !event.cancelable) return;
    const longPress = this.tooltipDefaults?.touchLongPressShowDelay ?? MAT_TOOLTIP_LONG_PRESS_FALLBACK_MS;
    if (event.timeStamp - since >= longPress) event.preventDefault();
  }

  /** Drops the count of a touch on the flag that the browser took away, as MatTooltip drops its timer. */
  protected forgetTouch(event: TouchEvent): void {
    if (this.isOnFlag(event)) this.flagTouchedAt = undefined;
  }

  /** Whether a touch event's target, the element its finger first landed on, is the flag's icon or inside it. */
  private isOnFlag(event: TouchEvent): boolean {
    const icon = this.flagIcon()?.nativeElement;
    return icon !== undefined && event.target instanceof Node && icon.contains(event.target);
  }

  /** Whether the focused element is the host or inside it and matches `:focus-visible`. */
  private holdsKeyboardFocus(): boolean {
    const active = this.host.nativeElement.ownerDocument.activeElement;
    return active !== null && this.host.nativeElement.contains(active) && active.matches(':focus-visible');
  }
}
