import { expectOneTenant, recordedTable } from '../testing/alert-tables.testing';

import { AlertRulesRepository } from './alert-rules.repository';

describe('AlertRulesRepository', () => {
  it('stays within the tenant', async () => {
    await expectOneTenant((repository) => {
      const rows = new AlertRulesRepository(repository);

      return [
        () => rows.listByItem('i'),
        () => rows.listByItems(['i']),
        () => rows.listByUser('u'),
        () => rows.findById('r'),
        () => rows.countConfigurable('i'),
        () => rows.findLastChecks(),
        () => rows.create({}),
        () => rows.update('r', {}),
        () => rows.transition({ id: 'r', state: 'ok' } as never, {}),
        () => rows.delete('r'),
      ];
    });
  });

  it('asks nothing for empty lists', async () => {
    const { repository, wheres } = recordedTable();

    await new AlertRulesRepository(repository).listByItems([]);
    expect(wheres).toEqual([]);
  });

  it('tells the loser of a race', async () => {
    const { repository } = recordedTable(0);
    const rows = new AlertRulesRepository(repository);

    await expect(rows.transition({ id: 'r', state: 'ok' } as never, {})).resolves.toBe(false);
  });
});
