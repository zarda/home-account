/// <reference types="jasmine" />

/** What a drag needs of the fixture it runs in: the page it drew, and a render. */
interface DragFixture {
  readonly nativeElement: unknown;
  detectChanges(): void;
}

/**
 * The upload area's listed row under `root` that shows `name`; never the
 * slot or the preview a drag leaves.
 */
export function fileRowOf(root: ParentNode, name: string): HTMLElement | undefined {
  return Array.from(
    root.querySelectorAll<HTMLElement>('.file-list > .file-item:not(.cdk-drag-placeholder):not(.cdk-drag-preview)')
  ).find(row => row.querySelector('.file-name')?.textContent?.trim() === name);
}

/** One mouse event as a mouse makes it: the left button held from its press until its release. */
export function mouse(target: EventTarget, type: 'mousedown' | 'mousemove' | 'mouseup', x: number, y: number): void {
  target.dispatchEvent(new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type === 'mouseup' ? 0 : 1,
    detail: 1,
  }));
}

/**
 * A real drag of the photo `dragged` by its handle onto the row that shows
 * `over`, the way a mouse makes one, on the upload area `fixture` drew,
 * whether alone or inside the wizard. The handle is scrolled into view, and
 * the press lands on what a pointer at its middle hits, which must be the
 * handle or inside it: a handle covered, cut off or deaf to the pointer
 * throws. The press carries a button held and a click count, or CDK takes
 * it for a screen reader's; the first move goes past CDK's 5px start
 * threshold, toward `over`, and starts the drag; the second puts the
 * pointer in the middle of `over`'s row, where it is held; one render runs
 * there, as the zone would run one once CDK starts the drag, so host-bound
 * drag classes are current. A drag that did not start, with no preview
 * lifted, throws before `during` runs. Then `during`
 * runs, once the pointer has been held past the 200ms glide of the rows CDK
 * slides aside, so a row's drawn place is the one a user sees rather than
 * where its glide starts. The release always follows, and the drop lands
 * only once the dragged row has glided into its slot, a 200ms transition
 * provideNoMotion does not reach: so after the release no render runs until
 * no preview is left.
 */
export async function dragByHandle(
  fixture: DragFixture,
  dragged: string,
  over: string,
  during: () => void
): Promise<void> {
  const root = fixture.nativeElement as HTMLElement;
  const handle = fileRowOf(root, dragged)?.querySelector<HTMLElement>('.drag-handle');
  const target = fileRowOf(root, over);
  expect(handle).withContext(`${dragged}'s drag handle`).toBeTruthy();
  expect(target).withContext(`${over}'s row`).toBeTruthy();
  if (!handle || !target) return;

  handle.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const grip = handle.getBoundingClientRect();
  const onto = target.getBoundingClientRect();
  const x = grip.left + grip.width / 2;
  const y = grip.top + grip.height / 2;
  const held = onto.top + onto.height / 2;
  const pressed = document.elementFromPoint(x, y);
  if (!pressed || !handle.contains(pressed)) {
    throw new Error(
      `dragByHandle: a pointer at the middle of ${dragged}'s handle presses ` +
        `${pressed ? pressed.outerHTML.slice(0, 80) : 'nothing'}, not the handle`
    );
  }
  mouse(pressed, 'mousedown', x, y);
  try {
    mouse(document, 'mousemove', x, y + (held < y ? -6 : 6));
    mouse(document, 'mousemove', x, held);
    fixture.detectChanges();
    if (!document.querySelector('.cdk-drag-preview')) {
      throw new Error(`dragByHandle: the drag of ${dragged} did not start: no preview was lifted`);
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    during();
  } finally {
    mouse(document, 'mouseup', x, held);
    const deadline = Date.now() + 2000;
    while (document.querySelector('.cdk-drag-preview') && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(document.querySelector('.cdk-drag-preview')).withContext('the preview, once the drop settles').toBeNull();
    fixture.detectChanges();
  }
}

/**
 * One touch event as one finger makes it, built as CDK's own test fakes build
 * theirs: a UIEvent with `touches`, `targetTouches` and `changedTouches` set
 * on it, the lists CDK reads a touch's place from. The finger is numbered 0,
 * not the -1 CDK takes for a screen reader's; once it is lifted it is in
 * `changedTouches` alone, as a browser sends a touchend.
 */
function touch(target: EventTarget, type: 'touchstart' | 'touchmove' | 'touchend', x: number, y: number): void {
  const finger = { identifier: 0, target, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY };
  const down = type === 'touchend' ? [] : [finger];
  const event = new UIEvent(type, { bubbles: true, cancelable: true, view: window });
  Object.defineProperties(event, {
    touches: { value: down },
    targetTouches: { value: down },
    changedTouches: { value: [finger] },
  });
  target.dispatchEvent(event);
}

/**
 * The drag dragByHandle makes, made by a finger: the same handle, the same
 * places and the same waits, and the same refusals, thrown when the handle is
 * covered, cut off or deaf to the pointer and when no preview lifts. CDK
 * tells a touch from a mouse by the event's type alone, so a browser with no
 * touch screen, as Karma's, runs CDK's touch path, which takes a lifted
 * finger for the release, never a mouseup. Each event goes to the element
 * the finger landed on, as a browser sends a touch's, and CDK keeps that
 * element in the page while its row is lifted. The first move starts the
 * drag at once, as CDK does while the drag sets no start delay; with one, it
 * throws. It sets nothing on the page but the scroll that brings the handle
 * into view, and leaves that scroll for the calling spec to put back, as
 * keepThePageWhereFound does. For 800ms after the drag starts,
 * CDK ignores a mouse press on the dragged row, taking it for the one a
 * browser makes from a touch, so a dragByHandle on that row has to wait that
 * long.
 */
export async function dragByTouch(
  fixture: DragFixture,
  dragged: string,
  over: string,
  during: () => void
): Promise<void> {
  const root = fixture.nativeElement as HTMLElement;
  const handle = fileRowOf(root, dragged)?.querySelector<HTMLElement>('.drag-handle');
  const target = fileRowOf(root, over);
  expect(handle).withContext(`${dragged}'s drag handle`).toBeTruthy();
  expect(target).withContext(`${over}'s row`).toBeTruthy();
  if (!handle || !target) return;

  handle.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const grip = handle.getBoundingClientRect();
  const onto = target.getBoundingClientRect();
  const x = grip.left + grip.width / 2;
  const y = grip.top + grip.height / 2;
  const held = onto.top + onto.height / 2;
  const pressed = document.elementFromPoint(x, y);
  if (!pressed || !handle.contains(pressed)) {
    throw new Error(
      `dragByTouch: a finger at the middle of ${dragged}'s handle presses ` +
        `${pressed ? pressed.outerHTML.slice(0, 80) : 'nothing'}, not the handle`
    );
  }
  touch(pressed, 'touchstart', x, y);
  try {
    touch(pressed, 'touchmove', x, y + (held < y ? -6 : 6));
    touch(pressed, 'touchmove', x, held);
    fixture.detectChanges();
    if (!document.querySelector('.cdk-drag-preview')) {
      throw new Error(`dragByTouch: the drag of ${dragged} did not start: no preview was lifted`);
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    during();
  } finally {
    touch(pressed, 'touchend', x, held);
    const deadline = Date.now() + 2000;
    while (document.querySelector('.cdk-drag-preview') && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(document.querySelector('.cdk-drag-preview')).withContext('the preview, once the drop settles').toBeNull();
    fixture.detectChanges();
  }
}
