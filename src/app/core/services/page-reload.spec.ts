import { TestBed } from '@angular/core/testing';
import { PAGE_RELOAD, pageReloadFactory } from './page-reload';

describe('the page reload seam', () => {
  let reload: jasmine.Spy;

  beforeEach(() => {
    reload = jasmine.createSpy('reload');
  });

  it('reloads the location it was handed, on the web', () => {
    const handed = { reload };
    const reloadPage = pageReloadFactory(() => false, handed);

    expect(reload).not.toHaveBeenCalled();
    reloadPage!();

    expect(reload).toHaveBeenCalledOnceWith();
    expect(reload.calls.mostRecent().object).toBe(handed);
  });

  it('is absent on a device, where nothing reloads', () => {
    expect(pageReloadFactory(() => true, { reload })).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('resolves from the root injector to a function in a browser', () => {
    expect(typeof TestBed.inject(PAGE_RELOAD)).toBe('function');
  });
});
