import { AgentsEgressController } from '../../controllers/agents-egress.controller';
import { AgentEgressEventEntity } from '../../entities/agent-egress-event.entity';
import { AgentEgressEventsRepository } from '../../repositories/agent-egress-events.repository';
import { AgentEgressEventsCollectorService } from '../../services/agent-egress-events-collector.service';
import { AgentEgressService } from '../../services/agent-egress.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `egress` adds to the module. */
export const EGRESS_PARTS: ModuleParts = {
  entities: [AgentEgressEventEntity],
  controllers: [AgentsEgressController],
  providers: [AgentEgressService, AgentEgressEventsRepository, AgentEgressEventsCollectorService],
  exports: [AgentEgressService],
};
