import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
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
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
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
