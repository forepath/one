import { TestBed } from '@angular/core/testing';
import { saveTextFile } from '@forepath/shared/frontend/util-download';
import { of, throwError } from 'rxjs';

import { provideBackupManagerTesting } from '../../testing/backup-manager.testing';
import type { BackupRecoveryKit } from '../../types/backup-manager.types';

import { BackupRecoveryKitModalComponent } from './backup-recovery-kit-modal.component';

jest.mock('@forepath/shared/frontend/util-download', () => ({ saveTextFile: jest.fn() }));

const KIT: BackupRecoveryKit = {
  serviceName: 'web 1/a',
  subscriptionItemId: 'item-1',
  createdAt: '2026-12-28T00:00:00.000Z',
  resticVersion: '0.20.0',
  sets: [
    {
      targetName: 'Storage',
      targetType: 'ftp',
      config: { host: 'ftp.example.com' },
      folder: 'set-1',
      password: 'secret-1',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ],
};
const refusal = (code: string, message: string) => () => ({
  error: { message },
  challenge: { code, method: 'totp', methods: ['totp'], webauthn: null },
});

describe('BackupRecoveryKitModalComponent', () => {
  const backups = { createRecoveryKit: jest.fn() };

  function setup(hasPassword = true) {
    TestBed.configureTestingModule({
      imports: [BackupRecoveryKitModalComponent],
      providers: provideBackupManagerTesting({ backups, hasPassword }),
    });

    const fixture = TestBed.createComponent(BackupRecoveryKitModalComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance };
  }

  beforeEach(() => jest.resetAllMocks());

  it('saves the kit after the password and the second factor', () => {
    const { modal } = setup();

    modal.submit();
    expect(backups.createRecoveryKit).not.toHaveBeenCalled();

    backups.createRecoveryKit
      .mockReturnValueOnce(throwError(refusal('STEP_UP_2FA_REQUIRED', 'Code needed')))
      .mockReturnValueOnce(throwError(refusal('INVALID_2FA_CODE', 'Wrong code')))
      .mockReturnValueOnce(of(KIT));
    modal.password.set('pw');
    modal.submit();
    expect(modal.challenge()?.methods).toEqual(['totp']);
    expect(modal.error()).toBeNull();

    modal.method.set('totp');
    modal.code.set('abcdef');
    modal.submit();
    // A code works only once.
    expect([modal.error(), modal.code()]).toEqual(['Wrong code', '']);

    modal.code.set('ghijkl');
    modal.submit();
    expect(backups.createRecoveryKit.mock.calls).toEqual([
      ['sub-1', 'item-1', { currentPassword: 'pw' }],
      ['sub-1', 'item-1', { currentPassword: 'pw', method: 'totp', code: 'ABCDEF' }],
      ['sub-1', 'item-1', { currentPassword: 'pw', method: 'totp', code: 'GHIJKL' }],
    ]);
    expect(saveTextFile).toHaveBeenCalledWith(
      expect.stringContaining('Encryption password: secret-1'),
      'backup-recovery-kit-web-1-a.txt',
    );
    expect(modal.open()).toBe(false);
  });

  it('asks accounts of a sign-in service for no password and accepts a security key', () => {
    const { modal } = setup(false);

    backups.createRecoveryKit.mockReturnValue(of(KIT));
    modal.submit({ id: 'key' });
    expect(backups.createRecoveryKit).toHaveBeenCalledWith('sub-1', 'item-1', {
      method: 'webauthn',
      webauthn: { id: 'key' },
    });
  });

  it('saves no file without backups and forgets everything when it closes', () => {
    const { fixture, modal } = setup();

    backups.createRecoveryKit.mockReturnValue(of({ ...KIT, sets: [] }));
    modal.password.set('pw');
    modal.submit();
    expect(modal.error()).toContain('There are no backups yet');
    expect(saveTextFile).not.toHaveBeenCalled();
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    expect([modal.password(), modal.error()]).toEqual(['', null]);
  });
});
