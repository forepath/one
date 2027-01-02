import { RegistrarError } from '@forepath/decabill/backend/util-contributor-host';

import { DYNADOT_TEST_CREDENTIALS as credentials } from '../testing/dynadot.testing';
import type { DynadotGlue } from '../types/dynadot.types';

import { DynadotDnsClient } from './dynadot-dns.client';
import type { DynadotClient } from './dynadot.client';

describe('DynadotDnsClient', () => {
  const request = jest.fn();
  const listDomains = jest.fn();
  const dns = new DynadotDnsClient({ request, listDomains } as unknown as DynadotClient);
  const answer = (glue?: DynadotGlue) => request.mockResolvedValue({ glue_info: glue });
  const changes = () => request.mock.calls.filter(([, method]) => method === 'POST');
  const record = (name: string, content = '192.0.2.1') => ({
    type: 'A' as const,
    name,
    content,
    ttl: 1,
    priority: null,
    proxied: null,
  });

  beforeEach(() => jest.resetAllMocks());

  it('shows a zone as active as soon as the domain uses the nameservers', async () => {
    answer({ glue_type: 'DNS' });
    await expect(dns.getZone('example.com', credentials)).resolves.toMatchObject({ status: 'active' });
    answer({ glue_type: 'NAME_SERVERS' });
    await expect(dns.getZone('example.com', credentials)).resolves.toMatchObject({ status: 'pending' });
    answer();
    await expect(dns.getZone('example.com', credentials)).resolves.toMatchObject({ status: 'pending' });
  });

  it('knows no zone of a domain that is missing, but reports other errors', async () => {
    request.mockRejectedValue(new RegistrarError('x', 'refused', 'not_found'));
    await expect(dns.getZone('example.com', credentials)).resolves.toBeNull();
    await expect(dns.createZone('example.com', credentials)).rejects.toMatchObject({ status: 404 });
    request.mockRejectedValue(new RegistrarError('x', 'unknown', 'unreachable'));
    await expect(dns.getZone('example.com', credentials)).rejects.toThrow(RegistrarError);
  });

  it('creates nothing for a domain that already has its zone', async () => {
    answer({ glue_type: 'DNS' });
    await expect(dns.createZone('example.com', credentials)).resolves.toMatchObject({ ref: 'example.com' });
    expect(changes()).toEqual([]);
  });

  it('lists the domains of the account', async () => {
    listDomains.mockResolvedValue([{ name: 'example.com' }, { name: 'example.net' }]);
    await expect(dns.listZoneNames(credentials)).resolves.toEqual(['example.com', 'example.net']);
  });

  it('joins the records of the domain and below it', async () => {
    answer({
      dns_main_list: [{ record_type: 'a', record_value1: '192.0.2.1' }],
      dns_sub_list: [{ record_type: 'a', record_value1: '192.0.2.2', sub_host: 'www' }],
    });
    expect((await dns.listRecords('example.com', credentials)).map(({ name }) => name)).toEqual([
      'example.com',
      'www.example.com',
    ]);
    answer();
    await expect(dns.listRecords('example.com', credentials)).resolves.toEqual([]);
  });

  it('empties a zone in use and leaves all others alone', async () => {
    answer({ glue_type: 'NAME_SERVERS', dns_main_list: [{ record_type: 'a' }] });
    await dns.deleteZone('example.com', credentials);
    answer({ glue_type: 'DNS', dns_main_list: [], dns_sub_list: [] });
    await dns.deleteZone('example.com', credentials);
    expect(changes()).toEqual([]);
    answer({ glue_type: 'DNS', dns_sub_list: [{ record_type: 'a' }] });
    await dns.deleteZone('example.com', credentials);
    expect(changes()).toEqual([
      [
        credentials,
        'POST',
        '/domains/example.com/records',
        { body: { dns_main_list: [], dns_sub_list: [], add_dns_to_current_setting: false } },
      ],
    ]);
  });

  it('never switches the nameservers by storing records', async () => {
    answer({ glue_type: 'NAME_SERVERS' });
    await expect(dns.replaceRecords('example.com', [], credentials)).rejects.toMatchObject({ status: 409 });
    expect(changes()).toEqual([]);
  });

  it.each([
    [20, 150, true],
    [21, 0, false],
    [0, 151, false],
  ])('allows 20 records for the domain and 150 below it (%i and %i)', async (main, sub, isAllowed) => {
    const records = [
      ...Array.from({ length: main }, () => record('example.com')),
      ...Array.from({ length: sub }, (_, index) => record(`h${index}.example.com`)),
    ];

    answer({ glue_type: 'DNS' });

    const change = dns.replaceRecords('example.com', records, credentials);

    await (isAllowed ? expect(change).resolves.toBeUndefined() : expect(change).rejects.toMatchObject({ status: 400 }));
    expect(changes()).toHaveLength(isAllowed ? 1 : 0);
  });
});
