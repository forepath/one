import type { AddonNavigationEntryDefinition } from '@forepath/decabill/backend/util-contributor-host';

import {
  BACKUP_DISPLAY_NAME,
  BACKUP_NAVIGATION_ENTRY_ID,
  BACKUP_NAVIGATION_ICON,
  BACKUP_TARGETS_ENTRY_ID,
  BACKUP_TARGETS_ICON,
} from './backup-manager.constants';

const BACKUPS = {
  id: BACKUP_NAVIGATION_ENTRY_ID,
  label: BACKUP_DISPLAY_NAME,
  icon: BACKUP_NAVIGATION_ICON,
  order: 95,
} as const;
const TARGETS = { id: BACKUP_TARGETS_ENTRY_ID, label: 'Backup targets', icon: BACKUP_TARGETS_ICON, order: 96 } as const;

/** Backups and targets of a customer, and those of all customers for administrators. */
export const BACKUP_PAGES: readonly AddonNavigationEntryDefinition[] = [
  { ...BACKUPS, area: 'customer' },
  { ...TARGETS, area: 'customer' },
  { ...BACKUPS, area: 'admin' },
  { ...TARGETS, area: 'admin' },
];
