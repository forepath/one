import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of, throwError } from 'rxjs';

import { findByTestId, provideBackupManagerTesting, TARGET } from '../../testing/backup-manager.testing';
import type { BackupTarget } from '../../types/backup-manager.types';

import { BackupTargetModalComponent } from './backup-target-modal.component';

@Component({
  selector: 'decabill-test-customer-select',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('BackupTargetModalComponent', () => {
  let backups: Record<string, jest.Mock>;

  function setup(target: BackupTarget | null, adminMode = false) {
    backups = { createTarget: jest.fn(() => of(TARGET)), updateTarget: jest.fn(() => of(TARGET)) };
    TestBed.configureTestingModule({
      imports: [BackupTargetModalComponent],
      providers: [
        ...provideBackupManagerTesting({ backups }),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
      ],
    });

    const fixture = TestBed.createComponent(BackupTargetModalComponent);
    const saved = jest.fn();

    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentRef.setInput('target', target);
    fixture.componentRef.setInput('customerId', adminMode ? 'user-3' : '');
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance, saved };
  }

  it('keeps stored credentials when a target is only renamed', () => {
    const { modal, saved } = setup(TARGET);

    modal.form.name = 'Renamed';
    expect(modal.canSave()).toBe(true);
    modal.save();

    expect(backups['updateTarget']).toHaveBeenCalledWith('target-1', { name: 'Renamed', config: TARGET.config }, false);
    expect(saved).toHaveBeenCalledWith(TARGET);
    expect(modal.open()).toBe(false);
  });

  it('warns about unencrypted connections', () => {
    const { modal } = setup(TARGET);

    expect(findByTestId('backup-target-ftp-warning')).not.toBeNull();
    expect(modal.isPlainHttp({ ...modal.form, type: 'webdav', url: 'http://dav.example.com' })).toBe(true);
  });

  it('admins create targets for a customer only', () => {
    const { modal } = setup(null, true);

    expect(modal.form.userId).toBe('user-3');
    Object.assign(modal.form, { name: 'S3', bucket: 'b', accessKeyId: 'k', secretAccessKey: 's', userId: '' });
    expect(modal.canSave()).toBe(false);
    modal.form.userId = 'user-2';
    expect(modal.canSave()).toBe(true);
    modal.save();
    expect(backups['createTarget']).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-2' }), true);
  });

  it('stays open and says why a target was refused', () => {
    const { modal, saved } = setup(TARGET);

    backups['updateTarget'].mockReturnValueOnce(throwError(() => ({ error: { message: 'No' } })));
    modal.save();
    expect([modal.open(), modal.error(), modal.busy()]).toEqual([true, 'No', false]);
    expect(saved).not.toHaveBeenCalled();
  });
});
