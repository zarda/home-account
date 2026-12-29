/// <reference types="@angular/localize" />

import { bootstrapApplication } from '@angular/platform-browser';
import { Capacitor } from '@capacitor/core';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { landingEntry } from './app/core/utils/landing-entry.utils';
import { environment } from './environments/environment';

const introduction = landingEntry({
  hosted: environment.production,
  pathname: location.pathname,
  search: location.search,
  languages: navigator.languages ?? [navigator.language],
  standalone:
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    document.referrer.includes('android-app://'),
  native: Capacitor.isNativePlatform(),
  storedKeys: () => Object.keys(localStorage),
});

if (introduction) {
  location.replace(introduction);
} else {
  bootstrapApplication(App, appConfig)
    .catch((err) => console.error(err));
}
