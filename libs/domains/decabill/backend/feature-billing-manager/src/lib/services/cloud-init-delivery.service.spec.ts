import { runWithTenantId } from '@forepath/shared/backend';

import type { CloudInitPayloadEntity } from '../entities/cloud-init-payload.entity';
import type { CloudInitPayloadsRepository } from '../repositories/cloud-init-payloads.repository';
import { CLOUD_INIT_PAYLOAD_MAX_FETCHES, sha256Hex } from '../utils/cloud-init/remote-user-data.utils';

import { CloudInitDeliveryService } from './cloud-init-delivery.service';
import { ProviderRegistryService } from './provider-registry.service';

const PAYLOAD_ID = '11111111-2222-4333-8444-555555555555';
const SCRIPT = '#!/bin/bash\necho "secret=abc"\n';
const SCRIPT_BASE64 = Buffer.from(SCRIPT).toString('base64');

function decodeStub(userData: string): string {
  return Buffer.from(userData, 'base64').toString('utf8');
}

function extractToken(stub: string): string {
  const match = /DECABILL_TOKEN='([^']+)'/.exec(stub);

  if (!match) {
    throw new Error('token not found in stub');
  }

  return match[1];
}

describe('CloudInitDeliveryService', () => {
  const envBackup = { ...process.env };
  let repository: jest.Mocked<
    Pick<
      CloudInitPayloadsRepository,
      'create' | 'findDeliverable' | 'findLatestForItem' | 'registerFetch' | 'wipe' | 'wipeForItem' | 'wipeExpired'
    >
  >;
  let providerRegistry: ProviderRegistryService;
  let service: CloudInitDeliveryService;

  beforeEach(() => {
    process.env = { ...envBackup, BILLING_PUBLIC_API_URL: 'https://billing.example.com/api' };
    delete process.env['BILLING_CLOUD_INIT_REMOTE_DELIVERY'];
    delete process.env['BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES'];
    repository = {
      create: jest.fn(async (data) => ({ id: PAYLOAD_ID, ...data }) as unknown as CloudInitPayloadEntity),
      findDeliverable: jest.fn(),
      findLatestForItem: jest.fn(),
      registerFetch: jest.fn().mockResolvedValue(true),
      wipe: jest.fn().mockResolvedValue(true),
      wipeForItem: jest.fn().mockResolvedValue(undefined),
      wipeExpired: jest.fn().mockResolvedValue(0),
    };
    providerRegistry = new ProviderRegistryService();
    providerRegistry.register({ id: 'hetzner', displayName: 'Hetzner', supportsRemoteUserData: true });
    providerRegistry.register({ id: 'plugin', displayName: 'Plugin' });
    service = new CloudInitDeliveryService(repository as unknown as CloudInitPayloadsRepository, providerRegistry);
  });

  afterAll(() => {
    process.env = envBackup;
  });

  describe('prepareUserData', () => {
    const prepare = (overrides: Partial<{ provider: string; userData: string }> = {}) =>
      runWithTenantId('acme', () =>
        service.prepareUserData({
          provider: 'hetzner',
          subscriptionItemId: 'item-1',
          userData: SCRIPT_BASE64,
          ...overrides,
        }),
      );

    it('stores the plain script and returns a base64 bootstrap stub for compatible providers', async () => {
      const before = Date.now();
      const result = await prepare();
      const stub = decodeStub(result);

      expect(stub.startsWith('#!/bin/bash\n# Decabill remote cloud-init bootstrap')).toBe(true);
      expect(stub).not.toContain('secret=abc');
      expect(stub).toContain(`/public/cloud-init/payloads/${PAYLOAD_ID}'`);
      expect(stub).toContain("DECABILL_TENANT='acme'");
      expect(stub).toContain(`DECABILL_SHA256='${sha256Hex(SCRIPT)}'`);

      const stored = repository.create.mock.calls[0][0];

      expect(stored.subscriptionItemId).toBe('item-1');
      expect(stored.content).toBe(SCRIPT);
      expect(stored.contentSha256).toBe(sha256Hex(SCRIPT));
      expect(stored.tokenHash).toBe(sha256Hex(extractToken(stub)));
      expect(stored.tokenHash).not.toBe(extractToken(stub));
      expect(stored.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 60 * 60_000);
      expect(stored.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60_000);
    });

    it('accepts plain (non-base64) scripts', async () => {
      await prepare({ userData: SCRIPT });

      expect(repository.create.mock.calls[0][0].content).toBe(SCRIPT);
    });

    it('applies the configured payload lifetime', async () => {
      process.env['BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES'] = '15';
      const before = Date.now();

      await prepare();

      const expiresAt = repository.create.mock.calls[0][0].expiresAt.getTime();

      expect(expiresAt).toBeGreaterThanOrEqual(before + 15 * 60_000);
      expect(expiresAt).toBeLessThan(before + 16 * 60_000);
    });

    it.each([
      ['provider without the flag', { provider: 'plugin' }, {}],
      ['unknown provider', { provider: 'nope' }, {}],
      ['no public API URL', {}, { BILLING_PUBLIC_API_URL: '' }],
      ['non-https public API URL', {}, { BILLING_PUBLIC_API_URL: 'http://billing.example.com/api' }],
      ['remote delivery disabled', {}, { BILLING_CLOUD_INIT_REMOTE_DELIVERY: 'false' }],
      ['cloud-config user data', { userData: Buffer.from('#cloud-config\nruncmd: []').toString('base64') }, {}],
    ])('keeps the user data inline for %s', async (_label, overrides, env) => {
      Object.assign(process.env, env);
      const userData = (overrides as { userData?: string }).userData ?? SCRIPT_BASE64;

      await expect(prepare(overrides)).resolves.toBe(userData);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('propagates storage failures (provisioning fails before the server exists)', async () => {
      repository.create.mockRejectedValueOnce(new Error('db down'));

      await expect(prepare()).rejects.toThrow('db down');
    });
  });

  describe('deliver / acknowledge', () => {
    const token = 'A'.repeat(43);
    const deliverable = (overrides: Partial<CloudInitPayloadEntity> = {}) =>
      ({
        id: PAYLOAD_ID,
        tokenHash: sha256Hex(token),
        content: SCRIPT,
        expiresAt: new Date(Date.now() + 60_000),
        fetchedAt: null,
        ...overrides,
      }) as CloudInitPayloadEntity;

    it('returns the content for a valid token and counts the fetch', async () => {
      repository.findDeliverable.mockResolvedValue(deliverable());

      await expect(service.deliver(PAYLOAD_ID, token)).resolves.toBe(SCRIPT);
      expect(repository.registerFetch).toHaveBeenCalledWith(
        PAYLOAD_ID,
        CLOUD_INIT_PAYLOAD_MAX_FETCHES,
        expect.any(Date),
      );
    });

    it('refuses when the fetch limit is reached', async () => {
      repository.findDeliverable.mockResolvedValue(deliverable());
      repository.registerFetch.mockResolvedValue(false);

      await expect(service.deliver(PAYLOAD_ID, token)).resolves.toBeNull();
    });

    it.each([
      ['an invalid id', 'not-a-uuid', token, deliverable()],
      ['a wrong token', PAYLOAD_ID, 'B'.repeat(43), deliverable()],
      ['a missing token', PAYLOAD_ID, undefined, deliverable()],
      ['an unknown or wiped payload', PAYLOAD_ID, token, null],
      ['an expired payload', PAYLOAD_ID, token, deliverable({ expiresAt: new Date(Date.now() - 1) })],
      ['a payload without content', PAYLOAD_ID, token, deliverable({ content: null })],
    ])('refuses %s', async (_label, id, presented, payload) => {
      repository.findDeliverable.mockResolvedValue(payload as CloudInitPayloadEntity | null);

      await expect(service.deliver(id as string, presented as string | undefined)).resolves.toBeNull();
      expect(repository.registerFetch).not.toHaveBeenCalled();
    });

    it('never queries the database for malformed ids', async () => {
      await service.deliver('../etc', token);

      expect(repository.findDeliverable).not.toHaveBeenCalled();
    });

    it('acknowledges a fetched payload by wiping it', async () => {
      repository.findDeliverable.mockResolvedValue(deliverable({ fetchedAt: new Date() }));

      await expect(service.acknowledge(PAYLOAD_ID, token)).resolves.toBe(true);
      expect(repository.wipe).toHaveBeenCalledWith(PAYLOAD_ID, expect.any(Date), true);
    });

    it('refuses to acknowledge a payload that was never fetched or with a wrong token', async () => {
      repository.findDeliverable.mockResolvedValue(deliverable());
      await expect(service.acknowledge(PAYLOAD_ID, token)).resolves.toBe(false);

      repository.findDeliverable.mockResolvedValue(deliverable({ fetchedAt: new Date() }));
      await expect(service.acknowledge(PAYLOAD_ID, 'B'.repeat(43))).resolves.toBe(false);
      expect(repository.wipe).not.toHaveBeenCalled();
    });
  });

  describe('cleanup', () => {
    it('wipes the payloads of an item and swallows failures', async () => {
      await service.wipeForItem('item-1');
      expect(repository.wipeForItem).toHaveBeenCalledWith('item-1', expect.any(Date));

      repository.wipeForItem.mockRejectedValueOnce(new Error('db down'));
      await expect(service.wipeForItem('item-1')).resolves.toBeUndefined();
    });

    it('wipes expired payloads', async () => {
      repository.wipeExpired.mockResolvedValue(3);

      await expect(service.wipeExpired()).resolves.toBe(3);
    });
  });

  describe('getDeliveryStatus', () => {
    it('reports inline delivery when the item has no payload', async () => {
      repository.findLatestForItem.mockResolvedValue(null);

      await expect(service.getDeliveryStatus('item-1')).resolves.toEqual({
        mode: 'inline',
        state: null,
        fetchCount: 0,
        fetchedAt: null,
        acknowledgedAt: null,
        expiresAt: null,
      });
    });

    it.each([
      ['awaiting_fetch', {}],
      ['fetched', { fetchedAt: new Date('2026-12-12T10:00:00Z'), fetchCount: 1 }],
      [
        'acknowledged',
        { fetchedAt: new Date(), acknowledgedAt: new Date('2026-12-12T10:00:05Z'), wipedAt: new Date() },
      ],
      ['expired', { wipedAt: new Date() }],
      ['expired', { expiresAt: new Date(Date.now() - 1000) }],
    ])('reports remote delivery state %s', async (state, overrides) => {
      repository.findLatestForItem.mockResolvedValue({
        id: PAYLOAD_ID,
        fetchCount: 0,
        fetchedAt: null,
        acknowledgedAt: null,
        wipedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        ...overrides,
      } as CloudInitPayloadEntity);

      const status = await service.getDeliveryStatus('item-1');

      expect(status.mode).toBe('remote');
      expect(status.state).toBe(state);
      expect(status).not.toHaveProperty('content');
    });
  });
});
