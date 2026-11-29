// The app loads Zone.js through its polyfills and its config uses zone change detection; the zoneless
// test setup does not load it.
import 'zone.js';
import { XhrFactory } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT, environment } from '@forepath/forepath/frontend/util-configuration';

import { appConfig } from './app.config';
import { config } from './app.config.server';

jest.mock('@forepath/forepath/frontend/feature-landingpage', () => ({ forepathRoutes: [] }));

describe('server config (forepath landing page)', () => {
  it('extends the browser config', () => {
    expect(config.providers.slice(0, appConfig.providers.length)).toEqual(appConfig.providers);
  });

  it('switches to server rendering', () => {
    TestBed.configureTestingModule({ providers: config.providers });

    expect((globalThis as { ngServerMode?: boolean }).ngServerMode).toBe(true);
    expect(TestBed.inject(XhrFactory).constructor.name).toMatch(/ServerXhr$/);
  });

  it('renders with the build-time environment', () => {
    TestBed.configureTestingModule({ providers: config.providers });

    expect(TestBed.inject(ENVIRONMENT)).toBe(environment);
  });
});
