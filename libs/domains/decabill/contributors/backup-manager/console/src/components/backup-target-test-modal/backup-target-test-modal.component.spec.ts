import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { findByTestId, provideBackupManagerTesting, TARGET } from '../../testing/backup-manager.testing';

import { BackupTargetTestModalComponent } from './backup-target-test-modal.component';

describe('BackupTargetTestModalComponent', () => {
  let backups: Record<string, jest.Mock>;

  function setup(services: object[]) {
    backups = {
      listServices: jest.fn(() => of(services)),
      testTarget: jest.fn(() => of({ ...TARGET, status: 'verified' })),
    };
    TestBed.configureTestingModule({
      imports: [BackupTargetTestModalComponent],
      providers: provideBackupManagerTesting({ backups }),
    });

    const fixture = TestBed.createComponent(BackupTargetTestModalComponent);
    const tested = jest.fn();

    fixture.componentInstance.tested.subscribe(tested);
    fixture.componentRef.setInput('target', TARGET);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance, tested };
  }

  it('tests from the first service and explains what went wrong', () => {
    const { modal, tested } = setup([{ subscriptionId: 's', subscriptionItemId: 'item-1', serviceName: 'web-1' }]);

    expect(backups['listServices']).toHaveBeenCalledWith(false, 'user-1');
    modal.test();
    expect(backups['testTarget']).toHaveBeenCalledWith('target-1', 'item-1', false);
    expect(modal.isVerified()).toBe(true);

    backups['testTarget'].mockReturnValue(of({ ...TARGET, status: 'failed', lastError: 'target_login_failed' }));
    modal.test();
    expect(modal.isVerified()).toBe(false);
    expect(modal.error()).toContain('did not accept the login data');
    expect(tested).toHaveBeenCalledTimes(2);

    backups['testTarget'].mockReturnValue(throwError(() => ({ error: { message: 'Busy' } })));
    modal.test();
    expect(modal.error()).toBe('Busy');
    expect(tested).toHaveBeenCalledTimes(2);
  });

  it('cannot test without a service', () => {
    const { fixture, modal } = setup([]);

    fixture.detectChanges();
    expect(modal.testItemId).toBe('');
    expect(findByTestId('btTestService')).toBeNull();
  });
});
