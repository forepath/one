import { WORKSPACE_DETAILS, WORKSPACE_LISTENERS, WORKSPACE_REMOVERS } from '@agenstra/workspaces-api';
import { defineAgenstraArea } from '@forepath/agenstra/backend/util-contributor-host';
import type { Registration } from '@forepath/shared/backend/util-contributors';

import { ClientsModule } from '../modules/clients.module';
import { StatisticsModule } from '../modules/statistics.module';
import { AgenstraSearchModule } from '../search/agenstra-search.module';

import { SearchOfWorkspacesService } from './search-of-workspaces.service';
import { ServersOfWorkspacesService } from './servers-of-workspaces.service';
import { StatisticsOfWorkspacesService } from './statistics-of-workspaces.service';

/**
 * What areas whose code is still in this library add to workspaces. Each of them becomes the root file of its area when
 * the area moves out. The order is part of the behaviour: statistics hear of a change before the search.
 */
export const AREAS_WITH_WORKSPACE_HOOKS: readonly Registration[] = [
  defineAgenstraArea({
    key: 'provisioning',
    imports: [ClientsModule],
    contributes: [WORKSPACE_DETAILS(ServersOfWorkspacesService), WORKSPACE_REMOVERS(ServersOfWorkspacesService)],
  }),
  defineAgenstraArea({
    key: 'statistics',
    imports: [StatisticsModule],
    contributes: [WORKSPACE_LISTENERS(StatisticsOfWorkspacesService)],
  }),
  defineAgenstraArea({
    key: 'search',
    imports: [AgenstraSearchModule],
    contributes: [WORKSPACE_LISTENERS(SearchOfWorkspacesService)],
  }),
];
