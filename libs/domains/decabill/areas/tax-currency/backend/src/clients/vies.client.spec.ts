import { ViesClient } from './vies.client';

describe('ViesClient', () => {
  const before = global.fetch;
  const fetchMock = jest.fn();
  const client = new ViesClient();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as never;
  });

  afterAll(() => {
    global.fetch = before;
  });

  it('counts any answer as reachable, without reading it', async () => {
    fetchMock.mockResolvedValue({ status: 400 });

    await expect(client.isReachable()).resolves.toBe(true);
  });

  it.each([
    [{ valid: true }, true],
    [{ valid: false }, false],
    [{}, false],
  ])('reads the answer %j as %s', async (body, expected) => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => body });

    await expect(client.isValid('DE', '136695976')).resolves.toBe(expected);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ countryCode: 'DE', vatNumber: '136695976' });
  });

  it('fails when the service has a problem, but reads a refusal', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(client.isValid('DE', '1')).rejects.toThrow('VIES HTTP 503');

    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) });
    await expect(client.isValid('DE', '1')).resolves.toBe(false);
  });

  it('leaves no timer behind', async () => {
    jest.useFakeTimers();

    try {
      fetchMock.mockRejectedValue(new Error('network down'));
      await expect(client.isReachable()).rejects.toThrow('network down');
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
