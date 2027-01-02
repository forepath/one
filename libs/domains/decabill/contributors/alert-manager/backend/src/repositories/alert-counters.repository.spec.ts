import { expectOneTenant, recordedTable } from '../testing/alert-tables.testing';

import { AlertCountersRepository } from './alert-counters.repository';

const NOW = new Date('2026-12-31T10:00:00.000Z');

describe('AlertCountersRepository', () => {
  it('stays within the tenant', async () => {
    await expectOneTenant((repository) => {
      const rows = new AlertCountersRepository(repository);

      return [() => rows.take('k', 3, 1000, NOW), () => rows.deleteExpired(NOW)];
    });
  });

  it('tells the loser of a race', async () => {
    const { repository } = recordedTable(0);
    const rows = new AlertCountersRepository(repository);

    await expect(rows.take('k', 3, 1000, NOW)).resolves.toBe(false);
  });
});
