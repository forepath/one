import { DnsEventsService } from './dns-events.service';

describe('DnsEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new DnsEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('tells the owner of a zone, and never the credentials', () => {
    service.publishDnsZone('dns_zone.created', {
      id: 'zone-1',
      name: 'example.com',
      kind: 'customer',
      providerType: 'cloudflare',
      status: 'active',
      isServiceHostnameZone: false,
      ownerUserId: 'user-1',
      credentials: 'secret',
    } as never);

    expect(events.publish).toHaveBeenCalledWith(
      'dns_zone.created',
      {
        id: 'zone-1',
        name: 'example.com',
        kind: 'customer',
        providerType: 'cloudflare',
        status: 'active',
        isServiceHostnameZone: false,
        ownerUserId: 'user-1',
        customerDnsAccountId: null,
      },
      'user-1',
    );
  });
});
