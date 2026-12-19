# 256. Enter in the PIN form saves the PIN

**Status:** Accepted, implemented · **Date:** 2026-12-19 · **Issues:** #648

Reference documentation lives in [../app-lock.md](../app-lock.md),
[../accessibility.md](../accessibility.md), [../testing.md](../testing.md)
and [../e2e.md](../e2e.md).

In Settings, with both PIN fields filled, Enter did nothing: only the
*Save PIN* button saved. The two fields stood outside a form, so the key
had no submit to reach. Now the block that holds them is a form and *Save
PIN* is its submit, so Enter in either field saves the PIN when the button
is enabled and does nothing when it is not. A PIN that is being saved is
not saved a second time. The finding is a row of tracker #622.

## Context

`security-settings.component.html` drew the new-PIN and confirm fields in
`<div class="pin-setup">`, with *Save PIN* a `type="button"` whose click
called `savePin()`. Read on 7 December 2026 with a real key press: Enter
in the confirm field moved nothing and saved nothing. The lock screen's
PIN field already stands in a form and unlocks on Enter.

`savePin()` awaits `AppLockService.setPin`, and nothing kept a second call
out while the first was away. A button pressed once did not need it. A
form does: a held Enter submits again on each key repeat.

## Decision

### The block is the form

`.pin-setup` is now `<form class="pin-setup" (ngSubmit)="savePin()">`, a
template-driven form as the lock screen's is. The element keeps its class,
so the layout is unchanged. *Save PIN* is `type="submit"` with the
`[disabled]` it had, and Cancel stays `type="button"`, so Enter never
reaches Cancel and Cancel never submits.

A browser does not submit a form by Enter while its submit button is
disabled, which is what keeps incomplete or differing PINs from being
saved. `savePin()` still returns on `!canSavePin` for a submit that
arrives any other way.

### One save at a time

The component holds a `saving` signal. `savePin()` returns at once while
it is set, sets it before `setPin` and lowers it in a `finally`, and *Save
PIN* is disabled while it is set. The guard is in the method, not only on
the button: a second submit can land before the render that disables the
button. After a save that failed, or one that threw, the form can be
submitted again.

### Where it is held

- **The form.** `security-settings.component.spec.ts`, *the PIN form,
  submitted as Enter in one of its fields submits it*, through the real
  template: both fields and both buttons in one form, *Save PIN* its
  submit button and Cancel a plain one; matching PINs saved once on the
  submit event and on the browser's own submission (`requestSubmit`), the
  form shut and focus back on *Change PIN*; nothing saved on a submit with
  incomplete or differing PINs, the form left open with what was typed;
  nothing saved by Cancel; the form kept open when the PIN could not be
  saved; one save and one notice when the form is submitted again while
  the PIN is being saved, *Save PIN* off meanwhile; and a second submit
  possible after a failure or a throw.
- **In a browser.** Journey 188 in [../e2e.md](../e2e.md), which presses a
  real Enter in each field.

## What was rejected

- **A `keydown.enter` handler on each field.** It would save past a
  disabled button unless it repeated the button's rule, and it is a second
  path beside the click.
- **A reactive form.** The two fields are bound with `ngModel` and checked
  by one getter; the lock screen's form is template-driven too.
- **Relying on the disabled button to stop a second save.** The button is
  disabled by a render, and a key repeat can arrive before it.

## Consequences

- Enter in either PIN field does what *Save PIN* does.
- The two `type="password"` fields now sit in a form that is submitted,
  which is the shape a browser's password manager looks for.
- A held Enter saves once.

## Departures from the issue and the plan

- **The `saving` guard.** Neither the issue nor the plan asked for it. The
  review of the form found that a submit repeated while the first save was
  out called `setPin` twice and raised two notices, and it landed as a
  second fix commit.

## What the browser runs found

Journey 188 of [e2e.md](../e2e.md), run on 2026-12-19 against the emulators. A real
Enter did nothing while *Save PIN* was disabled, with the confirm field
empty and with two PINs that differed; with two that matched it saved,
said *PIN saved*, shut the form and left focus on *Change PIN*. The pane
offered to save no password. Not read: the form in Japanese and
Traditional Chinese.

## Known gaps

- **A browser may offer to save the PIN as a password.** Both fields carry
  `autocomplete="off"`, which a password manager is free to ignore now
  that they sit in a submitted form. Journey 188 reads whether a prompt
  appears.
- **A synthetic key press submits no form under Karma.** The spec submits
  the form, by the event and by `requestSubmit`; the key itself is
  pressed only in journey 188.
