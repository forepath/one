import { ViewportScroller } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideClientHydration, withEventReplay, withNoIncrementalHydration } from '@angular/platform-browser';
import { provideRouter, withInMemoryScrolling, withRouterConfig } from '@angular/router';
import { getBillingTenantInterceptor } from '@forepath/decabill/frontend/data-access-billing-console/interceptors';
import { environment, provideLocale } from '@forepath/forepath/frontend/util-configuration';
import { createCookieConsentConfig } from '@forepath/shared/frontend/util-cookie-consent';
import { provideCanonicalUrl } from '@forepath/shared/frontend/util-meta';
import { provideStore } from '@ngrx/store';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import { provideNgcCookieConsent } from 'ngx-cookieconsent';

import { ViewportScrollerOffset } from './viewport-scroller-offset.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideClientHydration(withEventReplay(), withNoIncrementalHydration()),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideStore(),
    ...(environment.application.production
      ? []
      : [
          provideStoreDevtools({
            maxAge: 25,
          }),
        ]),
    provideRouter(
      [
        {
          path: '',
          loadChildren: () =>
            import('@forepath/forepath/frontend/feature-landingpage').then((app) => app.forepathRoutes),
        },
      ],
      withRouterConfig({ paramsInheritanceStrategy: 'always' }),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
    ),
    { provide: ViewportScroller, useClass: ViewportScrollerOffset },
    provideHttpClient(withFetch(), withInterceptors([getBillingTenantInterceptor()])),
    provideNgcCookieConsent(createCookieConsentConfig(environment)),
    provideLocale(),
    // <link rel="canonical">, hreflang alternates and og:url for every route (locale-prefixed in production).
    provideCanonicalUrl(() => ({ origin: 'https://forepath.io', localized: environment.application.production })),
  ],
};
