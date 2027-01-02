import { checkEventData } from '@forepath/shared/backend/util-contributors';

import { DNS_MANAGER_EVENTS } from './dns-manager.events';

const ZONE = {
  id: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01',
  name: 'example.org',
  kind: 'customer',
  providerType: 'cloudflare',
  status: 'pending',
  isServiceHostnameZone: false,
  ownerUserId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a02',
  customerDnsAccountId: null,
};
const eventOf = (type: string) => {
  const found = DNS_MANAGER_EVENTS.find((entry) => entry.type === type);

  if (!found) throw new Error(`There is no event ${type}`);

  return found;
};

describe('events of the DNS add-on', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect(DNS_MANAGER_EVENTS.map(({ type }) => type)).toEqual([
      'dns_zone.expiring',
      'dns_zone.expired',
      'dns_zone.records_left',
      'dns_zone.grant.created',
      'dns_zone.grant.updated',
      'dns_zone.grant.deleted',
      'dns_zone.record.created',
      'dns_zone.record.updated',
      'dns_zone.record.deleted',
    ]);
    expect(DNS_MANAGER_EVENTS.every(({ webhook, scope }) => webhook && scope === 'dns:read')).toBe(true);
  });

  it('keep empty fields of domains', () => {
    const expiring = { ...ZONE, removalAt: '2027-01-02T00:00:00.000Z' };

    expect(checkEventData(eventOf('dns_zone.expired'), ZONE)).toEqual({ data: ZONE, problems: [] });
    expect(checkEventData(eventOf('dns_zone.expiring'), expiring)).toEqual({ data: expiring, problems: [] });
  });

  it('never send the content of a record', () => {
    const record = {
      subscriptionId: null,
      grantId: null,
      zoneId: ZONE.id,
      recordId: 'r1',
      recordType: 'TXT',
      name: 'example.org',
      actor: 'customer',
    };

    expect(checkEventData(eventOf('dns_zone.record.created'), { ...record, content: 'token' })).toEqual({
      data: record,
      problems: [],
    });
  });

  it('tell customers about the end of a domain in the console and by email', () => {
    const told = DNS_MANAGER_EVENTS.filter(({ notice }) => notice);

    expect(told.map(({ type, notice }) => [type, notice?.params])).toEqual([
      ['dns_zone.expiring', [['zoneId', 'id'], 'name', 'removalAt']],
      ['dns_zone.expired', [['zoneId', 'id'], 'name']],
      ['dns_zone.records_left', [['zoneId', 'id'], 'name', 'records']],
    ]);
    expect(told.every(({ email }) => !!email)).toBe(true);
  });
});
