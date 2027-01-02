import { ClientStatisticsController } from '../../controllers/client-statistics.controller';
import { StatisticsController } from '../../controllers/statistics.controller';
import { StatisticsAgentSyncService } from '../../services/statistics-agent-sync.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `statistics` adds to the module. */
export const STATISTICS_PARTS: ModuleParts = {
  controllers: [ClientStatisticsController, StatisticsController],
  providers: [StatisticsAgentSyncService],
};
