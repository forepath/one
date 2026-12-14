import { digitalOceanCpuPercent, mapDigitalOceanMetrics } from './digitalocean-metrics';

describe('DigitalOcean metrics', () => {
  it('derives CPU busy percent from cumulative per-mode seconds', () => {
    const points = digitalOceanCpuPercent([
      {
        metric: { mode: 'idle' },
        values: [
          [100, '1000'],
          [160, '1045'],
        ],
      },
      {
        metric: { mode: 'user' },
        values: [
          [100, '200'],
          [160, '215'],
        ],
      },
    ]);

    // Δtotal = 60, Δidle = 45 → 25 % busy.
    expect(points).toEqual([[160_000, 25]]);
  });

  it('maps bandwidth (Mbps → bytes/s) and leaves out agent metrics without data', () => {
    const charts = mapDigitalOceanMetrics({
      bandwidthIn: [{ values: [[100, '8']] }],
      bandwidthOut: [{ values: [[100, '1']] }],
      memoryTotal: [],
      memoryAvailable: [],
    });

    expect(charts.map((c) => c.key)).toEqual(['network-bandwidth']);
    expect(charts[0]?.series[0]?.points).toEqual([[100_000, 1_000_000]]);
  });

  it('computes memory and root disk usage with the agent', () => {
    const charts = mapDigitalOceanMetrics({
      memoryTotal: [{ values: [[100, '1000']] }],
      memoryAvailable: [{ values: [[100, '250']] }],
      filesystemSize: [
        { metric: { mountpoint: '/boot' }, values: [[100, '10']] },
        { metric: { mountpoint: '/' }, values: [[100, '200']] },
      ],
      filesystemFree: [
        { metric: { mountpoint: '/boot' }, values: [[100, '1']] },
        { metric: { mountpoint: '/' }, values: [[100, '50']] },
      ],
      load1: [{ values: [[100, '0.5']] }],
    });
    const byKey = Object.fromEntries(charts.map((c) => [c.key, c]));

    expect(byKey['memory']?.series[0]?.points).toEqual([[100_000, 75]]);
    expect(byKey['disk-usage']?.series[0]?.points).toEqual([[100_000, 75]]);
    expect(byKey['load']?.series.map((s) => s.key)).toEqual(['load1']);
  });
});
