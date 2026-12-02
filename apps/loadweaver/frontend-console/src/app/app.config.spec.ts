import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ROUTER_CONFIGURATION, Route, Router } from '@angular/router';
import { IDENTITY_AUTH_ENVIRONMENT, LOGIN_SUCCESS_REDIRECT_TARGET, USERS_JWT_STORAGE_KEY } from '@forepath/identity/frontend';
import { ENVIRONMENT, environment, LocaleService } from '@forepath/loadweaver/frontend/util-configuration';
import { NOTIFICATION_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-notifications';
import { UPDATES_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-updates';
import {
  FPC_CONTROL_SIZE,
  FPC_DATA_TABLE_DEFAULT_LABELS,
  FPC_LIST_TOOLBAR_LABELS,
  FPC_OVERLAY_PORTAL,
  FPC_STEP_STRIP_LABELS,
  FPC_TAB_GROUP_LABELS,
} from '@forepath/shared/frontend/ui-components';
import { Store } from '@ngrx/store';
import { StoreDevtools } from '@ngrx/store-devtools';

import { appConfig } from './app.config';

// The real feature library pulls in Monaco (AMD), which Jest cannot load; a marker proves the lazy route
// imports the right library and export.
const mockFeatureRoutes = [{ path: 'feature-console-marker' }];

jest.mock('@forepath/loadweaver/frontend/feature-console', () => ({ loadweaverConsoleRoutes: mockFeatureRoutes }));

describe('appConfig (loadweaver console)', () => {
  const restApi = environment.console.urls.restApi;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      // main.ts adds the runtime environment the same way.
      providers: [...appConfig.providers, { provide: ENVIRONMENT, useValue: environment }, provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
  });

  describe('environment-derived tokens', () => {
    it('maps the identity auth environment to the control plane (single-cluster mode)', () => {
      expect(TestBed.inject(IDENTITY_AUTH_ENVIRONMENT)).toEqual(
        expect.objectContaining({
          productName: environment.application.productName,
          apiUrl: restApi,
          controllerApiUrl: restApi,
          authentication: environment.authentication.config,
          adminClaimStatusUrl: `${restApi.replace(/\/$/, '')}/install/claim-status`,
        }),
      );
    });

    it('scopes the shared admin areas to the control plane', () => {
      expect(TestBed.inject(NOTIFICATION_ADMIN_ENVIRONMENT)).toEqual(
        expect.objectContaining({ webhooksBasePath: 'admin/webhooks', applicationId: 'loadweaver' }),
      );
      expect(TestBed.inject(UPDATES_ADMIN_ENVIRONMENT)).toEqual(
        expect.objectContaining({ updatesBasePath: 'updates/announcements' }),
      );
    });

    it('redirects to the overview after login', () => {
      expect(TestBed.inject(LOGIN_SUCCESS_REDIRECT_TARGET)).toEqual(['/overview']);
    });
  });

  describe('UI component defaults', () => {
    it('renders overlays at body level with the dense control size', () => {
      expect(TestBed.inject(FPC_OVERLAY_PORTAL)).toBe(true);
      expect(TestBed.inject(FPC_CONTROL_SIZE)).toBe('sm');
    });

    it('provides localized list, table, tab and step strip labels', () => {
      expect(TestBed.inject(FPC_DATA_TABLE_DEFAULT_LABELS)).toEqual(
        expect.objectContaining({ search: 'Search', nextPage: 'Next page' }),
      );
      expect(TestBed.inject(FPC_LIST_TOOLBAR_LABELS)).toEqual(expect.objectContaining({ filters: 'Filters' }));
      expect(TestBed.inject(FPC_TAB_GROUP_LABELS)).toEqual(expect.objectContaining({ more: 'More' }));
      expect(TestBed.inject(FPC_STEP_STRIP_LABELS)).toEqual({ previous: 'Earlier steps', next: 'Later steps' });
    });
  });

  describe('HTTP client', () => {
    it('sends the session JWT to the control plane API', () => {
      localStorage.setItem(USERS_JWT_STORAGE_KEY, 'session-jwt');

      TestBed.inject(HttpClient).get(`${restApi}/nodes`).subscribe();

      const req = TestBed.inject(HttpTestingController).expectOne(`${restApi}/nodes`);

      expect(req.request.headers.get('Authorization')).toBe('Bearer session-jwt');
      req.flush([]);
    });

    it('does not leak the session JWT to other hosts', () => {
      localStorage.setItem(USERS_JWT_STORAGE_KEY, 'session-jwt');

      TestBed.inject(HttpClient).get('https://example.com/data').subscribe();

      const req = TestBed.inject(HttpTestingController).expectOne('https://example.com/data');

      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });
  });

  describe('state and routing', () => {
    it('provides the root store with devtools outside production', () => {
      expect(TestBed.inject(Store)).toBeDefined();
      expect(TestBed.inject(StoreDevtools, null)).not.toBeNull();
    });

    it('lazy-loads the console routes at the root (no locale prefixes outside production)', async () => {
      const routes = TestBed.inject(Router).config;

      expect(routes.map((route) => route.path)).toEqual(['']);
      await expect((routes[0].loadChildren as () => Promise<Route[]>)()).resolves.toBe(mockFeatureRoutes);
    });

    it('inherits route params into child routes', () => {
      expect(TestBed.inject(ROUTER_CONFIGURATION).paramsInheritanceStrategy).toBe('always');
    });

    it('provides the locale service', () => {
      expect(TestBed.inject(LocaleService)).toBeInstanceOf(LocaleService);
    });
  });
});
