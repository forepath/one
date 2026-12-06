import { promises as dnsPromises } from 'node:dns';

import { recordSharedCounter } from '@forepath/shared/backend/util-otel';

import {
  assertProductionWebhookEscapeHatchesDisabled,
  assertSafeWebhookUrlOrThrow,
  assertWebhookAddressesArePublic,
  assertWebhookHostnameResolvesToPublicIps,
  isInternalWebhookHostAllowed,
} from './webhook-endpoint-security';

jest.mock('@forepath/shared/backend/util-otel', () => ({
  recordSharedCounter: jest.fn(),
}));

const mockedRecordSharedCounter = recordSharedCounter as jest.MockedFunction<typeof recordSharedCounter>;

describe('assertSafeWebhookUrlOrThrow', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    delete process.env.WEBHOOK_ALLOW_INTERNAL_HOST;
    delete process.env.WEBHOOK_ALLOW_INSECURE_HTTP;
  });

  it('allows localhost over https in development', () => {
    process.env.NODE_ENV = 'development';

    expect(() => assertSafeWebhookUrlOrThrow('https://localhost:4242/webhook')).not.toThrow();
  });

  it('rejects localhost in production', () => {
    process.env.NODE_ENV = 'production';

    expect(() => assertSafeWebhookUrlOrThrow('https://localhost:4242/webhook')).toThrow(
      'Webhook URL must not target private or loopback addresses',
    );
    expect(mockedRecordSharedCounter).toHaveBeenCalledWith('ssrf.guard.blocked_total', {
      guard: 'webhook',
      reason: 'private_host',
    });
  });

  it('rejects http in production', () => {
    process.env.NODE_ENV = 'production';

    expect(() => assertSafeWebhookUrlOrThrow('http://example.com/hook')).toThrow('Webhook URL must use HTTPS');
  });

  it('rejects embedded credentials', () => {
    process.env.NODE_ENV = 'development';

    expect(() => assertSafeWebhookUrlOrThrow('https://user:pass@example.com/hook')).toThrow(
      'Webhook URL must not contain username/password',
    );
  });

  it('rejects literal private IPv4 addresses', () => {
    process.env.NODE_ENV = 'production';

    expect(() => assertSafeWebhookUrlOrThrow('https://192.168.1.10/hook')).toThrow(
      'Webhook URL must not target private or loopback addresses',
    );
  });
});

describe('assertProductionWebhookEscapeHatchesDisabled', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalExit = process.exit;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    delete process.env.WEBHOOK_ALLOW_INTERNAL_HOST;
    delete process.env.WEBHOOK_ALLOW_INSECURE_HTTP;
    process.exit = originalExit;
  });

  it('exits when internal host bypass is enabled in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.WEBHOOK_ALLOW_INTERNAL_HOST = 'true';
    const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const writeSpy = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);

    assertProductionWebhookEscapeHatchesDisabled();

    expect(exitSpy).toHaveBeenCalledWith(1);

    exitSpy.mockRestore();
    writeSpy.mockRestore();
  });
});

describe('NODE_ENV handling (unset counts as production)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.NODE_ENV;
    delete process.env.JEST_WORKER_ID;
    delete process.env.WEBHOOK_ALLOW_INTERNAL_HOST;
    delete process.env.WEBHOOK_ALLOW_INSECURE_HTTP;
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('rejects loopback hosts and plain HTTP when NODE_ENV is unset', () => {
    expect(isInternalWebhookHostAllowed()).toBe(false);
    expect(() => assertSafeWebhookUrlOrThrow('https://localhost:4242/webhook')).toThrow(
      'Webhook URL must not target private or loopback addresses',
    );
    expect(() => assertSafeWebhookUrlOrThrow('http://example.com/hook')).toThrow('Webhook URL must use HTTPS');
  });

  it('rejects loopback hosts for unknown NODE_ENV values', () => {
    process.env.NODE_ENV = 'staging';

    expect(() => assertSafeWebhookUrlOrThrow('https://127.0.0.1/webhook')).toThrow(
      'Webhook URL must not target private or loopback addresses',
    );
  });

  it('allows internal hosts only for explicit development / test', () => {
    process.env.NODE_ENV = 'test';

    expect(isInternalWebhookHostAllowed()).toBe(true);
  });

  it('exits when an escape hatch is enabled and NODE_ENV is unset', () => {
    process.env.WEBHOOK_ALLOW_INSECURE_HTTP = 'true';
    const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

    jest.spyOn(process.stderr, 'write').mockImplementation(() => true);

    assertProductionWebhookEscapeHatchesDisabled();

    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('does not leak resolver details when DNS resolution fails', async () => {
    jest
      .spyOn(dnsPromises, 'lookup')
      .mockRejectedValue(new Error('querySrv ECONNREFUSED internal-resolver.corp:53') as never);

    await expect(assertWebhookHostnameResolvesToPublicIps('hooks.example.com')).rejects.toThrow(
      /^Webhook URL hostname could not be resolved$/,
    );
  });

  it('rejects hostnames that resolve to private addresses', async () => {
    jest.spyOn(dnsPromises, 'lookup').mockResolvedValue([{ address: '10.0.0.5', family: 4 }] as never);

    await expect(assertWebhookHostnameResolvesToPublicIps('hooks.example.com')).rejects.toThrow(
      'Webhook URL hostname resolves to a private or loopback address',
    );
  });
});

describe('assertWebhookAddressesArePublic', () => {
  it('accepts public addresses', () => {
    const addresses = [{ address: '203.0.113.7' }, { address: '2001:db8::1' }];

    expect(() => assertWebhookAddressesArePublic(addresses)).not.toThrow();
  });

  it('rejects empty resolutions and any private address', () => {
    expect(() => assertWebhookAddressesArePublic([])).toThrow('Webhook URL hostname could not be resolved');
    expect(() => assertWebhookAddressesArePublic([{ address: '203.0.113.7' }, { address: '::1' }])).toThrow(
      'Webhook URL hostname resolves to a private or loopback address',
    );
  });
});
