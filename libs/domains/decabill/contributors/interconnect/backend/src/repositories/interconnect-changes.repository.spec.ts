import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectChangesRepository } from './interconnect-changes.repository';

describe('InterconnectChangesRepository', () => {
  const change = { networkId: 'n1', memberId: null, details: {}, actorUserId: 'u1', asAdmin: false };

  it('starts as pending and keeps the kind short', async () => {
    const changes = new InterconnectChangesRepository(asTable(tableMock()));

    await expect(changes.create({ ...change, kind: 'k'.repeat(60) })).resolves.toMatchObject({
      tenantId: 'default',
      kind: 'k'.repeat(48),
      status: 'pending',
      error: null,
    });
  });

  it('says whether it changed the state, and keeps errors short', async () => {
    const table = tableMock({ update: jest.fn().mockResolvedValue({ affected: 0 }) });
    const changes = new InterconnectChangesRepository(asTable(table));

    await expect(changes.transitionStatus('c1', ['pending'], 'failed', { error: 'x'.repeat(400) })).resolves.toBe(
      false,
    );
    expect(table.update.mock.calls[0][0]).toMatchObject({ id: 'c1', tenantId: 'default' });
    expect(table.update.mock.calls[0][1].error).toHaveLength(300);
  });

  it('returns at most 200 entries and never removes changes that are still open', async () => {
    const table = tableMock();
    const changes = new InterconnectChangesRepository(asTable(table));

    await changes.listRecentByNetworkId('n1', 5000);
    await changes.deleteFinishedOlderThan(new Date(0));

    expect(table.find.mock.calls[0][0].take).toBe(200);
    expect(table.delete.mock.calls[0][0].status.value).toEqual(['applied', 'rolled_back', 'failed']);
  });
});
