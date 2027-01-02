import { InterconnectAuditService } from './interconnect-audit.service';

describe('InterconnectAuditService', () => {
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
});
