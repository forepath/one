import { TestBed } from '@angular/core/testing';
import {
  AuthenticationFacade,
  createMockIdentityAuthEnvironment,
  IDENTITY_AUTH_ENVIRONMENT,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { provideMockActions } from '@ngrx/effects/testing';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { IdentitySecuritySettingsComponent } from './security-settings.component';

describe('IdentitySecuritySettingsComponent', () => {
  let facade: Record<string, unknown>;
  let notify: { success: jest.Mock };

  function create() {
    TestBed.configureTestingModule({
      imports: [IdentitySecuritySettingsComponent],
      providers: [
        { provide: AuthenticationFacade, useValue: facade },
        {
          provide: IDENTITY_AUTH_ENVIRONMENT,
          useValue: createMockIdentityAuthEnvironment({ authentication: { type: 'users' } }),
        },
        provideMockActions(() => new Subject()),
        { provide: NotifyService, useValue: notify },
      ],
    }).overrideComponent(IdentitySecuritySettingsComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(IdentitySecuritySettingsComponent);

    fixture.detectChanges();

    return fixture.componentInstance;
  }

  beforeEach(() => {
    notify = { success: jest.fn() };
    facade = {
      twoFactorStatus$: of(null),
      twoFactorLoading$: of(false),
      twoFactorError$: of(null),
      twoFactorSuccessMessage$: of(null),
      totpSetup$: of(null),
      loadTwoFactorStatus: jest.fn(),
      clearTwoFactorMessages: jest.fn(),
      disableTotp: jest.fn(),
    };
  });

  it('disables the authenticator only with a code and the current password (step-up)', () => {
    const component = create();

    component.totpDisableForm.setValue({ currentPassword: '', code: '123456' });
    component.onDisableTotp();

    expect(facade['disableTotp']).not.toHaveBeenCalled();

    component.totpDisableForm.setValue({ currentPassword: 'secret', code: '123456' });
    component.onDisableTotp();

    expect(facade['disableTotp']).toHaveBeenCalledWith('123456', 'secret');
  });

  it('shows done security changes as a success toast and clears the message', () => {
    const successMessage$ = new BehaviorSubject<string | null>(null);

    facade['twoFactorSuccessMessage$'] = successMessage$;
    create();
    successMessage$.next('Password changed.');

    expect(notify.success).toHaveBeenCalledWith('Password changed.');
    expect(facade['clearTwoFactorMessages']).toHaveBeenCalled();
  });
});
