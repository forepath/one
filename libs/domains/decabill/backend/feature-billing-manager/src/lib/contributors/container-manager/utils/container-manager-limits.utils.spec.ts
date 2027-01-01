import { checkedLimits, clipLogOutput, containerLimitsScript } from './container-manager-limits.utils';

describe('container limits', () => {
  it('checks limits per service and names the service', () => {
    expect(checkedLimits({ web: { cpus: 1, memoryBytes: 268_435_456 } })).toEqual({
      web: { cpus: 1, memoryBytes: 268_435_456, pids: null },
    });
    expect(() => checkedLimits({})).toThrow('No limits given');
    expect(() => checkedLimits({ web: { memoryBytes: 1 } })).toThrow('web: The memory limit must be at least 6 MiB');
    expect(() => checkedLimits({ web: { cpus: '1; reboot' as never } })).toThrow('web: The CPU limit');
  });

  it('turns "no limit" into everything the server has', () => {
    const id = 'a'.repeat(64);

    expect(containerLimitsScript(id, { cpus: 0.5, memoryBytes: 268_435_456, pids: 200 })).toContain(
      `docker update --cpus 0.5 --memory 268435456 --memory-swap 536870912 --pids-limit 200 ${id}`,
    );
    expect(containerLimitsScript(id, { cpus: null, memoryBytes: null, pids: null })).toContain(
      `docker update --cpus "$C" --memory "$M" --memory-swap "$((M * 2))" --pids-limit -1 ${id}`,
    );
  });

  it('cuts long logs at a line break', () => {
    expect(clipLogOutput('a\r\nb\n')).toEqual({ lines: ['a', 'b'], truncated: false });

    const clipped = clipLogOutput(`${'x'.repeat(300_000)}\nlast\n`);

    expect(clipped).toEqual({ lines: ['last'], truncated: true });
  });
});
