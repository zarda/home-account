import {
  EnvironmentProviders,
  Injectable,
  Provider,
  effect,
  inject,
  provideAppInitializer,
  signal
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { PageArrivalService } from './page-arrival.service';
import { TranslationService } from './translation.service';

/**
 * Writes the browser tab's title as `<page> · <app's name>` in the reader's
 * language. A route's `title` is a translation key, so the router hands over
 * the key and this reads it through the catalog: the effect depends on the
 * locale and the catalog version, which moves the title with a language
 * switch and with a catalog that arrives after the page. Until both the
 * app's name and the page's name translate (the catalog answers a key it
 * does not hold with the key itself), it writes nothing, so the tab keeps
 * index.html's own title rather than showing a raw key while the catalog
 * loads.
 */
@Injectable({ providedIn: 'root' })
export class AppTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly translation = inject(TranslationService);
  private readonly key = signal<string | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      this.translation.currentLocale();
      this.translation.translationsVersion();
      const key = this.key();
      const app = this.translation.t('app.title');
      const page = key ? this.translation.t(key) : undefined;
      if (app === 'app.title' || (key && page === key)) return;
      this.title.setTitle(page ? `${page} · ${app}` : app);
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.key.set(this.buildTitle(snapshot));
  }
}

/**
 * The router's own providers beyond `provideRouter(routes)`: the title
 * strategy, and the page arrival, started with the app so it sees every
 * navigation from the first.
 */
export function provideAppRouting(): (Provider | EnvironmentProviders)[] {
  return [
    { provide: TitleStrategy, useExisting: AppTitleStrategy },
    provideAppInitializer(() => {
      inject(PageArrivalService);
    })
  ];
}
