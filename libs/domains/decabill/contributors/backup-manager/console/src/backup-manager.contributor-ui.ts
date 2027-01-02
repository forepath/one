import type { Routes } from '@angular/router';
import { defineDecabillContributorUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';

import {
  BACKUP_MODULE_KEY,
  BACKUP_TARGETS_PAGE_ID,
  BACKUPS_ADMIN_ROUTE_DATA_KEY,
  BACKUPS_PAGE_ID,
  BACKUPS_TAB_ID,
} from './constants/backup-manager.constants';
import { backupNotices } from './labels/backup-manager.notices';
import { backupQuickSearchKinds } from './labels/backup-manager.quick-search';
import { BACKUP_SETTING_LABELS } from './labels/backup-settings.labels';

const admin = { [BACKUPS_ADMIN_ROUTE_DATA_KEY]: true };
const loadBackupRoutes = async (data?: Record<string, unknown>): Promise<Routes> => [
  { path: '', component: (await import('./pages/backups-page/backups-page.component')).BackupsPageComponent, data },
];
const loadTargetRoutes = async (data?: Record<string, unknown>): Promise<Routes> => [
  {
    path: '',
    component: (await import('./pages/backup-targets-page/backup-targets-page.component')).BackupTargetsPageComponent,
    data,
  },
];

/** Backups: the service tab, and the pages with all backups and the backup targets for customers and administrators. */
export default defineDecabillContributorUi({
  key: BACKUP_MODULE_KEY,
  displayName: () => $localize`:@@backup-manager-navBackups:Backups`,
  state: () =>
    import('./constants/backup-manager-state.constants').then(({ BACKUP_MANAGER_STATE }) => BACKUP_MANAGER_STATE),
  labels: { settings: BACKUP_SETTING_LABELS },
  notices: backupNotices,
  quickSearch: backupQuickSearchKinds,
  routes: [
    {
      id: BACKUPS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@backup-manager-navBackups:Backups`,
      title: () => $localize`:@@backup-manager-navBackupsTitle:Backups and restores of your services`,
      load: () => loadBackupRoutes(),
    },
    {
      id: BACKUPS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@backup-manager-navBackups:Backups`,
      title: () => $localize`:@@backup-manager-navAdminBackupsTitle:Backups and restores of all customers`,
      load: () => loadBackupRoutes(admin),
    },
    {
      id: BACKUP_TARGETS_PAGE_ID,
      area: 'customer',
      label: () => $localize`:@@backup-manager-navTargets:Backup targets`,
      title: () => $localize`:@@backup-manager-navTargetsTitle:Where your backups are stored`,
      load: () => loadTargetRoutes(),
    },
    {
      id: BACKUP_TARGETS_PAGE_ID,
      area: 'admin',
      label: () => $localize`:@@backup-manager-navTargets:Backup targets`,
      title: () => $localize`:@@backup-manager-navAdminTargetsTitle:Backup targets of all customers`,
      load: () => loadTargetRoutes(admin),
    },
  ],
  contributes: [
    serviceTabUi({
      id: BACKUPS_TAB_ID,
      label: () => $localize`:@@backup-manager-navBackups:Backups`,
      load: () => import('./components/backups-tab/backups-tab.component').then((module) => module.BackupsTabComponent),
    }),
  ],
});
