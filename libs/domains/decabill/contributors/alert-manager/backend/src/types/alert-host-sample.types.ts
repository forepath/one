import type { HostMetricsSnapshot } from '@forepath/decabill/shared/util-node-agent-protocol';

/** With the CPU counters since boot, for the average between two readings. */
export interface AlertHostSample extends HostMetricsSnapshot {
  cpuTicks?: number;
  cpuIdleTicks?: number;
}

/** A stored reading. */
export interface AlertCollectedSample {
  collectedAt: Date;
  metrics: HostMetricsSnapshot;
}
