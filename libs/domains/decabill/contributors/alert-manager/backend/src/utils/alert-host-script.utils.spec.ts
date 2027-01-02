import { ALERT_HOST_METRICS_SCRIPT } from '../constants/alert-host-script.constants';

import { parseHostMetrics, withAverageCpu } from './alert-host-script.utils';

const NOW = new Date('2026-12-31T12:00:00Z');

describe('server metrics script', () => {
  it('reads the output and ignores everything else', () => {
    const metrics = parseHostMetrics(
      'motd\ncpu=99\nDECABILL_HOST_METRICS\ncpu=12.50\nload1=0.5\nmemory_used=50\nmemory_total=100\nevil=1\nload5=abc\n',
      NOW,
    );

    expect(metrics).toEqual({
      at: NOW.getTime(),
      cpuPercent: 12.5,
      load1: 0.5,
      memoryUsedBytes: 50,
      memoryTotalBytes: 100,
    });
    expect(parseHostMetrics('cpu=1', NOW)).toBeNull();
    expect(parseHostMetrics('DECABILL_HOST_METRICS\ncpu=101\n', NOW)).toBeNull();
  });

  it('averages the CPU usage between two readings', () => {
    const at = NOW.getTime();
    const current = { at, cpuPercent: 0, cpuTicks: 61_000, cpuIdleTicks: 26_000 };

    expect(withAverageCpu(current, { at, cpuTicks: 1_000, cpuIdleTicks: 500 }).cpuPercent).toBe(57.5);
    // First reading, and a server that restarted in between.
    expect(withAverageCpu(current, undefined).cpuPercent).toBe(0);
    expect(withAverageCpu(current, { at, cpuTicks: 90_000, cpuIdleTicks: 20_000 }).cpuPercent).toBe(0);
  });

  it('installs and changes nothing on the server', () => {
    expect(ALERT_HOST_METRICS_SCRIPT).not.toMatch(/(^|\s)(rm|mv|cp|tee|install|curl|wget|apt|dnf)\s/m);
    expect(ALERT_HOST_METRICS_SCRIPT).not.toContain('>>');
  });
});
