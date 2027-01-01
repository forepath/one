import { TestBed } from '@angular/core/testing';

import { ResourceLimitsFieldsComponent } from './resource-limits-fields.component';
import { fromLimitsRow, limitsProblems, memoryLimitSum, toLimitsRow } from './resource-limits.util';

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

  it('warns when the memory limits exceed the server', () => {
    const fixture = TestBed.createComponent(ResourceLimitsFieldsComponent);
    const rows = [toLimitsRow('web', { cpus: null, memoryBytes: 1024 * MIB, pids: null })];

    fixture.componentRef.setInput('idPrefix', 'test');
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('host', { memoryBytes: 2048 * MIB, limitedMemoryBytes: 512 * MIB });
    fixture.detectChanges();

    const warning = () => fixture.nativeElement.querySelector('[data-testid="resource-limits-overcommit"]');

    expect(warning()).toBeNull();

    rows[0]!.memory = '2048';
    fixture.componentInstance.edited();
    fixture.detectChanges();

    expect(warning()?.textContent).toContain('2.5 GB');
  });
});
