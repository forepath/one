import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, Subject } from 'rxjs';

import { BackupManagerService } from '../backup-manager.service';
import type { Backup, BackupDetail } from '../backup-manager.types';

import { BackupRestoreModalComponent } from './backup-restore-modal.component';

const BACKUP = {
  id: 'run-1',
  userId: 'user-1',
  subscriptionItemId: 'item-1',
  contents: { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] },
  containersStopped: false,
  projects: [{ name: 'shop', volumes: ['shop_db'] }],
  volumes: ['shop_db'],
  dumps: [{ id: 'dump-1', engine: 'postgres', container: 'db', project: 'shop', file: 'db.sql.gz' }],
} as unknown as BackupDetail;

describe('BackupRestoreModalComponent', () => {
  const service = {
    services: jest.fn(() =>
      of([
        { subscriptionId: 's', subscriptionItemId: 'item-2', serviceName: 'web-2' },
        { subscriptionId: 's', subscriptionItemId: 'item-1', serviceName: 'web-1' },
      ]),
    ),
    backup: jest.fn(() => of(BACKUP)),
    browse: jest.fn((_id: string, path: string) =>
      of({
        path,
        truncated: false,
        entries: [{ name: 'etc', path: '/etc', type: 'dir', size: null, modifiedAt: null }],
      }),
    ),
    restore: jest.fn(() => of({ id: 'restore-1' })),
  };

  function setup() {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [BackupRestoreModalComponent],
      providers: [
        { provide: BackupManagerService, useValue: service },
        { provide: NotifyService, useValue: { success: jest.fn(), error: jest.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(BackupRestoreModalComponent);

    fixture.componentRef.setInput('backup', BACKUP as Backup);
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

    service.backup.mockReturnValueOnce(backup$ as never);
    service.services.mockReturnValueOnce(services$ as never);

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

    expect(service.restore).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ scope: 'files', entries: ['/etc'], folder: '/srv/restored', safetyBackup: true }),
      false,
    );
    expect(modal.open()).toBe(false);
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
    expect(service.restore).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ scope: 'server', entries: [], folder: null }),
      false,
    );
  });
});
