import { fromLimitsRow, limitsProblems, memoryLimitSum, toLimitsRow } from './resource-limits.utils';

const MIB = 1024 ** 2;

describe('resource limits', () => {
  it('converts between limits and what is typed', () => {
    const limits = { cpus: 0.5, memoryBytes: 512 * MIB, pids: null };
    const row = toLimitsRow('web', limits);

    expect(row).toEqual({ name: 'web', cpus: '0.5', memory: '512', pids: '' });
    expect(fromLimitsRow(row)).toEqual(limits);
    expect(fromLimitsRow({ ...row, cpus: '1,5', memory: '', pids: '100' })).toEqual({
      cpus: 1.5,
      memoryBytes: null,
      pids: 100,
    });
  });

  it('keeps memory limits that are no whole MiB unless they are edited', () => {
    const limits = { cpus: null, memoryBytes: 100_000_000, pids: null };
    const row = toLimitsRow('web', limits);

    expect(fromLimitsRow(row, limits).memoryBytes).toBe(100_000_000);
    expect(fromLimitsRow({ ...row, memory: '100' }, limits).memoryBytes).toBe(100 * MIB);
  });

  it('finds values Docker would refuse', () => {
    const row = toLimitsRow('web', { cpus: null, memoryBytes: null, pids: null });

    expect(limitsProblems(row)).toEqual([]);
    expect(limitsProblems({ ...row, cpus: '0', memory: '5', pids: '1.5' })).toEqual(['cpus', 'memory', 'pids']);
    expect(limitsProblems({ ...row, cpus: 'x' })).toEqual(['cpus']);
  });

  it('counts every container of a service', () => {
    expect(
      memoryLimitSum([
        { cpus: null, memoryBytes: 10, pids: null, replicas: 3 },
        { cpus: null, memoryBytes: null, pids: null },
      ]),
    ).toBe(30);
  });
});
