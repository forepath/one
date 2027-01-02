import { APP_INTERCEPTOR } from '@nestjs/core';

import { AgentManagerClient } from '../../clients/agent-manager.client';
import { ClientIsolationController } from '../../controllers/client-isolation.controller';
import { ClientUsersController } from '../../controllers/client-users.controller';
import { ClientsController } from '../../controllers/clients.controller';
import { ClientIsolationSnapshotEntity } from '../../entities/client-isolation-snapshot.entity';
import { ClientAgentMembershipInterceptor } from '../../interceptors/client-agent-membership.interceptor';
import { ClientsRepository } from '../../repositories/clients.repository';
import { AgentManagerRequestsService } from '../../services/agent-manager-requests.service';
import { ClientAgentMembershipService } from '../../services/client-agent-membership.service';
import { ClientIsolationService } from '../../services/client-isolation.service';
import { ClientsService } from '../../services/clients.service';
import { WorkspaceAccessService } from '../../services/workspace-access.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `workspaces` adds to the module. */
export const WORKSPACES_PARTS: ModuleParts = {
  entities: [ClientIsolationSnapshotEntity],
  controllers: [ClientsController, ClientUsersController, ClientIsolationController],
  providers: [
    ClientsService,
    ClientAgentMembershipService,
    // Agent routes of every controller only reach agents of the addressed workspace.
    { provide: APP_INTERCEPTOR, useClass: ClientAgentMembershipInterceptor },
    ClientsRepository,
    WorkspaceAccessService,
    AgentManagerClient,
    AgentManagerRequestsService,
    ClientIsolationService,
  ],
  exports: [
    ClientsService,
    ClientsRepository,
    WorkspaceAccessService,
    AgentManagerRequestsService,
    ClientIsolationService,
  ],
};
