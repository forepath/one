import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of, throwError } from 'rxjs';

import { createNotify, provideBackupManagerTesting, RESTORE } from '../../testing/backup-manager.testing';

import { BackupRestoresComponent } from './backup-restores.component';

@Component({
  selector: 'decabill-test-customer-select',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('BackupRestoresComponent', () => {
  const backups = { listRestores: jest.fn(), cancelRestore: jest.fn() };
  const notify = createNotify();

  function setup() {
    TestBed.configureTestingModule({
      imports: [BackupRestoresComponent],
      providers: [
        ...provideBackupManagerTesting({ backups, notify }),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
      ],
    });

    const fixture = TestBed.createComponent(BackupRestoresComponent);

    fixture.componentRef.setInput('adminMode', true);
    fixture.componentRef.setInput('userId', 'user-1');
    fixture.detectChanges();

    return { fixture, restores: fixture.componentInstance };
  }

  beforeEach(() => {
    jest.resetAllMocks();
    backups.listRestores.mockReturnValue(of({ items: [RESTORE], total: 1 }));
  });

  it('lists the restores of a customer', () => {
    const { restores } = setup();

    expect(backups.listRestores).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-1', offset: 0 }), true);
    expect([restores.rows(), restores.total()]).toEqual([[RESTORE], 1]);
  });

  it('cancels only what has not begun', () => {
    const { restores } = setup();

    expect(restores.rowMenu(RESTORE).map(({ id }) => id)).toEqual(['details']);
    expect(restores.rowMenu({ ...RESTORE, status: 'running' }).map(({ id }) => id)).toEqual(['details']);
    expect(restores.rowMenu({ ...RESTORE, status: 'waiting' }).map(({ id }) => id)).toEqual(['details', 'cancel']);

    backups.cancelRestore
      .mockReturnValueOnce(of(undefined))
      .mockReturnValueOnce(throwError(() => ({ error: { message: 'Too late' } })));
    restores.onRowAction(RESTORE, 'cancel');
    expect(backups.cancelRestore).toHaveBeenCalledWith('restore-1', true);
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(backups.listRestores).toHaveBeenCalledTimes(2);
    restores.onRowAction(RESTORE, 'cancel');
    expect(notify.error).toHaveBeenCalledWith('Too late');
  });
});
