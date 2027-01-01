import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { WebhookHttpClient } from './webhook-http.client';
import { createFixedAddressLookup, sendPinnedWebhookRequest } from './webhook-pinned-request';
import { resolvePublicWebhookAddresses } from './webhook-resolver';

const resolve4 = jest.fn();
const resolve6 = jest.fn();
const cancel = jest.fn();
const lookup = jest.fn();
const created = jest.fn();

jest.mock('node:dns', () => {
  const actual = jest.requireActual('node:dns');

  return {
    ...actual,
    promises: {
      ...actual.promises,
      lookup: (...args: unknown[]) => lookup(...args),
      Resolver: class {
        constructor(options: unknown) {
          created(options);
        }
        resolve4 = resolve4;
        resolve6 = resolve6;
        cancel = cancel;
      },
    },
  };
});

const URL_TEXT = 'https://hooks.example.com/x';
const PRIVATE = 'Webhook URL hostname resolves to a private or loopback address';
const FAILED = 'Webhook URL hostname could not be resolved';
const signal = () => new AbortController().signal;

describe('resolving webhook names with a time limit', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, NODE_ENV: 'production' };
    delete process.env.WEBHOOK_ALLOW_INTERNAL_HOST;
    resolve4.mockResolvedValue(['203.0.113.10']);
    resolve6.mockRejectedValue(new Error('ENODATA'));
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  /** A name server that never answers; `cancel()` ends the open requests like c-ares does. */
  function silentNameServer(): void {
    const open: Array<(error: Error) => void> = [];
    const wait = () => new Promise((_resolve, reject) => open.push(reject));

    resolve4.mockImplementation(wait);
    resolve6.mockImplementation(wait);
    cancel.mockImplementation(() => open.splice(0).forEach((reject) => reject(new Error('ECANCELLED'))));
  }

  it('returns IPv4 and IPv6 addresses without the lookup of the operating system', async () => {
    resolve6.mockResolvedValue(['2606:4700::1111']);
    await expect(resolvePublicWebhookAddresses(URL_TEXT, signal())).resolves.toEqual([
      { address: '203.0.113.10', family: 4 },
      { address: '2606:4700::1111', family: 6 },
    ]);
    expect(lookup).not.toHaveBeenCalled();
    expect(created).toHaveBeenCalledWith({ timeout: expect.any(Number), tries: expect.any(Number) });
  });

  it.each([
    ['a private IPv4 address', ['203.0.113.10', '10.0.0.1'], []],
    ['the metadata address', ['169.254.169.254'], []],
    ['a loopback IPv6 address next to a public IPv4 one', ['203.0.113.10'], ['::1']],
    ['an IPv4 address inside IPv6', [], ['::ffff:127.0.0.1']],
  ])('refuses %s', async (_name, v4, v6) => {
    resolve4.mockResolvedValue(v4);
    resolve6.mockResolvedValue(v6);
    await expect(resolvePublicWebhookAddresses(URL_TEXT, signal())).rejects.toThrow(PRIVATE);
  });

  it('refuses names without addresses, and URLs the regular check refuses', async () => {
    resolve4.mockRejectedValue(new Error('ENOTFOUND hooks.example.com'));
    await expect(resolvePublicWebhookAddresses(URL_TEXT, signal())).rejects.toThrow(FAILED);
    await expect(resolvePublicWebhookAddresses('https://127.0.0.1/', signal())).rejects.toThrow('private');
    await expect(resolvePublicWebhookAddresses('http://hooks.example.com/', signal())).rejects.toThrow('HTTPS');
  });

  it.each([
    ['IPv6', resolve4, resolve6, ['203.0.113.10'], { address: '203.0.113.10', family: 4 }],
    ['IPv4', resolve6, resolve4, ['2606:4700::1111'], { address: '2606:4700::1111', family: 6 }],
  ])('waits only briefly for %s when the other family answered', async (_name, answers, silent, found, expected) => {
    silentNameServer();
    answers.mockReset().mockResolvedValue(found);

    const started = Date.now();

    await expect(resolvePublicWebhookAddresses(URL_TEXT, signal())).resolves.toEqual([expected]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(450);
    expect(Date.now() - started).toBeLessThan(1_400);
    expect(silent).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('refuses a private answer of the other family that arrives within the wait', async () => {
    resolve6.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(['fd00::1']), 100)));
    await expect(resolvePublicWebhookAddresses(URL_TEXT, signal())).rejects.toThrow(PRIVATE);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('refuses a private answer while the other family stays silent', async () => {
    silentNameServer();
    resolve4.mockReset().mockResolvedValue(['10.0.0.1']);
    await expect(resolvePublicWebhookAddresses(URL_TEXT, signal())).rejects.toThrow(PRIVATE);
  });

  it('stops the name server request with the signal and sends nothing afterwards', async () => {
    const controller = new AbortController();

    silentNameServer();

    const result = new WebhookHttpClient().deliver({
      url: URL_TEXT,
      method: 'POST',
      auth: { authType: 'none' },
      body: {},
      signal: controller.signal,
    });

    await new Promise(setImmediate);
    controller.abort();
    await expect(result).resolves.toMatchObject({ success: false, errorMessage: 'Webhook delivery timed out' });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('keeps the lookup of the operating system without a signal', async () => {
    lookup.mockResolvedValue([{ address: '10.0.0.1', family: 4 }]);
    await expect(
      new WebhookHttpClient().deliver({ url: URL_TEXT, method: 'POST', auth: { authType: 'none' }, body: {} }),
    ).resolves.toMatchObject({ errorMessage: PRIVATE });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(resolve4).not.toHaveBeenCalled();
  });

  it('connects only to the given addresses and checks them again', () => {
    const answer = jest.fn();
    const fixed = (addresses: Array<{ address: string; family: number }>, options: object) =>
      (createFixedAddressLookup(addresses) as unknown as (...args: unknown[]) => void)('x', options, answer);
    const list = [{ address: '203.0.113.10', family: 4 }];

    fixed(list, { all: true });
    expect(answer).toHaveBeenLastCalledWith(null, list);
    fixed(list, {});
    expect(answer).toHaveBeenLastCalledWith(null, '203.0.113.10', 4);
    fixed([{ address: '127.0.0.1', family: 4 }], {});
    expect(answer).toHaveBeenLastCalledWith(expect.objectContaining({ message: PRIVATE }), []);
  });
});

describe('a request whose time is over', () => {
  let server: Server;
  const received = jest.fn();

  beforeAll(async () => {
    server = createServer((_req, res) => {
      received();
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('never reaches the receiver', async () => {
    const { port } = server.address() as AddressInfo;

    await expect(
      sendPinnedWebhookRequest({
        url: new URL(`http://127.0.0.1:${port}/`),
        method: 'POST',
        headers: {},
        body: '{}',
        signal: AbortSignal.abort(),
        maxResponseBytes: 10,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(received).not.toHaveBeenCalled();
  });
});
