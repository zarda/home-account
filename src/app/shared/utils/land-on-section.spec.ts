import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  signal
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AccessibilityService } from '../../core/services/accessibility.service';
import { FocusContext } from './focus-when-rendered';
import { landOnSection } from './land-on-section';

/** A page with a section that is there from the start and one that comes with its data. */
@Component({
  standalone: true,
  template: `
    <button type="button" class="elsewhere">Elsewhere</button>
    <h2 class="present" tabindex="-1">Present</h2>
    @if (loaded()) {
      <h2 class="late" tabindex="-1">Late</h2>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
class SectionProbeComponent {
  readonly loaded = signal(false);
  readonly context: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef)
  };
}

describe('landOnSection', () => {
  let fixture: ComponentFixture<SectionProbeComponent>;
  let probe: SectionProbeComponent;
  const reducedMotion = signal(false);

  const find = (selector: string): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;

  /** Lets afterNextRender run: it fires on the app's own tick, which detectChanges alone does not run. */
  function render(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  beforeEach(() => {
    reducedMotion.set(false);
    TestBed.configureTestingModule({
      imports: [SectionProbeComponent],
      providers: [{ provide: AccessibilityService, useValue: { reducedMotion } }]
    });
    fixture = TestBed.createComponent(SectionProbeComponent);
    probe = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    render();
  });

  afterEach(() => {
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('scrolls the section smoothly to the top of the view once the page has rendered', () => {
    const section = find('.present');
    const scroll = spyOn(section, 'scrollIntoView');

    landOnSection(probe.context, '.present');
    expect(scroll).withContext('before the render').not.toHaveBeenCalled();
    render();

    expect(scroll).toHaveBeenCalledOnceWith({ block: 'start', behavior: 'smooth' });
  });

  it('focuses the section without a second scroll of its own', () => {
    const section = find('.present');
    spyOn(section, 'scrollIntoView');
    const focus = spyOn(section, 'focus').and.callThrough();

    landOnSection(probe.context, '.present');
    render();

    expect(focus).toHaveBeenCalledOnceWith({ preventScroll: true });
    expect(document.activeElement).toBe(section);
  });

  it('jumps rather than scrolls smoothly under reduced motion', () => {
    reducedMotion.set(true);
    const section = find('.present');
    const scroll = spyOn(section, 'scrollIntoView');

    landOnSection(probe.context, '.present');
    render();

    expect(scroll).toHaveBeenCalledOnceWith({ block: 'start', behavior: 'auto' });
  });

  it('lands on a section that renders with data that arrived after the page did', () => {
    landOnSection(probe.context, '.late');
    probe.loaded.set(true);
    render();

    expect(document.activeElement).toBe(find('.late'));
  });

  it('does nothing for a section the page does not have', () => {
    const elsewhere = find('.elsewhere');
    elsewhere.focus();

    landOnSection(probe.context, '.missing');
    expect(() => render()).not.toThrow();

    expect(document.activeElement).toBe(elsewhere);
  });
});
