import { mapStatsRow } from './docker-stats.utils';

describe('docker-stats.utils', () => {
  it('reads one row of docker stats', () => {
    expect(
      mapStatsRow({
        CPUPerc: '1.50%',
        MemUsage: '20MiB / 1GiB',
        MemPerc: '1.95%',
        NetIO: '1kB / 2kB',
        BlockIO: '0B / 4kB',
        PIDs: '7',
      }),
    ).toEqual({
      cpuPercent: 1.5,
      memoryUsageBytes: 20 * 1024 ** 2,
      memoryLimitBytes: 1024 ** 3,
      memoryPercent: 1.95,
      blockReadBytes: 0,
      blockWriteBytes: 4_000,
      networkRxBytes: 1_000,
      networkTxBytes: 2_000,
      pids: 7,
    });
  });
});
