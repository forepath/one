import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import type { IdentityAuthEnvironment } from '@forepath/identity/frontend';
import {
  appSession,
  createMockIdentityAuthEnvironment,
  IDENTITY_AUTH_ENVIRONMENT,
  OidcAuthService,
  POST_LOGIN_RETURN_URL_STORAGE_KEY,
} from '@forepath/identity/frontend';

import { appAuthorizeGuard } from './app-authorize.guard';

// SAML sign-in leaves the app via `location.assign`; keep it observable instead.
jest.mock('../../../../util-auth/src/lib/saml-login.utils', () => ({
  ...jest.requireActual('../../../../util-auth/src/lib/saml-login.utils'),
  startSamlLogin: jest.fn().mockResolvedValue(undefined),
}));

const { startSamlLogin } = jest.requireMock('../../../../util-auth/src/lib/saml-login.utils') as {
  startSamlLogin: jest.Mock;
};

describe('appAuthorizeGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = { url: '/authorize?app_id=a1' } as RouterStateSnapshot;
  const loginTree = {} as UrlTree;
  const validJwt = () => `h.${btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 }))}.s`;
  const setup = (environment: IdentityAuthEnvironment): Injector => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: environment },
        { provide: Router, useValue: { createUrlTree: jest.fn().mockReturnValue(loginTree) } },
        { provide: OidcAuthService, useValue: { isLoggedIn: jest.fn(), login: jest.fn() } },
      ],
    });

    return TestBed.inject(Injector);
  };

  beforeEach(() => {
    sessionStorage.clear();
    startSamlLogin.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    appSession.resetForTests();
  });

  it('allows a signed-in users session', async () => {
    const injector = setup(createMockIdentityAuthEnvironment({ authentication: { type: 'users' } }));

    jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(validJwt());

    await expect(runInInjectionContext(injector, () => appAuthorizeGuard(route, state))).resolves.toBe(true);
    expect(sessionStorage.getItem(POST_LOGIN_RETURN_URL_STORAGE_KEY)).toBeNull();
  });

  it('remembers the grant page and sends a signed-out user to the login page', async () => {
    const injector = setup(createMockIdentityAuthEnvironment({ authentication: { type: 'users' } }));

    jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(null);

    await expect(runInInjectionContext(injector, () => appAuthorizeGuard(route, state))).resolves.toBe(loginTree);
    expect(JSON.parse(sessionStorage.getItem(POST_LOGIN_RETURN_URL_STORAGE_KEY) ?? '{}').url).toBe(state.url);
  });

  it('starts SAML sign-in for a signed-out saml user', async () => {
    const injector = setup(createMockIdentityAuthEnvironment({ authentication: { type: 'saml' } }));

    jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(null);

    await expect(runInInjectionContext(injector, () => appAuthorizeGuard(route, state))).resolves.toBe(false);
    expect(startSamlLogin).toHaveBeenCalledWith('http://localhost:3100/api', state.url, undefined);
  });
});
