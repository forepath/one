// The app loads Zone.js through its polyfills and its config uses zone change detection; the zoneless
// test setup does not load it.
import 'zone.js';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT, environment } from '@forepath/forepath/frontend/util-configuration';
import { StoreDevtools } from '@ngrx/store-devtools';

import { appConfig } from './app.config';

// Production build: the build-time environment has `production: true`.
jest.mock('@forepath/forepath/frontend/util-configuration', () => {
  const actual = jest.requireActual('@forepath/forepath/frontend/util-configuration');

  return {
    ...actual,
    environment: { ...actual.environment, application: { ...actual.environment.application, production: true } },
  };
});

jest.mock('@forepath/forepath/frontend/feature-landingpage', () => ({ forepathRoutes: [] }));

describe('appConfig (forepath landing page, production build)', () => {
  it('leaves out the store devtools', () => {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: ENVIRONMENT, useValue: environment }],
    });

    expect(TestBed.inject(StoreDevtools, null)).toBeNull();
  });
});
