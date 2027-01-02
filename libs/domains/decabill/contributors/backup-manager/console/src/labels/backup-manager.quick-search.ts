import { modulePage, moduleServiceTab } from '@forepath/decabill/frontend/util-contributor-host';
import type { ContributorQuickSearchKinds } from '@forepath/shared/frontend/util-contributor-ui';

import { BACKUP_TARGETS_PAGE_ID, BACKUPS_PAGE_ID, BACKUPS_TAB_ID } from '../constants/backup-manager.constants';

/** Backup plans and targets in the quick search. */
export const backupQuickSearchKinds = (): ContributorQuickSearchKinds => ({
  'backup-manager.plan': {
    label: $localize`:@@backup-manager-navBackups:Backups`,
    icon: 'archive',
    link: moduleServiceTab(BACKUPS_TAB_ID, BACKUPS_PAGE_ID),
  },
  'backup-manager.target': {
    label: $localize`:@@backup-manager-navTargets:Backup targets`,
    icon: 'device-hdd',
    link: modulePage(BACKUP_TARGETS_PAGE_ID),
  },
});
