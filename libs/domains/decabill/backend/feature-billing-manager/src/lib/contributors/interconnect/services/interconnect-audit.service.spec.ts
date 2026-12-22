import { InterconnectAuditService } from './interconnect-audit.service';
import { InterconnectEventsService } from './interconnect-events.service';

describe('InterconnectAuditService / InterconnectEventsService', () => {
  it('audits interconnect.<resource>.<action> and publishes addon.action_performed with ids only', async () => {
    const auditLog = { log: jest.fn() };
    const publisher = { publish: jest.fn() };
    const service = new InterconnectAuditService(auditLog as never, publisher as never);

    await service.record(
      'owner',
      { userId: 'owner', actorUserId: 'actor' },
      {
        resourceType: 'member',
        action: 'add',
        resourceId: 'm1',
        networkId: 'n1',
        subscriptionId: 's1',
        itemId: 'i1',
      },
    );

    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'interconnect.member.add',
        userId: 'owner',
        context: expect.objectContaining({ actorUserId: 'actor', asAdmin: false, networkId: 'n1' }),
      }),
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({
        moduleKey: 'interconnect',
        action: 'add',
        resourceType: 'member',
        resourceId: 'm1',
        itemId: 'i1',
      }),
      'owner',
    );
  });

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
});
