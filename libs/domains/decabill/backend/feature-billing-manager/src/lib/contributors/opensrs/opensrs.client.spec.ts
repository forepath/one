import { createHash } from 'node:crypto';

import axios from 'axios';

import type { RegistrarContact } from '../shared/domain-registrar.types';

import { OpenSrsDnsProvider } from './opensrs-dns.provider';
import { buildOpsRequest, parseOpsResponse, type OpsValue } from './opensrs-xml.utils';
import { OpenSrsClient } from './opensrs.client';

const credentials = { strict: true, values: { OPENSRS_USERNAME: 'shop', OPENSRS_API_KEY: 'key' } };
const owner: RegistrarContact = {
  type: 'person',
  firstName: 'Ada',
  lastName: 'O<&>',
  street: 'Street 1',
  postalCode: '10115',
  city: 'Berlin',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'ada@example.com',
};

type Request = { action: string; object: string; attributes: Record<string, OpsValue> };

function answer(attributes: Record<string, OpsValue>, code = '200', success = '1', text = 'ok') {
  const body = buildOpsRequest('reply', 'x', attributes).replace(
    '<item key="protocol">XCP</item>',
    `<item key="protocol">XCP</item><item key="is_success">${success}</item><item key="response_code">${code}</item><item key="response_text">${text}</item>`,
  );

  return { status: 200, headers: {}, data: body };
}

describe('OpenSrsClient', () => {
  const requests: (Request & { url: string; headers: Record<string, string>; raw: string })[] = [];
  let handlers: Record<string, (request: Request) => ReturnType<typeof answer>>;
  const client = new OpenSrsClient();

  beforeEach(() => {
    requests.length = 0;
    handlers = {};
    jest.spyOn(axios, 'request').mockImplementation(async (config) => {
      const block = parseOpsResponse(config.data as string) as unknown as Request;

      requests.push({ ...block, url: config.url!, headers: config.headers as never, raw: config.data as string });

      return (handlers[block.action]?.(block) ?? answer({}, '400', '0', 'unknown')) as never;
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('keeps nesting and special characters', () => {
    const value = { a: ['1', { b: `<&>"'ü` }], c: '' };

    expect(parseOpsResponse(buildOpsRequest('x', 'y', value))?.['attributes']).toEqual(value);
    expect(parseOpsResponse('<html/>')).toBeNull();
  });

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

  it('writes a zone back with all other records', async () => {
    const zone: Record<string, OpsValue> = {
      A: [{ subdomain: '', ip_address: '192.0.2.1' }],
      TXT: [{ subdomain: 'x', text: 'a "b"' }],
    };

    handlers['get_dns_zone'] = () => answer({ nameservers_ok: '1', records: zone });
    handlers['set_dns_zone'] = () => answer({});
    const provider = new OpenSrsDnsProvider(client).accounts.bind(credentials.values);
    const [first] = await provider.listRecords('example.com');

    expect(first).toMatchObject({ type: 'A', name: 'example.com', content: '192.0.2.1' });
    await provider.createRecord('example.com', {
      type: 'MX',
      name: 'example.com',
      content: 'mail.example.com',
      ttl: 1,
      priority: 5,
    });
    expect(requests[requests.length - 1].attributes['records']).toEqual({
      ...zone,
      MX: [{ subdomain: '', hostname: 'mail.example.com', priority: '5' }],
    });

    await provider.deleteRecord('example.com', first.id);
    expect(requests[requests.length - 1].attributes['records']).toEqual({ TXT: zone['TXT'] });
    await expect(provider.deleteRecord('example.com', 'missing')).rejects.toMatchObject({ status: 404 });
    await expect(provider.listRecords('../x')).rejects.toMatchObject({ status: 400 });
  });
});
