import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, CanActivateChildFn, DefaultUrlSerializer, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { signal } from '@angular/core';
import { authGuard, lockGuard, publicGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { AppLockService } from '../services/app-lock.service';
import { LOST_SHARE_STORAGE_KEY } from '../utils/lost-share.utils';

describe('Auth Guards', () => {
  let mockAuthService: {
    isLoading: ReturnType<typeof signal<boolean>>;
    isAuthenticated: ReturnType<typeof signal<boolean>>;
    userId: () => string | null;
  };
  let mockAppLock: {
    isLocked: ReturnType<typeof signal<boolean>>;
    rememberRedirect: jasmine.Spy;
    consumeRedirect: jasmine.Spy;
  };
  let mockRouter: { navigate: jasmine.Spy; navigateByUrl: jasmine.Spy; parseUrl: (url: string) => UrlTree };
  let mockRoute: ActivatedRouteSnapshot;
  let mockState: RouterStateSnapshot;

  beforeEach(() => {
    mockAuthService = {
      isLoading: signal(false),
      isAuthenticated: signal(false),
      userId: () => (mockAuthService.isAuthenticated() ? 'user123' : null)
    };

    mockAppLock = {
      isLocked: signal(false),
      rememberRedirect: jasmine.createSpy('rememberRedirect'),
      consumeRedirect: jasmine.createSpy('consumeRedirect').and.returnValue('/dashboard')
    };

    mockRouter = {
      navigate: jasmine.createSpy('navigate'),
      navigateByUrl: jasmine.createSpy('navigateByUrl'),
      parseUrl: url => new DefaultUrlSerializer().parse(url)
    };

    mockRoute = {} as ActivatedRouteSnapshot;
    mockState = { url: '/transactions' } as RouterStateSnapshot;

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: AppLockService, useValue: mockAppLock },
        { provide: Router, useValue: mockRouter }
      ]
    });
  });

  describe('authGuard', () => {
    it('should allow access when user is authenticated', () => {
      mockAuthService.isAuthenticated.set(true);

      const result = TestBed.runInInjectionContext(() => authGuard(mockRoute, mockState));

      expect(result).toBe(true);
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should redirect to login when user is not authenticated', () => {
      mockAuthService.isAuthenticated.set(false);

      const result = TestBed.runInInjectionContext(() => authGuard(mockRoute, mockState));

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/login']);
    });

    it('should wait for loading state before checking authentication', async () => {
      mockAuthService.isLoading.set(true);
      mockAuthService.isAuthenticated.set(false);

      const resultPromise = TestBed.runInInjectionContext(() =>
        authGuard(mockRoute, mockState)
      ) as Promise<boolean>;

      setTimeout(() => {
        mockAuthService.isLoading.set(false);
        mockAuthService.isAuthenticated.set(true);
      }, 60);

      const result = await resultPromise;

      expect(result).toBe(true);
    });

    it('should redirect to login after loading completes if not authenticated', async () => {
      mockAuthService.isLoading.set(true);
      mockAuthService.isAuthenticated.set(false);

      const resultPromise = TestBed.runInInjectionContext(() =>
        authGuard(mockRoute, mockState)
      ) as Promise<boolean>;

      setTimeout(() => {
        mockAuthService.isLoading.set(false);
      }, 60);

      const result = await resultPromise;

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('a lost share turned away', () => {
    const LOST = '/import/file?source=share&error=1';

    beforeEach(() => sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY));
    afterEach(() => sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY));

    const guard = (url: string) =>
      TestBed.runInInjectionContext(() => authGuard(mockRoute, { url } as RouterStateSnapshot));

    for (const [where, authenticated, owner] of [['/login', false, ''], ['/lock', true, 'user123']] as [string, boolean, string][]) {
      it(`is noted for ${owner || 'whoever signs in'} without its address, which ${where} takes the place of`, () => {
        mockAuthService.isAuthenticated.set(authenticated);
        mockAppLock.isLocked.set(true);

        expect(guard(LOST)).toBe(false);

        expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBe(owner);
        expect(mockRouter.navigate).toHaveBeenCalledOnceWith([where], { replaceUrl: true });
      });

      it(`still goes to ${where} where the browser refuses the note`, () => {
        spyOn(Storage.prototype, 'setItem').and.throwError('refused');
        mockAuthService.isAuthenticated.set(authenticated);
        mockAppLock.isLocked.set(true);

        expect(guard(LOST)).toBe(false);

        expect(mockRouter.navigate).toHaveBeenCalledOnceWith([where], { replaceUrl: true });
      });
    }

    it('is not noted for an arrival that carries one flag of the two', () => {
      for (const url of ['/import/file?source=share', '/import/file?error=1', '/import/file?source=camera&error=1']) {
        guard(url);

        expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).withContext(url).toBeNull();
        expect(mockRouter.navigate.calls.mostRecent().args).withContext(url).toEqual([['/login']]);
      }
    });

    it('is not noted when the arrival is let through', () => {
      mockAuthService.isAuthenticated.set(true);

      expect(guard(LOST)).toBe(true);
      expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();
    });
  });

  describe('authGuard as a child guard', () => {
    it('answers as a CanActivateChildFn on a move between children', () => {
      const asChild: CanActivateChildFn = authGuard;
      mockAuthService.isAuthenticated.set(false);

      const result = TestBed.runInInjectionContext(() => asChild(mockRoute, mockState));

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('publicGuard', () => {
    it('should allow access when user is not authenticated', () => {
      mockAuthService.isAuthenticated.set(false);

      const result = TestBed.runInInjectionContext(() => publicGuard(mockRoute, mockState));

      expect(result).toBe(true);
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should redirect to home when user is authenticated', () => {
      mockAuthService.isAuthenticated.set(true);

      const result = TestBed.runInInjectionContext(() => publicGuard(mockRoute, mockState));

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/']);
    });

    it('should wait for loading state before checking authentication', async () => {
      mockAuthService.isLoading.set(true);
      mockAuthService.isAuthenticated.set(false);

      const resultPromise = TestBed.runInInjectionContext(() =>
        publicGuard(mockRoute, mockState)
      ) as Promise<boolean>;

      setTimeout(() => {
        mockAuthService.isLoading.set(false);
      }, 60);

      const result = await resultPromise;

      expect(result).toBe(true);
    });

    it('should redirect to home after loading completes if authenticated', async () => {
      mockAuthService.isLoading.set(true);

      const resultPromise = TestBed.runInInjectionContext(() =>
        publicGuard(mockRoute, mockState)
      ) as Promise<boolean>;

      setTimeout(() => {
        mockAuthService.isLoading.set(false);
        mockAuthService.isAuthenticated.set(true);
      }, 60);

      const result = await resultPromise;

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/']);
    });
  });
  describe('app lock gate', () => {
    beforeEach(() => {
      mockAuthService.isAuthenticated.set(true);
    });

    it('allows an authenticated user through when unlocked', () => {
      mockAppLock.isLocked.set(false);

      const result = TestBed.runInInjectionContext(() =>
        authGuard(mockRoute, mockState)
      );

      expect(result).toBe(true);
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('diverts to the lock screen when locked', () => {
      mockAppLock.isLocked.set(true);

      const result = TestBed.runInInjectionContext(() =>
        authGuard(mockRoute, mockState)
      );

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/lock']);
    });

    it('remembers the blocked destination', () => {
      mockAppLock.isLocked.set(true);

      TestBed.runInInjectionContext(() => authGuard(mockRoute, mockState));

      expect(mockAppLock.rememberRedirect).toHaveBeenCalledWith('/transactions');
    });

    it('sends a signed-out user to login even when locked, or the user would be stuck behind the lock', () => {
      mockAuthService.isAuthenticated.set(false);
      mockAppLock.isLocked.set(true);

      const result = TestBed.runInInjectionContext(() =>
        authGuard(mockRoute, mockState)
      );

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('lockGuard', () => {
    it('shows the lock screen while locked', () => {
      mockAuthService.isAuthenticated.set(true);
      mockAppLock.isLocked.set(true);

      const result = TestBed.runInInjectionContext(() =>
        lockGuard(mockRoute, mockState)
      );

      expect(result).toBe(true);
    });

    it('returns to the app when there is nothing to unlock', () => {
      mockAuthService.isAuthenticated.set(true);
      mockAppLock.isLocked.set(false);

      const result = TestBed.runInInjectionContext(() =>
        lockGuard(mockRoute, mockState)
      );

      expect(result).toBe(false);
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/dashboard');
    });

    it('returns to a remembered link with its query intact', () => {
      mockAuthService.isAuthenticated.set(true);
      mockAppLock.isLocked.set(false);
      mockAppLock.consumeRedirect.and.returnValue('/dashboard?bill=x');

      const result = TestBed.runInInjectionContext(() =>
        lockGuard(mockRoute, mockState)
      );

      expect(result).toBe(false);
      expect(mockRouter.navigateByUrl).toHaveBeenCalledOnceWith('/dashboard?bill=x');
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('sends a signed-out user to login', () => {
      mockAuthService.isAuthenticated.set(false);

      const result = TestBed.runInInjectionContext(() =>
        lockGuard(mockRoute, mockState)
      );

      expect(result).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/login']);
    });
  });
});
