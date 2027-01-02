import { PROVISIONED_SERVER_LISTENERS } from '@agenstra/provisioning-api';
import { WORKSPACE_LISTENERS } from '@agenstra/workspaces-api';
import { defineAgenstraArea } from '@forepath/agenstra/backend/util-contributor-host';
import type { Registration } from '@forepath/shared/backend/util-contributors';

import { StatisticsModule } from '../modules/statistics.module';
import { AgenstraSearchModule } from '../search/agenstra-search.module';

import { SearchOfWorkspacesService } from './search-of-workspaces.service';
import { StatisticsOfServersService } from './statistics-of-servers.service';
import { StatisticsOfWorkspacesService } from './statistics-of-workspaces.service';

/**
 * What areas whose code is still in this library add to workspaces and their servers. Each of them becomes the root
 * file of its area when the area moves out. The order is part of the behaviour: statistics hear of a change before the
 * search.
 */
export const AREAS_WITH_WORKSPACE_HOOKS: readonly Registration[] = [
  defineAgenstraArea({
    key: 'statistics',
    imports: [StatisticsModule],
    contributes: [
      WORKSPACE_LISTENERS(StatisticsOfWorkspacesService),
      PROVISIONED_SERVER_LISTENERS(StatisticsOfServersService),
    ],
  }),
  defineAgenstraArea({
    key: 'search',
    imports: [AgenstraSearchModule],
    contributes: [WORKSPACE_LISTENERS(SearchOfWorkspacesService)],
  }),
];
