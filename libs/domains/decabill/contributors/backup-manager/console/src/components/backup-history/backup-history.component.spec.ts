import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { BACKUP, createNotify, provideBackupManagerTesting } from '../../testing/backup-manager.testing';

import { BackupHistoryComponent } from './backup-history.component';

describe('BackupHistoryComponent', () => {
  const backups = { listBackups: jest.fn(), cancelBackup: jest.fn(), deleteBackup: jest.fn() };
  const notify = createNotify();

  function setup(itemId: string | null = null) {
    TestBed.configureTestingModule({
      imports: [BackupHistoryComponent],
      providers: provideBackupManagerTesting({ backups, notify }),
    });

    const fixture = TestBed.createComponent(BackupHistoryComponent);

    fixture.componentRef.setInput('itemId', itemId);
    fixture.detectChanges();

    return { fixture, history: fixture.componentInstance };
  }

  beforeEach(() => {
    jest.resetAllMocks();
    backups.listBackups.mockReturnValue(of({ items: [BACKUP], total: 1 }));
    backups.cancelBackup.mockReturnValue(of(undefined));
    backups.deleteBackup.mockReturnValue(of(undefined));
  });

  it('names the service only in the list of all services', () => {
    const columns = (itemId: string | null) => {
      const { history } = setup(itemId);

      TestBed.resetTestingModule();

      return history.columns().map(({ id }) => id);
    };

    expect(columns('item-1')).not.toContain('service');
    expect(columns(null)).toContain('service');
    expect(backups.listBackups).toHaveBeenCalledWith(expect.objectContaining({ subscriptionItemId: 'item-1' }), false);
  });

  it('offers what the state of a backup allows', () => {
    const { history } = setup();
    const menu = (row: Partial<typeof BACKUP>) =>
      history.rowMenu({ ...BACKUP, ...row }).map(({ id, disabled }) => (disabled ? `(${id})` : id));

    expect([history.rows(), history.total()]).toEqual([[BACKUP], 1]);
    expect(menu({})).toEqual(['details', 'restore', 'delete']);
    expect(menu({ status: 'running' })).toEqual(['details', '(restore)', 'cancel']);
    expect(menu({ deleting: true })).toEqual(['details', '(restore)', '(delete)']);
  });

  it('cancels a backup and loads the list again', () => {
    const { history } = setup();

    history.onRowAction(BACKUP, 'cancel');
    expect(backups.cancelBackup).toHaveBeenCalledWith('run-1', false);
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(backups.listBackups).toHaveBeenCalledTimes(2);
    backups.cancelBackup.mockReturnValue(throwError(() => ({ error: { message: 'Too late' } })));
    history.onRowAction(BACKUP, 'cancel');
    expect(notify.error).toHaveBeenCalledWith('Too late');
  });

  it('deletes only after a confirmation, if wanted without the data', () => {
    const { history } = setup();

    history.onRowAction(BACKUP, 'delete');
    expect(backups.deleteBackup).not.toHaveBeenCalled();
    backups.deleteBackup.mockReturnValueOnce(throwError(() => ({ error: { message: 'In use' } })));
    history.confirmDelete();
    expect([history.deleteOpen(), history.deleteError()]).toEqual([true, 'In use']);
    history.keepData.set(true);
    history.confirmDelete();
    expect(backups.deleteBackup.mock.calls).toEqual([
      ['run-1', false, false],
      ['run-1', true, false],
    ]);
    expect(history.deleteOpen()).toBe(false);
  });
});
