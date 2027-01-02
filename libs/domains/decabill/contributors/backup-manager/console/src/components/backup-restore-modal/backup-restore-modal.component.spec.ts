import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import {
  BACKUP_DETAIL as BACKUP,
  createNotify,
  provideBackupManagerTesting,
} from '../../testing/backup-manager.testing';
import type { BackupDetail } from '../../types/backup-manager.types';

import { BackupRestoreModalComponent } from './backup-restore-modal.component';

describe('BackupRestoreModalComponent', () => {
  const service = {
    listServices: jest.fn(() =>
      of([
        { subscriptionId: 's', subscriptionItemId: 'item-2', serviceName: 'web-2' },
        { subscriptionId: 's', subscriptionItemId: 'item-1', serviceName: 'web-1' },
      ]),
    ),
    getBackup: jest.fn(() => of(BACKUP)),
    listFolder: jest.fn((_id: string, path: string) =>
      of({
        path,
        truncated: false,
        entries: [{ name: 'etc', path: '/etc', type: 'dir', size: null, modifiedAt: null }],
      }),
    ),
    startRestore: jest.fn(() => of({ id: 'restore-1' })),
  };
  const notify = createNotify();

  function setup() {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [BackupRestoreModalComponent],
      providers: provideBackupManagerTesting({ backups: service, notify }),
    });

    const fixture = TestBed.createComponent(BackupRestoreModalComponent);

    fixture.componentRef.setInput('backup', BACKUP);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance };
  }

  it('starts with the files of the backup and the service it came from', () => {
    const { fixture, modal } = setup();

    expect(modal.destination()).toBe('item-1');
    expect(modal.scopes()).toEqual(['server', 'files', 'projects', 'volumes', 'dump']);
    expect(modal.browseItems().map((item) => item.id)).toEqual(['/etc']);
    expect(modal.canStart()).toBe(false);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="backup-restore-browser"]')).not.toBeNull();
  });

  it('shows the chosen scope and service when the backup loads after the dialog opened', async () => {
    const backup$ = new Subject<BackupDetail>();
    const services$ = new Subject<unknown[]>();

    service.getBackup.mockReturnValueOnce(backup$ as never);
    service.listServices.mockReturnValueOnce(services$ as never);

    const { fixture, modal } = setup();
    const shown = (id: string) => document.querySelector<HTMLSelectElement>(`select#${id}`)?.value;

    await fixture.whenStable();
    fixture.detectChanges();
    services$.next([
      { subscriptionId: 's', subscriptionItemId: 'item-2', serviceName: 'web-2' },
      { subscriptionId: 's', subscriptionItemId: 'item-1', serviceName: 'web-1' },
    ]);
    backup$.next(BACKUP);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(shown('backupRestoreScope')).toBe(modal.scope());
    expect(shown('backupRestoreService')).toBe('item-1');
  });

  it('restores chosen files to another folder', () => {
    const { modal } = setup();

    modal.toggle('/etc', true);
    modal.browse('/etc');
    expect(modal.selected()).toEqual(['/etc']);
    modal.place = 'folder';
    modal.targetFolder = ' /srv/restored ';
    modal.start();

    expect(service.startRestore).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ scope: 'files', entries: ['/etc'], folder: '/srv/restored', safetyBackup: true }),
      false,
    );
    expect(modal.open()).toBe(false);
    expect(notify.success).toHaveBeenCalled();
  });

  it('needs an explicit confirmation to replace the entire server, again for another destination', () => {
    const { fixture, modal } = setup();

    modal.setScope('server');
    expect(modal.canStart()).toBe(false);
    modal.confirmed.set(true);
    expect(modal.canStart()).toBe(true);
    modal.setScope('volumes');
    modal.setScope('server');
    expect(modal.canStart()).toBe(false);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="backup-restore-confirm"]')).not.toBeNull();
    modal.confirmed.set(true);
    modal.start();
    expect(service.startRestore).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ scope: 'server', entries: [], folder: null }),
      false,
    );
  });

  it('opens folders and goes back up', () => {
    const { modal } = setup();

    modal.browse('/etc/nginx');
    modal.browseUp();
    expect(service.listFolder.mock.calls.map((call) => call[1])).toEqual(['/', '/etc/nginx', '/etc']);
    expect(modal.isFolder('/etc')).toBe(true);
  });

  it('stays open and says why a restore was refused', () => {
    const { modal } = setup();

    service.startRestore.mockReturnValueOnce(throwError(() => ({ error: { message: 'Busy' } })) as never);
    modal.toggle('/etc', true);
    modal.start();
    expect([modal.open(), modal.error(), modal.busy()]).toEqual([true, 'Busy', false]);
  });
});
