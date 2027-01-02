import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { createDnsTestServices, type DnsTestServices, mockOf } from '../testing/dns-manager-services.testing';
import type { DnsRecordScope } from '../types/dns-records.types';

const A = { type: 'A', name: 'www', content: '192.0.2.1' };

describe('DnsRecordsService', () => {
  let records: DnsTestServices['records'];
  let provider: DnsTestServices['provider'];
  let owned: DnsTestServices['owned'];
  let publish: DnsTestServices['publish'];
  const scope = (overrides: Partial<DnsRecordScope> = {}): DnsRecordScope =>
    ({
      zone: { id: 'zone-1', name: 'example.org', providerZoneRef: 'ref-1' },
      scope: 'zone',
      root: 'example.org',
      provider,
      subscriptionId: null,
      grantId: null,
      recordQuota: 1,
      asAdmin: false,
      ...overrides,
    }) as DnsRecordScope;
  const record = (overrides: object = {}) => ({
    id: 'r1',
    type: 'A',
    name: 'www.example.org',
    content: '192.0.2.1',
    ttl: 1,
    ...overrides,
  });

  beforeEach(() => {
    ({ records, provider, owned, publish } = createDnsTestServices());
  });

  it('protects the name servers of a domain', async () => {
    mockOf(provider, 'getRecord').mockResolvedValue(record({ type: 'NS', name: 'example.org' }));

    await expect(records.delete(scope(), 'r1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(provider['deleteRecord']).not.toHaveBeenCalled();
  });

  it('never reaches records outside the domain', async () => {
    mockOf(provider, 'getRecord').mockResolvedValue(record({ name: 'www.other.org' }));

    await expect(records.update(scope(), 'r1', A)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('leaves records of other add-ons alone', async () => {
    mockOf(provider, 'getRecord').mockResolvedValue(record());
    mockOf(owned, 'findByZoneAndRecord').mockResolvedValue({ ownerModule: 'application-store' });

    await expect(records.delete(scope(), 'r1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('limits the number of records for customers only', async () => {
    mockOf(provider, 'listRecords').mockResolvedValue([record()]);

    await expect(records.create(scope(), A)).rejects.toBeInstanceOf(BadRequestException);
    await expect(records.create(scope({ asAdmin: true }), A)).resolves.toBeDefined();
  });

  it('reports who deleted a record', async () => {
    mockOf(provider, 'getRecord').mockResolvedValue(record());
    await records.delete(scope(), 'r1');

    expect(publish).toHaveBeenCalledWith('dns_zone.record.deleted', {
      subscriptionId: null,
      grantId: null,
      zoneId: 'zone-1',
      recordId: 'r1',
      recordType: 'A',
      name: 'www.example.org',
      actor: 'customer',
    });
  });
});
