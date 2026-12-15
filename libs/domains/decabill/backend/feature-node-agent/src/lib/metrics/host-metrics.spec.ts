import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { cpuPercentBetween, HostMetricsSampler, parseMeminfo, parseNetDev, parseProcStatCpu } from './host-metrics';

const STAT_1 = 'cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 1 1 1\n';
const STAT_2 = 'cpu  200 0 200 1300 100 0 0 0 0 0\n';
const MEMINFO = 'MemTotal:        2000000 kB\nMemFree:          100000 kB\nMemAvailable:     500000 kB\n';
const NET_DEV = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 999 1 0 0 0 0 0 0 999 1 0 0 0 0 0 0
  eth0: 1000 10 0 0 0 0 0 0 2000 20 0 0 0 0 0 0
vethab: 5 1 0 0 0 0 0 0 5 1 0 0 0 0 0 0
  eth1: 1 1 0 0 0 0 0 0 2 1 0 0 0 0 0 0
`;

describe('host metric parsers', () => {
  it('computes CPU usage from /proc/stat deltas (iowait counts as idle)', () => {
    const a = parseProcStatCpu(STAT_1);
    const b = parseProcStatCpu(STAT_2);

    expect(a).toEqual({ idle: 800, total: 1000 });
    expect(cpuPercentBetween(a!, b!)).toBeCloseTo(25);
    expect(cpuPercentBetween(b!, a!)).toBeUndefined();
    expect(parseProcStatCpu('garbage')).toBeNull();
  });

  it('reads memory from MemAvailable', () => {
    expect(parseMeminfo(MEMINFO)).toEqual({ totalBytes: 2_048_000_000, usedBytes: 1_536_000_000 });
    expect(parseMeminfo('MemTotal: 1 kB')).toBeNull();
  });

  it('sums physical interfaces only', () => {
    expect(parseNetDev(NET_DEV)).toEqual({ rxBytes: 1001, txBytes: 2002 });
    expect(parseNetDev('a\nb\n')).toBeNull();
  });

  it('samples from a proc root and reports CPU from the second sample on', async () => {
    const proc = await mkdtemp(join(tmpdir(), 'proc-'));

    await mkdir(join(proc, 'net'));
    await writeFile(join(proc, 'stat'), STAT_1);
    await writeFile(join(proc, 'meminfo'), MEMINFO);
    await writeFile(join(proc, 'net', 'dev'), NET_DEV);
    const sampler = new HostMetricsSampler(proc);
    const first = await sampler.sample(1);

    expect(first.cpuPercent).toBeUndefined();
    expect(first.memoryTotalBytes).toBe(2_048_000_000);
    expect(first.networkRxBytes).toBe(1001);
    expect(first.diskTotalBytes).toBeGreaterThan(0);

    await writeFile(join(proc, 'stat'), STAT_2);
    expect((await sampler.sample(2)).cpuPercent).toBeCloseTo(25);
  });
});
