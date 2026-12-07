import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Route, TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AppTitleStrategy, provideAppRouting } from './app-title.strategy';
import { type SupportedLocale, TranslationService } from './translation.service';
import { catalogTranslator } from './testing/catalog-translator';
import { createTranslationStub } from './testing/translation-stub';

@Component({
  selector: 'app-title-stub',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class StubPage {}

/** Every titled route of the real table, flat, each with the key it really carries and a stub for a page. */
function titledStubs(table: Route[] = routes, prefix = ''): Route[] {
  return table.flatMap(route => {
    const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
    const own: Route[] = route.title ? [{ path, component: StubPage, title: route.title }] : [];
    return [...own, ...titledStubs(route.children ?? [], path)];
  });
}

describe('AppTitleStrategy', () => {
  const locales: SupportedLocale[] = ['en', 'ja', 'tc'];
  let before: string;
  let locale: ReturnType<typeof signal<string>>;
  let harness: RouterTestingHarness;

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    TestBed.tick();
  }

  async function open(url: string, tongue: SupportedLocale): Promise<void> {
    locale.set(tongue);
    await harness.navigateByUrl(url);
    await settle();
  }

  beforeEach(async () => {
    before = document.title;
    locale = signal<string>('en');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([...titledStubs(), { path: 'untitled', component: StubPage }]),
        provideAppRouting(),
        {
          provide: TranslationService,
          useValue: createTranslationStub({
            currentLocale: locale,
            t: (key, params) => catalogTranslator(locale() as SupportedLocale)(key, params)
          })
        }
      ]
    });
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    document.title = before;
  });

  it('is the router title strategy', () => {
    expect(TestBed.inject(TitleStrategy)).toBe(TestBed.inject(AppTitleStrategy));
  });

  for (const tongue of locales) {
    it(`reads <page> · <app's name> on every titled route in ${tongue}`, async () => {
      const t = catalogTranslator(tongue, { strict: true });
      const titled = titledStubs();
      expect(titled.length).toBe(14);
      for (const route of titled) {
        await open(`/${route.path}`, tongue);
        expect(document.title)
          .withContext(route.path ?? '')
          .toBe(`${t(route.title as string)} · ${t('app.title')}`);
      }
    });
  }

  it('follows a language switch with no navigation', async () => {
    await open('/budgets', 'en');
    expect(document.title).toBe('Budgets · Home Account');

    locale.set('ja');
    await settle();

    expect(document.title).toBe(`${catalogTranslator('ja')('budget.title')} · ${catalogTranslator('ja')('app.title')}`);
  });

  it('falls back to the app\'s name on a route with no title', async () => {
    await open('/budgets', 'en');
    await open('/untitled', 'ja');

    expect(document.title).toBe(catalogTranslator('ja')('app.title'));
  });

  it('writes through the Title service', async () => {
    const title = TestBed.inject(Title);
    await open('/about', 'en');

    expect(title.getTitle()).toBe('About · Home Account');
  });
});
