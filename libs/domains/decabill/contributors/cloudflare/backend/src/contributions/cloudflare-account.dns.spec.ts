import { DnsProviderError } from '@forepath/decabill/backend/util-contributor-host';
import axios from 'axios';

import { CloudflareAccountDns } from './cloudflare-account.dns';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;
const ZONE = '0123456789abcdef0123456789abcdef';
const RECORD = 'fedcba9876543210fedcba9876543210';

describe('CloudflareAccountDns', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, CLOUDFLARE_API_TOKEN: 'token-123', CLOUDFLARE_ACCOUNT_ID: 'c'.repeat(32) };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  const ACCOUNT = 'a'.repeat(32);
  const bind = (credentials: Record<string, string> = {}): CloudflareAccountDns =>
    new CloudflareAccountDns({
      CLOUDFLARE_API_TOKEN: 'customer-token',
      CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
      ...credentials,
    });
  const zoneOf = (accountId: string) => ({
    id: ZONE,
    name: 'example.org',
    status: 'active',
    account: { id: accountId },
  });
  const rejection = (status: number) => Object.assign(new Error('nope'), { response: { status, data: {} } });

  it('uses the customer token for every call', async () => {
    mockedAxios.request.mockResolvedValue({ data: { result: [] } });

    await bind().listRecords(ZONE);
    await bind().listZones();
    await bind().deleteRecord(ZONE, RECORD);

    for (const [config] of mockedAxios.request.mock.calls) {
      expect((config as { headers: Record<string, string> }).headers['Authorization']).toBe('Bearer customer-token');
    }
  });

  it('never falls back to the operator credentials', async () => {
    const incomplete = new CloudflareAccountDns({});

    expect(process.env['CLOUDFLARE_API_TOKEN']).toBeTruthy();
    expect(incomplete.isConfigured()).toBe(false);
    await expect(incomplete.listRecords(ZONE)).rejects.toBeInstanceOf(DnsProviderError);
    await expect(incomplete.verifyCredentials()).resolves.toBe('missing');
    expect(mockedAxios.request).not.toHaveBeenCalled();
  });

  it('ignores zones of other accounts the token can reach', async () => {
    mockedAxios.request.mockResolvedValueOnce({ data: { result: zoneOf('b'.repeat(32)) } });
    await expect(bind().getZone(ZONE)).resolves.toBeNull();
    mockedAxios.request.mockResolvedValueOnce({ data: { result: [zoneOf('b'.repeat(32))] } });
    await expect(bind().findZoneByName('example.org')).resolves.toBeNull();
    mockedAxios.request.mockResolvedValueOnce({ data: { result: [zoneOf(ACCOUNT), zoneOf('b'.repeat(32))] } });
    await expect(bind().listZones()).resolves.toHaveLength(1);
  });

  it('creates zones in the customer account', async () => {
    mockedAxios.request.mockResolvedValue({ data: { result: zoneOf(ACCOUNT) } });

    await bind().createZone('example.org');

    expect(mockedAxios.request).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'example.org', account: { id: ACCOUNT }, type: 'full' } }),
    );
  });

  it('accepts tokens of a user and of an account', async () => {
    mockedAxios.request.mockResolvedValue({ data: { result: { status: 'active' } } });
    await expect(bind().verifyCredentials()).resolves.toBe('valid');

    mockedAxios.request.mockReset();
    mockedAxios.request
      .mockRejectedValueOnce(rejection(401))
      .mockResolvedValue({ data: { result: { status: 'active' } } });
    await expect(bind().verifyCredentials()).resolves.toBe('valid');
    expect(mockedAxios.request).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ url: `/accounts/${ACCOUNT}/tokens/verify` }),
    );
  });

  it('tells rejected credentials from an unreachable provider', async () => {
    mockedAxios.request.mockRejectedValue(rejection(401));
    await expect(bind().verifyCredentials()).resolves.toBe('rejected');
    await expect(bind({ CLOUDFLARE_ACCOUNT_ID: '../x' }).verifyCredentials()).resolves.toBe('rejected');
    mockedAxios.request.mockRejectedValue(rejection(503));
    await expect(bind().verifyCredentials()).resolves.toBe('unreachable');
  });
});
