import { ClientAgentEgressController } from '../../controllers/client-agent-egress.controller';
import { EgressEventIngestCursorEntity } from '../../entities/egress-event-ingest-cursor.entity';
import { EgressEventsIngestService } from '../../services/egress-events-ingest.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `egress` adds to the module. */
export const EGRESS_PARTS: ModuleParts = {
  entities: [EgressEventIngestCursorEntity],
  controllers: [ClientAgentEgressController],
  providers: [EgressEventsIngestService],
  exports: [EgressEventsIngestService],
};
