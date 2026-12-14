import axios from 'axios';

import { CloudflareDnsProvider } from './cloudflare-dns.provider';
import { DnsProviderError } from './dns-provider.interface';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;
const ZONE = '0123456789abcdef0123456789abcdef';
const RECORD = 'fedcba9876543210fedcba9876543210';

describe('CloudflareDnsProvider', () => {
  const originalEnv = { ...process.env };
  let provider: CloudflareDnsProvider;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, CLOUDFLARE_API_TOKEN: 'token-123', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32) };
    provider = new CloudflareDnsProvider();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('is configured only with a token (read per call)', () => {
    expect(provider.isConfigured()).toBe(true);
    delete process.env['CLOUDFLARE_API_TOKEN'];
    expect(provider.isConfigured()).toBe(false);
  });

  it('validates zone references', () => {
    expect(provider.isValidZoneRef(ZONE)).toBe(true);
    expect(provider.isValidZoneRef('../zones')).toBe(false);
    expect(provider.isValidZoneRef(ZONE.toUpperCase())).toBe(false);
  });

  it('refuses invalid ids before calling the API', async () => {
    await expect(provider.listRecords('../../accounts')).rejects.toBeInstanceOf(DnsProviderError);
    await expect(provider.deleteRecord(ZONE, '../x')).rejects.toBeInstanceOf(DnsProviderError);
    expect(mockedAxios.request).not.toHaveBeenCalled();
  });

  it('creates A records with bearer auth and no proxying by default', async () => {
    mockedAxios.request.mockResolvedValue({
      data: { result: { id: RECORD, type: 'A', name: 'host.example.com', content: '1.2.3.4', ttl: 1, proxied: false } },
    });

    const record = await provider.createRecord(ZONE, {
      type: 'A',
      name: 'host.example.com',
      content: '1.2.3.4',
      ttl: 1,
    });

    expect(record).toEqual(expect.objectContaining({ id: RECORD, name: 'host.example.com', content: '1.2.3.4' }));
    expect(mockedAxios.request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: `/zones/${ZONE}/dns_records`,
        baseURL: 'https://api.cloudflare.com/client/v4',
        maxRedirects: 0,
        data: { type: 'A', name: 'host.example.com', ttl: 1, proxied: false, content: '1.2.3.4' },
        headers: expect.objectContaining({ Authorization: 'Bearer token-123' }),
      }),
    );
  });

  it('maps SRV records onto structured data and back', async () => {
    mockedAxios.request.mockResolvedValue({
      data: {
        result: {
          id: RECORD,
          type: 'SRV',
          name: '_sip._tcp.example.com',
          content: '',
          ttl: 1,
          data: { weight: 5, port: 5060, target: 'sip.example.com' },
        },
      },
    });

    const record = await provider.createRecord(ZONE, {
      type: 'SRV',
      name: '_sip._tcp.example.com',
      content: '5 5060 sip.example.com',
      ttl: 1,
      priority: 1,
    });

    expect(mockedAxios.request.mock.calls[0]?.[0].data).toEqual(
      expect.objectContaining({ data: { priority: 1, weight: 5, port: 5060, target: 'sip.example.com' } }),
    );
    expect(record.content).toBe('5 5060 sip.example.com');
  });

  it('pages through record listings and pre-filters subtrees', async () => {
    mockedAxios.request
      .mockResolvedValueOnce({
        data: {
          result: [{ id: RECORD, type: 'A', name: 'a.root.example.com', content: '1.1.1.1', ttl: 1 }],
          result_info: { total_pages: 2 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          result: [{ id: RECORD, type: 'TXT', name: 'b.root.example.com', content: 'x', ttl: 1 }],
          result_info: { total_pages: 2 },
        },
      });

    const records = await provider.listRecords(ZONE, { withinName: 'root.example.com' });

    expect(records).toHaveLength(2);
    expect(mockedAxios.request.mock.calls[0]?.[0].params).toEqual(
      expect.objectContaining({ 'name.endswith': 'root.example.com', page: 1 }),
    );
  });

  it('maps provider errors without leaking the token', async () => {
    mockedAxios.request.mockRejectedValue({
      message: 'Request failed with status code 400',
      response: { status: 400, data: { errors: [{ message: 'Record already exists.' }] } },
    });

    const error = await provider
      .createRecord(ZONE, { type: 'A', name: 'x.example.com', content: '1.1.1.1', ttl: 1 })
      .catch((e) => e);

    expect(error).toBeInstanceOf(DnsProviderError);
    expect(error.retryable).toBe(false);
    expect(error.message).toBe('Cloudflare: Record already exists.');
    expect(error.message).not.toContain('token-123');
  });

  it('marks rate limits and outages as retryable', async () => {
    mockedAxios.request.mockRejectedValue({ message: 'too many', response: { status: 429, data: {} } });

    await expect(provider.getRecord(ZONE, RECORD)).rejects.toMatchObject({ retryable: true });
  });

  it('returns null for unknown zones and records', async () => {
    mockedAxios.request.mockRejectedValue({ message: 'nf', response: { status: 404, data: {} } });

    await expect(provider.getZone(ZONE)).resolves.toBeNull();
    await expect(provider.getRecord(ZONE, RECORD)).resolves.toBeNull();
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
