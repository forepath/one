import { serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import backupManager from './backup-manager.contributor-ui';
import { BackupsTabComponent } from './components/backups-tab/backups-tab.component';
import { BACKUP_MANAGER_STATE } from './constants/backup-manager-state.constants';
import { BackupTargetsPageComponent } from './pages/backup-targets-page/backup-targets-page.component';
import { BackupsPageComponent } from './pages/backups-page/backups-page.component';

describe('backup-manager contributor', () => {
  it('has the pages of both areas, staff pages flagged by route data', async () => {
    const pages = backupManager.routes ?? [];

    expect(pages.map((page) => [page.id, page.area, page.label?.(), page.title?.()])).toEqual([
      ['backups', 'customer', 'Backups', 'Backups and restores of your services'],
      ['backups', 'admin', 'Backups', 'Backups and restores of all customers'],
      ['backup-targets', 'customer', 'Backup targets', 'Where your backups are stored'],
      ['backup-targets', 'admin', 'Backup targets', 'Backup targets of all customers'],
    ]);

    const admin = { backupsAdmin: true };

    expect(await Promise.all(pages.map((page) => page.load()))).toEqual([
      [{ path: '', component: BackupsPageComponent }],
      [{ path: '', component: BackupsPageComponent, data: admin }],
      [{ path: '', component: BackupTargetsPageComponent }],
      [{ path: '', component: BackupTargetsPageComponent, data: admin }],
    ]);
  });

  it('brings the tab of a service and its state', async () => {
    const [tab] = listContributions(backupManager, serviceTabUi);

    expect([tab.id, tab.label?.()]).toEqual(['backups', 'Backups']);
    await expect(tab.load()).resolves.toBe(BackupsTabComponent);
    await expect(backupManager.state?.()).resolves.toBe(BACKUP_MANAGER_STATE);
  });

  it('opens plans and targets from the quick search', () => {
    const kinds = backupManager.quickSearch?.() ?? {};
    const hit = { area: 'customer', id: 'id-1', parentId: 'parent-1', itemId: 'item-1' } as never;
    const link = (kind: string, extra: object = {}): string =>
      kinds[kind].link({ ...(hit as object), ...extra } as never).commands.join('/');

    expect(Object.keys(kinds)).toEqual(['backup-manager.plan', 'backup-manager.target']);
    expect(link('backup-manager.plan', { area: 'admin' })).toBe(
      '/administration/subscriptions/parent-1/services/item-1/backups',
    );
    expect(link('backup-manager.plan', { itemId: null })).toBe('/addons/backups');
    expect(link('backup-manager.target')).toBe('/addons/backup-targets');
  });

  it('links its notices to the tab of the service', () => {
    const serviceLink = jest.fn(() => ({ commands: ['/service'] }));
    const { events = {} } = backupManager.notices?.({ isStaff: () => false, serviceLink }) ?? {};

    expect(Object.keys(events)).toEqual([
      'backup.completed',
      'backup.failed',
      'backup.overdue',
      'backup_restore.completed',
      'backup_restore.failed',
      'backup_target.missing',
    ]);

    for (const notice of Object.values(events)) {
      expect(notice.link?.({} as never)).toEqual({ commands: ['/service'] });
      expect([notice.title, notice.message]).toEqual([expect.any(String), expect.any(String)]);
    }

    expect(serviceLink).toHaveBeenCalledWith(expect.anything(), 'backups');
  });

  it('names itself and every setting', () => {
    const settings = backupManager.labels?.settings ?? {};

    expect(backupManager.displayName()).toBe('Backups');
    expect(Object.keys(settings)).toEqual([
      'BILLING_BACKUPS_INTERVAL',
      'BILLING_BACKUPS_CONCURRENCY',
      'BILLING_BACKUPS_TIMEZONE',
      'BILLING_BACKUPS_MAX_HOURS',
      'BILLING_BACKUPS_HISTORY_DAYS',
      'BILLING_BACKUPS_SAFETY_DAYS',
    ]);

    for (const label of Object.values(settings)) {
      expect([label.title, label.description]).toEqual([expect.any(String), expect.any(String)]);
    }
  });
});
