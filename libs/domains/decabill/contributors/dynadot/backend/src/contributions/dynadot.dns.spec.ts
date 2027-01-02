import { registerProviderEnvDefaultFields } from '@forepath/decabill/backend/util-contributor-host';

import { DynadotClient } from '../clients/dynadot.client';
import { DYNADOT_CREDENTIALS } from '../constants/dynadot.constants';
import { DYNADOT_TEST_VALUES, type DynadotTestRequest, fakeDynadot } from '../testing/dynadot.testing';

import { DynadotDns } from './dynadot.dns';

describe('DynadotDns', () => {
  let requests: DynadotTestRequest[];
  let answers: Record<string, unknown>;

  beforeAll(() => registerProviderEnvDefaultFields('dynadot', DYNADOT_CREDENTIALS));

  const provider = new DynadotDns(new DynadotClient());
  const dns = provider.accounts.bind(DYNADOT_TEST_VALUES);

  beforeEach(() => {
    answers = {};
    requests = fakeDynadot(answers);
  });

  afterEach(() => jest.restoreAllMocks());

  it('is known under the name of the registrar', () => {
    expect(provider.getType()).toBe('dynadot');
    expect(provider.getDisplayName()).toBe('Dynadot');
    expect(provider.getCapabilities()).toEqual({
      recordTypes: ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'CAA'],
      zoneCreation: true,
      proxied: false,
    });
  });

  it('signs in with exactly the account it is bound to', async () => {
    const other = provider.accounts.bind({ DYNADOT_API_KEY: 'other', DYNADOT_API_SECRET: 'secret' });

    await other.getZone('example.com');
    await dns.getZone('example.com');
    expect(requests.map(({ headers }) => headers['Authorization'])).toEqual(['Bearer other', 'Bearer key']);
    expect(provider.accounts.bind({ DYNADOT_API_KEY: 'key' }).isConfigured()).toBe(false);
  });

  it('stores records only for domains that use its nameservers', async () => {
    const input = { type: 'A' as const, name: 'www.example.com', content: '192.0.2.1', ttl: 1 };

    answers['GET /domains/example.com/records'] = { glue_info: { glue_type: 'NAME_SERVERS' } };
    await expect(dns.createRecord('example.com', input)).rejects.toMatchObject({ status: 409 });

    answers['GET /domains/example.com/records'] = {
      glue_info: {
        glue_type: 'DNS',
        dns_main_list: [{ record_type: 'forward', record_value1: 'https://x.example', record_value2: '301' }],
        dns_sub_list: [],
      },
    };
    await dns.createRecord('example.com', input);
    expect(requests[requests.length - 1].body).toEqual({
      dns_main_list: [{ record_type: 'forward', record_value1: 'https://x.example', record_value2: '301' }],
      dns_sub_list: [{ record_type: 'a', record_value1: '192.0.2.1', sub_host: 'www' }],
      add_dns_to_current_setting: false,
    });
  });

  it('changes and deletes single records and writes the whole zone back', async () => {
    const glue = {
      glue_type: 'DNS',
      dns_main_list: [{ record_type: 'mx', record_value1: 'mail.example.com', record_value2: '5' }],
      dns_sub_list: [{ record_type: 'a', record_value1: '192.0.2.1', sub_host: 'www' }],
    };

    answers['GET /domains/example.com/records'] = { glue_info: glue };

    const [mx, www] = await dns.listRecords('example.com');

    expect([mx, www]).toMatchObject([
      { type: 'MX', name: 'example.com', priority: 5 },
      { type: 'A', name: 'www.example.com', priority: null },
    ]);
    await dns.updateRecord('example.com', www.id, {
      type: 'A',
      name: 'www.example.com',
      content: '192.0.2.9',
      ttl: 1,
    });
    expect(requests[requests.length - 1].body).toMatchObject({
      dns_main_list: glue.dns_main_list,
      dns_sub_list: [{ record_type: 'a', record_value1: '192.0.2.9', sub_host: 'www' }],
    });
    await dns.deleteRecord('example.com', mx.id);
    expect(requests[requests.length - 1].body).toMatchObject({
      dns_main_list: [],
      dns_sub_list: glue.dns_sub_list,
    });
  });

  it('checks credentials with the list of domains', async () => {
    await expect(dns.verifyCredentials()).resolves.toBe('valid');
    answers['GET /domains'] = { status: 401, message: 'x' };
    await expect(dns.verifyCredentials()).resolves.toBe('rejected');
  });
});
