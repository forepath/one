import { ViewportScroller } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ROUTER_CONFIGURATION, Route, Router } from '@angular/router';
import { ENVIRONMENT, environment, LocaleService } from '@forepath/decabill/frontend/util-configuration';
import { LandingViewportScroller } from '@forepath/shared/frontend/feature-landingpage/scroll';
import { Store } from '@ngrx/store';
import { StoreDevtools } from '@ngrx/store-devtools';
import { NgcCookieConsentConfig, NgcCookieConsentService } from 'ngx-cookieconsent';

import { appConfig } from './app.config';

// A marker proves the lazy route imports the right library and export.
const mockFeatureRoutes = [{ path: 'feature-landingpage-marker' }];

jest.mock('@forepath/decabill/frontend/feature-landingpage', () => ({ portalRoutes: mockFeatureRoutes }));

describe('appConfig (decabill landing page)', () => {
  const landingApi = 'http://localhost:3200/api';
  const tenantId = 'tenant-under-test';
  // The runtime environment of the landing page (loaded by main.ts) carries the billing API and tenant in
  // `landing`; the build-time default is the billing console one, so drop its `billing` block.
  const { billing: _billing, ...landingBase } = environment;
  const testEnvironment = { ...landingBase, landing: { tenantId, urls: { restApi: landingApi } } };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: ENVIRONMENT, useValue: testEnvironment },
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('lazy-loads the portal routes at the root', async () => {
    const routes = TestBed.inject(Router).config;

    expect(routes.map((route) => route.path)).toEqual(['']);
    await expect((routes[0].loadChildren as () => Promise<Route[]>)()).resolves.toBe(mockFeatureRoutes);
  });

  it('inherits route params into child routes', () => {
    expect(TestBed.inject(ROUTER_CONFIGURATION).paramsInheritanceStrategy).toBe('always');
  });

  it('scrolls anchors below the fixed navbar', () => {
    expect(TestBed.inject(ViewportScroller)).toBeInstanceOf(LandingViewportScroller);
  });

  it('sends the tenant to the billing API', () => {
    TestBed.inject(HttpClient).get(`${landingApi}/public/plans`).subscribe();

    const req = TestBed.inject(HttpTestingController).expectOne(`${landingApi}/public/plans`);

    expect(req.request.headers.get('X-Tenant')).toBe(tenantId);
    req.flush([]);
  });

  it('does not send the tenant to other hosts', () => {
    TestBed.inject(HttpClient).get('https://example.com/data').subscribe();

    const req = TestBed.inject(HttpTestingController).expectOne('https://example.com/data');

    expect(req.request.headers.has('X-Tenant')).toBe(false);
    req.flush({});
  });

  it('shows the cookie consent banner for the product domain', () => {
    expect(TestBed.inject(NgcCookieConsentService)).toBeDefined();
    expect(TestBed.inject(NgcCookieConsentConfig).cookie?.domain).toBe(environment.cookieConsent.domain);
  });

  it('provides the root store with devtools outside production', () => {
    expect(TestBed.inject(Store)).toBeDefined();
    expect(TestBed.inject(StoreDevtools, null)).not.toBeNull();
  });

  it('provides the locale service', () => {
    expect(TestBed.inject(LocaleService)).toBeInstanceOf(LocaleService);
  });
});
