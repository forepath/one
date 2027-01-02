import type { ContainerManagerResourceStatsDto } from '../../dto/container-manager.dto';

import { count, parsePercent, splitPair } from './docker-output.utils';

/** One `docker stats --format json` row → resource stats. */
export function mapStatsRow(row: Record<string, unknown>): ContainerManagerResourceStatsDto {
  const [memoryUsageBytes, memoryLimitBytes] = splitPair(row['MemUsage']);
  const [blockReadBytes, blockWriteBytes] = splitPair(row['BlockIO']);
  const [networkRxBytes, networkTxBytes] = splitPair(row['NetIO']);

  return {
    cpuPercent: parsePercent(row['CPUPerc'] ?? row['cpu_percent']),
    memoryUsageBytes,
    memoryLimitBytes,
    memoryPercent: parsePercent(row['MemPerc'] ?? row['memory_percent']),
    blockReadBytes,
    blockWriteBytes,
    networkRxBytes,
    networkTxBytes,
    pids: count(row['PIDs']),
  };
}
