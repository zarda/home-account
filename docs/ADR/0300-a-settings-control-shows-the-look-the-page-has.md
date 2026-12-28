# 300. A settings control shows the look the page has

**Status:** Accepted · **Date:** 2026-12-28 · **Issues:** #708

Reference documentation lives in
[../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md) and
[../testing.md](../testing.md).

A pick of *Theme*, *Language* or *Reduce motion* whose save is refused
stays on this device, and the next save that lands puts the account's look
back. The page went back and the three controls did not: each went on
showing the pick over a page drawn in something else. Now each reads the
service that draws the page, as *Font size* and *High contrast* already
did, so a control shows what the page shows. What each control saves is
unchanged. This is the second line of #708, which stays open for the rest
of what it lists, and a row of tracker #622.

Closes a gap of
[0293](0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md):
after a refused save and a later one that landed, the three controls went
on showing the pick.

Keeps that record's rule that a look applied on this device stays after a
refused save, with the notice that it did not reach the account. The
control goes on showing such a pick for as long as the page does.

Keeps
[0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md)'s
reduced motion as the page obeys it, the account's preference or the
system's. The switch shows the account's half alone.

## Context

`ProfileSettingsComponent` kept `theme` and `language` as plain fields,
seeded from the account as the page was built and bound both ways with
`ngModel`. `AccessibilitySettingsComponent` computed *Reduce motion* from
the account's stored preferences.

A refused save leaves the pick applied (0293). The fields held it, and the
page showed it, so the two agreed. Then any save that lands moves the
profile's signal, and `AuthService` applies the account's language, theme
and accessibility preferences again. The page went back to what the
account stored. The two fields were copies that nothing wrote to, and went
on showing the pick. *Reduce motion* read the account, which had never
taken the pick. The switch had turned itself on the press, the binding
under it held a value that had not moved and so wrote nothing, and the
switch went on showing the pick too.

*Font size* and *High contrast* had neither fault. They read
`AccessibilityService`'s signals, which are what the document root is
drawn from.

## Decision

### Each control reads the service that draws the page

| Control | Reads | Which moves when |
|---|---|---|
| *Theme* | `ThemeService.theme` | a pick is made, and the account's theme is applied again |
| *Language* | `TranslationService.requestedLocale` | a language is asked for, by a pick or by the account's sync, and a catalog that fails to load puts it back to the language on screen |
| *Reduce motion* | `AccessibilityService.reducedMotionPreference` | a pick is made, and the account's preferences are applied again |

The toggle group and the select are bound one way, `[value]`, and hand the
pick to their handlers: `onThemeChange(theme)` and
`onLanguageChange(event)`. Neither component keeps a copy.

### *Language* reads what was asked for, not what is on screen

`currentLocale` is the language the page is drawn in, and it does not move
until a catalog has loaded. For a pick whose catalog fails it never moves
at all, so a select bound to it would have nothing to make it give up the
pick. `requestedLocale` moves to the pick at once and is put back when the
request fails, and once the newest request settles the two agree.

`onLanguageChange` also writes the select itself where the service ended
on another language than the one picked. A catalog that fails before the
page has drawn the pick leaves the binding's value where it began, the
binding has nothing to write, and the select would keep showing the option
the reader chose. It is the reason the currency's refusal sets its own
select.

### *Reduce motion* shows the account's half

`AccessibilityService.reducedMotion` is the account's preference *or* the
system's setting, and it is what the page obeys. A switch bound to it
would stand on, and could not be turned off, wherever the system asks for
reduced motion. `reducedMotionPreference` is a new read-only view of the
service's own `_reducedMotionPref`: the account's half, as last applied or
picked. The switch shows that.

### Where it is held

- **The service.** `accessibility.service.spec.ts`: *keeps the account's
  own half apart from the system's, for the switch that sets it*.
- **Theme and Language.** `profile-settings.component.spec.ts`, under
  *initialization*: *shows the theme the service holds* and *shows the
  language last asked of the service*, which had read *should load theme
  from user preferences* and *should load language from user preferences*.
  Under *a refused save, on the control itself*, *once a later save lands
  and the account's look is put back*: *shows the theme the service went
  back to, the pick refused ${moment}* and *shows the language the service
  went back to, the pick refused ${moment}*, each before the page has
  drawn the pick and once it has; and *shows the language the page fell
  back to when the picked catalog did not load*. The cases that a refused
  pick stays, *leaves Theme as picked when the refusal arrives ${moment}*
  and its like for *Language*, now read the service's signal beside the
  control.
- **Reduce motion.** `accessibility-settings.component.spec.ts`: *reads
  reduced motion from the service's own preference, not the resolved OR*,
  which had read *from the stored preference*. Under *Reduce motion, the
  switch against what the service holds*: *goes back with the service once
  a later save lands, the pick refused ${moment}*, at the same two
  moments; *stays off when only the system asks for reduced motion*; *does
  not follow an account whose stored value the service has not applied*.
- **The stand-ins.** The two overflow specs give their service doubles the
  signals now read: `requestedLocale`, `theme` and
  `reducedMotionPreference`.
- **On the emulators.** `profile-settings.component.smoke.spec.ts`, one
  case over the real `AuthService` and the three real services: *shows in
  each control what its service holds once a save that lands puts the
  account's look back, after three picks a stand-in on the profile write
  sent to a client that has shut down*. The stand-in is on
  `AuthService.writeUserFields`, and the refusal that comes back is the
  SDK's own.

## What was rejected

- **Putting the look back at the refusal.** 0293 decided against it: it
  takes away something that worked on the page being read.
- **Setting the fields again from a listener on the profile.** It is a
  second copy kept in step by hand, and it would miss a put-back that does
  not come through the profile, the failed catalog.
- ***Language* on `currentLocale`.** As above: it never moves for a
  catalog that failed.
- ***Reduce motion* on `reducedMotion`.** It would show the system's
  setting as the account's.

## Consequences

- After a refused save the three controls show the pick, as the page does.
  After a later save lands they show the account's look, as the page does.
- `theme` and `language` on the component are signals, read as calls, and
  nothing assigns to them. A spec that stands in for `ThemeService` or
  `TranslationService` gives `theme` or `requestedLocale` as a signal, and
  one for `AccessibilityService` gives `reducedMotionPreference`.
- A new control for a look this device applies reads the service that
  applies it, not the account and not a field of the page.

## Known gaps

- **A look kept after a failed save still lasts only until the next save
  that lands**, as 0293 records. This record makes the controls follow the
  page there. It does not keep the pick.
- **A language whose catalog fails is still saved to the account.**
  `onLanguageChange` puts the select back and then saves the pick, so the
  account holds a language the page is not drawn in, and the next sync
  asks for it again. Read in the code; no case pins the save there.
  *Closed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  the pick is saved only when the page ended on it.*
- **The select's own write is held by one case**, the catalog that fails,
  over a stand-in service. No case fails a real catalog request under the
  page.
  *Closed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  an emulator case fails the request under the page over the real
  services.*
- **Two overlapping picks on one control** are as 0293 lists them for the
  controls only the account holds. For these three the service holds the
  newest pick, and no case stages two picks with the first refused late.
  *Closed by
  [0305](0305-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md):
  the controls only the account holds take a ticket, and their cases stage
  the first pick refused before and after the second answers.*
- **Nothing was read on a device, and no screen reader was run.** Whether
  a select that is written from code announces its new value was not
  heard.

## Browser run

[Journey 237](../e2e.md#237-settings-controls-after-a-refused-save), read
on 2026-12-28 on the tree at `ee31da47`, against the emulators as Alex on
`/settings?panel=preferences` at 1024 by 768. The window was reported off
screen, so nothing was read in view: what was read is the DOM, the root's
classes and `lang`, and the notices' words. The refusals were a stand-in
on `AuthService.writeUserFields` that rejects with `permission-denied`
before any request.

With saves refused, a real Space on *Dark*, a real Down on *Language* and
a real Space on *Reduce motion* each stayed on the page and on its
control: `dark-theme` and *Dark*; `lang="zh-Hant"` and 繁體中文;
`reduced-motion` and `aria-checked="true"`. Each raised its own notice,
the second and third in Traditional Chinese. A save that then landed, a
real Down on *Date Format*, put the page back to `light-theme`, English
and no `reduced-motion`, and the three controls read *Light*, *English*
and `aria-checked="false"`.

Not read: a catalog that fails to load, the system's own reduced-motion
setting, and a refusal that comes back from past the page, which the
emulator case has.
