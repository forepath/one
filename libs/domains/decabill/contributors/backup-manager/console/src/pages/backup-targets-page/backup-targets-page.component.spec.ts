import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of, throwError } from 'rxjs';

import { BACKUPS_ADMIN_ROUTE_DATA_KEY } from '../../constants/backup-manager.constants';
import { createNotify, findByTestId, provideBackupManagerTesting, TARGET } from '../../testing/backup-manager.testing';

import { BackupTargetsPageComponent } from './backup-targets-page.component';

@Component({
  selector: 'decabill-test-customer-select',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('BackupTargetsPageComponent', () => {
  let backups: Record<string, jest.Mock>;

  function setup(adminMode = false) {
    backups = {
      listTargets: jest.fn(() => of([TARGET])),
      listServices: jest.fn(() => of([{ subscriptionId: 's', subscriptionItemId: 'item-1', serviceName: 'web-1' }])),
      updateTarget: jest.fn(() => of(TARGET)),
      testTarget: jest.fn(() => of({ ...TARGET, status: 'verified' })),
      deleteTarget: jest.fn(() => throwError(() => ({ error: { code: 'target_in_use' } }))),
      setDefaultTarget: jest.fn(() => of(TARGET)),
    };

    const notify = createNotify();

    TestBed.configureTestingModule({
      imports: [BackupTargetsPageComponent],
      providers: [
        ...provideBackupManagerTesting({ backups, notify }),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { [BACKUPS_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
        },
      ],
    });

    const fixture = TestBed.createComponent(BackupTargetsPageComponent);

    fixture.detectChanges();

    return { fixture, page: fixture.componentInstance, notify };
  }

  const click = (id: string): void => {
    const host = findByTestId(id);

    (host?.querySelector('button') ?? host)?.click();
  };

  it('tests a saved target from a service of its customer', () => {
    const { fixture, page } = setup();

    page.openForm(TARGET);
    fixture.detectChanges();
    click('backup-target-save');
    fixture.detectChanges();
    expect(backups['updateTarget']).toHaveBeenCalledWith('target-1', { name: 'Storage', config: TARGET.config }, false);
    expect([page.formOpen(), page.testOpen()]).toEqual([false, true]);
    expect(backups['listServices']).toHaveBeenCalledWith(false, 'user-1');
    fixture.detectChanges();
    click('backup-target-test-run');
    expect(backups['testTarget']).toHaveBeenCalledWith('target-1', 'item-1', false);
    // At the start, after the change and after the test.
    expect(backups['listTargets']).toHaveBeenCalledTimes(3);
  });

  it('changes the default target and explains why one cannot be deleted', () => {
    const { page, notify } = setup();

    page.onRowAction(TARGET, 'default');
    expect(backups['setDefaultTarget']).toHaveBeenCalledWith('target-1', false);
    expect(notify.success).toHaveBeenCalledTimes(1);
    page.onRowAction(TARGET, 'delete');
    expect(backups['deleteTarget']).not.toHaveBeenCalled();
    page.confirmDelete();
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('Backup plans use this target'));
    expect(page.rows()).toEqual([TARGET]);
  });

  it('shows staff the targets of one customer', () => {
    const { page } = setup(true);

    page.filterCustomer('user-2');
    expect(backups['listTargets'].mock.calls).toEqual([
      [true, ''],
      [true, 'user-2'],
    ]);
  });
});
