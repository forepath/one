import { customerRecords, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';

import { CONTAINER_MANAGER_MODULE_KEY } from './constants/container-manager.constants';
import { SWARM_NAVIGATION_ENTRY_ID } from './constants/container-swarm.constants';
import { ContainerSwarmEntity } from './entities/container-swarm.entity';

/** Docker swarms of the quick search, with the conditions of their list routes. */
export const CONTAINER_QUICK_SEARCH: readonly QuickSearchSource[] = customerRecords({
  type: `${CONTAINER_MANAGER_MODULE_KEY}.swarm`,
  page: SWARM_NAVIGATION_ENTRY_ID,
  scope: 'subscriptions',
  entity: ContainerSwarmEntity,
  alias: 'swarm',
  select: { id: 'swarm.id', title: 'swarm.name' },
  columns: ['swarm.name'],
  orderBy: 'swarm.updated_at',
});
