import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  AuthenticationFacade,
  AuthService,
  createMockIdentityAuthEnvironment,
  IDENTITY_AUTH_ENVIRONMENT,
  PersonalAccessTokensFacade,
  POST_LOGIN_RETURN_URL_STORAGE_KEY,
  type AuthenticationConfig,
  type PersonalAccessTokenResponseDto,
  type TwoFactorStatus,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { filterFpcCheckPickerItems } from '@forepath/shared/frontend/ui-components';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { IdentityTokenManagerComponent } from './token-manager.component';

function token(id: string, name: string, overrides: Partial<PersonalAccessTokenResponseDto> = {}) {
  return {
    id,
    name,
    tokenPrefix: 'pat_',
    scopes: ['agents:read'],
    expiresAt: null,
    revokedAt: null,
    lastUsedAt: null,
    createdAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  } satisfies PersonalAccessTokenResponseDto;
}

describe('IdentityTokenManagerComponent', () => {
  let fixture: ComponentFixture<IdentityTokenManagerComponent>;
  let facade: Record<string, unknown>;
  let authService: { revokePersonalAccessToken: jest.Mock };
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock };
  let authFacade: {
    twoFactorStatus$: BehaviorSubject<TwoFactorStatus | null>;
    loadTwoFactorStatus: jest.Mock;
    login: jest.Mock;
  };

  async function setup(authentication: AuthenticationConfig = { type: 'users' }): Promise<void> {
    TestBed.resetTestingModule();
    authFacade.loadTwoFactorStatus.mockClear();
    await TestBed.configureTestingModule({
      imports: [IdentityTokenManagerComponent],
      providers: [
        { provide: PersonalAccessTokensFacade, useValue: facade },
        { provide: AuthService, useValue: authService },
        { provide: NotifyService, useValue: notify },
        { provide: AuthenticationFacade, useValue: authFacade },
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: createMockIdentityAuthEnvironment({ authentication }) },
        { provide: Router, useValue: { url: '/settings/tokens' } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(IdentityTokenManagerComponent);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    facade = {
      tokens$: new BehaviorSubject([
        token('t-1', 'CI deploy'),
        token('t-2', 'Laptop'),
        token('t-3', 'Old', { expiresAt: '2020-01-01T00:00:00.000Z' }),
      ]),
      loading$: new BehaviorSubject(false),
      error$: new BehaviorSubject(null),
      mutationError$: new BehaviorSubject(null),
      saving$: new BehaviorSubject(false),
      revoking$: new BehaviorSubject(false),
      scopes$: new BehaviorSubject([]),
      scopesLoading$: new BehaviorSubject(false),
      lastCreatedPlaintext$: new BehaviorSubject(null),
      stepUpRequired$: new BehaviorSubject(false),
      secondFactorChallenge$: new BehaviorSubject(null),
      clearSecondFactor: jest.fn(),
      load: jest.fn(),
      loadScopes: jest.fn(),
      clearCreatedPlaintext: jest.fn(),
      create: jest.fn(),
      clearError: jest.fn(),
    };
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn() };
    authFacade = {
      twoFactorStatus$: new BehaviorSubject<TwoFactorStatus | null>(null),
      loadTwoFactorStatus: jest.fn(),
      login: jest.fn(),
    };
    authService = {
      revokePersonalAccessToken: jest.fn((id: string) =>
        id === 't-2' ? throwError(() => new HttpErrorResponse({ status: 403 })) : of(undefined),
      ),
    };

    await setup();
  });

  const el = () => fixture.nativeElement as HTMLElement;

  it('renders the tokens as a table with a readable state and no raw ids', () => {
    const table = el().querySelector('[data-testid="token-manager-table"]');

    expect(table?.textContent).toContain('CI deploy');
    expect(table?.textContent).not.toContain('t-1');
    expect(fixture.componentInstance.columns[0].state?.(token('x', 'Old', { expiresAt: '2020-01-01' }))?.label).toBe(
      'Expired',
    );
  });

  it('revokes the selected tokens one by one and reports per-token results (incl. denied)', async () => {
    const component = fixture.componentInstance;

    component.selectedTokenIds.set(['t-1', 't-2']);
    await component.onConfirmBulkRevoke();

    expect(authService.revokePersonalAccessToken).toHaveBeenCalledTimes(2);
    expect(authService.revokePersonalAccessToken).toHaveBeenCalledWith('t-1');
    expect(authService.revokePersonalAccessToken).toHaveBeenCalledWith('t-2');
    expect(notify.result.mock.calls[0][0].tone).toBe('warning');
    expect(notify.result.mock.calls[0][0].message).toContain('1 done');
    expect(notify.result.mock.calls[0][0].message).toContain('1 not allowed');
    expect(component.selectedTokenIds()).toEqual(['t-2']);
    expect(facade['load']).toHaveBeenCalledTimes(2);
    expect(el().querySelector('[data-testid="token-manager-bulk-result"]')).toBeNull();
  });

  it('toasts the outcome of a single revoke', () => {
    const revoking$ = facade['revoking$'] as BehaviorSubject<boolean>;
    const mutationError$ = facade['mutationError$'] as BehaviorSubject<string | null>;

    revoking$.next(true);
    revoking$.next(false);
    expect(notify.success).toHaveBeenCalledWith('Token revoked.');

    revoking$.next(true);
    mutationError$.next('not allowed');
    revoking$.next(false);
    expect(notify.error).toHaveBeenCalledWith('not allowed');
  });
  it('lets the shared picker select the shown scopes and keeps scopes the picker does not list', () => {
    const component = fixture.componentInstance;

    (facade['scopes$'] as BehaviorSubject<unknown>).next([
      { scope: 'agents:read' },
      { scope: 'agents:write' },
      { scope: 'tickets:read' },
    ]);
    component.createForm.scopes = ['legacy:read'];
    component.createTokenModalOpen.set(true);
    fixture.detectChanges();

    const host: ParentNode = document;
    const search = host.querySelector('[data-testid="create-scope-search"] input') as HTMLInputElement;

    search.value = 'agents';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (host.querySelector('#create-scope-all') as HTMLInputElement).click();
    fixture.detectChanges();

    expect(component.createForm.scopes).toEqual(['legacy:read', 'agents:read', 'agents:write']);
    expect(host.querySelector('[data-testid="create-scope-count"]')?.textContent).toContain('2 of 3 selected');

    (host.querySelector('#create-scope-all') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(component.createForm.scopes).toEqual(['legacy:read']);
  });

  it('labels scopes in the picker and also finds them by their label', () => {
    const component = fixture.componentInstance;

    (facade['scopes$'] as BehaviorSubject<unknown>).next([{ scope: 'agent_chats:write' }, { scope: 'acme:read' }]);
    fixture.detectChanges();

    expect(component.scopePickerItems()).toEqual([
      expect.objectContaining({
        id: 'agent_chats:write',
        label: 'Agent chats: Read and write',
        code: 'agent_chats:write',
      }),
      expect.objectContaining({ id: 'acme:read', label: 'acme: Read', hint: null }),
    ]);
    expect(filterFpcCheckPickerItems(component.scopePickerItems(), 'chats').map((item) => item.id)).toEqual([
      'agent_chats:write',
    ]);
  });

  describe('step-up on edit', () => {
    beforeEach(() => {
      facade['update'] = jest.fn();
    });

    it('needs no step-up for renames or removed scopes', () => {
      const component = fixture.componentInstance;

      component.onEditToken(token('t-1', 'CI deploy', { scopes: ['agents:read', 'agents:write'] }));
      component.editForm.name = 'Renamed';
      component.editForm.scopes = ['agents:read'];

      expect(component.editWidensScopes()).toBe(false);
      expect(component.isEditFormValid()).toBe(true);

      component.onSubmitEditToken();
      expect(facade['update']).toHaveBeenCalledWith('t-1', { name: 'Renamed', scopes: ['agents:read'] });
    });

    it('requires the current password when scopes are added and sends it with the update', () => {
      const component = fixture.componentInstance;

      component.onEditToken(token('t-1', 'CI deploy'));
      component.editForm.scopes = ['agents:read', 'agents:write'];

      expect(component.editWidensScopes()).toBe(true);
      expect(component.isEditFormValid()).toBe(false);

      component.editForm.currentPassword = 'secret';
      expect(component.isEditFormValid()).toBe(true);

      component.onSubmitEditToken();
      expect(facade['update']).toHaveBeenCalledWith('t-1', {
        name: 'CI deploy',
        scopes: ['agents:read', 'agents:write'],
        currentPassword: 'secret',
      });
    });
  });

  describe('step-up on create', () => {
    const fill = (component: IdentityTokenManagerComponent) => {
      component.createForm.name = 'CI';
      component.createForm.scopes = ['agents:read'];
    };

    it('requires the current password for password accounts and sends it with the create request', () => {
      const component = fixture.componentInstance;

      expect(authFacade.loadTwoFactorStatus).toHaveBeenCalled();
      fill(component);
      expect(component.isCreateFormValid()).toBe(false);

      component.createForm.currentPassword = 'secret';
      expect(component.isCreateFormValid()).toBe(true);

      component.onSubmitCreateToken();

      expect(facade['create']).toHaveBeenCalledWith({ name: 'CI', scopes: ['agents:read'], currentPassword: 'secret' });
    });

    it('lets email 2FA users submit without a code first (the server then mails the code)', () => {
      const component = fixture.componentInstance;

      authFacade.twoFactorStatus$.next({
        forceEnabled: false,
        emailEnabled: true,
        totpEnabled: false,
        method: 'email',
      });
      fixture.detectChanges();
      fill(component);
      component.createForm.currentPassword = 'secret';

      expect(component.requiresSecondFactor()).toBe(true);
      expect(component.isCreateFormValid()).toBe(true);

      component.onSubmitCreateToken();
      expect(facade['create']).toHaveBeenLastCalledWith({
        name: 'CI',
        scopes: ['agents:read'],
        currentPassword: 'secret',
      });

      component.createForm.code = 'ab12cd';
      component.onSubmitCreateToken();
      expect(facade['create']).toHaveBeenLastCalledWith({
        name: 'CI',
        scopes: ['agents:read'],
        currentPassword: 'secret',
        code: 'ab12cd',
      });
    });

    it('also requires the second-factor code when login 2FA is enrolled', () => {
      const component = fixture.componentInstance;

      authFacade.twoFactorStatus$.next({ forceEnabled: false, emailEnabled: false, totpEnabled: true, method: 'totp' });
      fixture.detectChanges();
      fill(component);
      component.createForm.currentPassword = 'secret';

      expect(component.requiresSecondFactor()).toBe(true);
      expect(component.isCreateFormValid()).toBe(false);

      component.createForm.code = ' 123456 ';
      component.onSubmitCreateToken();

      expect(facade['create']).toHaveBeenCalledWith({
        name: 'CI',
        scopes: ['agents:read'],
        currentPassword: 'secret',
        code: '123456',
      });
      expect(component.createForm.code).toBe('');
    });

    it('needs no password in saml mode and offers a new sign-in on STEP_UP_REQUIRED', async () => {
      await setup({ type: 'saml' });
      const component = fixture.componentInstance;

      expect(authFacade.loadTwoFactorStatus).not.toHaveBeenCalled();
      fill(component);
      expect(component.isCreateFormValid()).toBe(true);

      component.onAddToken();
      (facade['stepUpRequired$'] as BehaviorSubject<boolean>).next(true);
      fixture.detectChanges();

      expect(document.querySelector('[data-testid="create-token-step-up"]')).not.toBeNull();

      sessionStorage.clear();
      component.onSignInAgain();

      expect(authFacade.login).toHaveBeenCalled();
      expect(JSON.parse(sessionStorage.getItem(POST_LOGIN_RETURN_URL_STORAGE_KEY) ?? '{}').url).toBe(
        '/settings/tokens',
      );
    });
  });
});
