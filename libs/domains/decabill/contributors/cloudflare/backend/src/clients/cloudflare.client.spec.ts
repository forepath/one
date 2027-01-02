import axios from 'axios';

import { CloudflareClient } from './cloudflare.client';

jest.mock('axios');

describe('CloudflareClient', () => {
  const request = jest.mocked(axios.request);
  const token = jest.fn(() => 'token-123');
  const client = new CloudflareClient(token);

  beforeEach(() => request.mockReset());

  it('reads the token for every request', async () => {
    request.mockResolvedValue({ data: { result: 'x' } });
    await expect(client.request({ method: 'GET', url: '/zones' })).resolves.toBe('x');
    token.mockReturnValueOnce('');
    await expect(client.request({ method: 'GET', url: '/zones' })).rejects.toMatchObject({ retryable: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toMatchObject({
      baseURL: 'https://api.cloudflare.com/client/v4',
      timeout: 15_000,
      maxRedirects: 0,
      headers: { Authorization: 'Bearer token-123' },
    });
  });

  it.each([
    [undefined, true],
    [429, true],
    [503, true],
    [400, false],
  ])('says whether another attempt after %s makes sense', async (status, retryable) => {
    request.mockRejectedValue({ message: 'x'.repeat(400), response: status ? { status, data: {} } : undefined });
    await expect(client.request({})).rejects.toMatchObject({
      status,
      retryable,
      message: `Cloudflare: ${'x'.repeat(300)}`,
    });
  });

  it('joins the messages of Cloudflare', async () => {
    request.mockRejectedValue({
      message: 'Request failed',
      response: { status: 400, data: { errors: [{ message: 'First' }, {}, { message: 'Second' }] } },
    });
    await expect(client.request({})).rejects.toThrow('Cloudflare: First; Second');
  });
});
