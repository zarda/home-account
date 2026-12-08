import { Route } from '@angular/router';

import en from '../../../assets/i18n/en.json';
import { routes } from '../../app.routes';
import {
  ANALYTICS_CONSENT_DEFAULTS,
  ANALYTICS_GTAG_CONFIG,
  isConfiguredMeasurementId,
  PAGE_TITLES,
  pageFields,
} from './analytics.config';

describe('isConfiguredMeasurementId', () => {
  it('should reject every placeholder this repository actually ships', () => {
    expect(isConfiguredMeasurementId('ci-stub')).toBeFalse();
    expect(isConfiguredMeasurementId('YOUR_MEASUREMENT_ID')).toBeFalse();
  });

  it('should reject an absent or empty value', () => {
    expect(isConfiguredMeasurementId('')).toBeFalse();
    expect(isConfiguredMeasurementId(null)).toBeFalse();
    expect(isConfiguredMeasurementId(undefined)).toBeFalse();
  });

  it('should accept a real measurement id', () => {
    expect(isConfiguredMeasurementId('G-NFNEJ4S8JR')).toBeTrue();
  });

  it('should require the G- prefix rather than any non-empty string', () => {
    expect(isConfiguredMeasurementId('NFNEJ4S8JR')).toBeFalse();
    expect(isConfiguredMeasurementId('UA-12345-6')).toBeFalse();
    expect(isConfiguredMeasurementId('g-nfnej4s8jr')).toBeFalse();
  });
});

describe('ANALYTICS_GTAG_CONFIG', () => {
  it('should suppress the automatic page view', () => {
    expect(ANALYTICS_GTAG_CONFIG.send_page_view).toBeFalse();
  });

  it('should switch the advertising signals off', () => {
    expect(ANALYTICS_GTAG_CONFIG.allow_google_signals).toBeFalse();
    expect(ANALYTICS_GTAG_CONFIG.allow_ad_personalization_signals).toBeFalse();
  });
});

describe('ANALYTICS_CONSENT_DEFAULTS', () => {
  it('should deny every advertising consent type', () => {
    expect(ANALYTICS_CONSENT_DEFAULTS.ad_storage).toBe('denied');
    expect(ANALYTICS_CONSENT_DEFAULTS.ad_user_data).toBe('denied');
    expect(ANALYTICS_CONSENT_DEFAULTS.ad_personalization).toBe('denied');
  });

  it('should grant analytics storage', () => {
    expect(ANALYTICS_CONSENT_DEFAULTS.analytics_storage).toBe('granted');
  });
});

describe('pageFields', () => {
  it('should strip the query string from page_location', () => {
    const location = {
      origin: 'https://example.com',
      pathname: '/transactions',
      search: '?date=2026-07-27&action=add',
    } as Location;

    expect(pageFields(location).page_location).toBe('https://example.com/transactions');
  });

  it("should write a household's id in the path as its route template", () => {
    for (const pathname of ['/household/Xk3f9QmZ2pL7vB1nR8tY', '/household/Xk3f9QmZ2pL7vB1nR8tY/']) {
      const location = { origin: 'https://example.com', pathname } as Location;

      expect(pageFields(location).page_location).withContext(pathname).toBe('https://example.com/household/:hid');
    }
    const bare = { origin: 'https://example.com', pathname: '/household' } as Location;
    expect(pageFields(bare).page_location).toBe('https://example.com/household');
  });

  it('should write every route parameter the route table declares as its template', () => {
    const paths = (table: Route[], prefix = ''): string[] =>
      table.flatMap(route => {
        const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
        return [path, ...paths(route.children ?? [], path)];
      });
    const templates = paths(routes).filter(path => path.split('/').some(segment => segment.startsWith(':')));
    const id = 'Xk3f9QmZ2pL7vB1nR8tY';

    expect(templates.length).withContext('a parameterised route to check').toBeGreaterThan(0);
    for (const template of templates) {
      const pathname = `/${template
        .split('/')
        .map(segment => (segment.startsWith(':') ? id : segment))
        .join('/')}`;
      const sent = pageFields({ origin: 'https://example.com', pathname } as Location).page_location;

      expect(sent).withContext(template).not.toContain(id);
      expect(sent).withContext(template).toBe(`https://example.com/${template}`);
    }
  });

  it('should report each routed screen under its English name', () => {
    const named = (pathname: string) =>
      pageFields({ origin: 'https://example.com', pathname } as Location).page_title;

    expect(named('/about')).toBe('About');
    expect(named('/import/file')).toBe('Smart Import');
    expect(named('/search-history')).toBe('Smart Search history');
  });

  it('should report a household page under the Household name whatever its id', () => {
    const location = { origin: 'https://example.com', pathname: '/household/abc' } as Location;

    expect(pageFields(location).page_title).toBe('Household');
  });

  it('should report an unknown path and the root as HomeAccount', () => {
    for (const pathname of ['/', '/nowhere', '/transactions/extra']) {
      const location = { origin: 'https://example.com', pathname } as Location;

      expect(pageFields(location).page_title).withContext(pathname).toBe('HomeAccount');
    }
  });

  describe('PAGE_TITLES against the route table and the English catalog', () => {
    interface Titled {
      path: string;
      title: string | undefined;
    }

    const routed = (table: Route[], prefix = '', inherited?: string): Titled[] =>
      table.flatMap(route => {
        if (route.redirectTo !== undefined || route.path === '**') {
          return [];
        }
        const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
        const title = typeof route.title === 'string' ? route.title : inherited;
        const own: Titled[] = route.path ? [{ path: `/${path}`, title }] : [];
        return [...own, ...routed(route.children ?? [], path, title)];
      });
    const catalog = (key: string): string => {
      const value = key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);
      return typeof value === 'string' ? value : `missing from en.json: ${key}`;
    };

    it('should name every routed path, and only routed paths', () => {
      const paths = routed(routes).map(entry => entry.path);

      expect(paths.length).withContext('routed paths to check').toBeGreaterThan(0);
      expect(Object.keys(PAGE_TITLES).sort()).toEqual([...paths].sort());
    });

    it("should equal en.json's value for each route's title key", () => {
      for (const { path, title } of routed(routes)) {
        expect(title).withContext(`${path} has a title key`).toBeDefined();
        expect(PAGE_TITLES[path]).withContext(path).toBe(catalog(title ?? ''));
      }
    });
  });
});
