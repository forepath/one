import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createPublicAddressLookup, sendPinnedWebhookRequest } from './webhook-pinned-request';

const mockDnsLookup = jest.fn();

jest.mock('node:dns', () => {
  const actual = jest.requireActual('node:dns');

  return {
    ...actual,
    lookup: (...args: unknown[]) => mockDnsLookup(...args),
  };
});

type LookupResult = { error: Error | null; address: unknown; family?: number };

function runLookup(options: Record<string, unknown>): Promise<LookupResult> {
  const lookup = createPublicAddressLookup() as unknown as (
    hostname: string,
    options: Record<string, unknown>,
    callback: (error: Error | null, address: unknown, family?: number) => void,
  ) => void;

  return new Promise((resolve) => {
    lookup('hooks.example.com', options, (error, address, family) => resolve({ error, address, family }));
  });
}

describe('createPublicAddressLookup', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: 'production' };
    delete process.env.WEBHOOK_ALLOW_INTERNAL_HOST;
    mockDnsLookup.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  function resolveTo(addresses: Array<{ address: string; family: number }>): void {
    mockDnsLookup.mockImplementation((_host: string, _options: unknown, callback: (...args: unknown[]) => void) =>
      callback(null, addresses),
    );
  }

  it('returns the validated public address (single-address mode)', async () => {
    resolveTo([{ address: '203.0.113.10', family: 4 }]);

    const result = await runLookup({});

    expect(result.error).toBeNull();
    expect(result.address).toBe('203.0.113.10');
    expect(result.family).toBe(4);
    expect(mockDnsLookup).toHaveBeenCalledWith(
      'hooks.example.com',
      expect.objectContaining({ all: true, verbatim: true }),
      expect.any(Function),
    );
  });

  it('returns all validated addresses when the socket asks for all (autoSelectFamily)', async () => {
    const addresses = [
      { address: '203.0.113.10', family: 4 },
      { address: '2001:db8::10', family: 6 },
    ];

    resolveTo(addresses);

    const result = await runLookup({ all: true });

    expect(result.error).toBeNull();
    expect(result.address).toEqual(addresses);
  });

  it('rejects the connection when any resolved address is private (DNS rebinding)', async () => {
    resolveTo([
      { address: '203.0.113.10', family: 4 },
      { address: '127.0.0.1', family: 4 },
    ]);

    const result = await runLookup({});

    expect(result.error?.message).toBe('Webhook URL hostname resolves to a private or loopback address');
  });

  it('rejects metadata / link-local addresses', async () => {
    resolveTo([{ address: '169.254.169.254', family: 4 }]);

    const result = await runLookup({});

    expect(result.error).toBeInstanceOf(Error);
  });

  it('passes resolver errors through', async () => {
    const error = Object.assign(new Error('getaddrinfo ENOTFOUND hooks.example.com'), { code: 'ENOTFOUND' });

    mockDnsLookup.mockImplementation((_host: string, _options: unknown, callback: (...args: unknown[]) => void) =>
      callback(error, []),
    );

    const result = await runLookup({});

    expect(result.error).toBe(error);
  });

  it('skips the address check when internal hosts are allowed (development)', async () => {
    process.env.NODE_ENV = 'development';
    resolveTo([{ address: '127.0.0.1', family: 4 }]);

    const result = await runLookup({});

    expect(result.error).toBeNull();
    expect(result.address).toBe('127.0.0.1');
  });
});

describe('sendPinnedWebhookRequest', () => {
  let server: Server;
  let port: number;
  let received: { method?: string; body: string; headers: Record<string, unknown> };
  let responseBody = 'ok';

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];

      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        received = { method: req.method, body: Buffer.concat(chunks).toString('utf8'), headers: req.headers };
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(responseBody);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    mockDnsLookup.mockImplementation((_host: string, _options: unknown, callback: (...args: unknown[]) => void) =>
      callback(null, [{ address: '127.0.0.1', family: 4 }]),
    );
  });

  it('posts the body and returns status and text', async () => {
    responseBody = 'accepted';

    const response = await sendPinnedWebhookRequest({
      url: new URL(`http://hooks.example.com:${port}/hook`),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"a":1}',
      signal: new AbortController().signal,
      maxResponseBytes: 8192,
    });

    expect(response).toEqual({ status: 200, text: 'accepted', truncated: false });
    expect(received.method).toBe('POST');
    expect(received.body).toBe('{"a":1}');
    expect(received.headers['host']).toBe(`hooks.example.com:${port}`);
  });

  it('reads at most maxResponseBytes of the response', async () => {
    responseBody = 'x'.repeat(50_000);

    const response = await sendPinnedWebhookRequest({
      url: new URL(`http://hooks.example.com:${port}/hook`),
      method: 'GET',
      headers: {},
      signal: new AbortController().signal,
      maxResponseBytes: 1024,
    });

    expect(response.text).toHaveLength(1024);
    expect(response.truncated).toBe(true);
  });
});
