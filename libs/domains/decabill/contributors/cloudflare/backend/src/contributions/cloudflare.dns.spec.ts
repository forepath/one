import { DNS_RECORD_TYPES, DnsProviderError } from '@forepath/decabill/backend/util-contributor-host';
import axios from 'axios';

import { CloudflareDns } from './cloudflare.dns';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;
const ZONE = '0123456789abcdef0123456789abcdef';

describe('CloudflareDns', () => {
  const originalEnv = { ...process.env };
  let provider: CloudflareDns;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, CLOUDFLARE_API_TOKEN: 'token-123', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32) };
    provider = new CloudflareDns();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('is known as Cloudflare and can do everything', () => {
    expect([provider.getType(), provider.getDisplayName()]).toEqual(['cloudflare', 'Cloudflare']);
    expect(provider.getCapabilities()).toEqual({ recordTypes: DNS_RECORD_TYPES, zoneCreation: true, proxied: true });
    expect(provider.accounts.fields.map(({ envKey }) => envKey)).toEqual([
      'CLOUDFLARE_API_TOKEN',
      'CLOUDFLARE_ACCOUNT_ID',
    ]);
  });

  it('is configured only with a token (read per call)', () => {
    expect(provider.isConfigured()).toBe(true);
    delete process.env['CLOUDFLARE_API_TOKEN'];
    expect(provider.isConfigured()).toBe(false);
  });

  it('creates zones in the configured account', async () => {
    mockedAxios.request.mockResolvedValue({
      data: {
        result: { id: ZONE, name: 'customer.example', status: 'pending', name_servers: ['A.NS.CLOUDFLARE.COM'] },
      },
    });

    await expect(provider.createZone('customer.example')).resolves.toEqual({
      ref: ZONE,
      name: 'customer.example',
      status: 'pending',
      nameservers: ['a.ns.cloudflare.com'],
    });
    expect(mockedAxios.request.mock.calls[0]?.[0].data).toEqual({
      name: 'customer.example',
      account: { id: 'a'.repeat(32) },
      type: 'full',
    });
  });

  it('refuses zone creation without an account id', async () => {
    delete process.env['CLOUDFLARE_ACCOUNT_ID'];

    await expect(provider.createZone('customer.example')).rejects.toBeInstanceOf(DnsProviderError);
    expect(mockedAxios.request).not.toHaveBeenCalled();
  });
});
