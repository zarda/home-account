import { Injectable, Injector, computed, inject, linkedSignal, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { AuthService } from './auth.service';
import { PendingDeleteService } from './pending-delete.service';
import { QuickAddService } from './quick-add.service';
import { characterShortcutsEnabled } from '../../models';
import {
  CommandPaletteComponent,
  CommandPaletteData,
} from '../../shared/components/command-palette/command-palette.component';
import { isImeComposition, ownsTypedKey } from '../utils/keyboard.utils';

/** The header's one-time hint, and the palette button beside it (shared/layout/header). */
const SHORTCUTS_HINT_SELECTOR = '.shortcuts-hint';
const PALETTE_BUTTON_SELECTOR = '.palette-button';

/** Input types that take no typing, so the browser keeps nothing in them to undo. */
const UNTYPED_INPUT_TYPES: ReadonlySet<string> = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
]);

/** Native text entry other than an input. */
const TEXT_ENTRY_SELECTOR = 'textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * An open overlay that covers the page: one with a backdrop (a menu, a
 * select's panel, a date picker), from the moment it opens until its
 * backdrop has gone, or a modal one (the phone's navigation drawer).
 */
const COVERING_OVERLAY_SELECTOR = '.cdk-overlay-backdrop, [aria-modal="true"]';

/**
 * Whether a keydown target is native text entry, where the browser's own
 * undo takes back the typing: a text input, a textarea, a select, or a node
 * in an editable region. A checkbox, a button, or the notice's own Undo
 * keeps no typing, which ownsTypedKey (every input, every overlay pane)
 * would not tell apart.
 */
function keepsTypingToUndo(target: EventTarget | null): boolean {
  const element = target as Element | null;
  if (!element?.closest) return false;
  const input = element.closest('input');
  if (input) return !UNTYPED_INPUT_TYPES.has(input.type);
  return !!element.closest(TEXT_ENTRY_SELECTOR);
}

/**
 * Global keyboard shortcuts for the authed shell (#80). Only that shell
 * reaches this: MainLayoutComponent wires in the keys and its header opens
 * the palette. /login and /lock are top-level routes outside that layout, so
 * a signed-out or locked session can never reach a shortcut.
 *
 * Guard order for the 'n' hotkey matters and each guard earns its place:
 *  1. An IME composition committing the key (kana confirmation, etc.) must
 *     never be read as a command — reuses keyboard.utils' isImeComposition.
 *  2. A dialog already open means the user is mid-form (or focused on a
 *     confirm button inside one); a second 'n' must not spawn another form.
 *  3. A target that already owns the letter (keyboard.utils' ownsTypedKey:
 *     native text entry, or a Material typeahead widget guard 2 cannot see)
 *     means the user is typing 'n' or steering with it, not invoking it.
 *  Only once all three pass does the key do anything. '?' is a printable
 *  character too, so it takes the same three.
 *
 * Before any of them, the account's switch (`characterShortcuts`): with
 * the single-key shortcuts turned off in Settings › Accessibility, 'n' and
 * '?' do nothing and leave the key to the page, unclaimed (WCAG 2.1.4).
 * The chords, Ctrl/Cmd+K and Ctrl/Cmd+Z, are not single keys and never
 * read it.
 */
@Injectable({ providedIn: 'root' })
export class KeyboardShortcutService {
  private dialog = inject(MatDialog);
  private quickAdd = inject(QuickAddService);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);
  private auth = inject(AuthService);

  /** The palette this service opened, while it is open. */
  private paletteRef: MatDialogRef<CommandPaletteComponent> | null = null;

  private readonly opened = signal(false);

  /**
   * Whether a palette has opened in this session, by any door. The palette
   * lists the shortcuts whenever its search is empty, so the header's
   * one-time '?' hint has nothing left to say once this is true.
   */
  readonly paletteOpened = this.opened.asReadonly();

  /**
   * The account's answer for the single-key shortcuts, with the account it
   * is for. Equal while both stay as they were, so another preference of the
   * same account landing replaces nothing the switch chose on this device,
   * and a different account replaces it even where both hold the same answer.
   */
  private readonly accountAllows = computed(
    () => {
      const user = this.auth.currentUser();
      return { userId: user?.id ?? null, enabled: characterShortcutsEnabled(user?.preferences) };
    },
    { equal: (a, b) => a.userId === b.userId && a.enabled === b.enabled }
  );

  private readonly chosen = linkedSignal({ source: this.accountAllows, computation: allows => allows.enabled });

  /**
   * Whether the single-key shortcuts, 'n' and '?', act on this device: what
   * the account holds (characterShortcutsEnabled, on until it turns them
   * off), or what the Accessibility switch chose since
   * (`setCharacterShortcuts`) until the account's answer moves or another
   * account comes in. Read as each key is pressed, by the header, whose '?'
   * hint stands down while they are off, and by the palette, whose Shortcuts
   * section lists them only while they are on.
   */
  readonly characterShortcuts = this.chosen.asReadonly();

  /**
   * The Accessibility switch, applied on this device at once, before the
   * account has saved it, as AccessibilityService.setHighContrast applies
   * High contrast: the switch, the keys, the palette and the header then
   * agree while the save is on its way, offline for as long as that lasts.
   */
  setCharacterShortcuts(enabled: boolean): void {
    this.chosen.set(enabled);
  }

  handleAddHotkey(event: KeyboardEvent): void {
    if (!this.characterShortcuts()) return;
    if (isImeComposition(event)) return;
    if (this.dialog.openDialogs.length > 0) return;
    if (ownsTypedKey(event.target)) return;

    event.preventDefault();
    this.quickAdd.openAddTransaction();
  }

  /**
   * Ctrl/Cmd+K toggles the command palette. Deliberately a different guard
   * chain from the 'n' hotkey:
   *
   *  - The IME guard stays first, for the same reason: a composition
   *    committing the key is text, not a command.
   *  - `preventDefault()` then runs on EVERY path, including the ones that go
   *    on to do nothing. Shadowing the browser's own Ctrl/Cmd+K (focus the
   *    address bar / search) is the point of claiming the chord at all; a
   *    branch that let it through would teach the user the palette is
   *    unreliable rather than that this dialog does not offer one.
   *  - There is NO text-entry guard. A palette has to be summonable from
   *    wherever the user's hands already are, the transaction search box
   *    included — the 'n' hotkey stands down there because 'n' is a letter
   *    somebody is typing, and Ctrl+K is not.
   *  - The palette's own dialog toggles; anybody else's dialog wins. Mid-form
   *    is not the moment to swap the dialog out from under a user, and the
   *    palette's actions would only stack another dialog on top.
   */
  handlePaletteHotkey(event: KeyboardEvent): void {
    if (isImeComposition(event)) return;

    event.preventDefault();

    if (this.paletteRef) {
      this.paletteRef.close();
      return;
    }
    if (this.dialog.openDialogs.length > 0) return;

    this.openPaletteDialog();
  }

  /**
   * The header's palette button, the only door a touch screen has. It opens
   * the plain palette, the one Ctrl/Cmd+K opens and then toggles closed.
   * Over any open dialog, the palette's own included, it does nothing: a
   * dialog's backdrop covers the button, so only a stray second call gets
   * here, and the palette is never stacked.
   */
  openPalette(): void {
    if (this.dialog.openDialogs.length > 0) return;

    this.openPaletteDialog();
  }

  /**
   * '?' opens the palette on its Shortcuts section. The 'n' hotkey's three
   * guards, in its order, and for its reasons: a question mark typed into a
   * field or steering a typeahead is text, and over an open dialog (this
   * palette included) the key belongs to that dialog, so there is never a
   * second palette. Before them, the account's switch, as 'n' reads it.
   * Unlike Ctrl/Cmd+K, the key is claimed only on the path that acts on it,
   * as 'n' is: a '?' this service stands down for reaches whatever it was
   * typed into, untouched.
   */
  handleHelpHotkey(event: KeyboardEvent): void {
    if (!this.characterShortcuts()) return;
    if (isImeComposition(event)) return;
    if (this.dialog.openDialogs.length > 0) return;
    if (ownsTypedKey(event.target)) return;

    event.preventDefault();
    this.openPaletteDialog({ section: 'shortcuts' });
  }

  /**
   * Ctrl/Cmd+Z takes back the delete still waiting for its Undo
   * (PendingDeleteService.undoWaiting), from wherever focus is: the list, the
   * row that took the deleted row's place, the notice itself. It stands
   * down, and leaves the key to whatever has it, for:
   *
   *  - an IME composition committing the key;
   *  - Shift, which makes the chord redo;
   *  - a repeat, from a key held down;
   *  - an open dialog, whose key it is, or an open overlay that covers the
   *    page (COVERING_OVERLAY_SELECTOR);
   *  - native text entry (keepsTypingToUndo), where the browser's own undo
   *    takes back the typing.
   *
   * Like 'n' and unlike Ctrl/Cmd+K, the chord is claimed only when a delete
   * came back: with none waiting, the browser's own Ctrl/Cmd+Z is untouched.
   * The delete service is looked up only as the key is pressed, so building
   * the shortcuts builds no delete service.
   */
  handleUndoHotkey(event: KeyboardEvent): void {
    if (isImeComposition(event)) return;
    if (event.shiftKey || event.repeat) return;
    if (this.dialog.openDialogs.length > 0) return;
    if (this.document.querySelector(COVERING_OVERLAY_SELECTOR)) return;
    if (keepsTypingToUndo(event.target)) return;
    if (!this.injector.get(PendingDeleteService).undoWaiting()) return;

    event.preventDefault();
  }

  /**
   * Opens the palette and holds its ref until that same palette closes: the
   * ref is cleared only when it is still the closing one, so a close that
   * lands after a newer palette opened does not forget the newer one.
   */
  private openPaletteDialog(data?: CommandPaletteData): void {
    // Same width as the app's other typed-into dialog (Smart Search). `data`
    // and `restoreFocus` are set only when there is some, so the plain
    // palette's config is exactly what it always was.
    const restoreFocus = this.restoreFocusPastTheHint();
    const ref = this.dialog.open(CommandPaletteComponent, {
      width: '520px',
      maxWidth: '95vw',
      ...(data ? { data } : {}),
      ...(restoreFocus ? { restoreFocus } : {}),
    });
    this.paletteRef = ref;
    this.opened.set(true);
    ref.afterClosed().subscribe(() => {
      // Guarded rather than cleared outright: a close that lands after a
      // newer palette opened must not forget the newer one.
      if (this.paletteRef === ref) {
        this.paletteRef = null;
      }
    });
  }

  /**
   * Where focus goes when the palette closes, if not back to what had it.
   *
   * The header retires its one-time hint as soon as a palette opens
   * (`paletteOpened`), so a palette opened by a key pressed on the hint's own
   * dismiss button would hand focus back to a button that is gone, and focus
   * would fall to the page. The palette button stands beside the hint, and is
   * where the dismiss itself sends focus.
   */
  private restoreFocusPastTheHint(): string | null {
    if (typeof document === 'undefined') return null;
    return document.activeElement?.closest(SHORTCUTS_HINT_SELECTOR) ? PALETTE_BUTTON_SELECTOR : null;
  }
}
