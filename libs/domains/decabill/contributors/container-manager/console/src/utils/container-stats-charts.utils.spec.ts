import { buildCpuChart, buildMemoryChart } from './container-stats-charts.utils';

const POINT = {
  timestamp: '2026-12-14T12:00:00.000Z',
  cpuPercent: 12.5,
  memoryPercent: null,
  memoryUsageBytes: 1024,
  memoryLimitBytes: 4096,
  blockReadBytes: null,
  blockWriteBytes: null,
  networkRxBytes: null,
  networkTxBytes: null,
};
const X = Date.parse(POINT.timestamp);

describe('charts of a container', () => {
  it('draw the processor in percent', () => {
    const chart = buildCpuChart([POINT, { ...POINT, cpuPercent: null }], 'CPU');

    expect(chart?.series).toEqual([
      {
        name: 'CPU',
        data: [
          { x: X, y: 12.5 },
          { x: X, y: 0 },
        ],
      },
    ]);
    expect(chart?.yaxis).toMatchObject({ min: 0, max: 100 });
    expect(chart?.yaxis.labels?.formatter?.(12.5)).toBe('13%');
    expect(chart?.tooltip).toBeUndefined();
  });

  it('draw the memory up to its limit', () => {
    const chart = buildMemoryChart([POINT], 'Memory');

    expect(chart?.yaxis.max).toBe(4096);
    expect(chart?.yaxis.labels?.formatter?.(4096)).toBe('4.0 KB');
    expect(chart?.series).toEqual([{ name: 'Memory', data: [{ x: X, y: 1024 }] }]);
  });

  it('need something to draw', () => {
    expect([buildCpuChart([], 'CPU'), buildMemoryChart([], 'Memory')]).toEqual([null, null]);
    expect(buildMemoryChart([{ ...POINT, memoryUsageBytes: null, memoryLimitBytes: null }], 'Memory')).toBeNull();
  });
});
