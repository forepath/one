import { TestBed } from '@angular/core/testing';
import type { AccountSecuritySummary } from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthService, AuthenticationFacade, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { ProfileAccountActionsComponent, profileActionErrorMessage } from './profile-account-actions.component';

const account = (overrides: Partial<AccountSecuritySummary> = {}): AccountSecuritySummary => ({
  userId: 'u-target',
  email: 'target@example.com',
  role: 'user',
  createdAt: '2026-01-01T00:00:00Z',
  emailConfirmedAt: '2026-01-02T00:00:00Z',
  lockedAt: null,
  externalProvider: null,
  totpEnabled: false,
  emailTwoFactorEnabled: false,
  webauthnCredentialCount: 0,
  twoFactorEnabled: false,
  activeSessionCount: 1,
  lastActivityAt: null,
  failedSignInCount: 0,
  failedSignInThreshold: 5,
  signInBlockedUntil: null,
  ...overrides,
});

describe('ProfileAccountActionsComponent', () => {
  let user$: BehaviorSubject<{ id: string; email: string; role: string } | null>;
  let authService: Record<string, jest.Mock>;
  let component: ProfileAccountActionsComponent;
  const notify = {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warning: jest.fn(),
    result: jest.fn(),
    notify: jest.fn(),
  };
  const create = (authType = 'users') => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: AuthenticationFacade, useValue: { user$ } },
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: { authentication: { type: authType } } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    const fixture = TestBed.createComponent(ProfileAccountActionsComponent);

    fixture.componentRef.setInput('kind', 'customer');
    fixture.componentRef.setInput('account', account());
    component = fixture.componentInstance;

    return fixture;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    user$ = new BehaviorSubject<{ id: string; email: string; role: string } | null>({
      id: 'u-admin',
      email: 'admin@example.com',
      role: 'admin',
    });
    authService = {
      lockUser: jest.fn().mockReturnValue(of({})),
      unlockUser: jest.fn().mockReturnValue(of({})),
      revokeUserSessions: jest.fn().mockReturnValue(of({ message: 'ok' })),
      adminClearUserTotp: jest.fn().mockReturnValue(of({})),
      adminClearUserWebAuthn: jest.fn().mockReturnValue(of({})),
      confirmUserEmail: jest.fn().mockReturnValue(of({})),
      updateUser: jest.fn().mockReturnValue(of({})),
      deleteUser: jest.fn().mockReturnValue(of(undefined)),
    };
  });

  it('lets admins manage other accounts and change roles', () => {
    create();

    expect(component.canManage()).toBe(true);
    expect(component.canChangeRole()).toBe(true);
  });

  it('follows the identity rules for managers and the own account', () => {
    user$.next({ id: 'u-manager', email: 'm@example.com', role: 'manager' });
    const fixture = create();

    expect(component.canManage()).toBe(true);
    expect(component.canChangeRole()).toBe(false);

    fixture.componentRef.setInput('account', account({ role: 'admin' }));
    expect(component.canManage()).toBe(false);

    fixture.componentRef.setInput('account', account({ userId: 'u-manager', role: 'manager' }));
    expect(component.isSelf()).toBe(true);
    expect(component.canManage()).toBe(false);
  });

  it('offers no account actions outside the users authentication method', () => {
    create('keycloak');

    expect(component.canManage()).toBe(false);
  });

  it('runs the confirmed action and announces the change', () => {
    create();
    const changed = jest.fn();

    component.changed.subscribe(changed);
    component.ask('lock');
    expect(authService['lockUser']).not.toHaveBeenCalled();

    component.confirm();

    expect(authService['lockUser']).toHaveBeenCalledWith('u-target');
    expect(changed).toHaveBeenCalledWith('lock');
    expect(component.pendingAction()).toBeNull();
    expect(notify.success).toHaveBeenCalledWith('The account was locked.');
  });

  it('maps every action to its identity endpoint', () => {
    create();

    for (const [action, method] of [
      ['unlock', 'unlockUser'],
      ['revoke-sessions', 'revokeUserSessions'],
      ['reset-totp', 'adminClearUserTotp'],
      ['reset-webauthn', 'adminClearUserWebAuthn'],
      ['confirm-email', 'confirmUserEmail'],
    ] as const) {
      component.ask(action);
      component.confirm();
      expect(authService[method]).toHaveBeenCalledWith('u-target');
    }
  });

  it('changes the role only when it differs and warns for the profile kind', () => {
    create();

    component.ask('change-role');
    component.confirm();
    expect(authService['updateUser']).not.toHaveBeenCalled();

    component.ask('change-role');
    component.selectedRole.set('manager');
    expect(component.roleWarning()).toContain('staff account');
    component.confirm();
    expect(authService['updateUser']).toHaveBeenCalledWith('u-target', { role: 'manager' });
  });

  it('emits accountDeleted after a deletion and shows blockers from the API', () => {
    create();
    const deleted = jest.fn();

    component.accountDeleted.subscribe(deleted);
    component.ask('delete-account');
    component.confirm();
    expect(deleted).toHaveBeenCalled();

    authService['deleteUser'].mockReturnValue(
      throwError(() => ({
        error: { message: 'The account cannot be deleted while invoices or subscriptions reference it.' },
      })),
    );
    component.ask('delete-account');
    component.confirm();
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('invoices or subscriptions'));
  });

  it('reads API error messages', () => {
    expect(profileActionErrorMessage({ error: { message: ['a', 'b'] } }, 'x')).toBe('a, b');
    expect(profileActionErrorMessage(null, 'fallback')).toBe('fallback');
  });
});
