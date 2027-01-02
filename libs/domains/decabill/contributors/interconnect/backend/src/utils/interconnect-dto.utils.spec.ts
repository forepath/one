import { createPeeringsWorld, peering, NETWORK_B, type PeeringsWorld } from '../testing/interconnect-peerings.testing';
import { NETWORK_ID } from '../testing/interconnect-rows.testing';

import { toPeeringDto } from './interconnect-dto.utils';

describe('interconnect-dto.utils', () => {
  let world: PeeringsWorld;

  beforeEach(async () => {
    world = await createPeeringsWorld();
  });

  it('shows the other side as name and prefixes only, never its gateway', () => {
    const { networkA } = world;
    const dto = toPeeringDto(
      peering({
        status: 'active',
        networkBId: NETWORK_B,
        gatewayBMemberId: 'gw-b',
        prefixesB: ['10.200.1.0/24'],
      }) as never,
      NETWORK_B,
      new Map([[NETWORK_ID, networkA]]),
    );

    expect(dto).toMatchObject({ side: 'b', gatewayMemberId: 'gw-b', prefixes: ['10.200.1.0/24'] });
    expect(dto.remote).toEqual({ networkName: 'office', prefixes: ['10.200.0.0/24'], pendingPrefixes: null });
    expect(JSON.stringify(dto)).not.toContain('gw-a');
  });
});
