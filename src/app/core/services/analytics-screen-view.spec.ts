import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { currentScreenView } from './analytics-screen-view';

@Component({ selector: 'app-dashboard-stub', template: '' })
class DashboardStubComponent {}

@Component({ selector: 'app-household-stub', template: '' })
class HouseholdStubComponent {}

/**
 * Builds the snapshot chain the router exposes: a root with no path, the
 * layout route with an empty path, then the page. Mirrors the real shape of
 * app.routes.ts, where every page is a child of the '' MainLayoutComponent
 * route. `ancestors` gives a link of the chain, by its index, a component
 * of its own.
 */
function routerWith(
  paths: (string | undefined)[],
  component: unknown = DashboardStubComponent,
  navigated = true,
  ancestors: Record<number, unknown> = {}
): Router {
  const chain = paths.map((path, index) => ({
    routeConfig: path === undefined ? null : { path },
    component: ancestors[index] ?? null,
  }));
  const deepest = {
    ...chain[chain.length - 1],
    component,
    pathFromRoot: chain,
    firstChild: null,
  };
  const root = { firstChild: chain.length > 1 ? deepest : null, pathFromRoot: [chain[0]] };

  return {
    navigated,
    routerState: { snapshot: { root } },
  } as unknown as Router;
}

describe('currentScreenView', () => {
  it('should name the screen after the route path chain', () => {
    const screen = currentScreenView(routerWith([undefined, '', 'dashboard']));

    expect(screen?.screenName).toBe('dashboard');
  });

  it('should join nested paths', () => {
    const screen = currentScreenView(routerWith([undefined, '', 'import/file']));

    expect(screen?.screenName).toBe('import/file');
  });

  it('should drop the empty layout path from the name', () => {
    const screen = currentScreenView(routerWith([undefined, '', 'settings']));

    expect(screen?.screenName).toBe('settings');
  });

  it('should report the deepest component selector as the screen class', () => {
    const screen = currentScreenView(routerWith([undefined, '', 'dashboard']));

    expect(screen?.screenClass).toBe('app-dashboard-stub');
  });

  it("should report the nearest component's selector for a route that renders nothing of its own", () => {
    const screen = currentScreenView(
      routerWith([undefined, '', 'household', ':hid'], null, true, { 2: HouseholdStubComponent })
    );

    expect(screen?.screenName).toBe('household/:hid');
    expect(screen?.screenClass).toBe('app-household-stub');
  });

  it('should fall back to a placeholder when the route has no component', () => {
    const screen = currentScreenView(routerWith([undefined, '', 'dashboard'], null));

    expect(screen?.screenClass).toBe('unknown');
  });

  it('should report nothing before the first navigation completes', () => {
    expect(currentScreenView(routerWith([undefined], null, false))).toBeNull();
  });

  it('should report nothing when no child route is activated', () => {
    const router = {
      navigated: true,
      routerState: { snapshot: { root: { firstChild: null, pathFromRoot: [] } } },
    } as unknown as Router;

    expect(currentScreenView(router)).toBeNull();
  });
});
