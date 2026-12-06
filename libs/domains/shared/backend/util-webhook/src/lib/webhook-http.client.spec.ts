import { WebhookHttpClient, WEBHOOK_MAX_RESPONSE_BODY_BYTES } from './webhook-http.client';
import { sendPinnedWebhookRequest } from './webhook-pinned-request';

jest.mock('./webhook-pinned-request', () => ({
  sendPinnedWebhookRequest: jest.fn(),
}));

const mockedSend = sendPinnedWebhookRequest as jest.MockedFunction<typeof sendPinnedWebhookRequest>;

describe('WebhookHttpClient', () => {
  const client = new WebhookHttpClient();

  beforeEach(() => {
    mockedSend.mockReset();
  });

  it('rejects HTTP redirect responses', async () => {
    mockedSend.mockResolvedValue({ status: 302, text: '', truncated: false });

    const result = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: { hello: 'world' },
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toContain('redirects are not allowed');
  });

  it('sends POST bodies as JSON through the pinned transport with a bounded read', async () => {
    mockedSend.mockResolvedValue({ status: 204, text: '', truncated: false });

    const result = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: { hello: 'world' },
      headers: { 'Forepath-Signature': 't=1,v1=abc' },
    });

    expect(result).toEqual({ httpStatus: 204, responseBody: '', success: true, errorMessage: undefined });
    const request = mockedSend.mock.calls[0][0];

    expect(request.url.toString()).toBe('https://example.com/hook');
    expect(request.method).toBe('POST');
    expect(request.body).toBe('{"hello":"world"}');
    expect(request.headers['Content-Type']).toBe('application/json');
    expect(request.headers['Forepath-Signature']).toBe('t=1,v1=abc');
    expect(request.maxResponseBytes).toBe(WEBHOOK_MAX_RESPONSE_BODY_BYTES);
    expect(WEBHOOK_MAX_RESPONSE_BODY_BYTES).toBe(8192);
  });

  it('flattens the envelope into the query for GET deliveries', async () => {
    mockedSend.mockResolvedValue({ status: 200, text: 'ok', truncated: false });

    await client.deliver({
      url: 'https://example.com/hook',
      method: 'GET',
      auth: { authType: 'none' },
      body: { type: 'a.b', data: { x: 1 } },
    });

    const request = mockedSend.mock.calls[0][0];

    expect(request.method).toBe('GET');
    expect(request.body).toBeUndefined();
    expect(request.url.searchParams.get('type')).toBe('a.b');
    expect(request.url.searchParams.get('data')).toBe('{"x":1}');
  });

  it('marks truncated response bodies', async () => {
    mockedSend.mockResolvedValue({ status: 200, text: 'y'.repeat(100), truncated: true });

    const result = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
    });

    expect(result.success).toBe(true);
    expect(result.responseBody).toBe(`${'y'.repeat(100)}…[truncated]`);
  });

  it('reports non-2xx responses as failures', async () => {
    mockedSend.mockResolvedValue({ status: 500, text: 'boom', truncated: false });

    const result = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
    });

    expect(result).toEqual({ httpStatus: 500, responseBody: 'boom', success: false, errorMessage: 'HTTP 500' });
  });

  it('returns generic messages for transport errors (no resolver / socket details)', async () => {
    mockedSend.mockRejectedValueOnce(
      Object.assign(new Error('getaddrinfo ENOTFOUND internal.corp.example'), { code: 'ENOTFOUND' }),
    );

    const dnsResult = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
    });

    expect(dnsResult.errorMessage).toBe('Webhook URL hostname could not be resolved');

    mockedSend.mockRejectedValueOnce(
      Object.assign(new Error('connect ECONNREFUSED 203.0.113.1:443'), { code: 'ECONNREFUSED' }),
    );

    const refused = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
    });

    expect(refused.errorMessage).toBe('Webhook delivery failed (ECONNREFUSED)');
    expect(refused.errorMessage).not.toContain('203.0.113.1');
  });

  it('keeps the SSRF rejection message from the pinned lookup', async () => {
    mockedSend.mockRejectedValue(new Error('Webhook URL hostname resolves to a private or loopback address'));

    const result = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
    });

    expect(result.errorMessage).toBe('Webhook URL hostname resolves to a private or loopback address');
  });

  it('reports a timeout when the request is aborted', async () => {
    mockedSend.mockRejectedValue(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));

    const result = await client.deliver({
      url: 'https://example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
    });

    expect(result.errorMessage).toBe('Webhook delivery timed out');
  });

  it('returns a failed result for URLs rejected by the SSRF guard without sending', async () => {
    const result = await client.deliver({
      url: 'https://user:pass@example.com/hook',
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe('Webhook URL must not contain username/password');
    expect(mockedSend).not.toHaveBeenCalled();
  });
});
