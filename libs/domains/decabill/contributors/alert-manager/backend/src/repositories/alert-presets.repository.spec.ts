import { expectOneTenant, recordedTable } from '../testing/alert-tables.testing';

import { AlertPresetsRepository } from './alert-presets.repository';

describe('AlertPresetsRepository', () => {
  it('stays within the tenant', async () => {
    await expectOneTenant((repository) => {
      const rows = new AlertPresetsRepository(repository, repository);

      return [
        () => rows.listVisibleTo('u'),
        () => rows.listAll(),
        () => rows.listOwnedBy('u'),
        () => rows.findById('p'),
        () => rows.listByIds(['p']),
        () => rows.create({}),
        () => rows.delete('p'),
        () => rows.listAssignments({ presetId: 'p' }),
        () => rows.findAssignment('p', 'i'),
        () => rows.createAssignment({}),
        () => rows.updateAssignment('a', 2),
        () => rows.deleteAssignment('a'),
      ];
    });
  });

  it('asks nothing for empty lists', async () => {
    const { repository, wheres } = recordedTable();

    await new AlertPresetsRepository(repository, repository).listByIds([]);
    expect(wheres).toEqual([]);
  });
});
