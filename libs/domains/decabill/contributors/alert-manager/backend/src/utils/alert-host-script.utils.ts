import { ALERT_HOST_METRICS_MARKER } from '../constants/alert-host-script.constants';
import type { AlertHostSample } from '../types/alert-host-sample.types';

const FIELDS: Readonly<Record<string, keyof AlertHostSample>> = {
  cpu: 'cpuPercent',
  cpu_ticks: 'cpuTicks',
  cpu_idle_ticks: 'cpuIdleTicks',
  load1: 'load1',
  load5: 'load5',
  load15: 'load15',
  memory_used: 'memoryUsedBytes',
  memory_total: 'memoryTotalBytes',
  disk_used: 'diskUsedBytes',
  disk_total: 'diskTotalBytes',
  network_rx: 'networkRxBytes',
  network_tx: 'networkTxBytes',
  uptime: 'uptimeSeconds',
};

/** Values of the script; null when the output is not usable. Unknown lines and values out of range are ignored. */
export function parseHostMetrics(stdout: string, now: Date): AlertHostSample | null {
  const start = stdout.indexOf(ALERT_HOST_METRICS_MARKER);

  if (start < 0) return null;

  const snapshot: AlertHostSample = { at: now.getTime() };

  for (const line of stdout.slice(start).split('\n').slice(1, 40)) {
    const match = /^([a-z0-9_]+)=(\d{1,20}(?:\.\d{1,6})?)$/.exec(line.trim());
    const field = match ? FIELDS[match[1] ?? ''] : undefined;
    const value = Number(match?.[2]);

    if (!field || !Number.isFinite(value) || (field === 'cpuPercent' && value > 100)) continue;

    snapshot[field] = value;
  }

  return Object.keys(snapshot).length > 1 ? snapshot : null;
}

/**
 * CPU usage over the whole time since the previous reading: the two seconds of the script alone miss long load and catch
 * short peaks. Unchanged without comparable counters (first reading, server restarted).
 */
export function withAverageCpu(current: AlertHostSample, previous: AlertHostSample | undefined): AlertHostSample {
  const ticks = (current.cpuTicks ?? NaN) - (previous?.cpuTicks ?? NaN);
  const idle = (current.cpuIdleTicks ?? NaN) - (previous?.cpuIdleTicks ?? NaN);

  if (!(ticks > 0) || !(idle >= 0) || idle > ticks) return current;

  return { ...current, cpuPercent: Math.round((1 - idle / ticks) * 10_000) / 100 };
}
