import { CONSOLE_SESSIONS, NOTICE_RULES } from '@agenstra/notifications-api';
import * as workspaces from '@agenstra/workspaces-api';
import {
  AGENT_MANAGER,
  ATLASSIAN_CONNECTIONS,
  CONFIGURATION_NOTICES,
  ENVIRONMENT_FILES,
  IMPORT_MARKERS,
  KNOWLEDGE_TREE,
  SEARCH_INDEX,
  TICKETS,
  WORKSPACES,
  WORKSPACE_ACCESS,
  WORKSPACE_ENVIRONMENTS,
  type WorkspaceAccessApi,
  type WorkspacesApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { UpdatesRedisStore } from '@forepath/shared/backend';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import {
  type ExistingProvider,
  type FactoryProvider,
  Global,
  Module,
  type Type,
  type ValueProvider,
} from '@nestjs/common';

import { AgenstraUpdatesModule } from '../modules/agenstra-updates.module';
import { ClientsModule } from '../modules/clients.module';
import { ContextImportModule } from '../modules/context-import.module';
import { AGENSTRA_NOTICE_RULES } from '../notifications/agenstra-notice-rules.constants';
import { ConfigurationNoticesService } from '../notifications/platform/configuration-notices.service';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import { AgenstraSearchModule } from '../search/agenstra-search.module';
import { AtlassianSiteConnectionService } from '../services/atlassian-site-connection.service';
import { ClientAgentFileSystemProxyService } from '../services/client-agent-file-system-proxy.service';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';
import { ExternalImportSyncMarkerService } from '../services/external-import-sync-marker.service';
import { KnowledgeTreeService } from '../services/knowledge-tree.service';
import { TicketsService } from '../services/tickets.service';

import { ConsoleSessionsService } from './console-sessions.service';

/** The compiler checks that the service offers everything that the host API promises. */
const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
/** Contributors use the names of the host API, the area has shorter ones of its own. */
const WORKSPACE_ACCESS_FOR_CONTRIBUTORS: FactoryProvider<WorkspaceAccessApi> = {
  provide: WORKSPACE_ACCESS,
  inject: [workspaces.WORKSPACE_ACCESS],
  useFactory: (access: workspaces.WorkspaceAccessApi) => ({
    ensureManagementAccess: (clientId, request) => access.ensureManagementAccess(clientId, request),
    ensureAdministrator: (request) => access.ensureAdministrator(request),
    findUserId: (request) => access.getUserId(request),
  }),
};
const WORKSPACES_FOR_CONTRIBUTORS: FactoryProvider<WorkspacesApi> = {
  provide: WORKSPACES,
  inject: [workspaces.WORKSPACES],
  useFactory: (records: workspaces.WorkspacesApi) => ({ findAllIds: () => records.listIds() }),
};
const PLATFORM = [
  offer(TICKETS, TicketsService),
  offer(KNOWLEDGE_TREE, KnowledgeTreeService),
  offer(IMPORT_MARKERS, ExternalImportSyncMarkerService),
  offer(ATLASSIAN_CONNECTIONS, AtlassianSiteConnectionService),
  WORKSPACE_ACCESS_FOR_CONTRIBUTORS,
  WORKSPACES_FOR_CONTRIBUTORS,
  offer(WORKSPACE_ENVIRONMENTS, ClientAgentProxyService),
  { provide: AGENT_MANAGER, useExisting: workspaces.ENVIRONMENT_REQUESTS },
  offer(ENVIRONMENT_FILES, ClientAgentFileSystemProxyService),
  offer(CONFIGURATION_NOTICES, ConfigurationNoticesService),
  offer(SEARCH_INDEX, AgenstraSearchIndexService),
  offer(CONSOLE_SESSIONS, ConsoleSessionsService),
];
/** The area `workspaces` writes the states of the agent managers there, the page for updates reads them. */
const STATES = { provide: workspaces.MANAGER_STATE_STORE, useExisting: UpdatesRedisStore };
const RULES: ValueProvider = { provide: NOTICE_RULES, useValue: AGENSTRA_NOTICE_RULES };

/** What the agent controller offers to contributors and areas: only tokens of the host API and of the api parts. */
@Global()
@Module({
  imports: [ClientsModule, ContextImportModule, AgenstraSearchModule, AgenstraUpdatesModule],
  providers: [ConfigurationNoticesService, ...PLATFORM, STATES, RULES],
  exports: [...PLATFORM, STATES, RULES].map(({ provide }) => provide),
})
export class ContributorPlatformModule {}
