import { ITEM_2, ITEM_ID, link, member, summary } from '../testing/interconnect-rows.testing';

import {
  itemIdsOf,
  keepPort,
  linkSignature,
  privateUnderlays,
  snapshotIpv4,
  transportParametersComplete,
} from './interconnect-links.utils';

describe('interconnect-links.utils', () => {
  const a = member('a', { itemId: ITEM_ID });
  const b = member('b', { itemId: ITEM_2 });
  const device = member('x', { kind: 'external', itemId: null });

  it('keeps a port that nobody else uses', () => {
    expect(keepPort(51_820, [51_821])).toBe(51_820);
    expect(keepPort(51_820, [51_820])).toBeNull();
    expect(keepPort(null, [])).toBeNull();
  });

  it('knows what each kind of link needs', () => {
    const wireguard = link('l', 'a', 'b', { transport: 'wireguard', portA: 1, portB: null });

    expect(transportParametersComplete(wireguard, a, b)).toBe(false);
    expect(transportParametersComplete(wireguard, a, device)).toBe(true);
    expect(transportParametersComplete(link('l', 'a', 'b', { transport: 'vxlan', portA: 1, vni: null }), a, b)).toBe(
      false,
    );
    expect(transportParametersComplete(link('l', 'a', 'b', { transport: 'gre', greKey: 7 }), a, b)).toBe(true);
  });

  it('sees when a link has to be built again', () => {
    const before = link('l', 'a', 'b');

    expect(linkSignature({ ...before, rxBytes: 99 })).toBe(linkSignature(before));
    expect(linkSignature({ ...before, endpointB: '203.0.113.99' })).not.toBe(linkSignature(before));
  });

  it('names each server of the links once', () => {
    const members = new Map([a, b, device].map((entry) => [entry.id, entry]));

    expect(itemIdsOf([link('l1', 'a', 'b'), link('l2', 'a', 'x')], members)).toEqual([ITEM_ID, ITEM_2]);
  });

  it('reads addresses from the stored data of a server', () => {
    expect(snapshotIpv4({ publicIp: ' 203.0.113.3 ' })).toBe('203.0.113.3');
    expect(snapshotIpv4({ publicIp: 'host' })).toBeNull();
    expect(snapshotIpv4(null)).toBeNull();
    expect(privateUnderlays(undefined)).toEqual([]);
    expect(
      privateUnderlays(
        summary({ privateNetworks: [{ interface: 'eth1', cidr: '10.0.0.0/16', address: '10.0.0.2' }] as never }),
      ),
    ).toEqual([{ interface: 'eth1', cidr: '10.0.0.0/16', address: '10.0.0.2', providerMatch: false }]);
  });
});
