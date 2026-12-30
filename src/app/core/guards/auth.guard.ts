import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { AppLockService } from '../services/app-lock.service';
import { isLostShareArrival, lostShareNoted, noteLostShare } from '../utils/lost-share.utils';

const LOADING_CHECK_INTERVAL_MS = 50;
const AUTH_LOADING_TIMEOUT_MS = 10000;

/**
 * Waits for auth loading state to complete, then executes callback.
 * Times out after AUTH_LOADING_TIMEOUT_MS to prevent infinite white screen.
 */
function waitForAuthLoading(
  authService: AuthService,
  onComplete: () => boolean
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const startTime = Date.now();
    const checkAuth = setInterval(() => {
      if (!authService.isLoading()) {
        clearInterval(checkAuth);
        resolve(onComplete());
      } else if (Date.now() - startTime > AUTH_LOADING_TIMEOUT_MS) {
        clearInterval(checkAuth);
        console.warn('[AuthGuard] Auth loading timed out after', AUTH_LOADING_TIMEOUT_MS, 'ms');
        resolve(onComplete());
      }
    }, LOADING_CHECK_INTERVAL_MS);
  });
}

/**
 * Guard that protects routes requiring authentication.
 * Redirects unauthenticated users to /login. Typed for both a route's
 * canActivate, which runs on entering it, and its canActivateChild, which runs
 * on every move between its children.
 *
 * An arrival that says a share was lost (`source=share&error=1`) is noted
 * before it is turned away, for `ShareIntakeService` to say on the first page
 * the reader lands on. From then until it is said, the page the reader is
 * sent to takes the place of the history entry it leaves, so Back never finds
 * the address that would say it again: the arrival itself can be overtaken by
 * another navigation, whose own turning away then has to do the replacing.
 */
export const authGuard: CanActivateFn & CanActivateChildFn = (_route, state) => {
  const authService = inject(AuthService);
  const appLock = inject(AppLockService);
  const router = inject(Router);

  const turnAwayTo = (page: '/login' | '/lock'): void => {
    const lost = isLostShareArrival(router.parseUrl(state.url).queryParamMap);
    if (lost) noteLostShare(authService.userId());
    if (lost || lostShareNoted()) {
      router.navigate([page], { replaceUrl: true });
    } else {
      router.navigate([page]);
    }
  };

  const checkAuthentication = (): boolean => {
    if (!authService.isAuthenticated()) {
      turnAwayTo('/login');
      return false;
    }
    if (appLock.isLocked()) {
      appLock.rememberRedirect(state.url);
      turnAwayTo('/lock');
      return false;
    }
    return true;
  };

  if (authService.isLoading()) {
    return waitForAuthLoading(authService, checkAuthentication);
  }

  return checkAuthentication();
};

/**
 * Guard for the lock screen itself: sends signed-out users to /login and
 * anyone with nothing to unlock back into the app, so /lock is never a dead
 * end the user cannot leave.
 */
export const lockGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const appLock = inject(AppLockService);
  const router = inject(Router);

  const checkLocked = (): boolean => {
    if (!authService.isAuthenticated()) {
      router.navigate(['/login']);
      return false;
    }
    if (!appLock.isLocked()) {
      router.navigateByUrl(appLock.consumeRedirect());
      return false;
    }
    return true;
  };

  if (authService.isLoading()) {
    return waitForAuthLoading(authService, checkLocked);
  }

  return checkLocked();
};

/**
 * Guard that protects public-only routes (e.g., login page).
 * Redirects authenticated users to home.
 */
export const publicGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const checkNotAuthenticated = (): boolean => {
    if (authService.isAuthenticated()) {
      router.navigate(['/']);
      return false;
    }
    return true;
  };

  if (authService.isLoading()) {
    return waitForAuthLoading(authService, checkNotAuthenticated);
  }

  return checkNotAuthenticated();
};
