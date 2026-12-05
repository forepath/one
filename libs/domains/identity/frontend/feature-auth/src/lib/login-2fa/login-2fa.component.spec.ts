import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  AuthenticationFacade,
  createMockIdentityAuthEnvironment,
  IDENTITY_AUTH_ENVIRONMENT,
  loginSuccess,
  pendingLoginPassword,
} from '@forepath/identity/frontend';
import { provideMockActions } from '@ngrx/effects/testing';
import { of, Subject } from 'rxjs';

import { IdentityLogin2faComponent } from './login-2fa.component';

describe('IdentityLogin2faComponent', () => {
  let facade: {
    login: jest.Mock;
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
      login: jest.fn(),
      clearError: jest.fn(),
      clearSuccessMessage: jest.fn(),
      loading$: of(false),
      error$: of(null),
    };
  });

  afterEach(() => {
    pendingLoginPassword.clear();
  });

  it('asks to sign in again when no pending password is in memory (e.g. after a reload)', () => {
    // Earlier versions parked the password in sessionStorage; it must not be used any more.
    sessionStorage.setItem('identity-pending-login-password', 'secret');

    const component = create();

    expect(component.missingPassword).toBe(true);

    component.form.setValue({ code: '123456' });
    component.onSubmit();

    expect(facade.login).not.toHaveBeenCalled();
  });

  it('completes the sign-in with the in-memory password and clears it on success', () => {
    pendingLoginPassword.set('secret');

    const component = create();

    expect(component.missingPassword).toBe(false);

    component.form.setValue({ code: '123456' });
    component.onSubmit();

    expect(facade.login).toHaveBeenCalledWith(undefined, 'user@example.com', 'secret', '123456');

    actions$.next(loginSuccess({ authenticationType: 'users' }));

    expect(pendingLoginPassword.get()).toBeNull();
  });

  it('drops the pending password on cancel', () => {
    pendingLoginPassword.set('secret');

    const component = create();

    component.onCancel();

    expect(pendingLoginPassword.get()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });
});
