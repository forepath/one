import { expectOneTenant, recordedTable } from '../testing/alert-tables.testing';

import { AlertIncidentsRepository } from './alert-incidents.repository';

const NOW = new Date('2026-12-31T10:00:00.000Z');

describe('AlertIncidentsRepository', () => {
  it('stays within the tenant', async () => {
    await expectOneTenant((repository) => {
      const rows = new AlertIncidentsRepository(repository);

      return [
        () => rows.getPage({ userId: 'u' }, 10, 0),
        () => rows.findById('x'),
        () => rows.listFiringByItem('i'),
        () => rows.listFiringOfUser('u', ['i']),
        () => rows.create({}),
        () => rows.update('x', {}),
        () => rows.end('x', { resolvedAt: NOW, endReason: 'recovered' }),
        () => rows.deleteResolvedBefore(NOW),
      ];
    });
  });

  it('asks nothing for empty lists', async () => {
    const { repository, wheres } = recordedTable();

    await new AlertIncidentsRepository(repository).listFiringOfUser('u', []);
    expect(wheres).toEqual([]);
  });

  it('tells the loser of a race', async () => {
    const { repository } = recordedTable(0);
    const rows = new AlertIncidentsRepository(repository);

    await expect(rows.end('x', { resolvedAt: NOW, endReason: 'recovered' })).resolves.toBe(false);
  });
});
