import { TestBed } from '@angular/core/testing';
import { Route, Router } from '@angular/router';
import { environment } from '@forepath/decabill/frontend/util-configuration';
import { StoreDevtools } from '@ngrx/store-devtools';

import { appConfig, withRuntimeEnvironment } from './app.config';

// Production build: the build-time environment has `production: true`.
jest.mock('@forepath/decabill/frontend/util-configuration', () => {
  const actual = jest.requireActual('@forepath/decabill/frontend/util-configuration');

  return {
    ...actual,
    environment: { ...actual.environment, application: { ...actual.environment.application, production: true } },
  };
});

const mockFeatureRoutes = [{ path: 'feature-billing-console-marker' }];

jest.mock('./app.routes', () => ({ loadAppRoutes: async () => mockFeatureRoutes }));

describe('appConfig (billing console, production build)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: withRuntimeEnvironment(appConfig, environment).providers });
  });

  it('serves the console at the root and under the de and en locale prefixes', async () => {
    const routes = TestBed.inject(Router).config;

    expect(routes.map((route) => route.path)).toEqual(['', 'de', 'en']);

    for (const route of routes) {
      await expect(TestBed.runInInjectionContext(route.loadChildren as () => Promise<Route[]>)).resolves.toBe(
        mockFeatureRoutes,
      );
    }
  });

  it('leaves out the store devtools', () => {
    expect(TestBed.inject(StoreDevtools, null)).toBeNull();
  });
});
