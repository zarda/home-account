import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ClientGoneService } from './client-gone.service';
import { PAGE_RELOAD } from './page-reload';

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

  it('says a failed state on the page holds the way out while any one of them stands', () => {
    const service = serviceOver(reload);
    const first = signal(false);
    const second = signal(false);
    TestBed.runInInjectionContext(() => {
      service.offersWayOut(first);
      service.offersWayOut(second);
    });
    TestBed.tick();
    expect(service.wayOutOffered()).withContext('no failed state').toBeFalse();

    first.set(true);
    second.set(true);
    TestBed.tick();
    expect(service.wayOutOffered()).withContext('two failed states').toBeTrue();

    first.set(false);
    TestBed.tick();
    expect(service.wayOutOffered()).withContext('one left').toBeTrue();

    second.set(false);
    TestBed.tick();
    expect(service.wayOutOffered()).withContext('none left').toBeFalse();
  });

  it('cannot reload on a device, where the page reload is null, and reload() does nothing', () => {
    const service = serviceOver(null);

    expect(service.canReload).toBeFalse();
    expect(() => service.reload()).not.toThrow();
    expect(reload).not.toHaveBeenCalled();
  });
});
