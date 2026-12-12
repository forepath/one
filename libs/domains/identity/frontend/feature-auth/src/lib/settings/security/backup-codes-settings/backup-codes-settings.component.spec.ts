import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  AuthenticationFacade,
  AuthService,
  createMockIdentityAuthEnvironment,
  IDENTITY_AUTH_ENVIRONMENT,
} from '@forepath/identity/frontend';
import { of, throwError } from 'rxjs';

import { IdentityBackupCodesSettingsComponent } from './backup-codes-settings.component';

describe('IdentityBackupCodesSettingsComponent', () => {
  let authService: { generateBackupCodes: jest.Mock };
  let facade: { loadTwoFactorStatus: jest.Mock };

  function create(status: Record<string, unknown>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [IdentityBackupCodesSettingsComponent],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: AuthenticationFacade, useValue: facade },
        {
          provide: IDENTITY_AUTH_ENVIRONMENT,
          useValue: createMockIdentityAuthEnvironment({ authentication: { type: 'users' } }),
        },
      ],
    }).overrideComponent(IdentityBackupCodesSettingsComponent, { set: { imports: [], template: '' } });

    const fixture = TestBed.createComponent(IdentityBackupCodesSettingsComponent);

    fixture.componentRef.setInput('status', {
      forceEnabled: true,
      emailEnabled: false,
      totpEnabled: true,
      method: 'totp',
      ...status,
    });
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  beforeEach(() => {
    authService = { generateBackupCodes: jest.fn() };
    facade = { loadTwoFactorStatus: jest.fn() };
  });

  it('asks for the second factor, then shows the new codes once and reloads the status', () => {
    const component = create({ backupCodesRemaining: 2, backupCodesGeneratedAt: '2026-12-01T00:00:00.000Z' });

    expect(component.remaining()).toBe(2);
    component.onOpen();
    component.currentPassword.set('pw');
    authService.generateBackupCodes.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            error: { code: 'STEP_UP_2FA_REQUIRED', method: 'totp', methods: ['totp', 'backup_code'] },
          }),
      ),
    );
    component.onSubmit();
    expect(component.challenge()?.methods).toEqual(['totp', 'backup_code']);
    expect(component.error()).toBeNull();

    component.method.set('backup_code');
    expect(component.canSubmit()).toBe(false);
    component.code.set('abcdefghjk');
    expect(component.canSubmit()).toBe(true);
    authService.generateBackupCodes.mockReturnValueOnce(
      of({ codes: ['AAAAA-BBBBB'], generatedAt: '2026-12-10T00:00:00.000Z', remaining: 10 }),
    );
    component.onSubmit();

    expect(authService.generateBackupCodes).toHaveBeenLastCalledWith('pw', {
      method: 'backup_code',
      code: 'ABCDE-FGHJK',
    });
    expect(component.codes()).toEqual(['AAAAA-BBBBB']);
    expect(component.currentPassword()).toBe('');
    expect(facade.loadTwoFactorStatus).toHaveBeenCalled();

    component.onDone();
    expect(component.codes()).toBeNull();
  });

  it('shows a rejected proof as an error and keeps the challenge', () => {
    const component = create({});

    component.onOpen();
    component.currentPassword.set('pw');
    authService.generateBackupCodes.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            error: {
              code: 'STEP_UP_2FA_INVALID',
              method: 'totp',
              methods: ['totp'],
              message: 'Invalid verification code.',
            },
          }),
      ),
    );
    component.onSubmit();

    expect(component.error()).toBe('Invalid verification code.');
    expect(component.challenge()?.code).toBe('STEP_UP_2FA_INVALID');
  });
});
