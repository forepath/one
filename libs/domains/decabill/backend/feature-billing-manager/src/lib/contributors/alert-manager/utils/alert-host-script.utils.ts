import type { HostMetricsSnapshot } from '@forepath/decabill/shared/util-node-agent-protocol';

const MARKER = 'DECABILL_HOST_METRICS';

/** Reads counters of the kernel only (no tools to install, nothing is written). Values as `key=value` lines. */
export const ALERT_HOST_METRICS_SCRIPT = `#!/bin/sh
export LC_ALL=C PATH="$PATH:/usr/sbin:/usr/bin:/sbin:/bin"
cpu() { awk '/^cpu /{t=0; for (i=2; i<=9; i++) t+=$i; print t, $5+$6}' /proc/stat; }
a=$(cpu); sleep 2; b=$(cpu)
echo ${MARKER}
echo "$b" | awk '{printf "cpu_ticks=%.0f\\n", $1; printf "cpu_idle_ticks=%.0f\\n", $2}'
echo "$a $b" | awk '{d=$3-$1; if (d>0) printf "cpu=%.2f\\n", (1-($4-$2)/d)*100}'
awk '{print "load1=" $1; print "load5=" $2; print "load15=" $3}' /proc/loadavg
awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} END{if (t>0) {printf "memory_total=%.0f\\n", t*1024; printf "memory_used=%.0f\\n", (t-a)*1024}}' /proc/meminfo
df -Pk / | awk 'NR==2{printf "disk_used=%.0f\\n", $3*1024; printf "disk_total=%.0f\\n", ($3+$4)*1024}'
dev=$(awk '$2=="00000000" && $8=="00000000"{print $1; exit}' /proc/net/route)
[ -n "$dev" ] || dev=$(awk '$1=="00000000000000000000000000000000" && $2=="00" && $10!="lo"{print $10; exit}' /proc/net/ipv6_route 2>/dev/null)
if [ -n "$dev" ]; then
  tr ':' ' ' < /proc/net/dev | awk -v d="$dev" '$1==d{printf "network_rx=%.0f\\n", $2; printf "network_tx=%.0f\\n", $10}'
fi
awk '{printf "uptime=%.0f\\n", $1}' /proc/uptime
`;

/** With the CPU counters since boot, for the average between two readings. */
export interface AlertHostSample extends HostMetricsSnapshot {
  cpuTicks?: number;
  cpuIdleTicks?: number;
}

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
  const start = stdout.indexOf(MARKER);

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
