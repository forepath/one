import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { POST_LOGIN_RETURN_URL_STORAGE_KEY } from '@forepath/identity/frontend';

// eslint-disable-next-line @nx/enforce-module-boundaries
import type { IdentityAuthEnvironment } from '../../../../util-auth/src';
// eslint-disable-next-line @nx/enforce-module-boundaries
import {
  appSession,
  IDENTITY_AUTH_ENVIRONMENT,
  OidcAuthService,
  resetMtlsCredentialStateForTests,
  saveMtlsCredential,
  startSamlLogin,
} from '../../../../util-auth/src';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { createMockIdentityAuthEnvironment } from '../../../../util-auth/src/lib/auth-environment.test-fixtures';

import { authGuard } from './auth.guard';

// SAML sign-in leaves the app via `location.assign`; keep it observable instead.
jest.mock('../../../../util-auth/src', () => ({
  ...jest.requireActual('../../../../util-auth/src'),
  startSamlLogin: jest.fn().mockResolvedValue(undefined),
}));

describe('authGuard', () => {
  let mockRouter: jest.Mocked<Router>;
  let mockRoute: ActivatedRouteSnapshot;
  let mockState: RouterStateSnapshot;
  let mockEnvironment: IdentityAuthEnvironment;
  let mockOidcAuthService: { isLoggedIn: jest.Mock; login: jest.Mock };
  const setupTestBed = (environmentOverrides?: Partial<IdentityAuthEnvironment>): Injector => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: IDENTITY_AUTH_ENVIRONMENT,
          useValue: { ...mockEnvironment, ...environmentOverrides },
        },
        {
          provide: Router,
          useValue: mockRouter,
        },
        {
          provide: OidcAuthService,
          useValue: mockOidcAuthService,
        },
      ],
    });

    return TestBed.inject(Injector);
  };

  beforeEach(() => {
    // Setup localStorage mock
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: jest.fn(),
        setItem: jest.fn(),
        removeItem: jest.fn(),
        clear: jest.fn(),
      },
      writable: true,
    });

    mockRouter = {
      createUrlTree: jest.fn(),
    } as unknown as jest.Mocked<Router>;

    mockRoute = {} as ActivatedRouteSnapshot;
    mockState = {} as RouterStateSnapshot;

    mockEnvironment = createMockIdentityAuthEnvironment();

    mockOidcAuthService = { isLoggedIn: jest.fn(), login: jest.fn().mockResolvedValue(undefined) };

    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    appSession.resetForTests();
    (window.localStorage.getItem as jest.Mock).mockClear();
  });

  describe('when authentication type is oidc', () => {
    beforeEach(() => {
      mockEnvironment = {
        ...mockEnvironment,
        authentication: { type: 'oidc', issuer: 'https://idp.example.com', clientId: 'console' },
      };
      mockState = { url: '/clients/1' } as RouterStateSnapshot;
    });

    it('should allow access with an OIDC session', () => {
      const injector = setupTestBed();

      mockOidcAuthService.isLoggedIn.mockReturnValue(true);

      expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).toBe(true);
      expect(mockOidcAuthService.login).not.toHaveBeenCalled();
    });

    it('should redirect to the identity provider and return to the requested URL', () => {
      const injector = setupTestBed();

      mockOidcAuthService.isLoggedIn.mockReturnValue(false);

      expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).toBe(false);
      expect(mockOidcAuthService.login).toHaveBeenCalledWith('/clients/1');
    });
  });

  describe('when authentication type is saml', () => {
    beforeEach(() => {
      mockEnvironment = { ...mockEnvironment, authentication: { type: 'saml' } };
      mockState = { url: '/clients/1' } as RouterStateSnapshot;
      (startSamlLogin as jest.Mock).mockClear();
    });

    it('should allow access with a valid SAML session', async () => {
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const jwt = `h.${btoa(JSON.stringify({ sub: 'u', amr: ['saml'], exp }))}.s`;

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(jwt);
      const injector = setupTestBed();

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(true);
      expect(startSamlLogin).not.toHaveBeenCalled();
    });

    it('should start SAML sign-in at the API without a session', async () => {
      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(null);
      const injector = setupTestBed();

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(false);
      expect(startSamlLogin).toHaveBeenCalledWith('http://localhost:3100/api', '/clients/1', undefined);
    });

    it('should treat PAT JWTs as signed out and start sign-in', async () => {
      const exp = Math.floor(Date.now() / 1000) + 3600;

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(`h.${btoa(JSON.stringify({ amr: ['pat'], exp }))}.s`);
      const injector = setupTestBed();

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(false);
      expect(startSamlLogin).toHaveBeenCalled();
    });
  });

  describe('when authentication type is api-key', () => {
    beforeEach(() => {
      mockEnvironment = {
        ...mockEnvironment,
        authentication: {
          type: 'api-key',
        },
      };
    });

    it('should allow access if API key exists in environment', () => {
      const injector = setupTestBed({
        authentication: {
          type: 'api-key',
          apiKey: 'test-api-key',
        },
      });
      const result = runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(true);
      expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
    });

    it('should allow access if API key exists in localStorage', () => {
      const injector = setupTestBed({
        authentication: {
          type: 'api-key',
        },
      });

      (window.localStorage.getItem as jest.Mock).mockReturnValue('stored-api-key');

      const result = runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(true);
      expect(window.localStorage.getItem).toHaveBeenCalledWith('agent-controller-api-key');
      expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
    });

    it('should prefer environment API key over localStorage', () => {
      const injector = setupTestBed({
        authentication: {
          type: 'api-key',
          apiKey: 'env-api-key',
        },
      });

      (window.localStorage.getItem as jest.Mock).mockReturnValue('stored-api-key');

      const result = runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(true);
      expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
    });

    it('should redirect to login if no API key exists in environment or localStorage', () => {
      const injector = setupTestBed({
        authentication: {
          type: 'api-key',
        },
      });

      (window.localStorage.getItem as jest.Mock).mockReturnValue(null);
      const mockUrlTree = {} as UrlTree;

      mockRouter.createUrlTree = jest.fn().mockReturnValue(mockUrlTree);

      const result = runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(mockUrlTree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
      expect(window.localStorage.getItem).toHaveBeenCalledWith('agent-controller-api-key');
    });

    it('should redirect to login if API key is empty string in environment and localStorage', () => {
      const injector = setupTestBed({
        authentication: {
          type: 'api-key',
          apiKey: '',
        },
      });

      (window.localStorage.getItem as jest.Mock).mockReturnValue('');
      const mockUrlTree = {} as UrlTree;

      mockRouter.createUrlTree = jest.fn().mockReturnValue(mockUrlTree);

      const result = runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(mockUrlTree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('when authentication type is users', () => {
    const jwtWith = (claims: Record<string, unknown>) => `header.${btoa(JSON.stringify(claims))}.signature`;

    beforeEach(() => {
      mockEnvironment = {
        ...mockEnvironment,
        authentication: {
          type: 'users',
        },
      };
    });

    it('should allow access with a valid in-memory (or refreshed) session', async () => {
      const injector = setupTestBed({
        authentication: {
          type: 'users',
        },
      });
      const exp = Math.floor((Date.now() + 3600000) / 1000);
      const getAccessToken = jest
        .spyOn(appSession, 'getAccessToken')
        .mockResolvedValue(jwtWith({ sub: 'user-1', email: 'test@example.com', exp }));
      const configure = jest.spyOn(appSession, 'configureFromEnvironment');

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(true);
      expect(getAccessToken).toHaveBeenCalledTimes(1);
      expect(configure).toHaveBeenCalledWith(expect.objectContaining({ apiUrl: 'http://localhost:3100/api' }));
      expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
    });

    it('never reads a session JWT from localStorage', async () => {
      const injector = setupTestBed({ authentication: { type: 'users' } });

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(null);
      (window.localStorage.getItem as jest.Mock).mockImplementation((key: string) =>
        key === 'agent-controller-users-jwt' ? jwtWith({ exp: Math.floor(Date.now() / 1000) + 3600 }) : null,
      );
      mockRouter.createUrlTree = jest.fn().mockReturnValue({} as UrlTree);

      await runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
    });

    it('should redirect to login without a session', async () => {
      const injector = setupTestBed({
        authentication: {
          type: 'users',
        },
      });

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(null);
      const mockUrlTree = {} as UrlTree;

      mockRouter.createUrlTree = jest.fn().mockReturnValue(mockUrlTree);

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(mockUrlTree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
    });

    it('should redirect to login when resolving the session fails', async () => {
      const injector = setupTestBed({ authentication: { type: 'users' } });
      const mockUrlTree = {} as UrlTree;

      jest.spyOn(appSession, 'getAccessToken').mockRejectedValue(new Error('network'));
      mockRouter.createUrlTree = jest.fn().mockReturnValue(mockUrlTree);

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(mockUrlTree);
    });

    it('remembers the requested console page for after login', async () => {
      const injector = setupTestBed({ authentication: { type: 'users' } });

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(null);
      mockRouter.createUrlTree = jest.fn().mockReturnValue({} as UrlTree);
      mockState = { url: '/tickets/c1?ticket=t1' } as RouterStateSnapshot;
      sessionStorage.clear();

      await runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(JSON.parse(sessionStorage.getItem(POST_LOGIN_RETURN_URL_STORAGE_KEY) ?? '{}').url).toBe(
        '/tickets/c1?ticket=t1',
      );
    });

    it('does not remember unsafe or sign-in URLs', async () => {
      const injector = setupTestBed({ authentication: { type: 'users' } });

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(null);
      mockRouter.createUrlTree = jest.fn().mockReturnValue({} as UrlTree);

      for (const url of ['//evil.example.com/x', '/login?x=1']) {
        sessionStorage.clear();
        mockState = { url } as RouterStateSnapshot;
        await runInInjectionContext(injector, () => authGuard(mockRoute, mockState));
        expect(sessionStorage.getItem(POST_LOGIN_RETURN_URL_STORAGE_KEY)).toBeNull();
      }
    });

    it('should redirect to login when the session token is expired', async () => {
      const injector = setupTestBed({
        authentication: {
          type: 'users',
        },
      });
      const exp = Math.floor((Date.now() - 3600000) / 1000);
      const mockUrlTree = {} as UrlTree;

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(jwtWith({ sub: 'user-1', exp }));
      mockRouter.createUrlTree = jest.fn().mockReturnValue(mockUrlTree);

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(mockUrlTree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
    });

    it('should redirect to login when amr includes pat', async () => {
      const injector = setupTestBed({
        authentication: {
          type: 'users',
        },
      });
      const exp = Math.floor((Date.now() + 3600000) / 1000);
      const mockUrlTree = {} as UrlTree;

      jest.spyOn(appSession, 'getAccessToken').mockResolvedValue(jwtWith({ sub: 'user-1', exp, amr: ['pat'] }));
      mockRouter.createUrlTree = jest.fn().mockReturnValue(mockUrlTree);

      await expect(runInInjectionContext(injector, () => authGuard(mockRoute, mockState))).resolves.toBe(mockUrlTree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('when authentication type is unknown', () => {
    it('should redirect to login', () => {
      const injector = setupTestBed({
        authentication: {
          type: 'unknown' as never,
        } as IdentityAuthEnvironment['authentication'],
      });
      const mockUrlTree = {} as UrlTree;

      mockRouter.createUrlTree = jest.fn().mockReturnValue(mockUrlTree);

      const result = runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(mockUrlTree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('when authentication type is mtls', () => {
    beforeEach(() => {
      resetMtlsCredentialStateForTests();
    });

    const storeCertificate = (notAfter = Date.now() + 60_000) =>
      saveMtlsCredential({
        privateKey: { type: 'private', usages: ['sign'] } as unknown as CryptoKey,
        certificateChain: ['AAAA'],
        algorithm: 'ES256',
        notBefore: Date.now() - 1000,
        notAfter,
      });

    it('allows access when a valid client certificate is stored', async () => {
      const tree = {} as UrlTree;

      mockRouter.createUrlTree.mockReturnValue(tree);
      await storeCertificate();

      const injector = setupTestBed({ authentication: { type: 'mtls' } });
      const result = await runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(true);
      expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
      expect(window.localStorage.getItem).not.toHaveBeenCalled();
    });

    it('redirects to /login when no valid client certificate is stored', async () => {
      const tree = {} as UrlTree;

      mockRouter.createUrlTree.mockReturnValue(tree);
      await storeCertificate(Date.now() - 1000);

      const injector = setupTestBed({ authentication: { type: 'mtls' } });
      const result = await runInInjectionContext(injector, () => authGuard(mockRoute, mockState));

      expect(result).toBe(tree);
      expect(mockRouter.createUrlTree).toHaveBeenCalledWith(['/login']);
    });
  });
});
