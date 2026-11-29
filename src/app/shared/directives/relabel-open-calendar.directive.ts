import { Directive, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DateAdapter } from '@angular/material/core';
import { MatDatepicker, MatDatepickerContent, MatDatepickerInput, MatDatepickerIntl } from '@angular/material/datepicker';

/** The part of an open calendar this directive writes. */
type OpenCalendar = Pick<MatDatepickerContent<unknown>, '_closeButtonText'>;

/**
 * The component of `picker`'s open calendar, or undefined while it is
 * closed. Material keeps it in `_componentRef`, which its types mark
 * private: the one private read here, and the spec that opens a calendar and
 * looks for it is what a Material upgrade that moves it fails.
 */
export function openCalendarContent<D>(picker: MatDatepicker<D>): OpenCalendar | undefined {
  const held = picker as unknown as { _componentRef?: { instance?: OpenCalendar } | null };
  return held._componentRef?.instance ?? undefined;
}

/**
 * Gives a calendar that is open across a change of language its close
 * button in the new one.
 *
 * Material copies `closeCalendarLabel` into the calendar when it opens and
 * listens to nothing afterwards; the toggle and the calendar's header do
 * follow `MatDatepickerIntl.changes`. The button is the one a screen reader
 * user leaves the calendar by, hidden until it has focus.
 *
 * The label is written in place and the calendar asked to redraw
 * (`stateChanges`, which its content already redraws on). Closing and
 * reopening would rebuild it with the new label, but `open()` is ignored for
 * the length of the exit animation, the month the reader had moved to would
 * be lost, and the dialog would be announced again.
 *
 * It also revalidates the calendar's input on a change of language or of
 * the account's date format, both of which reach it as the adapter's
 * `localeChanges`. Material then writes the input's value again and counts
 * it as valid, but tells no form so: text that read as no date was cleared,
 * yet kept its parse error, so the field stayed marked as refused, its
 * reason was still said and a dialog's Save stayed off until the next
 * keystroke. `_validatorOnChange()` is the callback forms registers to
 * revalidate the control; Material's typings mark it public though it
 * starts with an underscore, and the spec pins it. It is called at once: an
 * input declared before its calendar, as in every form the app has, has
 * then already been written again, so the field is revalidated in the same
 * change detection and never says its stale reason over in the new
 * language, in a live region. It is called again in a microtask, once every
 * listener has run, because an input declared after its calendar hears the
 * change after this directive does. A calendar with no input of its own, or
 * another kind of input, is left alone.
 *
 * A component that declares a `<mat-datepicker>` imports this, and
 * `npm run material:check` fails one that does not. The app declares no
 * range picker, so the comparison label a calendar body copies the same way
 * is never read.
 *
 * The calendar's own element is the selector on purpose: a host cannot then
 * declare a calendar and leave the attribute off it, only forget the import,
 * which material:check fails.
 */
// eslint-disable-next-line @angular-eslint/directive-selector -- the selector is the calendar's own element, so a host cannot declare a calendar and leave the attribute off it
@Directive({ selector: 'mat-datepicker' })
export class RelabelOpenCalendarDirective {
  constructor() {
    const picker = inject<MatDatepicker<unknown>>(MatDatepicker, { self: true });
    const intl = inject(MatDatepickerIntl);
    intl.changes.pipe(takeUntilDestroyed()).subscribe(() => {
      const content = openCalendarContent(picker);
      if (!picker.opened || !content) return;
      content._closeButtonText = intl.closeCalendarLabel;
      picker.stateChanges.next();
    });
    const revalidate = (): void => {
      const input = picker.datepickerInput;
      if (input instanceof MatDatepickerInput) input._validatorOnChange();
    };
    inject(DateAdapter).localeChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      revalidate();
      queueMicrotask(revalidate);
    });
  }
}
