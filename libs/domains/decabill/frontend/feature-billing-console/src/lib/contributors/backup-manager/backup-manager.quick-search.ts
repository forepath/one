import type { ModuleQuickSearchKinds } from '../../quick-search/quick-search-kinds.types';
import { modulePage, moduleServiceTab } from '../module-quick-search-links';

import { BACKUP_TARGETS_PAGE_ID, BACKUPS_PAGE_ID, BACKUPS_TAB_ID } from './backup-manager.constants';

/** Backup plans and targets in the quick search. */
export const backupQuickSearchKinds = (): ModuleQuickSearchKinds => ({
  'backup-manager.plan': {
    label: $localize`:@@featureBackups-navBackups:Backups`,
    icon: 'archive',
    link: moduleServiceTab(BACKUPS_TAB_ID, BACKUPS_PAGE_ID),
  },
  'backup-manager.target': {
    label: $localize`:@@featureBackups-navTargets:Backup targets`,
    icon: 'device-hdd',
    link: modulePage(BACKUP_TARGETS_PAGE_ID),
  },
});
