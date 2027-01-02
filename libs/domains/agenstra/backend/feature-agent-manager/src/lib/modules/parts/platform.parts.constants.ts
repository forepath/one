import { InstanceStatusController } from '../../controllers/instance-status.controller';
import { AgenstraManagerMetricsCollectorService } from '../../services/agenstra-manager-metrics-collector.service';
import { InstanceStatusService } from '../../services/instance-status.service';
import { WaitingLinesService } from '../../services/waiting-lines.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `platform` adds to the module. */
export const PLATFORM_PARTS: ModuleParts = {
  controllers: [InstanceStatusController],
  providers: [AgenstraManagerMetricsCollectorService, InstanceStatusService, WaitingLinesService],
  exports: [WaitingLinesService],
};
