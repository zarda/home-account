import { ChangeDetectionStrategy, Component, Type, reflectComponentType, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router, RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { authGuard } from './core/guards';
import { AuthService } from './core/services/auth.service';
import { AppLockService } from './core/services/app-lock.service';
import { CATALOGS } from './core/services/testing/catalog-translator';
import { keepTheTitleWhereFound } from './core/services/testing/page-title';
import { routedHouseholdId } from './features/household/household-route';

/** Stands in for the household page, whose own spec renders it: here the question is only which instance a URL reaches. */
@Component({
  selector: 'app-household-stub',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubPage {}

/** Stands in for the shell, keeping only the outlet a move between its pages renders into. */
@Component({
  selector: 'app-shell-stub',
  standalone: true,
  imports: [RouterOutlet],
  template: '<router-outlet />',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubShell {}

/** The real table with every page swapped for a stub, every guard and redirect kept. */
function withStubPages(table: Route[], shell: Route | undefined): Route[] {
  return table.map(route => {
    const { loadComponent, component, children, ...rest } = route;
    const stubbed: Route = { ...rest };
    if (children) stubbed.children = withStubPages(children, shell);
    if (route === shell) stubbed.component = StubShell;
    else if (loadComponent || component) stubbed.component = StubPage;
    return stubbed;
  });
}

describe('the route table', () => {
  keepTheTitleWhereFound();

  /**
   * The empty-path route carrying authGuard. A page that is its child is
   * signed-in only with no guard of its own, and one declared anywhere else is
   * open to anybody who types its URL, with nothing on the page to show which.
   */
  const layout = (): Route | undefined =>
    routes.find(route => route.path === '' && route.canActivate?.includes(authGuard));

  /** Every route, however deep, with the path it is reached by. */
  function everyRoute(table: Route[] = routes, prefix = ''): { route: Route; path: string }[] {
    return table.flatMap(route => {
      const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
      return [{ route, path }, ...everyRoute(route.children ?? [], path)];
    });
  }

  it('each of the fourteen routes has a title whose key is present in en, ja and tc', () => {
    const pages = everyRoute().filter(
      ({ route }) => route !== layout() && (route.loadComponent || route.component)
    );
    const keyIn = (catalog: object, key: string): unknown =>
      key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog);

    expect(pages.length).toBe(14);
    for (const { route, path } of pages) {
      expect(typeof route.title).withContext(path).toBe('string');
      for (const [tongue, catalog] of Object.entries(CATALOGS)) {
        expect(typeof keyIn(catalog, route.title as string))
          .withContext(`${path} in ${tongue}`)
          .toBe('string');
      }
    }
  });

  describe('a move between shell pages', () => {
    let harness: RouterTestingHarness;
    let router: Router;
    const signedIn = signal(true);
    const locked = signal(false);
    let checks: number;
    let rememberRedirect: jasmine.Spy;

    beforeEach(async () => {
      signedIn.set(true);
      locked.set(false);
      checks = 0;
      rememberRedirect = jasmine.createSpy('rememberRedirect');
      TestBed.configureTestingModule({
        providers: [
          provideRouter(withStubPages(routes, layout())),
          {
            provide: AuthService,
            useValue: {
              isLoading: signal(false),
              isAuthenticated: () => {
                checks += 1;
                return signedIn();
              }
            }
          },
          {
            provide: AppLockService,
            useValue: { isLocked: locked, rememberRedirect, consumeRedirect: () => '/dashboard' }
          }
        ]
      });
      router = TestBed.inject(Router);
      harness = await RouterTestingHarness.create();
    });

    it('holds authGuard on the shell for its children as well as for entering it', () => {
      expect(layout()?.canActivateChild).toEqual([authGuard]);
    });

    it('lands a reader signed out since the last page on /login', async () => {
      await harness.navigateByUrl('/dashboard');
      signedIn.set(false);

      await harness.navigateByUrl('/budgets');

      expect(router.url).toBe('/login');
    });

    it('lets a signed-in, unlocked reader through', async () => {
      await harness.navigateByUrl('/dashboard');

      await harness.navigateByUrl('/budgets');

      expect(router.url).toBe('/budgets');
    });

    it('sends a locked reader to /lock with the page they asked for remembered', async () => {
      await harness.navigateByUrl('/dashboard');
      locked.set(true);

      await harness.navigateByUrl('/budgets');

      expect(router.url).toBe('/lock');
      expect(rememberRedirect).toHaveBeenCalledWith('/budgets');
    });

    it('runs no guard on a change of the query alone', async () => {
      await harness.navigateByUrl('/budgets');
      const before = checks;

      await harness.navigateByUrl('/budgets?tab=2');

      expect(router.url).toBe('/budgets?tab=2');
      expect(checks).toBe(before);
    });
  });

  it('has one guarded layout route holding the signed-in pages', () => {
    expect(layout()).withContext('the empty-path route carrying authGuard').toBeDefined();
    expect(layout()?.children?.length).toBeGreaterThan(0);
  });

  describe('/household', () => {
    const household = (): Route | undefined =>
      layout()?.children?.find(route => route.path === 'household');

    it('is a child of the guarded layout route', () => {
      expect(household()).withContext('a household child of the layout route').toBeDefined();
    });

    it('is declared nowhere else', () => {
      const elsewhere = routes.filter(route => route.path === 'household');

      expect(elsewhere).withContext('a top-level household route would skip authGuard').toEqual([]);
    });

    it('carries no guard of its own, relying on the layout route', () => {
      expect(household()).toBeDefined();
      expect(household()?.canActivate).toBeUndefined();
      expect(household()?.canMatch).toBeUndefined();
    });

    it('loads its page lazily', async () => {
      const route = household();

      expect(route?.component).withContext('an eager component would join the initial bundle').toBeUndefined();
      expect(route?.loadComponent).toBeDefined();
      const page = (await route?.loadComponent?.()) as Type<unknown> | undefined;
      expect(page && reflectComponentType(page)?.selector).toBe('app-household');
    });

    describe('/household/:hid', () => {
      const child = (): Route | undefined => household()?.children?.find(route => route.path === ':hid');

      it('is a child of /household that renders nothing of its own', () => {
        expect(child()).withContext('a :hid child of the household route').toBeDefined();
        expect(child()?.component).toBeUndefined();
        expect(child()?.loadComponent).toBeUndefined();
        expect(child()?.children).withContext('nothing below it').toEqual([]);
      });

      it('carries no guard of its own either', () => {
        expect(child()).toBeDefined();
        expect(child()?.canActivate).toBeUndefined();
        expect(child()?.canMatch).toBeUndefined();
      });

      it('is the only route naming a household', () => {
        const named = everyRoute().filter(({ path }) => /^household\//.test(path));

        expect(named.map(({ path }) => path)).toEqual(['household/:hid']);
      });

      describe('as the router reaches it', () => {
        let harness: RouterTestingHarness;

        beforeEach(async () => {
          const route = household() as Route;
          TestBed.configureTestingModule({
            providers: [provideRouter([{ ...route, loadComponent: undefined, component: StubPage }])]
          });
          harness = await RouterTestingHarness.create();
        });

        it('keeps one page from /household to one household and on to another', async () => {
          const first = await harness.navigateByUrl('/household', StubPage);
          const second = await harness.navigateByUrl('/household/h1', StubPage);
          const third = await harness.navigateByUrl('/household/h2', StubPage);

          expect(second).withContext('/household to /household/h1').toBe(first);
          expect(third).withContext('/household/h1 to /household/h2').toBe(first);
        });

        it('names the household to the page, and none at /household', async () => {
          const router = TestBed.inject(Router);

          await harness.navigateByUrl('/household/h1');
          expect(routedHouseholdId(router)).toBe('h1');

          await harness.navigateByUrl('/household');
          expect(routedHouseholdId(router)).toBeNull();
        });
      });
    });
  });
});
