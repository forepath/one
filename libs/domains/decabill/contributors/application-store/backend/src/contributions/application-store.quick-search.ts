import { customerRecords, itemOf, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';

import { APP_STORE_INSTALLATIONS_ENTRY_ID, APP_STORE_MODULE_KEY } from '../constants/application-store.constants';
import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';

/** Installed applications of the quick search; never their settings or secrets. */
export const APP_STORE_QUICK_SEARCH: readonly QuickSearchSource[] = customerRecords({
  type: `${APP_STORE_MODULE_KEY}.installation`,
  page: APP_STORE_INSTALLATIONS_ENTRY_ID,
  scope: 'applications',
  entity: AppStoreInstallationEntity,
  alias: 'installation',
  select: {
    id: 'installation.id',
    title: 'installation.name',
    subtitle: 'installation.app',
    ...itemOf('installation'),
    swarmId: 'installation.swarm_id',
  },
  columns: ['installation.name', 'installation.app'],
  orderBy: 'installation.updated_at',
});
