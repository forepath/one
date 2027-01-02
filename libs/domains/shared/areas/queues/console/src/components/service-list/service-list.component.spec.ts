import { TestBed } from '@angular/core/testing';

import { createTestService, provideMatchMedia } from '../../testing/queues.testing';
import { toServiceRows } from '../../utils/service-rows.utils';

import { ServiceListComponent } from './service-list.component';

describe('ServiceListComponent', () => {
  const textOf = (...[overview]: Parameters<typeof toServiceRows>) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(ServiceListComponent);

    fixture.componentRef.setInput('services', toServiceRows(overview));
    fixture.detectChanges();

    return (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');
  };

  it('names a manager after its workspace and shows what waits there', () => {
    const waitingLines = [
      { name: 'chats', waiting: 2, oldestWaitingSince: new Date(Date.now() - 120_000).toISOString() },
      { name: 'opencode', waiting: 0, oldestWaitingSince: null },
    ];
    const text = textOf({
      services: [createTestService({ serviceName: 'agent-manager', label: 'Website', waitingLines })],
      groups: [],
    });

    expect(text).toContain('Agent manager (Website)');
    expect(text).toContain('Chats: 2 waiting, the longest for 2 min');
    expect(text).not.toContain('OpenCode');
  });

  it('tells since when and why a service is not reachable', () => {
    const service = createTestService({
      state: 'unreachable',
      unreachableSince: '2027-01-01T10:00:00.000Z',
      problem: 'connection refused',
    });

    expect(textOf({ services: [service], groups: [] })).toMatch(/Since .*2027.*\(connection refused\)/);
  });

  it('shows many services of the same kind in one line', () => {
    const text = textOf({ services: [], groups: [{ name: 'node-agents', online: 3, offline: 1 }] });

    expect(text).toContain('Node agents');
    expect(text).toContain('3 online, 1 offline');
  });
});
