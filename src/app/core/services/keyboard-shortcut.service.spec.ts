import { TestBed } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component, WritableSignal, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSelectModule } from '@angular/material/select';
import { Subject } from 'rxjs';
import { AuthService } from './auth.service';
import { KeyboardShortcutService } from './keyboard-shortcut.service';
import { PendingDeleteService } from './pending-delete.service';
import { QuickAddService } from './quick-add.service';
import { provideNoMotion } from './testing';
import { User, UserPreferences } from '../../models';
import { CommandPaletteComponent } from '../../shared/components/command-palette/command-palette.component';

interface FakeDialogRef {
  close: jasmine.Spy;
  afterClosed: jasmine.Spy;
  closed$: Subject<undefined>;
}

/** A Material select as a form or the filters show one, whose panel opens in the CDK overlay. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSelectModule],
  template: `
    <mat-form-field>
      <mat-label>Category</mat-label>
      <mat-select value="food">
        <mat-option value="food">Food</mat-option>
        <mat-option value="travel">Travel</mat-option>
      </mat-select>
    </mat-form-field>
  `,
})
class SelectHost {}

describe('KeyboardShortcutService', () => {
  let service: KeyboardShortcutService;
  /** MatDialog's stand-in: like the real one, it lists a dialog in `openDialogs` before `open` returns. */
  let dialog: { openDialogs: unknown[]; open: jasmine.Spy };
  let quickAdd: jasmine.SpyObj<QuickAddService>;
  let pendingDeletes: jasmine.SpyObj<Pick<PendingDeleteService, 'undoWaiting'>>;
  let openedRefs: FakeDialogRef[];
  let currentUser: WritableSignal<User | null>;

  const accountWith = (preferences: Partial<UserPreferences>): User => ({ id: 'u1', preferences }) as User;

  function makeRef(): FakeDialogRef {
    const closed$ = new Subject<undefined>();
    const ref: FakeDialogRef = {
      close: jasmine.createSpy('close'),
      afterClosed: jasmine.createSpy('afterClosed').and.returnValue(closed$.asObservable()),
      closed$,
    };
    return ref;
  }

  beforeEach(() => {
    openedRefs = [];
    dialog = {
      openDialogs: [],
      open: jasmine.createSpy('open').and.callFake(() => {
        const ref = makeRef();
        openedRefs.push(ref);
        // The real MatDialog registers the dialog before returning.
        dialog.openDialogs = [...dialog.openDialogs, ref];
        return ref;
      }),
    };
    quickAdd = jasmine.createSpyObj('QuickAddService', ['openAddTransaction']);
    pendingDeletes = jasmine.createSpyObj('PendingDeleteService', ['undoWaiting']);
    currentUser = signal<User | null>(accountWith({}));

    TestBed.configureTestingModule({
      providers: [
        KeyboardShortcutService,
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: quickAdd },
        { provide: PendingDeleteService, useValue: pendingDeletes },
        { provide: AuthService, useValue: { currentUser } },
        provideNoMotion(),
      ],
    });

    service = TestBed.inject(KeyboardShortcutService);
  });

  function keydownN(target: EventTarget, overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: 'n', cancelable: true, ...overrides });
    Object.defineProperty(event, 'target', { value: target, configurable: true });
    return event;
  }

  function keydownK(target: EventTarget, overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      cancelable: true,
      ...overrides,
    });
    Object.defineProperty(event, 'target', { value: target, configurable: true });
    return event;
  }

  /** Play out the close the service asked for, the way MatDialog would. */
  function settleClose(ref: FakeDialogRef): void {
    dialog.openDialogs = dialog.openDialogs.filter(open => open !== ref);
    ref.closed$.next(undefined);
  }

  it('does nothing while an IME composition is committing the key', () => {
    const event = keydownN(document.body, { isComposing: true } as unknown as KeyboardEventInit);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when a dialog is already open', () => {
    dialog.openDialogs = [{}];
    const event = keydownN(document.body);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when the target is an input', () => {
    const input = document.createElement('input');
    const event = keydownN(input);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when the target is a textarea', () => {
    const textarea = document.createElement('textarea');
    const event = keydownN(textarea);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when the target is a select', () => {
    const select = document.createElement('select');
    const event = keydownN(select);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when the target is contenteditable', () => {
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    const event = keydownN(div);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when the target is nested inside a contenteditable region', () => {
    const container = document.createElement('div');
    container.setAttribute('contenteditable', 'true');
    const span = document.createElement('span');
    container.appendChild(span);
    const event = keydownN(span);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  // Material drives mat-select, mat-menu and the selection lists with
  // first-letter typeahead, and none of those is a MatDialog — so the
  // open-dialog guard never sees them and the letter would jump the list
  // *and* open the add form. They are recognised by their ARIA roles and by
  // the overlay pane the open ones render into.
  it('does nothing when the target is inside an overlay listbox', () => {
    const listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    const option = document.createElement('div');
    option.setAttribute('role', 'option');
    listbox.appendChild(option);
    const event = keydownN(option);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  // A focused but closed mat-select trigger: the panel is not open, so there
  // is no overlay pane to find, and the host is a combobox.
  it('does nothing when the target is a closed select trigger', () => {
    const combobox = document.createElement('div');
    combobox.setAttribute('role', 'combobox');
    const event = keydownN(combobox);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when the target is inside an open menu', () => {
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    const item = document.createElement('button');
    menu.appendChild(item);
    const event = keydownN(item);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('does nothing when the target is inside an overlay pane', () => {
    const pane = document.createElement('div');
    pane.classList.add('cdk-overlay-pane');
    const item = document.createElement('button');
    pane.appendChild(item);
    const event = keydownN(item);

    service.handleAddHotkey(event);

    expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
  });

  it('opens the add-transaction dialog and prevents default on a clean event', () => {
    const event = keydownN(document.body);
    spyOn(event, 'preventDefault').and.callThrough();

    service.handleAddHotkey(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(quickAdd.openAddTransaction).toHaveBeenCalled();
  });

  describe('palette hotkey', () => {
    it('opens the palette at the shared dialog width', () => {
      const event = keydownK(document.body);
      spyOn(event, 'preventDefault').and.callThrough();

      service.handlePaletteHotkey(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(dialog.open).toHaveBeenCalledWith(CommandPaletteComponent, {
        width: '520px',
        maxWidth: '95vw',
      });
    });

    // Unlike the 'n' hotkey: a palette has to be summonable from a search
    // box, so a text-entry target is not a reason to stand down.
    it('opens even while the user is typing in a text field', () => {
      const input = document.createElement('input');

      service.handlePaletteHotkey(keydownK(input));

      expect(dialog.open).toHaveBeenCalledTimes(1);
    });

    it('closes the open palette instead of opening a second one', () => {
      service.handlePaletteHotkey(keydownK(document.body));
      service.handlePaletteHotkey(keydownK(document.body));

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(openedRefs[0].close).toHaveBeenCalledTimes(1);
    });

    it('opens again once the palette it closed has gone', () => {
      service.handlePaletteHotkey(keydownK(document.body));
      settleClose(openedRefs[0]);

      service.handlePaletteHotkey(keydownK(document.body));

      expect(dialog.open).toHaveBeenCalledTimes(2);
    });

    it('stands down over another dialog, but still swallows the key', () => {
      dialog.openDialogs = [{}];
      const event = keydownK(document.body);
      spyOn(event, 'preventDefault').and.callThrough();

      service.handlePaletteHotkey(event);

      // The whole point of the binding is that the browser's own Ctrl/Cmd+K
      // never fires while the app is focused — including in the branch where
      // the app itself does nothing.
      expect(event.preventDefault).toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('leaves an IME composition alone, key and all', () => {
      const event = keydownK(document.body, {
        isComposing: true,
      } as unknown as KeyboardEventInit);
      spyOn(event, 'preventDefault').and.callThrough();

      service.handlePaletteHotkey(event);

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('does not fold the palette into the add-hotkey guard chain', () => {
      // A palette open means a dialog is open: 'n' must stand down.
      service.handlePaletteHotkey(keydownK(document.body));

      service.handleAddHotkey(keydownN(document.body));

      expect(quickAdd.openAddTransaction)
        .withContext("an open palette is an open dialog, so 'n' stands down")
        .not.toHaveBeenCalled();
    });
  });

  // '?' is a printable character like 'n', so it takes the 'n' hotkey's
  // three guards rather than the palette chord's: somebody typing a question
  // mark into a field, or steering a typeahead with it, is not asking for
  // help.
  describe('shortcuts hotkey (?)', () => {
    function keydownQuestion(
      target: EventTarget,
      overrides: Partial<KeyboardEvent> = {}
    ): KeyboardEvent {
      const event = new KeyboardEvent('keydown', {
        key: '?',
        shiftKey: true,
        cancelable: true,
        ...overrides,
      });
      Object.defineProperty(event, 'target', { value: target, configurable: true });
      return event;
    }

    it('opens the palette on its Shortcuts section and claims the key', () => {
      const event = keydownQuestion(document.body);

      service.handleHelpHotkey(event);

      expect(event.defaultPrevented).toBeTrue();
      expect(dialog.open).toHaveBeenCalledOnceWith(CommandPaletteComponent, {
        width: '520px',
        maxWidth: '95vw',
        data: { section: 'shortcuts' },
      });
    });

    it('leaves an IME composition alone, key and all', () => {
      const event = keydownQuestion(document.body, {
        isComposing: true,
      } as unknown as KeyboardEventInit);

      service.handleHelpHotkey(event);

      expect(event.defaultPrevented).toBeFalse();
      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('stands down over an open dialog and leaves the key to it', () => {
      dialog.openDialogs = [{}];
      const event = keydownQuestion(document.body);

      service.handleHelpHotkey(event);

      expect(event.defaultPrevented).toBeFalse();
      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('stands down when the target owns the typed key', () => {
      const input = document.createElement('input');
      const combobox = document.createElement('div');
      combobox.setAttribute('role', 'combobox');

      for (const target of [input, combobox]) {
        const event = keydownQuestion(target);

        service.handleHelpHotkey(event);

        expect(event.defaultPrevented).withContext(target.tagName).toBeFalse();
      }
      expect(dialog.open).not.toHaveBeenCalled();
    });

    it('never opens a second palette', () => {
      service.handleHelpHotkey(keydownQuestion(document.body));
      service.handleHelpHotkey(keydownQuestion(document.body));

      // Over a palette Ctrl/Cmd+K opened, too.
      service.handlePaletteHotkey(keydownK(document.body));
      settleClose(openedRefs[0]);
      service.handlePaletteHotkey(keydownK(document.body));
      service.handleHelpHotkey(keydownQuestion(document.body));

      expect(dialog.open).toHaveBeenCalledTimes(2);
    });

    it('opens a palette that Ctrl/Cmd+K then toggles closed', () => {
      service.handleHelpHotkey(keydownQuestion(document.body));

      service.handlePaletteHotkey(keydownK(document.body));

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(openedRefs[0].close).toHaveBeenCalledTimes(1);
    });

    it('leaves the Ctrl/Cmd+K palette without a section', () => {
      service.handleHelpHotkey(keydownQuestion(document.body));
      settleClose(openedRefs[0]);

      service.handlePaletteHotkey(keydownK(document.body));

      expect(dialog.open.calls.mostRecent().args).toEqual([
        CommandPaletteComponent,
        { width: '520px', maxWidth: '95vw' },
      ]);
    });
  });

  // The header's button is the palette's only door on a touch screen. It
  // opens the palette Ctrl/Cmd+K opens, and that is one tracked palette.
  describe('palette button (#446)', () => {
    it('opens the plain palette at the shared dialog width', () => {
      service.openPalette();

      expect(dialog.open).toHaveBeenCalledOnceWith(CommandPaletteComponent, {
        width: '520px',
        maxWidth: '95vw',
      });
    });

    it('opens a palette that Ctrl/Cmd+K then toggles closed', () => {
      service.openPalette();

      service.handlePaletteHotkey(keydownK(document.body));

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(openedRefs[0].close).toHaveBeenCalledTimes(1);
    });

    it('never opens a palette over an open dialog, its own included', () => {
      service.openPalette();
      service.openPalette();
      settleClose(openedRefs[0]);
      dialog.openDialogs = [{}];
      service.openPalette();

      expect(dialog.open).toHaveBeenCalledTimes(1);
    });
  });

  // What the header's one-time '?' hint reads: once any door has opened the
  // palette, its Shortcuts section has been on screen.
  describe('paletteOpened (#446)', () => {
    const question = (): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: '?', shiftKey: true, cancelable: true });
      Object.defineProperty(event, 'target', { value: document.body, configurable: true });
      return event;
    };

    it('is false until a palette opens', () => {
      expect(service.paletteOpened()).toBeFalse();
    });

    const doors: [string, (s: KeyboardShortcutService) => void][] = [
      ['the button', s => s.openPalette()],
      ['Ctrl/Cmd+K', s => s.handlePaletteHotkey(keydownK(document.body))],
      ['?', s => s.handleHelpHotkey(question())],
    ];
    for (const [door, open] of doors) {
      it(`turns true when ${door} opens one, and stays true after it closes`, () => {
        open(service);
        settleClose(openedRefs[0]);

        expect(service.paletteOpened()).toBeTrue();
      });
    }

    it('stays false when every door stands down', () => {
      dialog.openDialogs = [{}];
      service.openPalette();
      service.handlePaletteHotkey(keydownK(document.body));
      service.handleHelpHotkey(question());

      expect(dialog.open).not.toHaveBeenCalled();
      expect(service.paletteOpened()).toBeFalse();
    });
  });

  describe('undo hotkey (Ctrl/Cmd+Z)', () => {
    function keydownZ(target: EventTarget, overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true, ...overrides });
      Object.defineProperty(event, 'target', { value: target, configurable: true });
      return event;
    }

    function editableRegion(): HTMLElement {
      const region = document.createElement('div');
      region.setAttribute('contenteditable', 'true');
      return region;
    }

    it('Ctrl/Cmd+Z takes back the waiting delete, but not in a text field, a composition or under a dialog', () => {
      pendingDeletes.undoWaiting.and.returnValue(true);
      const chords: [string, Partial<KeyboardEvent>][] = [
        ['Ctrl+Z', { ctrlKey: true }],
        ['Cmd+Z', { ctrlKey: false, metaKey: true }],
      ];
      for (const [chord, modifiers] of chords) {
        const event = keydownZ(document.body, modifiers);

        service.handleUndoHotkey(event);

        expect(event.defaultPrevented).withContext(`${chord} that took a delete back is claimed`).toBeTrue();
      }
      expect(pendingDeletes.undoWaiting).toHaveBeenCalledTimes(2);
      pendingDeletes.undoWaiting.calls.reset();

      const nested = document.createElement('span');
      editableRegion().appendChild(nested);
      const search = document.createElement('input');
      search.type = 'search';
      const textFields: [string, EventTarget][] = [
        ['a text input', document.createElement('input')],
        ['a search box', search],
        ['a textarea', document.createElement('textarea')],
        ['a select', document.createElement('select')],
        ['an editable region', editableRegion()],
        ['a node inside an editable region', nested],
      ];
      const legacyComposition = keydownZ(document.body);
      Object.defineProperty(legacyComposition, 'keyCode', { value: 229 });
      const leftAlone: [string, KeyboardEvent][] = [
        ...textFields.map(([what, target]): [string, KeyboardEvent] => [what, keydownZ(target)]),
        ['an IME composition', keydownZ(document.body, { isComposing: true } as unknown as KeyboardEventInit)],
        ['a composition an older engine reports as keyCode 229', legacyComposition],
      ];
      for (const [where, event] of leftAlone) {
        service.handleUndoHotkey(event);

        expect(event.defaultPrevented).withContext(`${where} keeps the key`).toBeFalse();
      }

      dialog.openDialogs = [{}];
      const underDialog = keydownZ(document.body);
      service.handleUndoHotkey(underDialog);

      expect(underDialog.defaultPrevented).withContext('under a dialog the key is the dialog\'s').toBeFalse();
      expect(pendingDeletes.undoWaiting).withContext('a key left alone takes nothing back').not.toHaveBeenCalled();
    });

    it('leaves the chord to the browser when no delete is waiting', () => {
      pendingDeletes.undoWaiting.and.returnValue(false);
      const event = keydownZ(document.body);

      service.handleUndoHotkey(event);

      expect(pendingDeletes.undoWaiting).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).withContext('nothing came back, so the key is not claimed').toBeFalse();
    });

    it('leaves Shift with the chord alone, which is redo', () => {
      pendingDeletes.undoWaiting.and.returnValue(true);
      for (const modifiers of [{ ctrlKey: true }, { ctrlKey: false, metaKey: true }]) {
        const event = keydownZ(document.body, { ...modifiers, key: 'Z', shiftKey: true });

        service.handleUndoHotkey(event);

        expect(event.defaultPrevented).withContext(JSON.stringify(modifiers)).toBeFalse();
      }
      expect(pendingDeletes.undoWaiting).not.toHaveBeenCalled();
    });

    it('acts once for a key held down, and leaves its repeats alone', () => {
      pendingDeletes.undoWaiting.and.returnValue(true);
      const pressed = keydownZ(document.body);
      const repeats = [keydownZ(document.body, { repeat: true }), keydownZ(document.body, { repeat: true })];

      for (const event of [pressed, ...repeats]) service.handleUndoHotkey(event);

      expect(pressed.defaultPrevented).toBeTrue();
      expect(repeats.map(event => event.defaultPrevented)).toEqual([false, false]);
      expect(pendingDeletes.undoWaiting).toHaveBeenCalledTimes(1);
    });

    it('stands down under an open menu, a select\'s panel or a date picker, and in the modal navigation drawer', () => {
      pendingDeletes.undoWaiting.and.returnValue(true);
      const backdrop = document.createElement('div');
      backdrop.className = 'cdk-overlay-backdrop cdk-overlay-transparent-backdrop';
      const drawer = document.createElement('nav');
      drawer.setAttribute('role', 'dialog');
      drawer.setAttribute('aria-modal', 'true');
      const link = document.createElement('a');
      drawer.appendChild(link);
      try {
        document.body.appendChild(backdrop);
        const underBackdrop = keydownZ(document.body);
        service.handleUndoHotkey(underBackdrop);
        expect(underBackdrop.defaultPrevented).withContext('an overlay with a backdrop is open').toBeFalse();
        backdrop.remove();

        document.body.appendChild(drawer);
        const inDrawer = keydownZ(link);
        service.handleUndoHotkey(inDrawer);
        expect(inDrawer.defaultPrevented).withContext('inside a modal drawer').toBeFalse();
        drawer.remove();

        expect(pendingDeletes.undoWaiting).not.toHaveBeenCalled();
        const once = keydownZ(document.body);
        service.handleUndoHotkey(once);
        expect(once.defaultPrevented).withContext('once both have gone').toBeTrue();
      } finally {
        backdrop.remove();
        drawer.remove();
      }
    });

    it('stands down while a real select\'s panel is open, and acts once it has closed', () => {
      pendingDeletes.undoWaiting.and.returnValue(true);
      const fixture = TestBed.createComponent(SelectHost);
      fixture.detectChanges();
      const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('mat-select');
      expect(select).withContext('the select, rendered').not.toBeNull();
      if (!select) return;

      select.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
      fixture.detectChanges();
      const travel = [...document.querySelectorAll<HTMLElement>('mat-option')].find(option => option.textContent?.trim() === 'Travel');
      expect(travel).withContext('its panel, open on the page').toBeDefined();

      const underPanel = keydownZ(select);
      service.handleUndoHotkey(underPanel);
      expect(underPanel.defaultPrevented).withContext('the panel is open').toBeFalse();
      expect(pendingDeletes.undoWaiting).withContext('a key left alone takes nothing back').not.toHaveBeenCalled();

      travel?.click();
      fixture.detectChanges();
      expect(document.querySelector('mat-option')).withContext('its panel, closed by the option picked').toBeNull();

      const closed = keydownZ(select);
      service.handleUndoHotkey(closed);
      expect(closed.defaultPrevented).withContext('the panel closed').toBeTrue();
    });

    it('acts from a checkbox, a button, a closed select trigger and the notice\'s own Undo, none of which keeps typing', () => {
      pendingDeletes.undoWaiting.and.returnValue(true);
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      const trigger = document.createElement('div');
      trigger.setAttribute('role', 'combobox');
      const pane = document.createElement('div');
      pane.className = 'cdk-overlay-pane';
      const undo = document.createElement('button');
      pane.appendChild(undo);
      const targets: [string, EventTarget][] = [
        ['a row\'s checkbox', checkbox],
        ['a row\'s button', document.createElement('button')],
        ['a closed select trigger', trigger],
        ['the notice\'s Undo, in its overlay pane', undo],
      ];

      for (const [what, target] of targets) {
        const event = keydownZ(target);

        service.handleUndoHotkey(event);

        expect(event.defaultPrevented).withContext(what).toBeTrue();
      }
      expect(pendingDeletes.undoWaiting).toHaveBeenCalledTimes(targets.length);
    });

    it('builds no delete service until the chord is pressed', () => {
      let built = 0;
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          KeyboardShortcutService,
          { provide: MatDialog, useValue: dialog },
          { provide: QuickAddService, useValue: quickAdd },
          {
            provide: PendingDeleteService,
            useFactory: () => {
              built++;
              return pendingDeletes;
            },
          },
          { provide: AuthService, useValue: { currentUser } },
        ],
      });
      const shortcuts = TestBed.inject(KeyboardShortcutService);
      shortcuts.handleAddHotkey(keydownN(document.body));

      expect(built).withContext('the shortcuts built, and n pressed').toBe(0);

      shortcuts.handleUndoHotkey(keydownZ(document.body));

      expect(built).withContext('once Ctrl/Cmd+Z is pressed').toBe(1);
    });
  });

  describe("the account's switch for the single-key shortcuts (WCAG 2.1.4)", () => {
    function keydown(init: KeyboardEventInit): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
      Object.defineProperty(event, 'target', { value: document.body, configurable: true });
      return event;
    }

    it('n and ? do nothing and stay unclaimed when character shortcuts are off; Ctrl+K still opens the palette', () => {
      currentUser.set(accountWith({ characterShortcuts: false }));
      pendingDeletes.undoWaiting.and.returnValue(true);
      const n = keydownN(document.body);
      const question = keydown({ key: '?', shiftKey: true });

      service.handleAddHotkey(n);
      service.handleHelpHotkey(question);

      expect(n.defaultPrevented).withContext('n, left to the page').toBeFalse();
      expect(question.defaultPrevented).withContext('?, left to the page').toBeFalse();
      expect(quickAdd.openAddTransaction).withContext('no add form from n').not.toHaveBeenCalled();
      expect(dialog.open).withContext('no palette from ?').not.toHaveBeenCalled();
      expect(service.paletteOpened()).withContext('nothing opened, so the hint has not been answered').toBeFalse();

      const undo = keydown({ key: 'z', ctrlKey: true });
      service.handleUndoHotkey(undo);
      expect(undo.defaultPrevented).withContext('Ctrl+Z, a chord, still takes back the waiting delete').toBeTrue();

      const chord = keydownK(document.body);
      service.handlePaletteHotkey(chord);
      expect(chord.defaultPrevented).withContext('Ctrl+K, a chord, still claimed').toBeTrue();
      expect(dialog.open).toHaveBeenCalledOnceWith(CommandPaletteComponent, { width: '520px', maxWidth: '95vw' });

      settleClose(openedRefs[0]);
      service.openPalette();
      expect(dialog.open).withContext('the palette button, too').toHaveBeenCalledTimes(2);
    });

    it('reads the switch as each key is pressed: n acts again once the account turns the keys back on', () => {
      currentUser.set(accountWith({ characterShortcuts: false }));
      service.handleAddHotkey(keydownN(document.body));
      expect(quickAdd.openAddTransaction).withContext('while off').not.toHaveBeenCalled();

      currentUser.set(accountWith({ characterShortcuts: true }));
      const n = keydownN(document.body);
      service.handleAddHotkey(n);

      expect(n.defaultPrevented).withContext('claimed once on again').toBeTrue();
      expect(quickAdd.openAddTransaction).toHaveBeenCalledTimes(1);
    });

    it('holds the switch on this device before the account has it, until the account answers otherwise or another account comes in', () => {
      service.setCharacterShortcuts(false);
      const whileSaving = keydownN(document.body);
      service.handleAddHotkey(whileSaving);
      expect(whileSaving.defaultPrevented).withContext('off at once, with nothing saved yet').toBeFalse();

      currentUser.set(accountWith({ theme: 'dark' }));
      expect(service.characterShortcuts())
        .withContext('another preference of the same account landing keeps the choice')
        .toBeFalse();

      currentUser.set(accountWith({ characterShortcuts: false }));
      expect(service.characterShortcuts()).withContext('the choice, saved').toBeFalse();
      currentUser.set(accountWith({ characterShortcuts: true }));
      expect(service.characterShortcuts()).withContext('turned back on from another device').toBeTrue();

      service.setCharacterShortcuts(false);
      currentUser.set({ ...accountWith({}), id: 'u2' });
      expect(service.characterShortcuts())
        .withContext('another account, holding the same answer as the first')
        .toBeTrue();
      service.handleAddHotkey(keydownN(document.body));
      expect(quickAdd.openAddTransaction).toHaveBeenCalledTimes(1);
    });
  });
});
