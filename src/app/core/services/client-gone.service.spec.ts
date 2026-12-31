import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  EnvironmentInjector,
  NgZone,
  createComponent,
  inject,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ClientGoneService } from './client-gone.service';
import { PAGE_RELOAD } from './page-reload';

@Component({ standalone: true, template: 'failed', changeDetection: ChangeDetectionStrategy.OnPush })
class FailedStateComponent {
  shown: () => boolean = () => false;

  constructor() {
    inject(ClientGoneService).offersWayOut(() => this.shown());
  }
}

describe('ClientGoneService', () => {
  let reload: jasmine.Spy;

  function serviceOver(reloadPage: (() => void) | null): ClientGoneService {
    TestBed.configureTestingModule({ providers: [{ provide: PAGE_RELOAD, useValue: reloadPage }] });
    return TestBed.inject(ClientGoneService);
  }

  beforeEach(() => {
    reload = jasmine.createSpy('reload');
  });

  it('is false at first, and true for good once marked', () => {
    const service = serviceOver(reload);
    expect(service.gone()).withContext('before any sign of a shutdown').toBeFalse();

    service.mark();
    expect(service.gone()).withContext('once marked').toBeTrue();

    service.mark();
    expect(service.gone()).withContext('marked again').toBeTrue();
    expect(reload).withContext('marking reloads nothing').not.toHaveBeenCalled();
  });

  it('hands out a signal nothing outside can write', () => {
    expect((serviceOver(reload).gone as unknown as { set?: unknown }).set).toBeUndefined();
  });

  it('can reload on the web, and reload() calls the page reload once', () => {
    const service = serviceOver(reload);

    expect(service.canReload).toBeTrue();
    service.reload();

    expect(reload).toHaveBeenCalledOnceWith();
  });

  describe('whether the page holds the way out', () => {
    let page: HTMLElement;

    beforeEach(() => {
      page = document.createElement('div');
      document.body.appendChild(page);
    });

    afterEach(() => page.remove());

    /** A failed state drawn in `held`, shown while `shown` answers true. */
    function stand(held: HTMLElement, shown: () => boolean = () => true): ComponentRef<FailedStateComponent> {
      const hostElement = document.createElement('div');
      held.appendChild(hostElement);
      const state = createComponent(FailedStateComponent, {
        environmentInjector: TestBed.inject(EnvironmentInjector),
        hostElement,
      });
      state.instance.shown = shown;
      return state;
    }

    it('looks at the page after no render until a first failed state asks to be counted', () => {
      const service = serviceOver(reload);
      const outside = spyOn(TestBed.inject(NgZone), 'runOutsideAngular').and.callThrough();

      TestBed.inject(ApplicationRef).tick();
      expect(outside).withContext('a render with nothing to look for').not.toHaveBeenCalled();

      stand(page).destroy();
      stand(page);
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('one that came after the first had gone').toBeTrue();
    });

    it('says so while any one failed state in sight stands', () => {
      const service = serviceOver(reload);
      const first = signal(false);
      const second = signal(false);
      const one = stand(page, first);
      stand(page, second);
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('no failed state').toBeFalse();

      first.set(true);
      second.set(true);
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('two failed states').toBeTrue();

      second.set(false);
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('one left').toBeTrue();

      one.destroy();
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('none left').toBeFalse();
    });

    it('does not count a failed state that is alive out of the document, as in a tab not open, until it is put in', () => {
      const service = serviceOver(reload);
      const tab = document.createElement('div');
      stand(tab);
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('the tab not open').toBeFalse();

      page.appendChild(tab);
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('the tab open').toBeTrue();

      tab.remove();
      TestBed.tick();
      expect(service.wayOutOffered()).withContext('the tab left').toBeFalse();
    });

    for (const [property, hidden] of [['display', 'none'], ['visibility', 'hidden']] as const) {
      it(`does not count a failed state in a panel with ${property}: ${hidden}`, () => {
        const service = serviceOver(reload);
        page.style.setProperty(property, hidden);
        stand(page);
        TestBed.tick();
        expect(service.wayOutOffered()).withContext('hidden').toBeFalse();

        page.style.removeProperty(property);
        TestBed.tick();
        expect(service.wayOutOffered()).withContext('shown').toBeTrue();
      });
    }
  });

  it('cannot reload on a device, where the page reload is null, and reload() does nothing', () => {
    const service = serviceOver(null);

    expect(service.canReload).toBeFalse();
    expect(() => service.reload()).not.toThrow();
    expect(reload).not.toHaveBeenCalled();
  });
});
