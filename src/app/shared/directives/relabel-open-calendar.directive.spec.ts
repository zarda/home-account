import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { DateAdapter, provideNativeDateAdapter } from '@angular/material/core';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerIntl,
} from '@angular/material/datepicker';
import { RelabelOpenCalendarDirective, openCalendarContent } from './relabel-open-calendar.directive';

@Component({
  imports: [MatDatepicker, MatDatepickerInput, RelabelOpenCalendarDirective],
  template: `
    <input [matDatepicker]="picker">
    <mat-datepicker #picker></mat-datepicker>
  `,
})
class RelabelledHost {
  readonly picker = viewChild.required<MatDatepicker<Date>>('picker');
}

@Component({
  imports: [MatDatepicker, MatDatepickerInput],
  template: `
    <input [matDatepicker]="picker">
    <mat-datepicker #picker></mat-datepicker>
  `,
})
class PlainHost {
  readonly picker = viewChild.required<MatDatepicker<Date>>('picker');
}

/**
 * A calendar declared before its input, bound to a form control. The
 * directive is then built, and hears a change of language, before Material's
 * input does, so a revalidation made at once would still find the input
 * holding its old verdict.
 */
@Component({
  imports: [MatDatepicker, MatDatepickerInput, ReactiveFormsModule, RelabelOpenCalendarDirective],
  template: `
    <mat-datepicker #picker></mat-datepicker>
    <input [matDatepicker]="picker" [formControl]="date">
  `,
})
class FormHost {
  readonly date = new FormControl<Date | null>(null);
  readonly picker = viewChild.required<MatDatepicker<Date>>('picker');
}

// Material copies the close label into the calendar when it opens and
// listens to nothing afterwards, so a calendar open across a change of
// language kept the old one until it was closed and opened again (#505).
// Motion is left on here: closing and reopening the calendar is a no-op for
// the 200 ms of its exit animation, which a spec with motion off cannot see.
describe('RelabelOpenCalendarDirective', () => {
  let intl: MatDatepickerIntl;

  const closeButton = () => document.querySelector<HTMLButtonElement>('.mat-datepicker-close-button');
  const closeLabel = () => closeButton()?.textContent?.trim();
  const periodButton = () => document.querySelector<HTMLElement>('.mat-calendar-period-button');

  function open<T extends { picker: () => MatDatepicker<Date> }>(host: new () => T): ComponentFixture<T> {
    const fixture = TestBed.createComponent(host);
    fixture.detectChanges();
    fixture.componentInstance.picker().open();
    fixture.detectChanges();
    return fixture;
  }

  function switchLanguage(fixture: ComponentFixture<unknown>, label: string): void {
    intl.closeCalendarLabel = label;
    intl.changes.next();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideNativeDateAdapter()] });
    intl = TestBed.inject(MatDatepickerIntl);
    intl.closeCalendarLabel = 'Close calendar';
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(container => container.replaceChildren());
  });

  it('gives an open calendar its close label in the new language', () => {
    const fixture = open(RelabelledHost);
    expect(closeLabel()).withContext('as it opened').toBe('Close calendar');

    switchLanguage(fixture, 'カレンダーを閉じる');

    expect(closeLabel()).toBe('カレンダーを閉じる');
  });

  it('leaves the calendar open, on the month it showed, with focus where it was', () => {
    const fixture = open(RelabelledHost);
    const picker = fixture.componentInstance.picker();
    const month = periodButton()?.textContent;
    const button = closeButton();
    const focused = document.activeElement;

    switchLanguage(fixture, 'カレンダーを閉じる');

    expect(picker.opened)
      .withContext('still open: with motion on, open() is ignored for the length of the exit animation, so a close and reopen would leave it closed, which a spec with motion off cannot see')
      .toBeTrue();
    expect(closeButton()).withContext('the same calendar, not a second one').toBe(button);
    expect(periodButton()?.textContent).toBe(month);
    expect(document.activeElement).toBe(focused);
  });

  it('does nothing to a closed calendar, which reads the label when it next opens', () => {
    const fixture = TestBed.createComponent(RelabelledHost);
    fixture.detectChanges();

    switchLanguage(fixture, 'カレンダーを閉じる');
    expect(closeButton()).toBeNull();

    fixture.componentInstance.picker().open();
    fixture.detectChanges();
    expect(closeLabel()).toBe('カレンダーを閉じる');
  });

  it('is what does it: a host without the directive keeps the old label', () => {
    const fixture = open(PlainHost);
    expect(closeLabel()).withContext('as it opened').toBe('Close calendar');

    switchLanguage(fixture, 'カレンダーを閉じる');

    expect(closeLabel())
      .withContext('Material relabels an open calendar itself: remove RelabelOpenCalendarDirective and the calendar rule of material:check')
      .toBe('Close calendar');
  });

  it('finds the open calendar where Material keeps it', () => {
    // The one private read. A Material upgrade that moves the open
    // calendar's component fails here, and not in silence on a hidden button.
    const fixture = open(RelabelledHost);
    const content = openCalendarContent(fixture.componentInstance.picker());

    expect(content).withContext('the open calendar').toBeDefined();
    expect(content?._closeButtonText).toBe('Close calendar');
  });

  it('finds none while the calendar is closed', () => {
    const fixture = TestBed.createComponent(RelabelledHost);
    fixture.detectChanges();

    expect(openCalendarContent(fixture.componentInstance.picker())).toBeUndefined();
  });

  it('revalidates its input after a change of language: unreadable text holds no parse error', fakeAsync(() => {
    const fixture = TestBed.createComponent(FormHost);
    fixture.detectChanges();
    const control = fixture.componentInstance.date;
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.value = 'next tuesday';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(control.hasError('matDatepickerParse')).withContext('refused as it was typed').toBeTrue();

    TestBed.inject(DateAdapter).setLocale('ja-JP');
    flushMicrotasks();
    fixture.detectChanges();

    expect(input.value).withContext('the text, cleared by Material as it writes the value again').toBe('');
    expect(control.errors).withContext('no verdict left on text that is gone').toBeNull();
    expect(control.valid).toBeTrue();
  }));

  it('finds the revalidation where Material keeps it', () => {
    const fixture = TestBed.createComponent(FormHost);
    fixture.detectChanges();
    const input = fixture.componentInstance.picker().datepickerInput;
    const revalidated = spyOn(fixture.componentInstance.date, 'updateValueAndValidity');

    expect(input).withContext("the calendar's input").toBeInstanceOf(MatDatepickerInput);
    (input as MatDatepickerInput<Date>)._validatorOnChange();

    expect(revalidated)
      .withContext(
        "MatDatepickerInput._validatorOnChange, public in Material's typings though it starts with an underscore, " +
          "no longer revalidates the input's control: revalidate it another way in RelabelOpenCalendarDirective, " +
          'or drop its localeChanges listener if Material now revalidates on a change of language itself'
      )
      .toHaveBeenCalledTimes(1);
  });
});
