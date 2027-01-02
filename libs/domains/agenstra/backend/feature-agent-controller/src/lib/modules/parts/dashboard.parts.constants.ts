import { AgenstraActionCenterGateway } from '../../action-center/agenstra-action-center.gateway';
import { AgenstraActionCenterRegistrar } from '../../action-center/agenstra-action-center.registrar';
import { AgenstraWorkspacesActionSource } from '../../action-center/agenstra-workspaces.action-source';
import { AdminActionCenterController } from '../../controllers/admin-action-center.controller';
import { AdminOverviewController } from '../../controllers/admin-overview.controller';
import { UserChatSessionReadStateEntity } from '../../entities/user-chat-session-read-state.entity';
import { UserEnvironmentReadStateEntity } from '../../entities/user-environment-read-state.entity';
import { StatusGateway } from '../../gateways/status.gateway';
import { AdminOverviewRepository } from '../../repositories/admin-overview.repository';
import { TicketAutomationRunsStatusRepository } from '../../repositories/ticket-automation-runs-status.repository';
import { UserChatSessionReadStateRepository } from '../../repositories/user-chat-session-read-state.repository';
import { UserEnvironmentReadStateRepository } from '../../repositories/user-environment-read-state.repository';
import { AdminOverviewService } from '../../services/admin-overview.service';
import { AgentConsoleStatusRealtimeService } from '../../services/agent-console-status-realtime.service';
import { AgentConsoleStatusService } from '../../services/agent-console-status.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `dashboard` adds to the module. */
export const DASHBOARD_PARTS: ModuleParts = {
  entities: [UserChatSessionReadStateEntity, UserEnvironmentReadStateEntity],
  controllers: [AdminOverviewController, AdminActionCenterController],
  providers: [
    AdminOverviewRepository,
    AdminOverviewService,
    AgentConsoleStatusRealtimeService,
    AgentConsoleStatusService,
    UserChatSessionReadStateRepository,
    UserEnvironmentReadStateRepository,
    TicketAutomationRunsStatusRepository,
    StatusGateway,
    AgenstraActionCenterGateway,
    AgenstraWorkspacesActionSource,
    AgenstraActionCenterRegistrar,
  ],
};
