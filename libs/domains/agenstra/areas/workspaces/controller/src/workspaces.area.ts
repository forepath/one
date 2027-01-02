import { AGENSTRA_EVENTS } from '@agenstra/notifications-api';
import {
  AGENT_MANAGER,
  AGENT_MANAGER_SOCKETS,
  AGENT_MANAGER_STATES,
  ENVIRONMENT_REQUESTS,
  WORKSPACE_ACCESS,
  WORKSPACE_ADMINISTRATION,
  WORKSPACE_AGENTS,
  WORKSPACE_ISOLATION,
  WORKSPACES,
} from '@agenstra/workspaces-api';
import { defineAgenstraArea } from '@forepath/agenstra/backend/util-contributor-host';
import {
  ClientAgentCredentialEntity,
  ClientAgentCredentialsRepository,
  ClientEntity,
  ClientUserEntity,
  ClientUsersRepository,
  ClientUsersService,
  OidcClientCredentialsService,
  UserEntity,
  UsersRepository,
} from '@forepath/identity/backend';
import { provideApi } from '@forepath/shared/backend/util-contributors';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AgentManagerClient } from './clients/agent-manager.client';
import { WORKSPACES_LIVE } from './constants/workspaces-live.constants';
import { WORKSPACES_SETTINGS } from './constants/workspaces.settings';
import { ClientIsolationController } from './controllers/client-isolation.controller';
import { ClientUsersController } from './controllers/client-users.controller';
import { ClientsController } from './controllers/clients.controller';
import { ClientIsolationSnapshotEntity } from './entities/client-isolation-snapshot.entity';
import { ClientAgentMembershipAccess } from './guards/client-agent-membership.access';
import { isolationCapabilitiesJob } from './jobs/isolation-capabilities.job';
import { ClientIsolationSnapshotsRepository } from './repositories/client-isolation-snapshots.repository';
import { ClientsRepository } from './repositories/clients.repository';
import { AgentManagerInstanceScrapeService } from './services/agent-manager-instance-scrape.service';
import { AgentManagerRequestsService } from './services/agent-manager-requests.service';
import { AgentManagerSocketsService } from './services/agent-manager-sockets.service';
import { ClientAgentMembershipService } from './services/client-agent-membership.service';
import { IsolationObservationsService } from './services/isolation-observations.service';
import { IsolationPlansService } from './services/isolation-plans.service';
import { IsolationSummariesService } from './services/isolation-summaries.service';
import { WorkspaceAccessService } from './services/workspace-access.service';
import { WorkspaceAnswersService } from './services/workspace-answers.service';
import { WorkspaceChangesService } from './services/workspace-changes.service';
import { WorkspaceCredentialsService } from './services/workspace-credentials.service';
import { WorkspaceHooksService } from './services/workspace-hooks.service';
import { WorkspaceHostService } from './services/workspace-host.service';
import { WorkspaceListService } from './services/workspace-list.service';
import { WorkspacesService } from './services/workspaces.service';

export default defineAgenstraArea({
  key: 'workspaces',
  // The application also offers `SEARCH_INDEX` and `MANAGER_STATE_STORE`
  requires: [AGENSTRA_EVENTS],
  provides: [
    provideApi(WORKSPACES, WorkspacesService),
    provideApi(WORKSPACE_ACCESS, WorkspaceAccessService),
    provideApi(WORKSPACE_ADMINISTRATION, WorkspaceChangesService),
    provideApi(WORKSPACE_AGENTS, ClientAgentMembershipService),
    provideApi(WORKSPACE_ISOLATION, IsolationPlansService),
    provideApi(AGENT_MANAGER, AgentManagerClient),
    provideApi(AGENT_MANAGER_SOCKETS, AgentManagerSocketsService),
    provideApi(AGENT_MANAGER_STATES, AgentManagerInstanceScrapeService),
    provideApi(ENVIRONMENT_REQUESTS, AgentManagerRequestsService),
  ],
  settings: WORKSPACES_SETTINGS,
  entities: [ClientIsolationSnapshotEntity],
  queueJobs: [isolationCapabilitiesJob],
  // The tables of accounts and memberships belong to the identity library
  imports: [TypeOrmModule.forFeature([ClientEntity, ClientUserEntity, ClientAgentCredentialEntity, UserEntity])],
  live: [WORKSPACES_LIVE],
  controllers: [ClientsController, ClientUsersController, ClientIsolationController],
  providers: [
    ClientUsersRepository,
    ClientUsersService,
    UsersRepository,
    ClientAgentCredentialsRepository,
    OidcClientCredentialsService,
    ClientsRepository,
    ClientIsolationSnapshotsRepository,
    WorkspaceListService,
    WorkspaceAnswersService,
    WorkspaceCredentialsService,
    WorkspaceHooksService,
    WorkspaceHostService,
    IsolationObservationsService,
    IsolationSummariesService,
    // Agent routes of every controller in the application only reach agents of the workspace in the address
    { provide: APP_INTERCEPTOR, useClass: ClientAgentMembershipAccess },
  ],
});
