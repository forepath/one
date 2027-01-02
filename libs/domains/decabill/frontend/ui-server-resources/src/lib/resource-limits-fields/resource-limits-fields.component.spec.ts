import { TestBed } from '@angular/core/testing';

import { toLimitsRow } from '../utils/resource-limits.utils';

import { ResourceLimitsFieldsComponent } from './resource-limits-fields.component';

const MIB = 1024 ** 2;

describe('ResourceLimitsFieldsComponent', () => {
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
