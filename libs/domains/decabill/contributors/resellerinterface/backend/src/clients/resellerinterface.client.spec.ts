import {
  fakeResellerInterface,
  RESELLERINTERFACE_TEST_CREDENTIALS as credentials,
  RESELLERINTERFACE_TEST_OWNER as owner,
  resellerInterfaceTestAnswers,
  type ResellerInterfaceTestRequest,
} from '../testing/resellerinterface.testing';

import { ResellerInterfaceClient } from './resellerinterface.client';

describe('ResellerInterfaceClient', () => {
  let client: ResellerInterfaceClient;
  let answers: Record<string, unknown>;
  let requests: ResellerInterfaceTestRequest[];
  const sent = (path: string): Record<string, string>[] =>
    requests.filter((request) => request.path === path).map(({ form }) => form);

  beforeEach(() => {
    client = new ResellerInterfaceClient();
    answers = resellerInterfaceTestAnswers();
    requests = fakeResellerInterface(answers);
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
});
