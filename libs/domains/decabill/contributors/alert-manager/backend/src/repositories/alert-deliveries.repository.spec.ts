import { expectOneTenant, recordedTable } from '../testing/alert-tables.testing';

import { AlertDeliveriesRepository } from './alert-deliveries.repository';

const NOW = new Date('2026-12-31T10:00:00.000Z');

describe('AlertDeliveriesRepository', () => {
  it('stays within the tenant', async () => {
    await expectOneTenant((repository) => {
      const rows = new AlertDeliveriesRepository(repository);

      return [
        () => rows.findById('d'),
        () => rows.listByIncidents(['x']),
        () => rows.countSince('c', NOW),
        () => rows.create({}),
        () => rows.updateQueued('d', {}),
        () => rows.listStale(NOW),
        () => rows.deleteFinishedBefore(NOW),
      ];
    });
  });

  it('asks nothing for empty lists', async () => {
    const { repository, wheres } = recordedTable();

    await new AlertDeliveriesRepository(repository).listByIncidents([]);
    expect(wheres).toEqual([]);
  });

  it('tells the loser of a race', async () => {
    const { repository } = recordedTable(0);
    const rows = new AlertDeliveriesRepository(repository);

    await expect(rows.updateQueued('d', {})).resolves.toBe(false);
  });
});
