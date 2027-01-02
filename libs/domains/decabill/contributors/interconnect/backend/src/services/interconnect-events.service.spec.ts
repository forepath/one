import { InterconnectEventsService } from './interconnect-events.service';

describe('InterconnectEventsService', () => {
  it('publishes catalog events to the owner and never throws', () => {
    const publisher = { publish: jest.fn() };
    const events = new InterconnectEventsService(publisher as never);

    events.networkCreated('owner', { networkId: 'n1', name: 'office' });
    events.linkDown('owner', {
      networkId: 'n1',
      linkId: 'l1',
      memberAId: 'a',
      memberBId: 'b',
      interfaceName: 'dic-0a1b2c3d',
      transport: 'wireguard',
    });
    events.peeringAccepted('other', { peeringId: 'p1', networkId: 'n2', peerNetworkId: 'n1' });

    expect(publisher.publish.mock.calls.map((call) => [call[0], call[2]])).toEqual([
      ['interconnect_network.created', 'owner'],
      ['interconnect_link.down', 'owner'],
      ['interconnect_peering.accepted', 'other'],
    ]);

    publisher.publish.mockImplementation(() => {
      throw new Error('bus down');
    });
    expect(() => events.memberJoined('owner', { networkId: 'n1', memberId: 'm1', kind: 'server' })).not.toThrow();
  });

  it('sends the email of a peering together with the event, with a subject that names the other network', () => {
    const publisher = { publish: jest.fn() };
    const events = new InterconnectEventsService(publisher as never);
    const data = { peeringId: 'p1', networkId: 'n1', peerNetworkId: 'n2' };

    events.peeringRevoked('owner', data, { networkName: 'office', peerNetworkName: 'partner' });
    events.peeringRevoked('owner', data);

    expect(publisher.publish.mock.calls[0][3]).toBeDefined();
    expect(JSON.stringify(publisher.publish.mock.calls[0][3])).toContain('partner');
    expect(publisher.publish.mock.calls[1][3]).toBeUndefined();
  });
});
