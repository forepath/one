import { DnsEventsService } from './dns-events.service';

describe('DnsEventsService', () => {
  const publish = jest.fn();
  const events = new DnsEventsService({ publish });
  const zone = { id: 'zone-1', name: 'example.org', ownerUserId: 'user-1' } as never;
  const grant = { id: 'grant-1', subscriptionId: 'sub-1', zoneId: 'zone-1', label: 'acme', access: 'write' };

  beforeEach(() => jest.clearAllMocks());

  it('sends the email to the owner of the domain', () => {
    events.publishZone('dns_zone.expired', zone, {}, { domain: 'example.org' });

    expect(publish).toHaveBeenCalledWith(
      'dns_zone.expired',
      expect.objectContaining({ name: 'example.org' }),
      'user-1',
      {
        userId: 'user-1',
        context: { domain: 'example.org' },
      },
    );
  });

  it('sends no email for domains without an owner', () => {
    events.publishZone('dns_zone.expired', { id: 'zone-1' } as never, {}, { domain: 'example.org' });

    expect(publish).toHaveBeenCalledWith('dns_zone.expired', expect.anything(), undefined, undefined);
  });

  it('names the label only of subdomains', () => {
    events.publishGrant('dns_zone.grant.created', { ...grant, scope: 'subdomain' } as never);
    events.publishGrant('dns_zone.grant.created', { ...grant, scope: 'zone' } as never);

    expect(publish.mock.calls.map(([, { label }]) => label)).toEqual(['acme', null]);
  });

  it('passes on changes of records', () => {
    events.publishRecord('dns_zone.record.deleted', { recordId: 'r1' } as never);

    expect(publish).toHaveBeenCalledWith('dns_zone.record.deleted', { recordId: 'r1' });
  });
});
