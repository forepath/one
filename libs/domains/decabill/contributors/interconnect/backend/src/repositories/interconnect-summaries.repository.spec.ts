import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectSummariesRepository } from './interconnect-summaries.repository';

describe('InterconnectSummariesRepository', () => {
  it('creates the row of a server on first use, then only changes it', async () => {
    const table = tableMock();
    const summaries = new InterconnectSummariesRepository(asTable(table));

    await summaries.upsert('item-1', 'sub-1', { toolingInstalled: true });
    expect(table.save).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'item-1', tenantId: 'default', toolingInstalled: true, appliedHash: null }),
    );

    table.findOne.mockResolvedValue({ itemId: 'item-1' });
    await summaries.upsert('item-1', 'sub-1', {});
    expect(table.update).not.toHaveBeenCalled();

    await summaries.upsert('item-1', 'sub-1', { appliedHash: 'abc' });
    expect(table.update).toHaveBeenCalledWith({ itemId: 'item-1', tenantId: 'default' }, { appliedHash: 'abc' });
    expect(table.save).toHaveBeenCalledTimes(1);
  });

  it('finds the servers that still wait for their tooling', async () => {
    const table = tableMock({ find: jest.fn().mockResolvedValue([{ itemId: 'i', subscriptionId: 's', error: null }]) });

    await expect(new InterconnectSummariesRepository(asTable(table)).listWithoutTooling()).resolves.toEqual([
      { itemId: 'i', subscriptionId: 's' },
    ]);
    expect(table.find.mock.calls[0][0].where).toEqual({ toolingInstalled: false, tenantId: 'default' });
  });
});
