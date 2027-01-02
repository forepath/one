import { ECB_SAMPLE } from '../testing/ecb-feed.testing';

import { EcbRatesClient } from './ecb-rates.client';

describe('EcbRatesClient', () => {
  const before = global.fetch;
  const fetchMock = jest.fn();
  const settings = { ecbRatesUrl: 'https://ecb.example/eurofxref-daily.xml' };
  const client = new EcbRatesClient(settings as never);
  const answer = (body: string, { ok = true, status = 200, length = null as string | null } = {}) => ({
    ok,
    status,
    headers: { get: () => length },
    arrayBuffer: async () => new TextEncoder().encode(body).buffer,
  });

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as never;
    settings.ecbRatesUrl = 'https://ecb.example/eurofxref-daily.xml';
  });

  afterAll(() => {
    global.fetch = before;
  });

  it('reads the daily feed and follows no redirects', async () => {
    fetchMock.mockResolvedValue(answer(ECB_SAMPLE));

    await expect(client.fetchRates(false)).resolves.toHaveLength(4);
    expect(fetchMock).toHaveBeenCalledWith(settings.ecbRatesUrl, expect.objectContaining({ redirect: 'error' }));
  });

  it('reads the feed of 90 days next to it', async () => {
    fetchMock.mockResolvedValue(answer(ECB_SAMPLE));
    await client.fetchRates(true);

    expect(fetchMock.mock.calls[0][0]).toBe('https://ecb.example/eurofxref-hist-90d.xml');
  });

  it('stays with another address, which has no history', async () => {
    settings.ecbRatesUrl = 'https://ecb.example/rates';
    fetchMock.mockResolvedValue(answer(ECB_SAMPLE));
    await client.fetchRates(true);

    expect(fetchMock.mock.calls[0][0]).toBe('https://ecb.example/rates');
  });

  it('fails on HTTP errors and feeds that are too large', async () => {
    fetchMock.mockResolvedValueOnce(answer('', { ok: false, status: 503 }));
    await expect(client.fetchRates(false)).rejects.toThrow('ECB feed returned HTTP 503');

    fetchMock.mockResolvedValueOnce(answer(ECB_SAMPLE, { length: String(10 * 1024 * 1024) }));
    await expect(client.fetchRates(false)).rejects.toThrow('ECB feed too large');

    // The length can be missing or wrong
    fetchMock.mockResolvedValueOnce(answer('x'.repeat(256 * 1024 + 1)));
    await expect(client.fetchRates(false)).rejects.toThrow('ECB feed too large');
  });
});
