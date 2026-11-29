import { TestBed } from '@angular/core/testing';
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

jest.mock('@forepath/agenstra/frontend/feature-landingpage', () => ({ portalRoutes: [] }));

describe('appConfig (agenstra landing page, production build)', () => {
  it('leaves out the store devtools', () => {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, { provide: ENVIRONMENT, useValue: environment }],
    });

    expect(TestBed.inject(StoreDevtools, null)).toBeNull();
  });
});
