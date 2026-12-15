import { readFile, statfs } from 'node:fs/promises';
import { loadavg, uptime } from 'node:os';

import type { HostMetricsSnapshot } from '@forepath/decabill/shared/util-node-agent-protocol';

export interface CpuTimes {
  idle: number;
  total: number;
}

/** Aggregate `cpu` line of /proc/stat. */
export function parseProcStatCpu(content: string): CpuTimes | null {
  const line = content.split('\n').find((l) => l.startsWith('cpu '));

  if (!line) return null;

  const values = line
    .trim()
    .split(/\s+/)
    .slice(1)
    .map((v) => Number(v));

  if (values.length < 4 || values.some((v) => !Number.isFinite(v))) return null;

  // idle + iowait count as idle.
  const idle = (values[3] ?? 0) + (values[4] ?? 0);

  return { idle, total: values.reduce((sum, v) => sum + v, 0) };
}

export function cpuPercentBetween(previous: CpuTimes, current: CpuTimes): number | undefined {
  const total = current.total - previous.total;
  const idle = current.idle - previous.idle;

  if (total <= 0 || idle < 0) return undefined;

  return Math.min(100, Math.max(0, ((total - idle) / total) * 100));
}

/** MemTotal / MemAvailable from /proc/meminfo, in bytes. */
export function parseMeminfo(content: string): { totalBytes: number; usedBytes: number } | null {
  const read = (key: string): number | undefined => {
    const match = new RegExp(`^${key}:\\s+(\\d+)\\s+kB`, 'm').exec(content);

    return match ? Number(match[1]) * 1024 : undefined;
  };
  const total = read('MemTotal');
  const available = read('MemAvailable');

  if (total === undefined || available === undefined) return null;

  return { totalBytes: total, usedBytes: Math.max(0, total - available) };
}

/** Summed rx/tx byte counters of all interfaces except loopback and container bridges / veths. */
export function parseNetDev(content: string): { rxBytes: number; txBytes: number } | null {
  let rx = 0;
  let tx = 0;
  let found = false;

  for (const line of content.split('\n').slice(2)) {
    const [name, data] = line.split(':');

    if (!name || !data) continue;

    const iface = name.trim();

    if (iface === 'lo' || iface.startsWith('veth') || iface.startsWith('docker') || iface.startsWith('br-')) continue;

    const fields = data.trim().split(/\s+/).map(Number);

    if (fields.length < 9 || !Number.isFinite(fields[0]) || !Number.isFinite(fields[8])) continue;

    rx += fields[0] as number;
    tx += fields[8] as number;
    found = true;
  }

  return found ? { rxBytes: rx, txBytes: tx } : null;
}

/**
 * Samples host metrics from /proc and statfs. CPU usage is the delta since the previous sample (the first sample has
 * none). Every value is optional: unreadable sources are skipped.
 */
export class HostMetricsSampler {
  private previousCpu: CpuTimes | null = null;

  constructor(private readonly procRoot = '/proc') {}

  async sample(now = Date.now()): Promise<HostMetricsSnapshot> {
    const snapshot: HostMetricsSnapshot = { at: now };
    const [load1, load5, load15] = loadavg();

    snapshot.load1 = load1;
    snapshot.load5 = load5;
    snapshot.load15 = load15;
    snapshot.uptimeSeconds = Math.round(uptime());

    const cpu = await this.read('stat').then((c) => (c ? parseProcStatCpu(c) : null));

    if (cpu) {
      if (this.previousCpu) snapshot.cpuPercent = cpuPercentBetween(this.previousCpu, cpu);
      this.previousCpu = cpu;
    }

    const mem = await this.read('meminfo').then((c) => (c ? parseMeminfo(c) : null));

    if (mem) {
      snapshot.memoryTotalBytes = mem.totalBytes;
      snapshot.memoryUsedBytes = mem.usedBytes;
    }

    const net = await this.read('net/dev').then((c) => (c ? parseNetDev(c) : null));

    if (net) {
      snapshot.networkRxBytes = net.rxBytes;
      snapshot.networkTxBytes = net.txBytes;
    }

    try {
      const fs = await statfs('/');

      snapshot.diskTotalBytes = fs.blocks * fs.bsize;
      snapshot.diskUsedBytes = (fs.blocks - fs.bfree) * fs.bsize;
    } catch {
      // statfs unavailable: no disk metrics.
    }

    return snapshot;
  }

  private async read(path: string): Promise<string | null> {
    try {
      return await readFile(`${this.procRoot}/${path}`, 'utf8');
    } catch {
      return null;
    }
  }
}
