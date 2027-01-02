import { CONSOLE_SESSIONS, NOTICE_RULES } from '@agenstra/notifications-api';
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
} from '@forepath/agenstra/backend/util-contributor-host';
import type { AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type ExistingProvider, Global, Module, type Type, type ValueProvider } from '@nestjs/common';

import { ClientsModule } from '../modules/clients.module';
import { ContextImportModule } from '../modules/context-import.module';
import { AGENSTRA_NOTICE_RULES } from '../notifications/agenstra-notice-rules.constants';
import { ConfigurationNoticesService } from '../notifications/platform/configuration-notices.service';
import { ClientsRepository } from '../repositories/clients.repository';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import { AgenstraSearchModule } from '../search/agenstra-search.module';
import { AgentManagerRequestsService } from '../services/agent-manager-requests.service';
import { AtlassianSiteConnectionService } from '../services/atlassian-site-connection.service';
import { ClientAgentFileSystemProxyService } from '../services/client-agent-file-system-proxy.service';
import { ClientAgentProxyService } from '../services/client-agent-proxy.service';
import { ExternalImportSyncMarkerService } from '../services/external-import-sync-marker.service';
import { KnowledgeTreeService } from '../services/knowledge-tree.service';
import { TicketsService } from '../services/tickets.service';
import { WorkspaceAccessService } from '../services/workspace-access.service';

import { ConsoleSessionsService } from './console-sessions.service';

/** The compiler checks that the service offers everything that the host API promises. */
const offer = <T>(token: AreaToken<T>, service: Type<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
const PLATFORM = [
  offer(TICKETS, TicketsService),
  offer(KNOWLEDGE_TREE, KnowledgeTreeService),
  offer(IMPORT_MARKERS, ExternalImportSyncMarkerService),
  offer(ATLASSIAN_CONNECTIONS, AtlassianSiteConnectionService),
  offer(WORKSPACE_ACCESS, WorkspaceAccessService),
  offer(WORKSPACES, ClientsRepository),
  offer(WORKSPACE_ENVIRONMENTS, ClientAgentProxyService),
  offer(AGENT_MANAGER, AgentManagerRequestsService),
  offer(ENVIRONMENT_FILES, ClientAgentFileSystemProxyService),
  offer(CONFIGURATION_NOTICES, ConfigurationNoticesService),
  offer(SEARCH_INDEX, AgenstraSearchIndexService),
  offer(CONSOLE_SESSIONS, ConsoleSessionsService),
];
const RULES: ValueProvider = { provide: NOTICE_RULES, useValue: AGENSTRA_NOTICE_RULES };

/** What the agent controller offers to contributors and areas: only tokens of the host API and of the api parts. */
@Global()
@Module({
  imports: [ClientsModule, ContextImportModule, AgenstraSearchModule],
  providers: [ConfigurationNoticesService, ...PLATFORM, RULES],
  exports: [...PLATFORM, RULES].map(({ provide }) => provide),
})
export class ContributorPlatformModule {}
