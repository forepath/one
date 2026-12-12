import { TestBed } from '@angular/core/testing';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { provideMockActions } from '@ngrx/effects/testing';
import { BehaviorSubject, Subject } from 'rxjs';

import { IdentityWebAuthnSettingsComponent } from './webauthn-settings.component';

describe('IdentityWebAuthnSettingsComponent', () => {
  let facade: Record<string, jest.Mock | BehaviorSubject<unknown>>;
  let challenge$: BehaviorSubject<unknown>;

  function create() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [IdentityWebAuthnSettingsComponent],
      providers: [{ provide: AuthenticationFacade, useValue: facade }, provideMockActions(() => new Subject())],
    }).overrideComponent(IdentityWebAuthnSettingsComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(IdentityWebAuthnSettingsComponent);

    fixture.componentRef.setInput('status', {
      forceEnabled: true,
      emailEnabled: false,
      totpEnabled: false,
      webauthnEnabled: true,
      webauthnAvailable: true,
      methods: ['webauthn'],
      method: 'webauthn',
    });
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  beforeEach(() => {
    challenge$ = new BehaviorSubject<unknown>(null);
    facade = {
      webauthnCredentials$: new BehaviorSubject([]),
      webauthnChallenge$: challenge$,
      loadWebAuthnCredentials: jest.fn(),
      addWebAuthnCredential: jest.fn(),
      removeWebAuthnCredential: jest.fn(),
      renameWebAuthnCredential: jest.fn(),
      clearWebAuthnChallenge: jest.fn(),
      clearTwoFactorMessages: jest.fn(),
    };
  });

  it('loads the credentials and warns WebAuthn-only accounts about the desktop apps', () => {
    const component = create();

    expect(facade['loadWebAuthnCredentials']).toHaveBeenCalled();
    expect(component.webauthnOnly()).toBe(true);
  });

  it('adds a key with name and password, then answers the step-up with a code or an assertion', () => {
    const component = create();

    component.onShowAdd();
    expect(component.name()).toBe('Security key');
    expect(component.canSubmit()).toBe(false);

    component.name.set('  YubiKey ');
    component.currentPassword.set('pw');
    component.onSubmit();
    expect(facade['addWebAuthnCredential']).toHaveBeenLastCalledWith('pw', 'YubiKey', undefined);

    challenge$.next({ code: 'STEP_UP_2FA_REQUIRED', method: 'totp', methods: ['totp'], webauthn: null });
    component.method.set('totp');
    expect(component.canSubmit()).toBe(false);
    component.code.set('123456');
    component.onSubmit();
    expect(facade['addWebAuthnCredential']).toHaveBeenLastCalledWith('pw', 'YubiKey', {
      method: 'totp',
      code: '123456',
    });
    expect(component.code()).toBe('');

    component.onAssertion({ id: 'cred' } as never);
    expect(facade['addWebAuthnCredential']).toHaveBeenLastCalledWith('pw', 'YubiKey', {
      method: 'webauthn',
      webauthn: { id: 'cred' },
    });
  });

  it('removes and renames the selected credential', () => {
    const component = create();
    const credential = { id: 'c1', name: 'Old' } as never;

    component.onShowRemove(credential);
    component.currentPassword.set('pw');
    component.onSubmit();
    expect(facade['removeWebAuthnCredential']).toHaveBeenCalledWith('c1', 'pw', undefined);

    component.onShowRename(credential);
    expect(component.name()).toBe('Old');
    expect(component.currentPassword()).toBe('');
    component.name.set('New');
    component.onSubmit();
    expect(facade['renameWebAuthnCredential']).toHaveBeenCalledWith('c1', 'New');
  });

  it('forgets the challenge when the form closes', () => {
    const component = create();

    component.onShowAdd();
    component.closeForm();
    expect(component.action()).toBeNull();
    expect(facade['clearWebAuthnChallenge']).toHaveBeenCalled();
  });
});
