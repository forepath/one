import { ViewportScroller } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideClientHydration, withEventReplay, withNoIncrementalHydration } from '@angular/platform-browser';
import { provideRouter, withInMemoryScrolling, withRouterConfig } from '@angular/router';
import { environment, provideLocale } from '@forepath/agenstra/frontend/util-configuration';
import { getBillingTenantInterceptor } from '@forepath/decabill/frontend/data-access-billing-console/interceptors';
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
    // NgRx Store - base store required at root level
    provideStore(),
    // NgRx Store DevTools - only enabled in non-production environments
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
          loadChildren: () => import('@forepath/agenstra/frontend/feature-landingpage').then((app) => app.portalRoutes),
        },
      ],
      withRouterConfig({ paramsInheritanceStrategy: 'always' }),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
    ),
    // Custom ViewportScroller with 80px offset for fixed navbar
    { provide: ViewportScroller, useClass: ViewportScrollerOffset },
    provideHttpClient(withFetch(), withInterceptors([getBillingTenantInterceptor()])),
    provideNgcCookieConsent(createCookieConsentConfig(environment)),
    provideLocale(),
    // <link rel="canonical">, hreflang alternates and og:url for every route (locale-prefixed in production).
    provideCanonicalUrl(() => ({ origin: 'https://agenstra.com', localized: environment.application.production })),
  ],
};
