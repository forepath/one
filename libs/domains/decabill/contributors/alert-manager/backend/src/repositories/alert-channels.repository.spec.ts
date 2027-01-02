import { expectOneTenant, recordedTable } from '../testing/alert-tables.testing';

import { AlertChannelsRepository } from './alert-channels.repository';

const NOW = new Date('2026-12-31T10:00:00.000Z');

describe('AlertChannelsRepository', () => {
  it('stays within the tenant', async () => {
    await expectOneTenant((repository) => {
      const rows = new AlertChannelsRepository(repository);

      return [
        () => rows.listByUser('u'),
        () => rows.listAll(),
        () => rows.findById('c'),
        () => rows.listOfUser('u', ['c']),
        () => rows.create({}),
        () => rows.update('c', {}),
        () => rows.takeConfirmationAttempt('c', 5),
        () => rows.countFailure('c', 3, NOW),
        () => rows.updateConfirmation({ id: 'c', confirmedAt: null, confirmationSentAt: NOW } as never, {}),
        () => rows.setDefault('u', 'c'),
        () => rows.delete('c'),
      ];
    });
  });

  it('writes a confirmation only for the code that was read', async () => {
    const { repository, wheres } = recordedTable();

    await new AlertChannelsRepository(repository).updateConfirmation(
      { id: 'c', confirmedAt: null, confirmationSentAt: NOW } as never,
      {},
    );
    expect(wheres).toMatchObject([
      { id: 'c', tenantId: 'default', confirmationSentAt: NOW, confirmedAt: expect.anything() },
    ]);
  });

  it('asks nothing for empty lists', async () => {
    const { repository, wheres } = recordedTable();

    await new AlertChannelsRepository(repository).listOfUser('u', []);
    expect(wheres).toEqual([]);
  });

  it('tells the loser of a race', async () => {
    const { repository } = recordedTable(0);
    const rows = new AlertChannelsRepository(repository);

    await expect(rows.takeConfirmationAttempt('c', 5)).resolves.toBe(false);
    await expect(rows.updateConfirmation({ id: 'c' } as never, {})).resolves.toBe(false);
  });
});
