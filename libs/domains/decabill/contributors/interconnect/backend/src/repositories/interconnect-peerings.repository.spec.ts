import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectPeeringsRepository } from './interconnect-peerings.repository';

describe('InterconnectPeeringsRepository', () => {
  it('accepts a peering invitation once and never looks up malformed token hashes', async () => {
    const table = tableMock();
    const peerings = new InterconnectPeeringsRepository(asTable(table));

    await expect(
      peerings.accept('p1', { networkBId: 'n2', gatewayBMemberId: 'g2', prefixesB: [], acceptedByUserId: 'u2' }),
    ).resolves.toBe(true);
    expect(table.update).toHaveBeenCalledWith(
      { id: 'p1', tenantId: 'default', status: 'pending' },
      expect.objectContaining({ status: 'active', tokenHash: null }),
    );
    await expect(peerings.findPendingByTokenHash("' OR 1=1")).resolves.toBeNull();
    expect(table.findOne).not.toHaveBeenCalled();
  });

  it('drops the token when an invitation ends', async () => {
    const table = tableMock();

    await new InterconnectPeeringsRepository(asTable(table)).transitionStatus('p1', ['pending'], 'revoked');

    expect(table.update.mock.calls[0][1]).toEqual({ status: 'revoked', tokenHash: null });
  });
});
