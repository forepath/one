import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ROUTER_CONFIGURATION, Route, Router } from '@angular/router';
import { ENVIRONMENT, environment, LocaleService } from '@forepath/decabill/frontend/util-configuration';
import { appSession, IDENTITY_AUTH_ENVIRONMENT, LOGIN_SUCCESS_REDIRECT_TARGET } from '@forepath/identity/frontend';
import {
  ACTION_CENTER_ENVIRONMENT,
  ACTION_CENTER_SOCKET_AUTH,
} from '@forepath/shared/frontend/data-access-action-center';
import { NOTIFICATION_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-notifications';
import { SETTINGS_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-settings';
import { UPDATES_ADMIN_ENVIRONMENT } from '@forepath/shared/frontend/data-access-updates';
import {
  FPC_CONTROL_SIZE,
  FPC_DATA_TABLE_DEFAULT_LABELS,
  FPC_LIST_TOOLBAR_LABELS,
  FPC_OVERLAY_PORTAL,
  FPC_SCROLL_CHEVRONS_LABELS,
  FPC_STEP_STRIP_LABELS,
} from '@forepath/shared/frontend/ui-components';
import { LIVE_ENVIRONMENT } from '@forepath/shared/frontend/util-live';
import { Store } from '@ngrx/store';
import { StoreDevtools } from '@ngrx/store-devtools';
import { NgcCookieConsentConfig, NgcCookieConsentService } from 'ngx-cookieconsent';
import { firstValueFrom, type Observable } from 'rxjs';

import { appConfig, withRuntimeEnvironment } from './app.config';

// The real routes load the whole console; a marker proves that the lazy route imports the right file and export.
const mockFeatureRoutes = [{ path: 'feature-billing-console-marker' }];

jest.mock('./app.routes', () => ({ loadAppRoutes: async () => mockFeatureRoutes }));

describe('withRuntimeEnvironment', () => {
  function configure(cookieConsentEnabled: boolean) {
    const runtimeEnvironment = {
      ...environment,
      cookieConsent: { ...environment.cookieConsent, enabled: cookieConsentEnabled },
    };
    const config = withRuntimeEnvironment({ providers: [] }, runtimeEnvironment);

    TestBed.configureTestingModule({ providers: config.providers });

    return runtimeEnvironment;
  }

  it('provides the runtime environment', () => {
    const runtimeEnvironment = configure(false);

    expect(TestBed.inject(ENVIRONMENT)).toBe(runtimeEnvironment);
  });

  // The Agenstra and Forepath billing consoles enable cookie consent at runtime while the decabill
  // build-time environment disables it; the service must follow the runtime environment.
  it('provides the cookie consent service when the runtime environment enables it', () => {
    const runtimeEnvironment = configure(true);

    expect(TestBed.inject(NgcCookieConsentService, null)).not.toBeNull();
    expect(TestBed.inject(NgcCookieConsentConfig).cookie?.domain).toBe(runtimeEnvironment.cookieConsent.domain);
  });

  it('omits the cookie consent service when the runtime environment disables it', () => {
    configure(false);

    expect(TestBed.inject(NgcCookieConsentService, null)).toBeNull();
  });

  it('keeps every provider of the base config', () => {
    const config = withRuntimeEnvironment(appConfig, environment);

    expect(config.providers.slice(0, appConfig.providers.length)).toEqual(appConfig.providers);
  });
});

describe('appConfig (billing console)', () => {
  const restApi = environment.billing.urls.restApi;
  const tenantId = 'tenant-under-test';
  const testEnvironment = {
    ...environment,
    application: { ...environment.application, version: '9.9.9-test' },
    billing: { ...environment.billing, tenantId },
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      // main.ts completes the config the same way.
      providers: [...withRuntimeEnvironment(appConfig, testEnvironment).providers, provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
    appSession.resetForTests();
  });

  /** The session access token is resolved asynchronously (in memory, refreshed when needed). */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  describe('environment-derived tokens', () => {
    it('maps the identity auth environment from the billing environment', () => {
      expect(TestBed.inject(IDENTITY_AUTH_ENVIRONMENT)).toEqual({
        productName: testEnvironment.application.productName,
        authLayout: testEnvironment.authentication.layout,
        apiUrl: restApi,
        additionalApiUrls: [],
        authentication: testEnvironment.authentication.config,
        tenantId,
        controllerApiUrl: restApi,
        termsUrl: testEnvironment.cookieConsent.urls.terms,
        privacyPolicyUrl: testEnvironment.cookieConsent.urls.privacyPolicy,
        legalDisclosureUrl: testEnvironment.cookieConsent.urls.legalDisclosure,
        statusUrl: testEnvironment.cookieConsent.urls.status,
      });
    });

    it('points the admin areas at the billing API', () => {
      expect(TestBed.inject(NOTIFICATION_ADMIN_ENVIRONMENT)).toEqual({
        apiUrl: restApi,
        webhooksBasePath: 'admin/billing/webhooks',
        applicationId: 'decabill',
        clientFilterEnabled: false,
      });
      expect(TestBed.inject(SETTINGS_ADMIN_ENVIRONMENT)).toEqual({
        apiUrl: restApi,
        settingsBasePath: 'admin/billing/settings',
      });
      expect(TestBed.inject(UPDATES_ADMIN_ENVIRONMENT)).toEqual({
        apiUrl: restApi,
        updatesBasePath: 'admin/billing/updates',
        frontendVersion: '9.9.9-test',
      });
    });

    it('scopes the action center socket to the tenant', () => {
      expect(TestBed.inject(ACTION_CENTER_ENVIRONMENT)).toEqual({
        apiUrl: restApi,
        basePath: 'admin/billing/action-center',
        websocketUrl: expect.stringContaining('action-center'),
        socketHeaders: { 'X-Tenant': tenantId },
        socketAuthExtra: { tenantId },
      });
    });

    it('authenticates the action center socket with the current session token', async () => {
      const resolveAuth = TestBed.inject(ACTION_CENTER_SOCKET_AUTH) as () => Observable<unknown>;

      expect(await firstValueFrom(resolveAuth())).toBeNull();

      appSession.establish({ access_token: 'session-jwt', expires_in: 900 });

      // users / saml: a callback socket.io runs before every (re)connect, so reconnects carry the current token.
      const option = (await firstValueFrom(resolveAuth())) as (callback: (payload: unknown) => void) => void;

      expect(typeof option).toBe('function');
      expect(JSON.stringify(await new Promise((resolve) => option(resolve)))).toContain('session-jwt');
    });

    it('signs the live updates in with the current session', async () => {
      const live = TestBed.inject(LIVE_ENVIRONMENT);

      expect(live).toMatchObject({
        url: expect.stringContaining('/socket/live'),
        headers: { 'X-Tenant': tenantId },
        authExtra: { tenantId },
      });
      appSession.establish({ access_token: 'session-jwt', expires_in: 900 });
      expect(typeof (await firstValueFrom(live.resolveAuth()))).toBe('function');
    });

    it('redirects to the start page after login', () => {
      expect(TestBed.inject(LOGIN_SUCCESS_REDIRECT_TARGET)).toEqual(['/']);
    });
  });

  describe('UI component defaults', () => {
    it('renders overlays at body level with the dense control size', () => {
      expect(TestBed.inject(FPC_OVERLAY_PORTAL)).toBe(true);
      expect(TestBed.inject(FPC_CONTROL_SIZE)).toBe('sm');
    });

    it('provides localized list, table, tab and step labels', () => {
      expect(TestBed.inject(FPC_DATA_TABLE_DEFAULT_LABELS)).toEqual(
        expect.objectContaining({ search: 'Search', nextPage: 'Next page', range: '{from}–{to} of {total}' }),
      );
      expect(TestBed.inject(FPC_LIST_TOOLBAR_LABELS)).toEqual({
        filters: 'Filters',
        clearAll: 'Clear all',
        activeFilters: 'Active filters',
        removeFilter: 'Remove filter',
      });
      expect(TestBed.inject(FPC_SCROLL_CHEVRONS_LABELS)).toEqual({ previous: 'Scroll left', next: 'Scroll right' });
      expect(TestBed.inject(FPC_STEP_STRIP_LABELS)).toEqual(
        expect.objectContaining({ previous: 'Earlier steps', next: 'Later steps' }),
      );
    });
  });

  describe('HTTP client', () => {
    it('sends the tenant and the session JWT to the billing API', async () => {
      appSession.establish({ access_token: 'session-jwt', expires_in: 900 });

      TestBed.inject(HttpClient).get(`${restApi}/invoices`).subscribe();
      await settle();

      const req = TestBed.inject(HttpTestingController).expectOne(`${restApi}/invoices`);

      expect(req.request.headers.get('X-Tenant')).toBe(tenantId);
      expect(req.request.headers.get('Authorization')).toBe('Bearer session-jwt');
      req.flush([]);
    });

    it('sends neither tenant nor session JWT to other hosts', () => {
      appSession.establish({ access_token: 'session-jwt', expires_in: 900 });

      TestBed.inject(HttpClient).get('https://example.com/data').subscribe();

      const req = TestBed.inject(HttpTestingController).expectOne('https://example.com/data');

      expect(req.request.headers.has('X-Tenant')).toBe(false);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });

    it('drops an invalidated session and returns to the login page', async () => {
      appSession.establish({ access_token: 'expired-jwt', expires_in: 900 });
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const dispatch = jest.spyOn(TestBed.inject(Store), 'dispatch');
      const response = firstValueFrom(TestBed.inject(HttpClient).get(`${restApi}/invoices`));

      await settle();
      // Without a CSRF token the refresh fails locally (no request), so the 401 ends the session.
      TestBed.inject(HttpTestingController)
        .expectOne(`${restApi}/invoices`)
        .flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

      await expect(response).rejects.toBeInstanceOf(HttpErrorResponse);
      expect(appSession.peekAccessToken()).toBeNull();
      expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: expect.stringMatching(/logout/i) }));
      expect(navigate).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('state and routing', () => {
    it('provides the root store with devtools outside production', () => {
      expect(TestBed.inject(Store)).toBeDefined();
      expect(TestBed.inject(StoreDevtools, null)).not.toBeNull();
    });

    it('lazy-loads the billing console routes at the root (no locale prefixes outside production)', async () => {
      const routes = TestBed.inject(Router).config;

      expect(routes.map((route) => route.path)).toEqual(['']);
      await expect(TestBed.runInInjectionContext(routes[0].loadChildren as () => Promise<Route[]>)).resolves.toBe(
        mockFeatureRoutes,
      );
    });

    it('inherits route params into child routes', () => {
      expect(TestBed.inject(ROUTER_CONFIGURATION).paramsInheritanceStrategy).toBe('always');
    });

    it('provides the locale service', () => {
      expect(TestBed.inject(LocaleService)).toBeInstanceOf(LocaleService);
    });
  });
});
