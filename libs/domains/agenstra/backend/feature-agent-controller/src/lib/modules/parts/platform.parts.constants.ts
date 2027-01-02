import { AgenstraMetricsCollectorService } from '../../services/agenstra-metrics-collector.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `platform` adds to the module. */
export const PLATFORM_PARTS: ModuleParts = {
  providers: [AgenstraMetricsCollectorService],
};
