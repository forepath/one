import { createTestService } from '../testing/queues.testing';

import { toServiceRows } from './service-rows.utils';

describe('toServiceRows', () => {
  it('shows services one by one and groups as one line', () => {
    const rows = toServiceRows({
      services: [createTestService()],
      groups: [
        { name: 'node-agents', online: 3, offline: 1 },
        { name: 'empty', online: 0, offline: 0 },
      ],
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: 'billing-manager', role: 'worker', group: null });
    expect(rows[1]).toMatchObject({ name: 'node-agents', state: 'limited', group: { online: 3, offline: 1 } });
  });

  it('is online when the whole group is', () => {
    const [row] = toServiceRows({ services: [], groups: [{ name: 'node-agents', online: 3, offline: 0 }] });

    expect(row.state).toBe('online');
  });
});
