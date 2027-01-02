import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectMembersRepository } from './interconnect-members.repository';

describe('InterconnectMembersRepository', () => {
  it('transitions member status only from the expected states and truncates errors', async () => {
    const table = tableMock({ update: jest.fn().mockResolvedValue({ affected: 0 }) });
    const members = new InterconnectMembersRepository(asTable(table));

    await expect(members.transitionStatus('m1', ['waiting'], 'joining', { error: 'x'.repeat(400) })).resolves.toBe(
      false,
    );
    expect(table.update.mock.calls[0][0]).toMatchObject({ id: 'm1', tenantId: 'default' });
    expect(table.update.mock.calls[0][0].status.value).toEqual(['waiting']);
    expect(table.update.mock.calls[0][1].error).toHaveLength(300);
  });

  it('writes only what changed', async () => {
    const table = tableMock();
    const members = new InterconnectMembersRepository(asTable(table));

    await members.updateState('m1', {});
    expect(table.update).not.toHaveBeenCalled();

    await members.updateState('m1', { syncStatus: 'failed', error: 'x'.repeat(400) });
    expect(table.update).toHaveBeenCalledWith(
      { id: 'm1', tenantId: 'default' },
      { syncStatus: 'failed', error: 'x'.repeat(300) },
    );
  });

  it('asks nothing for empty lists', async () => {
    const table = tableMock();
    const members = new InterconnectMembersRepository(asTable(table));

    for (const rows of [
      members.listByIds([]),
      members.listByItemIds([]),
      members.listByNetworkIds([]),
      members.listByStatuses([]),
    ]) {
      await expect(rows).resolves.toEqual([]);
    }

    expect(table.find).not.toHaveBeenCalled();
  });
});
