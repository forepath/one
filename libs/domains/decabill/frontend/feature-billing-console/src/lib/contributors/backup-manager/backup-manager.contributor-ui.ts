import type { ContributorUiModule } from '../contributor-ui.types';

import { BACKUP_SETTING_LABELS } from './backup-manager-settings-labels';
import {
  BACKUP_TARGETS_PAGE_ID,
  BACKUPS_ADMIN_ROUTE_DATA_KEY,
  BACKUPS_PAGE_ID,
  BACKUPS_TAB_ID,
} from './backup-manager.constants';
import { backupNotificationPresenters } from './backup-manager.notifications';
import { backupQuickSearchKinds } from './backup-manager.quick-search';
import { BackupTargetsPageComponent } from './backup-targets-page/backup-targets-page.component';
import { BackupsPageComponent } from './backups-page/backups-page.component';
import { BackupsTabComponent } from './backups-tab/backups-tab.component';

const admin = { [BACKUPS_ADMIN_ROUTE_DATA_KEY]: true };

/**
 * Console side of the Backups add-on: the service tab "Backups", the pages with all backups and the backup targets for
 * customers and admins, setting labels and notifications.
 */
export const backupManagerContributorUi: ContributorUiModule = {
  quickSearchKinds: backupQuickSearchKinds,
  tabComponents: { [BACKUPS_TAB_ID]: BackupsTabComponent },
  tabLabels: () => ({ [BACKUPS_TAB_ID]: $localize`:@@decabillNotifications-sourceBackups:Backups` }),
  pages: {
    [BACKUPS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureBackups-navBackups:Backups`,
        title: $localize`:@@featureBackups-navBackupsTitle:Backups and restores of your services`,
        routes: [{ path: '', component: BackupsPageComponent }],
      },
      {
        area: 'admin',
        label: $localize`:@@featureBackups-navBackups:Backups`,
        title: $localize`:@@featureBackups-navAdminBackupsTitle:Backups and restores of all customers`,
        routes: [{ path: '', component: BackupsPageComponent, data: admin }],
      },
    ],
    [BACKUP_TARGETS_PAGE_ID]: [
      {
        area: 'customer',
        label: $localize`:@@featureBackups-navTargets:Backup targets`,
        title: $localize`:@@featureBackups-navTargetsTitle:Where your backups are stored`,
        routes: [{ path: '', component: BackupTargetsPageComponent }],
      },
      {
        area: 'admin',
        label: $localize`:@@featureBackups-navTargets:Backup targets`,
        title: $localize`:@@featureBackups-navAdminTargetsTitle:Backup targets of all customers`,
        routes: [{ path: '', component: BackupTargetsPageComponent, data: admin }],
      },
    ],
  },
  settingLabels: BACKUP_SETTING_LABELS,
  notificationPresenters: backupNotificationPresenters,
  notificationSources: () => ({ 'backup-manager': $localize`:@@decabillNotifications-sourceBackups:Backups` }),
};
