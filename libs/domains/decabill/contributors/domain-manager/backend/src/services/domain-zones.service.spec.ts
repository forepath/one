import { ConflictException } from '@nestjs/common';

import type { DomainEntity } from '../entities/domain.entity';

import { DomainZonesService } from './domain-zones.service';

describe('DomainZonesService', () => {
  const ZONE = { id: 'z1', status: 'active', nameservers: ['ns1.dns.example', 'ns2.dns.example'] };
  const dns = { ensureDomainZone: jest.fn(), findOwnZone: jest.fn() };
  const domains = { update: jest.fn(async (domain: DomainEntity, columns: object) => Object.assign(domain, columns)) };
  const api = { setNameservers: jest.fn() };
  const service = new DomainZonesService(dns as never, domains as never);
  const domainOf = (more: Partial<DomainEntity> = {}): DomainEntity =>
    ({
      id: 'd1',
      userId: 'u1',
      subscriptionId: 's1',
      subscriptionItemId: 'i1',
      name: 'example.org',
      action: 'register',
      activatedAt: new Date(),
      contractEndedAt: null,
      customerDnsAccountId: null,
      dnsZoneId: null,
      nameserverMode: 'zone',
      nameservers: [],
      zoneState: 'pending',
      ...more,
    }) as DomainEntity;

  beforeEach(() => {
    jest.clearAllMocks();
    dns.ensureDomainZone.mockResolvedValue(ZONE);
  });

  it('sets the nameservers of a new domain', async () => {
    const domain = domainOf();

    await service.ensure(domain, { api, credentials: {} } as never);

    expect(api.setNameservers).toHaveBeenCalledWith('example.org', ZONE.nameservers, {});
    expect(domain).toMatchObject({ dnsZoneId: 'z1', zoneState: 'ready', nameservers: ZONE.nameservers });
    expect(dns.ensureDomainZone).toHaveBeenCalledWith(expect.objectContaining({ adoptExisting: true }));
  });

  it('keeps the nameservers of a domain that moved here', async () => {
    const domain = domainOf({ action: 'transfer', nameservers: ['ns.old.example'] });

    await service.ensure(domain, { api, credentials: {} } as never);

    expect(api.setNameservers).not.toHaveBeenCalled();
    expect(domain.zoneState).toBe('kept');
  });

  it.each([
    [new ConflictException('taken'), 'blocked'],
    [new Error('down'), 'pending'],
  ])('repeats %s later as %s', async (error, zoneState) => {
    const domain = domainOf();

    dns.ensureDomainZone.mockRejectedValue(error);
    await service.ensure(domain, { api, credentials: {} } as never);

    expect(domain.zoneState).toBe(zoneState);
  });

  it.each([{ nameserverMode: 'external' as const }, { contractEndedAt: new Date() }, { zoneState: 'ready' as const }])(
    'has nothing to do for %j',
    async (more) => {
      await service.ensure(domainOf(more), { api, credentials: {} } as never);

      expect(dns.ensureDomainZone).not.toHaveBeenCalled();
    },
  );

  it('finds only a zone of the customer', async () => {
    await expect(service.find(domainOf())).resolves.toBeNull();
    dns.findOwnZone.mockResolvedValue(ZONE);
    await expect(service.find(domainOf({ dnsZoneId: 'z1' }))).resolves.toBe(ZONE);
    expect(dns.findOwnZone).toHaveBeenCalledWith('u1', 'z1');
  });
});
