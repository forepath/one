import { ViewportScroller } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ROUTER_CONFIGURATION, Route, Router } from '@angular/router';
import { ENVIRONMENT, environment, LocaleService } from '@forepath/loadweaver/frontend/util-configuration';
import { Store } from '@ngrx/store';
import { StoreDevtools } from '@ngrx/store-devtools';
import { NgcCookieConsentConfig, NgcCookieConsentService } from 'ngx-cookieconsent';

import { appConfig } from './app.config';
import { ViewportScrollerOffset } from './viewport-scroller-offset.service';

// A marker proves the lazy route imports the right library and export.
const mockFeatureRoutes = [{ path: 'feature-landingpage-marker' }];

jest.mock('@forepath/loadweaver/frontend/feature-landingpage', () => ({ portalRoutes: mockFeatureRoutes }));

describe('appConfig (loadweaver landing page)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: ENVIRONMENT, useValue: environment },
      ],
    });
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
    expect(TestBed.inject(ViewportScroller)).toBeInstanceOf(ViewportScrollerOffset);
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
