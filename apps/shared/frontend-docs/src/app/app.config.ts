import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideClientHydration, withEventReplay, withNoIncrementalHydration } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideDocsCanonicalUrl, provideDocsPageLocales } from '@forepath/shared/frontend/feature-docs';
import { provideFpcDensity } from '@forepath/shared/frontend/ui-components';
import { createCookieConsentConfig } from '@forepath/shared/frontend/util-cookie-consent';
import { provideNgcCookieConsent } from 'ngx-cookieconsent';

import { environment, provideLocale } from '../runtime-environment';

import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideClientHydration(withEventReplay(), withNoIncrementalHydration()),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(appRoutes),
    provideHttpClient(withFetch()),
    provideNgcCookieConsent(createCookieConsentConfig(environment)),
    provideLocale(),
    // <link rel="canonical">, hreflang alternates and og:url (legacy docs aliases share their page's canonical).
    provideDocsCanonicalUrl(environment),
    // Which locales each page exists in (assets/docs/pages.json): hreflang per page, redirects of untranslated pages.
    provideDocsPageLocales(),
    // Compact density like the consoles: page headers / lists (the search page) get the same height as there.
    provideFpcDensity(),
  ],
};
