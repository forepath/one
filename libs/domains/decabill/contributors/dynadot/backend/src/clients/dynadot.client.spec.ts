import { createHmac } from 'node:crypto';

import { registerProviderEnvDefaultFields } from '@forepath/decabill/backend/util-contributor-host';

import { DYNADOT_CREDENTIALS } from '../constants/dynadot.constants';
import { DYNADOT_TEST_CREDENTIALS, type DynadotTestRequest, fakeDynadot } from '../testing/dynadot.testing';

import { DynadotClient } from './dynadot.client';

const owner = {
  type: 'organization' as const,
  organization: 'Acme',
  firstName: 'Ada',
  lastName: 'Lovelace',
  street: 'Street 1',
  postalCode: '10115',
  city: 'Berlin',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'ada@example.com',
};

describe('DynadotClient', () => {
  let requests: DynadotTestRequest[];
  let answers: Record<string, unknown>;
  const client = new DynadotClient();
  const credentials = DYNADOT_TEST_CREDENTIALS;

  beforeAll(() => registerProviderEnvDefaultFields('dynadot', DYNADOT_CREDENTIALS));

  beforeEach(() => {
    answers = {};
    requests = fakeDynadot(answers);
  });

  afterEach(() => jest.restoreAllMocks());

  it('signs path, request id and body', async () => {
    await client.setLock('example.com', true, credentials);
    const [{ headers, path }] = requests;

    expect(headers['X-Signature']).toBe(
      createHmac('sha256', 'secret')
        .update(`key\n/restful/v2${path}\n${headers['X-Request-ID']}\n{"lock":true}`)
        .digest('base64'),
    );
  });

  it('registers without premium names and splits the phone number', async () => {
    answers['POST /domains/example.com/register'] = { expiration_date: '4080000000000' };
    await expect(
      client.register({ name: 'example.com', years: 1, contacts: { owner } }, credentials),
    ).resolves.toMatchObject({ status: 'active', expiresAt: new Date(4080000000000) });
    expect(requests[0].body).toMatchObject({
      register_premium: false,
      domain: { duration: 1, registrant_contact: { phone_cc: '49', phone_number: '30123456', organization: 'Acme' } },
    });
  });

  it('renews only for the known year and never with a late fee', async () => {
    answers['POST /domains/example.com/renew'] = { expiration_date: 4080000000000 };
    await client.renew('example.com', new Date('2027-05-01'), credentials);
    expect(requests[0].body).toMatchObject({ duration: 1, year: 2027, no_renew_if_late_renew_fee_needed: true });
  });

  it.each([
    [401, 'x', 'credentials_rejected', 'refused'],
    [400, 'Insufficient funds', 'insufficient_balance', 'refused'],
    [400, 'Domain is not available', 'unavailable', 'refused'],
    [404, 'x', 'not_found', 'refused'],
  ])('maps the refusal %d %s', async (status, message, code, outcome) => {
    answers['POST /domains/example.com/renew'] = { status, message };
    await expect(client.renew('example.com', new Date(), credentials)).rejects.toMatchObject({ code, outcome });
  });

  it('reads a domain', async () => {
    answers['GET /domains/example.com'] = {
      domain_info: {
        domain_name: 'example.com',
        expiration_date: 4080000000000,
        locked: 'Yes',
        privacy: 'Full Privacy',
        renew_option: 'no renew',
        status: 'active',
        registrant_unverified: 'No',
      },
    };
    answers['GET /domains/example.com/nameservers'] = { glue_type: 'DNS' };
    answers['GET /domains/example.com/dnssec'] = {
      dnssec_info_list: [{ key_tag: 2, algorithm: 'ECDSA (13)', digest_type: 'SHA-256 (2)', digest: 'ab' }],
    };
    await expect(client.getDomain('example.com', credentials)).resolves.toMatchObject({
      status: 'active',
      locked: true,
      privacy: true,
      autoRenew: false,
      nameservers: ['ns1.dyna-ns.net', 'ns2.dyna-ns.net'],
      dsRecords: [{ keyTag: 2, algorithm: 13, digestType: 2, digest: 'AB' }],
    });
  });

  it('finds a running transfer of a domain that is not in the account yet', async () => {
    answers['GET /domains/example.com'] = { status: 404, message: 'x' };
    answers['GET /domains/example.com/transfer_status'] = {
      domain_transfer_status_list: [{ transfer_status: 'Waiting', order_created_date: 2 }],
    };
    await expect(client.getDomain('example.com', credentials)).resolves.toEqual({
      name: 'example.com',
      status: 'pending_transfer_in',
    });
    answers['GET /domains/example.com/transfer_status'] = { status: 404, message: 'x' };
    await expect(client.getDomain('example.com', credentials)).resolves.toBeNull();
  });

  it('leaves the DNS of a domain alone that already uses it', async () => {
    answers['GET /domains/example.com/nameservers'] = { glue_type: 'dns' };
    await client.setNameservers('example.com', ['ns1.dyna-ns.net', 'ns2.dyna-ns.net'], credentials);
    expect(requests.map(({ method }) => method)).toEqual(['GET']);
  });
});
