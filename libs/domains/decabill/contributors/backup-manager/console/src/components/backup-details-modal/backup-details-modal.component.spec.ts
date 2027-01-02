import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import {
  BACKUP_DETAIL,
  findByTestId,
  provideBackupManagerTesting,
  RESTORE,
} from '../../testing/backup-manager.testing';

import { BackupDetailsModalComponent } from './backup-details-modal.component';

describe('BackupDetailsModalComponent', () => {
  const backups = { getBackup: jest.fn(), getRestore: jest.fn() };

  function setup(kind: 'backup' | 'restore') {
    TestBed.configureTestingModule({
      imports: [BackupDetailsModalComponent],
      providers: provideBackupManagerTesting({ backups }),
    });

    const fixture = TestBed.createComponent(BackupDetailsModalComponent);

    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('entryId', 'id-1');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance };
  }

  beforeEach(() => jest.resetAllMocks());

  it('shows facts, contents and the log of a backup', () => {
    backups.getBackup.mockReturnValue(of({ ...BACKUP_DETAIL, log: 'done', warnings: ['volume_missing:data'] }));

    const { fixture, modal } = setup('backup');
    const facts = Object.fromEntries(modal.facts().map(({ key, value }) => [key, value]));

    fixture.detectChanges();
    expect(modal.title()).toBe('Backup: web-1');
    expect(facts).toMatchObject({ plan: 'Nightly', target: 'Storage', size: '2.0 KB', mode: 'Incremental' });
    expect(modal.contents().map(({ key, value }) => [key, value])).toEqual([
      ['projects', 'shop'],
      ['volumes', 'shop_db'],
      ['dumps', 'db.sql.gz'],
    ]);
    expect(modal.progress()).toBeNull();
    expect(findByTestId('backup-details-log')).not.toBeNull();
    expect(findByTestId('backup-details-notes')?.textContent).toContain('Volume not found: data');
  });

  it('shows what was restored', () => {
    backups.getRestore.mockReturnValue(of({ ...RESTORE, status: 'failed', error: 'no_space' }));

    const { modal } = setup('restore');

    expect(modal.title()).toBe('Restore: web-1');
    expect(modal.contents()).toEqual([expect.objectContaining({ key: 'entries', value: '/etc' })]);
    expect(modal.reason()).toBe('There is not enough free space.');
  });

  it('follows a running backup until the dialog closes', () => {
    jest.useFakeTimers();

    try {
      backups.getBackup.mockReturnValue(of({ ...BACKUP_DETAIL, status: 'running', progress: 40 }));

      const { fixture, modal } = setup('backup');

      expect(modal.progress()).toBe(40);
      jest.advanceTimersByTime(5000);
      expect(backups.getBackup).toHaveBeenCalledTimes(2);
      fixture.componentRef.setInput('open', false);
      fixture.detectChanges();
      jest.advanceTimersByTime(20000);
      expect(backups.getBackup).toHaveBeenCalledTimes(2);
      expect(modal.entry()).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('says why nothing can be shown', () => {
    backups.getBackup.mockReturnValue(throwError(() => ({ error: { message: 'Gone' } })));
    expect(setup('backup').modal.error()).toBe('Gone');
  });
});
