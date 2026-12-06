import { HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  appSession,
  createMockIdentityAuthEnvironment,
  hasMtlsCredential,
  IDENTITY_AUTH_ENVIRONMENT,
  IdentityAuthEnvironment,
  LEGACY_PENDING_LOGIN_PASSWORD_STORAGE_KEY,
  type MtlsCredential,
  resetMtlsCredentialStateForTests,
  saveMtlsCredential,
  SESSION_CSRF_STORAGE_KEY,
  USERS_JWT_STORAGE_KEY,
} from '@forepath/identity/frontend';
import { Store } from '@ngrx/store';
import { of, throwError } from 'rxjs';

import { logout } from '../state/authentication/authentication.actions';

import {
  resetUsersSessionInvalidationStateForTests,
  usersSessionInvalidatedInterceptor,
} from './users-session-invalidated.interceptor';

const API_KEY_STORAGE_KEY = 'agent-controller-api-key';

describe('usersSessionInvalidatedInterceptor', () => {
  let mockNext: jest.Mock;
  let storeDispatch: jest.Mock;
  let routerNavigate: jest.Mock;
  let removeItemSpy: jest.SpyInstance;
  const setupInjector = (
    env: IdentityAuthEnvironment,
    options: { withStore?: boolean } = { withStore: true },
  ): Injector => {
    TestBed.resetTestingModule();
    const providers: unknown[] = [
      { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: env },
      { provide: Router, useValue: { navigate: routerNavigate } },
    ];

    if (options.withStore !== false) {
      providers.push({ provide: Store, useValue: { dispatch: storeDispatch } });
    }

    TestBed.configureTestingModule({ providers });

    return TestBed.inject(Injector);
  };
  /** Storage removals other than the session store's one-time cleanup of legacy keys (old JWT, pending password). */
  const nonLegacyRemovals = (spy: jest.SpyInstance): unknown[] =>
    spy.mock.calls
      .map(([key]) => key)
      .filter((key) => key !== USERS_JWT_STORAGE_KEY && key !== LEGACY_PENDING_LOGIN_PASSWORD_STORAGE_KEY);

  beforeEach(() => {
    jest.clearAllMocks();
    storeDispatch = jest.fn();
    routerNavigate = jest.fn().mockResolvedValue(true);
    mockNext = jest.fn();
    removeItemSpy = jest.spyOn(Storage.prototype, 'removeItem');
    resetUsersSessionInvalidationStateForTests();
  });

  afterEach(() => {
    removeItemSpy.mockRestore();
    resetUsersSessionInvalidationStateForTests();
    appSession.resetForTests();
    jest.restoreAllMocks();
  });

  describe('users / saml session refresh', () => {
    const env = () => createMockIdentityAuthEnvironment({ authentication: { type: 'users' } });
    const unauthorized = () =>
      new HttpErrorResponse({ status: 401, url: 'http://localhost:3100/api/clients', error: { statusCode: 401 } });
    const authorizedRequest = () =>
      new HttpRequest('GET', 'http://localhost:3100/api/clients').clone({
        setHeaders: { Authorization: 'Bearer expired' },
      });

    it('refreshes once and retries a rejected request with the new access token', (done) => {
      const injector = setupInjector(env());
      const refresh = jest.spyOn(appSession, 'refreshAfterRejection').mockResolvedValue('fresh');

      mockNext.mockReturnValueOnce(throwError(unauthorized)).mockReturnValueOnce(of({ type: 0 }));

      runInInjectionContext(injector, () =>
        usersSessionInvalidatedInterceptor(authorizedRequest(), mockNext),
      ).subscribe({
        next: () => {
          expect(refresh).toHaveBeenCalledWith('expired');
          expect(mockNext).toHaveBeenCalledTimes(2);
          expect((mockNext.mock.calls[1][0] as HttpRequest<unknown>).headers.get('Authorization')).toBe('Bearer fresh');
          expect(storeDispatch).not.toHaveBeenCalled();
          done();
        },
      });
    });

    it('ends the session when the retried request is rejected again', (done) => {
      const injector = setupInjector(env());
      const refresh = jest.spyOn(appSession, 'refreshAfterRejection').mockResolvedValue('fresh');
      const end = jest.spyOn(appSession, 'end');

      mockNext.mockReturnValue(throwError(unauthorized));

      runInInjectionContext(injector, () =>
        usersSessionInvalidatedInterceptor(authorizedRequest(), mockNext),
      ).subscribe({
        error: () => {
          expect(refresh).toHaveBeenCalledTimes(1);
          expect(mockNext).toHaveBeenCalledTimes(2);
          expect(end).toHaveBeenCalled();
          expect(storeDispatch).toHaveBeenCalledWith(logout({}));
          expect(routerNavigate).toHaveBeenCalledWith(['/login']);
          done();
        },
      });
    });

    it('ends the session without a retry when the refresh fails (SESSION_REFRESH_INVALID)', (done) => {
      const injector = setupInjector(env());

      jest.spyOn(appSession, 'refreshAfterRejection').mockResolvedValue(null);
      mockNext.mockReturnValue(throwError(unauthorized));

      runInInjectionContext(injector, () =>
        usersSessionInvalidatedInterceptor(authorizedRequest(), mockNext),
      ).subscribe({
        error: () => {
          expect(mockNext).toHaveBeenCalledTimes(1);
          expect(storeDispatch).toHaveBeenCalledWith(logout({}));
          done();
        },
      });
    });

    it.each(['STEP_UP_REQUIRED', 'STEP_UP_2FA_REQUIRED', 'STEP_UP_2FA_INVALID'])(
      'does not refresh or log out on %s',
      (stepUpCode, done: jest.DoneCallback) => {
        const injector = setupInjector(env());
        const refresh = jest.spyOn(appSession, 'refreshAfterRejection');

        mockNext.mockReturnValue(
          throwError(
            () =>
              new HttpErrorResponse({
                status: 401,
                url: 'http://localhost:3100/api/auth/tokens',
                error: { code: stepUpCode, statusCode: 401 },
              }),
          ),
        );

        const req = new HttpRequest('POST', 'http://localhost:3100/api/auth/tokens', {});

        runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
          error: (error: HttpErrorResponse) => {
            expect(error.status).toBe(401);
            expect(refresh).not.toHaveBeenCalled();
            expect(storeDispatch).not.toHaveBeenCalled();
            done();
          },
        });
      },
    );
  });

  it('dispatches logout, clears JWT, and navigates on locked-account 401 for users mode', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: {
              message: 'This account is locked. Please contact an administrator.',
              statusCode: 401,
            },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).toHaveBeenCalledWith(SESSION_CSRF_STORAGE_KEY);
        expect(storeDispatch).toHaveBeenCalledWith(logout({}));
        expect(routerNavigate).toHaveBeenCalledWith(['/login']);
        done();
      },
    });
  });

  it('dispatches logout and navigates on generic Unauthorized 401 for users mode', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: { message: 'Unauthorized', statusCode: 401 },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).toHaveBeenCalledWith(SESSION_CSRF_STORAGE_KEY);
        expect(storeDispatch).toHaveBeenCalledWith(logout({}));
        expect(routerNavigate).toHaveBeenCalledWith(['/login']);
        done();
      },
    });
  });

  it('dispatches logout and navigates on empty-body 401 for users mode', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: null,
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).toHaveBeenCalledWith(SESSION_CSRF_STORAGE_KEY);
        expect(storeDispatch).toHaveBeenCalledWith(logout({}));
        expect(routerNavigate).toHaveBeenCalledWith(['/login']);
        done();
      },
    });
  });

  it('does not logout on 401 with change-password message', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/auth/change-password',
            error: { message: 'Current password is incorrect', statusCode: 401 },
          }),
      ),
    );

    const req = new HttpRequest('POST', 'http://localhost:3100/api/auth/change-password', {});

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(nonLegacyRemovals(removeItemSpy)).toEqual([]);
        expect(storeDispatch).not.toHaveBeenCalled();
        expect(routerNavigate).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('does not logout on login 401 with Invalid email or password', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/auth/login',
            error: { message: 'Invalid email or password', statusCode: 401 },
          }),
      ),
    );

    const req = new HttpRequest('POST', 'http://localhost:3100/api/auth/login', {});

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(nonLegacyRemovals(removeItemSpy)).toEqual([]);
        expect(storeDispatch).not.toHaveBeenCalled();
        expect(routerNavigate).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('clears API key storage, dispatches logout, and navigates on Invalid API key 401', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'api-key', apiKey: 'k' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: { message: 'Invalid API key', statusCode: 401 },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).toHaveBeenCalledWith(API_KEY_STORAGE_KEY);
        expect(removeItemSpy).not.toHaveBeenCalledWith(SESSION_CSRF_STORAGE_KEY);
        expect(storeDispatch).toHaveBeenCalledWith(logout({}));
        expect(routerNavigate).toHaveBeenCalledWith(['/login']);
        done();
      },
    });
  });

  it('clears the stored client certificate, dispatches logout, and navigates on 401 in mtls mode', async () => {
    resetMtlsCredentialStateForTests();
    await saveMtlsCredential({
      privateKey: { type: 'private', usages: ['sign'] } as unknown as CryptoKey,
      certificateChain: ['AAAA'],
      algorithm: 'ES256',
      notBefore: Date.now() - 1000,
      notAfter: Date.now() + 60_000,
    } satisfies MtlsCredential);
    await expect(hasMtlsCredential()).resolves.toBe(true);

    const injector = setupInjector(createMockIdentityAuthEnvironment({ authentication: { type: 'mtls' } }));

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: { message: 'Invalid client certificate', statusCode: 401 },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    await new Promise<void>((resolve) => {
      runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
        error: () => resolve(),
      });
    });

    await expect(hasMtlsCredential()).resolves.toBe(false);
    expect(removeItemSpy).not.toHaveBeenCalledWith(API_KEY_STORAGE_KEY);
    expect(storeDispatch).toHaveBeenCalledWith(logout({}));
    expect(routerNavigate).toHaveBeenCalledWith(['/login']);
  });

  it('dispatches logout on Missing authorization header 401 for api-key mode', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'api-key', apiKey: 'k' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: { message: 'Missing authorization header', statusCode: 401 },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).toHaveBeenCalledWith(API_KEY_STORAGE_KEY);
        expect(storeDispatch).toHaveBeenCalledWith(logout({}));
        expect(routerNavigate).toHaveBeenCalledWith(['/login']);
        done();
      },
    });
  });

  it('dispatches logout on locked-account 401 for oidc mode without clearing users JWT or navigating', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'oidc', issuer: 'https://idp.example.com', clientId: 'console' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: {
              message: 'This account is locked. Please contact an administrator.',
              statusCode: 401,
            },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).not.toHaveBeenCalledWith(SESSION_CSRF_STORAGE_KEY);
        expect(storeDispatch).toHaveBeenCalledWith(logout({}));
        expect(routerNavigate).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('clears the session JWT, dispatches logout and navigates on 401 for saml mode', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'saml' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: {
              message: 'This account is locked. Please contact an administrator.',
              statusCode: 401,
            },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).toHaveBeenCalledWith(SESSION_CSRF_STORAGE_KEY);
        expect(storeDispatch).toHaveBeenCalledWith(logout({}));
        expect(routerNavigate).toHaveBeenCalledWith(['/login']);
        done();
      },
    });
  });

  it('does not logout on 404', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 404,
            url: 'http://localhost:3100/api/clients',
            error: { message: 'Not Found', statusCode: 404 },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(nonLegacyRemovals(removeItemSpy)).toEqual([]);
        expect(storeDispatch).not.toHaveBeenCalled();
        expect(routerNavigate).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('does not logout on 500', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env);

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
            url: 'http://localhost:3100/api/clients',
            error: { message: 'Internal Server Error', statusCode: 500 },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(nonLegacyRemovals(removeItemSpy)).toEqual([]);
        expect(storeDispatch).not.toHaveBeenCalled();
        expect(routerNavigate).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('navigates to login without store when router is available', (done) => {
    const env: IdentityAuthEnvironment = createMockIdentityAuthEnvironment({
      authentication: { type: 'users' },
    });
    const injector = setupInjector(env, { withStore: false });

    mockNext.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            url: 'http://localhost:3100/api/clients',
            error: { message: 'Unauthorized', statusCode: 401 },
          }),
      ),
    );

    const req = new HttpRequest('GET', 'http://localhost:3100/api/clients');

    runInInjectionContext(injector, () => usersSessionInvalidatedInterceptor(req, mockNext)).subscribe({
      error: () => {
        expect(removeItemSpy).toHaveBeenCalledWith(SESSION_CSRF_STORAGE_KEY);
        expect(storeDispatch).not.toHaveBeenCalled();
        expect(routerNavigate).toHaveBeenCalledWith(['/login']);
        done();
      },
    });
  });
});
