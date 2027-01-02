import { DnsProviderError } from '@forepath/decabill/backend/util-contributor-host';
import axios from 'axios';

import { CloudflareDns } from './cloudflare.dns';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;
const ZONE = '0123456789abcdef0123456789abcdef';
const RECORD = 'fedcba9876543210fedcba9876543210';

describe('CloudflareZonesDns', () => {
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

  it('signs a zone and returns the key for the registry', async () => {
    const zone = { id: ZONE, name: 'example.com', status: 'active', name_servers: [], account: { id: 'a'.repeat(32) } };

    mockedAxios.request.mockResolvedValueOnce({ data: { result: zone } }).mockResolvedValueOnce({
      data: {
        result: { status: 'pending', key_tag: 7, algorithm: '13', digest_type: '2', digest: 'ab', public_key: 'a2V5' },
      },
    });

    await expect(provider.setDnssec(ZONE, true)).resolves.toEqual({
      enabled: true,
      ds: { keyTag: 7, algorithm: 13, digestType: 2, digest: 'AB', publicKey: 'a2V5' },
    });
    expect(mockedAxios.request).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: 'PATCH', url: `/zones/${ZONE}/dnssec`, data: { status: 'active' } }),
    );
  });

  it('has no key while the zone is not signed', async () => {
    const zone = { id: ZONE, name: 'example.com', status: 'active', name_servers: [], account: { id: 'a'.repeat(32) } };

    mockedAxios.request
      .mockResolvedValueOnce({ data: { result: zone } })
      .mockResolvedValueOnce({ data: { result: { status: 'disabled' } } });

    await expect(provider.getDnssec(ZONE)).resolves.toEqual({ enabled: false, ds: null });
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
});
