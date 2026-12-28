import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { BACKUPS_ADMIN_ROUTE_DATA_KEY } from '../backup-manager.constants';
import { BackupManagerService } from '../backup-manager.service';
import type { BackupTarget } from '../backup-manager.types';

import { BackupTargetsPageComponent } from './backup-targets-page.component';

const TARGET: BackupTarget = {
  id: 'target-1',
  userId: 'user-1',
  name: 'Storage',
  type: 'ftp',
  config: { host: 'ftp.example.com', username: 'u' },
  storedCredentials: ['password'],
  unencrypted: true,
  hostKeyFingerprints: [],
  isDefault: true,
  status: 'unverified',
  lastVerifiedAt: null,
  lastError: null,
  planCount: 1,
  backupCount: 0,
  createdAt: '2026-12-28T00:00:00.000Z',
};

describe('BackupTargetsPageComponent', () => {
  let service: Record<string, jest.Mock>;

  function setup(adminMode = false) {
    service = {
      targets: jest.fn(() => of([TARGET])),
      services: jest.fn(() => of([{ subscriptionId: 's', subscriptionItemId: 'item-1', serviceName: 'web-1' }])),
      createTarget: jest.fn(() => of(TARGET)),
      updateTarget: jest.fn(() => of(TARGET)),
      testTarget: jest.fn(() => of({ ...TARGET, status: 'verified' })),
      deleteTarget: jest.fn(() => throwError(() => ({ error: { code: 'target_in_use' } }))),
      setDefaultTarget: jest.fn(() => of(TARGET)),
    };

    const notify = { success: jest.fn(), error: jest.fn() };

    TestBed.configureTestingModule({
      imports: [BackupTargetsPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { [BACKUPS_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
        },
        { provide: BackupManagerService, useValue: service },
        { provide: NotifyService, useValue: notify },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])), getUser: jest.fn(() => of(null)) } },
      ],
    });

    const fixture = TestBed.createComponent(BackupTargetsPageComponent);

    fixture.detectChanges();

    return { fixture, page: fixture.componentInstance, notify };
  }

  it('keeps stored credentials when a target is only renamed', () => {
    const { page } = setup();

    page.openForm(TARGET);
    page.form.name = 'Renamed';
    expect(page.canSave()).toBe(true);
    page.save();

    expect(service['updateTarget']).toHaveBeenCalledWith('target-1', { name: 'Renamed', config: TARGET.config }, false);
  });

  it('tests a saved target from a service of its customer', () => {
    const { page } = setup();

    page.openForm(TARGET);
    page.save();
    expect(page.testOpen()).toBe(true);
    expect(service['services']).toHaveBeenCalledWith(false, 'user-1');
    page.test();
    expect(service['testTarget']).toHaveBeenCalledWith('target-1', 'item-1', false);
    expect(page.testOk()).toBe(true);

    service['testTarget'].mockReturnValue(of({ ...TARGET, status: 'failed', lastError: 'target_login_failed' }));
    page.test();
    expect(page.testOk()).toBe(false);
    expect(page.testError()).toContain('did not accept the login data');
  });

  it('warns about unencrypted connections', () => {
    const { fixture, page } = setup();

    page.openForm(TARGET);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="backup-target-ftp-warning"]')).not.toBeNull();
    page.form.type = 'webdav';
    page.form.url = 'http://dav.example.com';
    expect(page.isPlainHttp()).toBe(true);
  });

  it('admins create targets for a customer only', () => {
    const { page } = setup(true);

    page.openForm(null);
    Object.assign(page.form, { name: 'S3', bucket: 'b', accessKeyId: 'k', secretAccessKey: 's' });
    expect(page.canSave()).toBe(false);
    page.form.userId = 'user-2';
    expect(page.canSave()).toBe(true);
    page.save();
    expect(service['createTarget']).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-2' }), true);
  });

  it('explains why a target cannot be deleted', () => {
    const { page, notify } = setup();

    page.onRowAction(TARGET, 'delete');
    page.confirmDelete();
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('Backup plans use this target'));
  });
});
