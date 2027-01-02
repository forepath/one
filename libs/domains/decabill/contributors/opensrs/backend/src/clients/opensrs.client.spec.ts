import { createHash } from 'node:crypto';

import {
  fakeOpenSrs,
  OPENSRS_TEST_CREDENTIALS as credentials,
  OPENSRS_TEST_OWNER as owner,
  type OpenSrsTestHandlers,
  type OpenSrsTestRequest,
  opsAnswer as answer,
} from '../testing/opensrs.testing';

import { OpenSrsClient } from './opensrs.client';

describe('OpenSrsClient', () => {
  let requests: OpenSrsTestRequest[];
  let handlers: OpenSrsTestHandlers;
  const client = new OpenSrsClient();

  beforeEach(() => {
    handlers = {};
    requests = fakeOpenSrs(handlers);
  });

  afterEach(() => jest.restoreAllMocks());

  it('signs requests and always sends customer accounts to the live system', async () => {
    process.env.OPENSRS_SANDBOX = 'true';
    handlers['lookup'] = () => answer({ status: 'available' }, '210');

    await expect(client.checkAvailability('example.com', credentials)).resolves.toBe('available');

    const { headers, raw, url } = requests[0];
    const md5 = (value: string) => createHash('md5').update(value).digest('hex');

    expect(headers['X-Signature']).toBe(md5(md5(`${raw}key`) + 'key'));
    expect(url).toBe('https://rr-n1-tor.opensrs.net:55443');
    await client.checkAvailability('example.com', { values: credentials.values });
    expect(requests[1].url).toBe('https://horizon.opensrs.net:55443');
    delete process.env.OPENSRS_SANDBOX;
  });

  it('orders one year without renewal at the registrar and with an owner profile of its own', async () => {
    handlers['sw_register'] = () => answer({ id: '1' });

    await expect(
      client.register({ name: 'example.com', years: 1, contacts: { owner }, privacy: true }, credentials),
    ).resolves.toEqual({ name: 'example.com', status: 'pending_registration' });

    const { attributes } = requests[0];

    expect(attributes).toMatchObject({
      reg_type: 'new',
      period: '1',
      auto_renew: '0',
      handle: 'process',
      f_whois_privacy: '1',
      custom_nameservers: '0',
    });
    expect(attributes['reg_username']).toMatch(/^[a-z0-9]{3,20}$/);
    expect(attributes['reg_password']).toMatch(/^[a-z0-9]{10,20}$/);
    expect(attributes['contact_set']).toMatchObject({ owner: { last_name: 'O<&>', phone: '+4930123456' } });
  });

  it.each([
    ['485', 'Domain taken', 'unavailable'],
    ['541', 'Year mismatch', 'already_renewed'],
    ['440', 'x', 'insufficient_balance'],
    ['465', 'Invalid phone', 'invalid_contact'],
  ])('maps the refusal %s', async (code, text, reason) => {
    handlers['renew'] = () => answer({}, code, '0', text);
    await expect(client.renew('example.com', new Date('2027-05-01'), credentials)).rejects.toMatchObject({
      outcome: 'refused',
      code: reason,
    });
    expect(requests[0].attributes).toMatchObject({ currentexpirationyear: '2027', period: '1' });
  });

  it('reports the state of a domain and knows running transfers', async () => {
    handlers['get'] = ({ attributes }) => {
      switch (attributes['type']) {
        case 'all_info':
          return attributes['domain'] === 'example.com'
            ? answer({
                auto_renew: '0',
                expiredate: '2099-05-01 10:00:00',
                nameserver_list: [{ name: 'NS1.example.net', sort_order: '1' }],
              })
            : answer({}, '415', '0');
        case 'status':
          return answer({ lock_state: '1' });
        case 'whois_privacy_state':
          return answer({ state: 'enabled' });
        default:
          return answer({ dnssec: [{ key_tag: '7', algorithm: '8', digest_type: '2', digest: 'ab' }] });
      }
    };

    handlers['check_transfer'] = ({ attributes }) =>
      answer({ status: attributes['domain'] === 'moving.com' ? 'pending_owner' : 'undef' });

    await expect(client.getDomain('example.com', credentials)).resolves.toEqual({
      name: 'example.com',
      status: 'active',
      expiresAt: new Date('2099-05-01T10:00:00Z'),
      nameservers: ['ns1.example.net'],
      autoRenew: false,
      locked: true,
      privacy: true,
      dsRecords: [{ keyTag: 7, algorithm: 8, digestType: 2, digest: 'AB' }],
      ownerVerificationPending: false,
    });
    await expect(client.getDomain('moving.com', credentials)).resolves.toMatchObject({ status: 'pending_transfer_in' });
    await expect(client.getDomain('other.com', credentials)).resolves.toBeNull();
  });
});
