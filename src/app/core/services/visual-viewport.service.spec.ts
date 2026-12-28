import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { VISUAL_HEIGHT, VISUAL_TOP, VISUAL_VIEWPORT, VisualViewportLike, VisualViewportService } from './visual-viewport.service';

/** A visual viewport a case moves by hand: the three figures the service reads, and the events it hears. */
class StandInViewport extends EventTarget implements VisualViewportLike {
  offsetTop = 0;
  height = window.innerHeight;
  scale = 1;
  /** The event types with a listener on, as `addEventListener` and `removeEventListener` leave them. */
  readonly heard = new Map<string, number>();

  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    this.heard.set(type, (this.heard.get(type) ?? 0) + 1);
    super.addEventListener(type, listener);
  }

  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    this.heard.set(type, (this.heard.get(type) ?? 0) - 1);
    super.removeEventListener(type, listener);
  }

  /** Moves the viewport and says so with `type`, as the browser does. */
  move(type: 'resize' | 'scroll', to: Partial<Pick<StandInViewport, 'offsetTop' | 'height' | 'scale'>>): void {
    Object.assign(this, to);
    this.dispatchEvent(new Event(type));
  }
}

describe('VisualViewportService', () => {
  const root = document.documentElement;
  const written = () => ({ top: root.style.getPropertyValue(VISUAL_TOP), height: root.style.getPropertyValue(VISUAL_HEIGHT) });
  const NOTHING = { top: '', height: '' };

  /** The height of the window with a keyboard over its lower part. */
  const underKeyboard = () => window.innerHeight - 300;

  function start(viewport: StandInViewport | null): void {
    TestBed.configureTestingModule({ providers: [{ provide: VISUAL_VIEWPORT, useValue: viewport }] });
    TestBed.inject(VisualViewportService);
  }

  afterEach(() => {
    root.style.removeProperty(VISUAL_TOP);
    root.style.removeProperty(VISUAL_HEIGHT);
  });

  it('reads the window\'s own visual viewport unless a stand-in is given', () => {
    expect(TestBed.inject(VISUAL_VIEWPORT)).toBe(window.visualViewport);
  });

  it('writes nothing while the visible box is the whole window', () => {
    const viewport = new StandInViewport();
    start(viewport);

    expect(written()).withContext('as it starts').toEqual(NOTHING);

    viewport.move('resize', { height: window.innerHeight - 0.5 });
    expect(written()).withContext('half a pixel short, which is rounding').toEqual(NOTHING);
  });

  it('writes what it finds as it starts, when the keyboard is already up', () => {
    const viewport = new StandInViewport();
    viewport.height = underKeyboard();
    start(viewport);

    expect(written()).toEqual({ top: '0px', height: `${underKeyboard()}px` });
  });

  it('follows the height on a resize and the offset on a scroll', () => {
    const viewport = new StandInViewport();
    start(viewport);

    viewport.move('resize', { height: underKeyboard() });
    expect(written()).withContext('the keyboard up').toEqual({ top: '0px', height: `${underKeyboard()}px` });

    viewport.move('scroll', { offsetTop: 180 });
    expect(written()).withContext('panned to the focused field').toEqual({ top: '180px', height: `${underKeyboard()}px` });

    viewport.move('scroll', { offsetTop: 96.5 });
    expect(written()).withContext('panned back part of the way').toEqual({ top: '96.5px', height: `${underKeyboard()}px` });
  });

  it('writes a box that is whole in height and panned all the same', () => {
    const viewport = new StandInViewport();
    start(viewport);

    viewport.move('scroll', { offsetTop: 40 });

    expect(written()).toEqual({ top: '40px', height: `${window.innerHeight}px` });
  });

  it('takes both away once the keyboard has gone', () => {
    const viewport = new StandInViewport();
    start(viewport);
    viewport.move('resize', { height: underKeyboard(), offsetTop: 180 });
    expect(written()).withContext('precondition: written').not.toEqual(NOTHING);

    viewport.move('resize', { height: window.innerHeight, offsetTop: 0 });

    expect(written()).toEqual(NOTHING);
  });

  it('takes both away under a pinch zoom, and writes them again at scale 1', () => {
    const viewport = new StandInViewport();
    start(viewport);
    viewport.move('resize', { height: underKeyboard() });

    viewport.move('resize', { scale: 2, height: underKeyboard() / 2, offsetTop: 120 });
    expect(written()).withContext('zoomed').toEqual(NOTHING);

    viewport.move('resize', { scale: 1, height: underKeyboard(), offsetTop: 0 });
    expect(written()).withContext('back at scale 1').toEqual({ top: '0px', height: `${underKeyboard()}px` });
  });

  it('does nothing, and throws nothing, in a browser with no visual viewport', () => {
    expect(() => start(null)).not.toThrow();

    expect(written()).toEqual(NOTHING);
  });

  describe('what it writes to the root, counted', () => {
    let set: jasmine.Spy;
    let removed: jasmine.Spy;
    const ours = (spy: jasmine.Spy): string[] =>
      spy.calls.allArgs().map(([name]) => name as string).filter(name => name === VISUAL_TOP || name === VISUAL_HEIGHT);

    beforeEach(() => {
      set = spyOn(root.style, 'setProperty').and.callThrough();
      removed = spyOn(root.style, 'removeProperty').and.callThrough();
    });

    it('writes nothing again for a scroll or a resize that moves neither figure', () => {
      const viewport = new StandInViewport();
      start(viewport);
      viewport.move('resize', { height: underKeyboard(), offsetTop: 180 });
      expect(ours(set)).withContext('the keyboard coming up').toEqual([VISUAL_TOP, VISUAL_HEIGHT]);
      set.calls.reset();

      viewport.move('scroll', {});
      viewport.move('scroll', {});
      viewport.move('resize', {});

      expect(ours(set)).withContext('three events, nothing moved').toEqual([]);
      expect(written()).toEqual({ top: '180px', height: `${underKeyboard()}px` });
    });

    it('writes only the figure that moved', () => {
      const viewport = new StandInViewport();
      start(viewport);
      viewport.move('resize', { height: underKeyboard() });
      set.calls.reset();

      viewport.move('scroll', { offsetTop: 96.5 });
      expect(ours(set)).withContext('a pan').toEqual([VISUAL_TOP]);
      set.calls.reset();

      viewport.move('resize', { height: underKeyboard() - 40 });
      expect(ours(set)).withContext('a taller keyboard').toEqual([VISUAL_HEIGHT]);
      expect(written()).toEqual({ top: '96.5px', height: `${underKeyboard() - 40}px` });
    });

    it('takes nothing away while nothing is written, however many events come with the window whole', () => {
      const viewport = new StandInViewport();
      start(viewport);

      viewport.move('scroll', {});
      viewport.move('resize', {});

      expect(ours(removed)).toEqual([]);
    });

    it('takes both away once as the keyboard goes, and writes both again when it comes back to the same box', () => {
      const viewport = new StandInViewport();
      start(viewport);
      viewport.move('resize', { height: underKeyboard() });

      viewport.move('resize', { height: window.innerHeight });
      viewport.move('scroll', {});
      expect(ours(removed)).withContext('the keyboard gone, and an event after').toEqual([VISUAL_TOP, VISUAL_HEIGHT]);
      set.calls.reset();

      viewport.move('resize', { height: underKeyboard() });
      expect(ours(set)).withContext('the same box again, after a forget').toEqual([VISUAL_TOP, VISUAL_HEIGHT]);
    });
  });

  it('hears the viewport outside the zone', () => {
    const viewport = new StandInViewport();
    const zones: boolean[] = [];
    const add = viewport.addEventListener.bind(viewport);
    spyOn(viewport, 'addEventListener').and.callFake((type, listener) => {
      zones.push(NgZone.isInAngularZone());
      add(type, listener);
    });

    TestBed.configureTestingModule({ providers: [{ provide: VISUAL_VIEWPORT, useValue: viewport }] });
    TestBed.inject(NgZone).run(() => TestBed.inject(VisualViewportService));

    expect(zones).toEqual([false, false]);
  });

  it('stops listening and takes both away when it is destroyed', () => {
    const viewport = new StandInViewport();
    start(viewport);
    viewport.move('resize', { height: underKeyboard() });
    expect(Object.fromEntries(viewport.heard)).withContext('precondition: listening').toEqual({ resize: 1, scroll: 1 });

    TestBed.resetTestingModule();

    expect(Object.fromEntries(viewport.heard)).withContext('listeners left').toEqual({ resize: 0, scroll: 0 });
    expect(written()).withContext('once destroyed').toEqual(NOTHING);

    viewport.move('scroll', { offsetTop: 180 });
    expect(written()).withContext('a move after that').toEqual(NOTHING);
  });
});
