import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  AuthenticationFacade,
  createMockIdentityAuthEnvironment,
  IDENTITY_AUTH_ENVIRONMENT,
  loginFailure,
  loginSuccess,
  pendingLoginChallenge,
  pendingLoginPassword,
} from '@forepath/identity/frontend';
import { provideMockActions } from '@ngrx/effects/testing';
import { of, Subject } from 'rxjs';

import { IdentityLogin2faComponent } from './login-2fa.component';

describe('IdentityLogin2faComponent', () => {
  let facade: {
    loginWithSecondFactor: jest.Mock;
    clearError: jest.Mock;
    clearSuccessMessage: jest.Mock;
    loading$: unknown;
    error$: unknown;
  };
  let router: { navigate: jest.Mock };
  let actions$: Subject<unknown>;

  function create(query: Record<string, string> = { email: 'user@example.com', method: 'totp' }) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [IdentityLogin2faComponent],
      providers: [
        { provide: AuthenticationFacade, useValue: facade },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: Router, useValue: router },
        {
          provide: IDENTITY_AUTH_ENVIRONMENT,
          useValue: createMockIdentityAuthEnvironment({ authentication: { type: 'users' } }),
        },
        provideMockActions(() => actions$),
      ],
    }).overrideComponent(IdentityLogin2faComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(IdentityLogin2faComponent);

    fixture.detectChanges();

    return fixture.componentInstance;
  }

  beforeEach(() => {
    sessionStorage.clear();
    actions$ = new Subject();
    router = { navigate: jest.fn().mockResolvedValue(true) };
    facade = {
      loginWithSecondFactor: jest.fn(),
      clearError: jest.fn(),
      clearSuccessMessage: jest.fn(),
      loading$: of(false),
      error$: of(null),
    };
  });

  afterEach(() => {
    pendingLoginPassword.clear();
    pendingLoginChallenge.clear();
  });

  it('asks to sign in again when no pending password is in memory (e.g. after a reload)', () => {
    // Earlier versions parked the password in sessionStorage; it must not be used any more.
    sessionStorage.setItem('identity-pending-login-password', 'secret');

    const component = create();

    expect(component.missingPassword).toBe(true);

    component.code.set('123456');
    component.onSubmit();

    expect(facade.loginWithSecondFactor).not.toHaveBeenCalled();
  });

  it('completes the sign-in with the in-memory password and clears it on success', () => {
    pendingLoginPassword.set('secret');

    const component = create();

    expect(component.missingPassword).toBe(false);

    component.code.set('123456');
    component.onSubmit();

    expect(facade.loginWithSecondFactor).toHaveBeenCalledWith('user@example.com', 'secret', {
      method: 'totp',
      code: '123456',
    });

    actions$.next(loginSuccess({ authenticationType: 'users' }));

    expect(pendingLoginPassword.get()).toBeNull();
  });

  it('offers the methods of the pending challenge and signs in with a security key assertion', () => {
    const options = { challenge: 'c1', allowCredentials: [] } as never;

    pendingLoginPassword.set('secret');
    pendingLoginChallenge.set({
      code: 'LOGIN_2FA_REQUIRED',
      method: 'webauthn',
      methods: ['webauthn', 'totp'],
      webauthn: options,
    });

    const component = create({ email: 'user@example.com', method: 'webauthn' });

    expect(component.methods()).toEqual(['webauthn', 'totp']);
    expect(component.method()).toBe('webauthn');
    expect(component.webauthnOptions()).toBe(options);

    // Codes are not submitted while the security key is selected.
    component.code.set('123456');
    component.onSubmit();
    expect(facade.loginWithSecondFactor).not.toHaveBeenCalled();

    const assertion = { id: 'cred-1' } as never;

    component.onAssertion(assertion);
    expect(facade.loginWithSecondFactor).toHaveBeenCalledWith('user@example.com', 'secret', {
      method: 'webauthn',
      webauthn: assertion,
    });
  });

  it('takes the fresh challenge of a rejected attempt and keeps the selected method', () => {
    pendingLoginPassword.set('secret');
    pendingLoginChallenge.set({
      code: 'LOGIN_2FA_REQUIRED',
      method: 'webauthn',
      methods: ['webauthn', 'totp'],
      webauthn: null,
    });

    const component = create({ email: 'user@example.com', method: 'webauthn' });
    const fresh = { challenge: 'c2' } as never;

    component.method.set('totp');
    pendingLoginChallenge.set({
      code: 'LOGIN_2FA_INVALID',
      method: 'webauthn',
      methods: ['webauthn', 'totp'],
      webauthn: fresh,
    });
    actions$.next(loginFailure({ error: 'Invalid verification code.' }));

    expect(component.webauthnOptions()).toBe(fresh);
    expect(component.method()).toBe('totp');
  });

  it('uppercases email codes', () => {
    pendingLoginPassword.set('secret');

    const component = create({ email: 'user@example.com', method: 'email' });

    component.code.set('abc123');
    component.onSubmit();

    expect(facade.loginWithSecondFactor).toHaveBeenCalledWith('user@example.com', 'secret', {
      method: 'email',
      code: 'ABC123',
    });
  });

  it('drops the pending password on cancel', () => {
    pendingLoginPassword.set('secret');

    const component = create();

    component.onCancel();

    expect(pendingLoginPassword.get()).toBeNull();
    expect(pendingLoginChallenge.get()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });
});
