import { ClientAgentAutonomyDirectoryController } from '../../controllers/client-agent-autonomy-directory.controller';
import { ClientAgentAutonomyController } from '../../controllers/client-agent-autonomy.controller';
import { TicketAutomationController } from '../../controllers/ticket-automation.controller';
import { TicketsController } from '../../controllers/tickets.controller';
import { ClientAgentAutonomyEntity } from '../../entities/client-agent-autonomy.entity';
import { TicketActivityEntity } from '../../entities/ticket-activity.entity';
import { TicketAutomationLeaseEntity } from '../../entities/ticket-automation-lease.entity';
import { TicketAutomationRunStepEntity } from '../../entities/ticket-automation-run-step.entity';
import { TicketAutomationRunEntity } from '../../entities/ticket-automation-run.entity';
import { TicketAutomationEntity } from '../../entities/ticket-automation.entity';
import { TicketBodyGenerationSessionEntity } from '../../entities/ticket-body-generation-session.entity';
import { TicketCommentEntity } from '../../entities/ticket-comment.entity';
import { TicketEntity } from '../../entities/ticket.entity';
import { TicketsBoardGateway } from '../../gateways/tickets-board.gateway';
import { AutonomousRunOrchestratorService } from '../../services/autonomous-run-orchestrator.service';
import { ClientAgentAutonomyService } from '../../services/client-agent-autonomy.service';
import { TicketAutomationChatSyncService } from '../../services/ticket-automation-chat-sync.service';
import { TicketAutomationService } from '../../services/ticket-automation.service';
import { TicketBoardRealtimeService } from '../../services/ticket-board-realtime.service';
import { TicketsService } from '../../services/tickets.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `tickets` adds to the module. */
export const TICKETS_PARTS: ModuleParts = {
  entities: [
    TicketEntity,
    TicketCommentEntity,
    TicketActivityEntity,
    TicketBodyGenerationSessionEntity,
    TicketAutomationEntity,
    TicketAutomationRunEntity,
    TicketAutomationLeaseEntity,
    TicketAutomationRunStepEntity,
    ClientAgentAutonomyEntity,
  ],
  controllers: [
    TicketsController,
    TicketAutomationController,
    ClientAgentAutonomyController,
    ClientAgentAutonomyDirectoryController,
  ],
  providers: [
    TicketsService,
    TicketAutomationService,
    ClientAgentAutonomyService,
    AutonomousRunOrchestratorService,
    TicketBoardRealtimeService,
    TicketAutomationChatSyncService,
    TicketsBoardGateway,
  ],
  exports: [TicketsService, AutonomousRunOrchestratorService],
};
