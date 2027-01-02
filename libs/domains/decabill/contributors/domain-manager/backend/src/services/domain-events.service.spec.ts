import type { DomainEntity } from '../entities/domain.entity';

import { DomainEventsService } from './domain-events.service';

describe('DomainEventsService', () => {
  const publish = jest.fn();
  const auditLog = { log: jest.fn() };
  const service = new DomainEventsService({ publish }, auditLog as never);
  const expiresAt = new Date('2028-01-01T00:00:00Z');
  const domain = {
    id: 'd1',
    userId: 'u1',
    name: 'xn--mller-kva.de',
    subscriptionId: 's1',
    subscriptionItemId: 'i1',
    providerId: 'opensrs',
    action: 'transfer',
    status: 'active',
    errorCode: null,
    expiresAt,
    authCode: 'secret',
  } as DomainEntity;

  beforeEach(() => jest.clearAllMocks());

  it('tells the customer with the readable name and never sends the transfer code', () => {
    service.publish('domain.expiring', domain);

    expect(publish).toHaveBeenCalledWith(
      'domain.expiring',
      {
        domainId: 'd1',
        name: 'xn--mller-kva.de',
        subscriptionId: 's1',
        itemId: 'i1',
        providerId: 'opensrs',
        action: 'transfer',
        status: 'active',
        expiresAt: '2028-01-01T00:00:00.000Z',
        errorCode: null,
      },
      'u1',
      { userId: 'u1', context: { domainName: 'müller.de', expiresAt } },
    );
  });

  it('leaves an unknown expiry out of the email and sends none for renewals', () => {
    service.publish('domain.failed', { ...domain, expiresAt: null });
    expect(publish.mock.calls[0][3]).toEqual({ userId: 'u1', context: { domainName: 'müller.de' } });

    service.publish('domain.renewed', domain);
    expect(publish.mock.calls[1][3]).toBeUndefined();
  });

  it('never fails the step that reports something', () => {
    publish.mockImplementationOnce(() => {
      throw new Error('down');
    });

    expect(() => service.publish('domain.ended', domain)).not.toThrow();
  });

  it('records who changed what', async () => {
    await service.record(domain, { asAdmin: true, actorUserId: 'admin-1' }, 'privacy', { enabled: true });

    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'domains.privacy',
        userId: 'u1',
        correlationId: 'domains:d1',
        context: expect.objectContaining({ enabled: true, actorUserId: 'admin-1', asAdmin: true }),
      }),
    );
    expect(publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({ addonKey: 'domain-manager', action: 'privacy', resourceId: 'd1' }),
      'u1',
    );
  });
});
