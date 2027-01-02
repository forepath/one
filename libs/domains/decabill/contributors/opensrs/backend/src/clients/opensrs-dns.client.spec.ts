import { OPENSRS_TEST_CREDENTIALS as credentials } from '../testing/opensrs.testing';

import { OpenSrsDnsClient } from './opensrs-dns.client';
import type { OpenSrsClient } from './opensrs.client';

describe('OpenSrsDnsClient', () => {
  const client = { call: jest.fn(), require: jest.fn(), listDomains: jest.fn() };
  const dns = new OpenSrsDnsClient(client as unknown as OpenSrsClient);

  beforeEach(() => jest.resetAllMocks());

  it('says whether the domain uses the nameservers of OpenSRS', async () => {
    client.call.mockResolvedValueOnce({ success: true, attributes: { nameservers_ok: '1' } });
    await expect(dns.getZone('example.com', credentials)).resolves.toMatchObject({
      ref: 'example.com',
      status: 'active',
    });
    client.call.mockResolvedValueOnce({ success: true, attributes: { nameservers_ok: '0' } });
    await expect(dns.getZone('example.com', credentials)).resolves.toMatchObject({ status: 'pending' });
    client.call.mockResolvedValueOnce({ success: false, attributes: {} });
    await expect(dns.getZone('example.com', credentials)).resolves.toBeNull();
  });

  it('creates and deletes zones and lists the domains as zones', async () => {
    client.listDomains.mockResolvedValue([{ name: 'example.com' }]);

    await expect(dns.createZone('example.com', credentials)).resolves.toMatchObject({ status: 'pending' });
    await dns.deleteZone('example.com', credentials);
    await expect(dns.listZoneNames(credentials)).resolves.toEqual(['example.com']);
    expect(client.require.mock.calls.map(([action]) => action)).toEqual(['create_dns_zone', 'delete_dns_zone']);
  });

  it('reads and writes the records of a zone by their type', async () => {
    client.require.mockResolvedValueOnce({
      attributes: { records: { A: [{ subdomain: 'www', ip_address: '192.0.2.1' }], TXT: { '0': { text: 'x' } } } },
    });

    const records = await dns.listRecords('example.com', credentials);

    expect(records).toMatchObject([
      { type: 'A', name: 'www.example.com', content: '192.0.2.1' },
      { type: 'TXT', name: 'example.com', content: 'x' },
    ]);
    await dns.replaceRecords('example.com', records, credentials);
    expect(client.require).toHaveBeenLastCalledWith(
      'set_dns_zone',
      {
        domain: 'example.com',
        records: { A: [{ subdomain: 'www', ip_address: '192.0.2.1' }], TXT: [{ subdomain: '', text: 'x' }] },
      },
      credentials,
    );
    client.require.mockResolvedValueOnce({ attributes: {} });
    await expect(dns.listRecords('example.com', credentials)).resolves.toEqual([]);
  });
});
