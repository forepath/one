import axios from 'axios';

import { CustomerCloudVerificationError } from '../../cloud-accounts/constants/customer-cloud.constants';
import { createDomainRegistrarModule } from '../shared/domain-registrar.module-factory';

import { CloudflareRegistrarClient } from './cloudflare-registrar.client';

const ACCOUNT = 'a'.repeat(32);
const credentials = {
  strict: true,
  values: { CLOUDFLARE_REGISTRAR_API_TOKEN: 'token', CLOUDFLARE_REGISTRAR_ACCOUNT_ID: ACCOUNT },
};
const owner = {
  type: 'person' as const,
  firstName: 'Jörg',
  lastName: 'Straße',
  street: 'Weg 1',
  postalCode: '10115',
  city: 'Köln',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'j@example.com',
};
const registration = {
  domain_name: 'example.com',
  status: 'active',
  expires_at: '2099-01-01T00:00:00Z',
  auto_renew: true,
  locked: true,
  privacy_mode: 'redaction',
};

describe('CloudflareRegistrarClient', () => {
  const client = new CloudflareRegistrarClient();
  const requests: { method: string; path: string; body: unknown }[] = [];
  let answers: Record<string, unknown>;

  beforeEach(() => {
    requests.length = 0;
    answers = {};
    jest.spyOn(axios, 'request').mockImplementation(async ({ method, url, data }) => {
      const path = url!.replace(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/registrar`, '');

      requests.push({ method: method!, path, body: data });
      const answer = answers[`${method} ${path}`];

      return (
        answer === undefined
          ? { status: 404, data: { success: false, errors: [] }, headers: {} }
          : typeof answer === 'number'
            ? { status: answer, data: { success: false, errors: [{ message: 'no' }] }, headers: {} }
            : { status: 200, data: { success: true, result: answer }, headers: {} }
      ) as never;
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('reads a domain with the nameservers of its zone', async () => {
    answers['GET /registrations/example.com'] = registration;
    answers['GET https://api.cloudflare.com/client/v4/zones'] = [
      { name: 'example.com', name_servers: ['Ada.ns.cloudflare.com', 'bob.ns.cloudflare.com'] },
    ];
    await expect(client.getDomain('example.com', credentials)).resolves.toEqual({
      name: 'example.com',
      status: 'active',
      expiresAt: new Date('2099-01-01'),
      autoRenew: true,
      locked: true,
      privacy: true,
      nameservers: ['ada.ns.cloudflare.com', 'bob.ns.cloudflare.com'],
      ownerVerificationPending: false,
    });
  });

  it('knows an order that is still running', async () => {
    answers['GET /registrations/example.com/registration-status'] = { state: 'in_progress' };
    await expect(client.getDomain('example.com', credentials)).resolves.toMatchObject({
      status: 'pending_registration',
    });
    delete answers['GET /registrations/example.com/registration-status'];
    await expect(client.getDomain('example.com', credentials)).resolves.toBeNull();
  });

  it('registers without automatic renewal and writes contacts in ASCII', async () => {
    answers['POST /registrations'] = { state: 'pending' };
    await client.register({ name: 'example.com', years: 1, contacts: { owner }, privacy: true }, credentials);
    expect(requests[0].body).toMatchObject({
      auto_renew: false,
      privacy_mode: 'redaction',
      contacts: { registrant: { postal_info: { name: 'Joerg Strasse', address: { city: 'Koeln' } } } },
    });
    await expect(
      client.register({ name: 'example.com', years: 1, contacts: { owner: { ...owner, city: '東京' } } }, credentials),
    ).rejects.toMatchObject({ code: 'invalid_contact' });
  });

  it('lists endings with prices, without those that need extra data', async () => {
    answers['GET /extensions'] = [
      { metadata: { name: 'com' }, registration_schema: { required: ['domain_name'] } },
      { metadata: { name: 'us' }, registration_schema: { required: ['contact_extensions'] } },
    ];
    jest.spyOn(client as never, 'check' as never).mockImplementation((async (names: string[]) =>
      names.map((name) => ({
        name,
        registrable: true,
        pricing: { currency: 'USD', registration_cost: '9.15', renewal_cost: '10.44' },
      }))) as never);
    await expect(client.listTlds(credentials)).resolves.toEqual([
      expect.objectContaining({
        tld: 'com',
        prices: { currency: 'USD', register: 9.15, renew: 10.44, transfer: 10.44 },
      }),
    ]);
  });

  it('checks accounts by reading only', async () => {
    const module = createDomainRegistrarModule({ providerId: 'x', catalogCurrency: 'USD', api: client });

    answers['GET /registrations'] = [];
    await expect(module.verifyCredentials!(credentials)).resolves.toEqual({ valid: true });
    answers['GET /registrations'] = 403;
    await expect(module.verifyCredentials!(credentials)).resolves.toEqual({
      valid: false,
      error: CustomerCloudVerificationError.REJECTED,
    });
    expect(requests.every(({ method }) => method === 'GET')).toBe(true);
  });
});
