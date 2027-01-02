import { TestBed } from '@angular/core/testing';
import { Route, Router } from '@angular/router';
import { ENVIRONMENT, environment } from '@forepath/agenstra/frontend/util-configuration';
import { StoreDevtools } from '@ngrx/store-devtools';

import { appConfig } from './app.config';

// Production build: the build-time environment has `production: true`.
jest.mock('@forepath/agenstra/frontend/util-configuration', () => {
  const actual = jest.requireActual('@forepath/agenstra/frontend/util-configuration');

  return {
    ...actual,
    environment: { ...actual.environment, application: { ...actual.environment.application, production: true } },
  };
});

const mockFeatureRoutes = [{ path: 'feature-agent-console-marker' }];

jest.mock('./app.routes', () => ({ loadAppRoutes: async () => mockFeatureRoutes }));

describe('appConfig (agent console, production build)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: ENVIRONMENT, useValue: environment }],
    });
  });

  it('serves the console under the de and en locale prefixes and at the root', async () => {
    const routes = TestBed.inject(Router).config;

    expect(routes.map((route) => route.path)).toEqual(['de', 'en', '']);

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
