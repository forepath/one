import { RegistrarError } from '@forepath/decabill/backend/util-contributor-host';

import { RESELLERINTERFACE_TEST_CREDENTIALS as credentials } from '../testing/resellerinterface.testing';

import { ResellerInterfaceDnsClient } from './resellerinterface-dns.client';
import type { ResellerInterfaceClient } from './resellerinterface.client';

describe('ResellerInterfaceDnsClient', () => {
  const client = { call: jest.fn(), listDomains: jest.fn() };
  const dns = new ResellerInterfaceDnsClient(client as unknown as ResellerInterfaceClient);

  beforeEach(() => jest.resetAllMocks());

  it('prefers the nameservers of the reseller over those of the zone', async () => {
    const records = [{ id: 1, name: 'example.de', type: 'NS', content: 'NS2.example.net.' }];

    client.call.mockResolvedValueOnce({ vns: { hostname: ['ns1.example.org'] }, records });
    await expect(dns.getZone('example.de', credentials)).resolves.toMatchObject({ nameservers: ['ns1.example.org'] });
    client.call.mockResolvedValueOnce({ records });
    await expect(dns.getZone('example.de', credentials)).resolves.toMatchObject({ nameservers: ['ns2.example.net'] });
  });

  it('knows missing zones and passes other errors on', async () => {
    client.call.mockRejectedValueOnce(new RegistrarError('x', 'refused', 'not_found'));
    await expect(dns.getZone('example.de', credentials)).resolves.toBeNull();
    client.call.mockRejectedValueOnce(new RegistrarError('x', 'unknown', 'unreachable'));
    await expect(dns.getZone('example.de', credentials)).rejects.toMatchObject({ code: 'unreachable' });
  });

  it('creates and deletes zones and lists the domains as zones', async () => {
    client.listDomains.mockResolvedValue([{ name: 'example.de' }]);
    client.call.mockResolvedValue({ records: [] });

    await expect(dns.createZone('example.de', credentials)).resolves.toMatchObject({ ref: 'example.de' });
    await dns.deleteZone('example.de', credentials);
    await expect(dns.listZoneNames(credentials)).resolves.toEqual(['example.de']);
    expect(client.call.mock.calls.map(([, path]) => path)).toEqual([
      'dns/createZone',
      'dns/getZoneDetails',
      'dns/deleteZone',
    ]);
  });

  it('reads records with the priority only where it has a meaning', async () => {
    client.call.mockResolvedValue({
      records: {
        a: { id: 1, name: 'example.de', type: 'MX', content: 'mail.example.de.', priority: 5, ttl: 300 },
        b: { id: 2, name: 'example.de', type: 'TXT', content: '"v=spf1"', priority: 0 },
      },
    });
    await expect(dns.listRecords('example.de', credentials)).resolves.toMatchObject([
      { id: '1', content: 'mail.example.de', priority: 5, ttl: 300 },
      { id: '2', content: 'v=spf1', priority: null, ttl: 1 },
    ]);
  });
});
