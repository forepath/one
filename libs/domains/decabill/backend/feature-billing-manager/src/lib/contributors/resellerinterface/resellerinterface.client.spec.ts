import axios from 'axios';

import { ResellerInterfaceDnsProvider } from './resellerinterface-dns.provider';
import { ResellerInterfaceClient } from './resellerinterface.client';

const values = { RESELLERINTERFACE_USERNAME: 'api', RESELLERINTERFACE_PASSWORD: 'pass' };
const credentials = { strict: true, values };
const owner = {
  type: 'person' as const,
  firstName: 'Ada',
  lastName: 'Lovelace',
  street: 'Street 1',
  postalCode: '10115',
  city: 'Berlin',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'ada@example.com',
};

describe('ResellerInterfaceClient', () => {
  let client: ResellerInterfaceClient;
  let answers: Record<string, unknown>;
  const requests: { path: string; form: Record<string, string>; cookie?: string }[] = [];
  const sent = (path: string) => requests.filter((request) => request.path === path).map(({ form }) => form);

  beforeEach(() => {
    client = new ResellerInterfaceClient();
    requests.length = 0;
    answers = {
      'reseller/login': { coreSID: 'session-1234' },
      'domain/list': { list: [{ domainID: 7, domain: 'example.de', domainAce: 'example.de', state: 'ACTIVE' }] },
      'domain/details': { domain: { state: 'ACTIVE', nameserver: { LIVE: [{ nameserver: 'NS1.example.net' }] } } },
      'domain/getDnssec': { dnssec: {} },
      'billing/listForRenewal': {
        list: [{ productGroup: 'domain', name: 'example.de', renew: true, expireDate: '02.09.2099' }],
      },
      'tld/details': { tldInfo: { settings: { feature: { dnssecMode: 'DNSKEY' } } } },
      'handle/create': { handleName: 'ADA1' },
    };
    jest.spyOn(axios, 'request').mockImplementation(async ({ url, data, headers }) => {
      const path = url!.replace('https://core.resellerinterface.de/', '');

      requests.push({
        path,
        form: Object.fromEntries(new URLSearchParams(data as string)),
        cookie: (headers as Record<string, string>)['Cookie'],
      });
      const answer = answers[path];
      const next = Array.isArray(answer) ? answer.shift() : answer;

      return { status: 200, headers: {}, data: { state: 1000, ...(next as object) } } as never;
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('reuses its session and signs in again when it is over', async () => {
    answers['domain/check'] = [
      { results: [{ result: 'free' }] },
      { state: 2100 },
      { results: [{ result: 'connect' }] },
    ];
    await expect(client.checkAvailability('example.de', credentials)).resolves.toBe('available');
    await expect(client.checkAvailability('example.de', credentials)).resolves.toBe('taken');
    expect(sent('reseller/login')).toHaveLength(2);
    expect(requests[1]).toMatchObject({ cookie: 'coreSID=session-1234', form: { 'domain[0]': 'example.de' } });
  });

  it('says how a domain is renewed, as the account decides', async () => {
    await expect(client.getDomain('example.de', credentials)).resolves.toMatchObject({
      status: 'active',
      expiresAt: new Date('2099-09-02'),
      autoRenew: true,
      renewal: 'automatic',
      nameservers: ['ns1.example.net'],
    });

    answers['billing/listForRenewal'] = { list: [{ name: 'example.de', renew: false, expireDate: '02.09.2099' }] };
    await expect(client.getDomain('example.de', credentials)).resolves.toMatchObject({
      autoRenew: false,
      renewal: 'explicit',
    });
  });

  it('ends a domain on its last day and never at once', async () => {
    await client.setAutoRenew('example.de', false, credentials);
    expect(sent('domain/delete')).toEqual([{ domain: '7', date: '2099-09-02' }]);

    answers['billing/listForRenewal'] = { list: [] };
    await expect(client.setAutoRenew('example.de', false, credentials)).rejects.toMatchObject({ outcome: 'refused' });
    expect(sent('domain/delete')).toHaveLength(1);
  });

  it('does not renew a second time', async () => {
    await expect(client.renew('example.de', new Date('2098-09-02'), credentials)).rejects.toMatchObject({
      code: 'already_renewed',
    });
    expect(sent('domain/renew')).toHaveLength(0);
    await client.renew('example.de', new Date('2099-09-02'), credentials);
    expect(sent('domain/renew')).toEqual([{ domain: '7', runtime: '12' }]);
  });

  it('registers with one handle per contact and never a premium name', async () => {
    await client.register(
      { name: 'example.de', years: 1, contacts: { owner }, nameservers: ['ns1.example.net', 'ns2.example.net'] },
      credentials,
    );
    expect(sent('handle/create')).toHaveLength(1);
    expect(sent('domain/create')[0]).toMatchObject({
      'handles[owner]': 'ADA1',
      'handles[zone]': 'ADA1',
      'nameserver[1][nameserver]': 'ns2.example.net',
      redirectMode: 'external',
      premiumOK: '0',
      runtime: '12',
    });
  });

  it('sends the key itself where the registry wants it', async () => {
    const record = { keyTag: 1, algorithm: 13, digestType: 2, digest: 'AB' };

    await expect(client.setDsRecords('example.de', [record], credentials)).rejects.toMatchObject({
      code: 'not_supported',
    });
    await client.setDsRecords('example.de', [{ ...record, publicKey: 'a2V5' }], credentials);
    expect(sent('domain/setDnssec')[0]).toMatchObject({ 'dnssec[0][type]': 'DNSKEY', 'dnssec[0][key]': 'a2V5' });
    await client.setDsRecords('example.de', [], credentials);
    expect(sent('domain/setDnssec')[1]).toEqual({ domain: '7', 'dnssec[0][type]': 'NONE' });
    expect(sent('domain/update')).toHaveLength(2);
  });

  it.each([
    [2006, 'not_sent', 'rate_limited'],
    [2401, 'refused', 'insufficient_balance'],
    [2105, 'refused', 'credentials_rejected'],
  ])('maps the code %d', async (state, outcome, code) => {
    answers['domain/renew'] = { state };
    await expect(client.renew('example.de', new Date('2099-09-02'), credentials)).rejects.toMatchObject({
      outcome,
      code,
    });
  });

  it('manages records and the signing of zones', async () => {
    const provider = new ResellerInterfaceDnsProvider(client).accounts.bind(values);
    const ns = { id: 1, name: 'example.de', type: 'NS', content: 'ns.ri.example.' };
    const a = { id: 2, name: 'www.example.de', type: 'A', content: '192.0.2.1', ttl: 300 };

    answers['dns/getZoneDetails'] = [{ records: [ns] }, { records: [ns] }, { records: [ns, a] }];
    await expect(provider.getZone('example.de')).resolves.toMatchObject({ nameservers: ['ns.ri.example'] });
    await expect(
      provider.createRecord('example.de', { type: 'A', name: 'www.example.de', content: '192.0.2.1', ttl: 300 }),
    ).resolves.toMatchObject({ id: '2', ttl: 300 });

    answers['domain/getDnssec'] = {
      dnssec: { PENDING: { 0: { type: 'DNSKEY', dnskeyFlag: 257, dnskeyAlgorithm: 8, key: 'a2V5' } } },
    };
    await expect(provider.setDnssec!('example.de', true)).resolves.toMatchObject({
      enabled: true,
      ds: { algorithm: 8, digestType: 2, publicKey: 'a2V5' },
    });
    expect(sent('dns/enableDnssec')).toHaveLength(1);
  });
});
