import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { DocsLocaleService } from '@forepath/shared/frontend/feature-docs';
import { FPC_DENSITY_COMPACT_CLASS } from '@forepath/shared/frontend/ui-components';
import { LocaleService } from '@forepath/shared/frontend/util-configuration';
import { NgcCookieConsentConfig, NgcCookieConsentService } from 'ngx-cookieconsent';

import { ENVIRONMENT, environment } from '../runtime-environment';

import { appConfig } from './app.config';
import { appRoutes } from './app.routes';

describe('appConfig (docs)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.classList.remove(FPC_DENSITY_COMPACT_CLASS);
    TestBed.configureTestingModule({
      // main.ts adds the runtime environment the same way.
      providers: [...appConfig.providers, { provide: ENVIRONMENT, useValue: environment }, provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    const http = TestBed.inject(HttpTestingController);

    // The page locale manifest is loaded at startup (app initializer); it is covered by its own test below.
    http.match('/assets/docs/pages.json').forEach((req) => req.flush(null));
    http.verify();
    localStorage.clear();
  });

  it('loads the page locale manifest at startup', async () => {
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(DocsLocaleService);
    const init = service.init();
    const requests = http.match('/assets/docs/pages.json');

    expect(requests).toHaveLength(1);
    requests.forEach((req) => req.flush({ sourceLocale: 'en', locales: ['en'], pages: { '/docs': ['en'] } }));
    await init;

    expect(service.hasManifest()).toBe(true);
  });

  it('routes to the docs pages', () => {
    expect(TestBed.inject(Router).config).toEqual(appRoutes);
  });

  it('sends requests unchanged (no interceptors)', () => {
    TestBed.inject(HttpClient).get('/assets/docs/index.json').subscribe();

    const req = TestBed.inject(HttpTestingController).expectOne('/assets/docs/index.json');

    expect(req.request.headers.keys()).toEqual([]);
    req.flush({});
  });

  it('shows the cookie consent banner for the product domain', () => {
    expect(TestBed.inject(NgcCookieConsentService)).toBeDefined();
    expect(TestBed.inject(NgcCookieConsentConfig).cookie?.domain).toBe(environment.cookieConsent.domain);
  });

  it('starts in the compact density of the consoles', () => {
    // provideFpcDensity() creates the density service eagerly; its effect marks the body.
    TestBed.inject(Router);
    TestBed.tick();

    expect(document.body.classList.contains(FPC_DENSITY_COMPACT_CLASS)).toBe(true);
  });

  it('provides the locale service', () => {
    expect(TestBed.inject(LocaleService)).toBeInstanceOf(LocaleService);
  });
});
