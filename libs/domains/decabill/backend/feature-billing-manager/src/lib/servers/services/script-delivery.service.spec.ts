import { runWithTenantId } from '@forepath/shared/backend';

import { ProviderRegistryService } from '../../services/provider-registry.service';
import type { ScriptPayloadEntity } from '../entities/script-payload.entity';
import type { ScriptPayloadsRepository } from '../repositories/script-payloads.repository';
import { SCRIPT_PAYLOAD_MAX_FETCHES, sha256Hex } from '../utils/remote-user-data.utils';

import { ScriptDeliveryService } from './script-delivery.service';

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

describe('ScriptDeliveryService', () => {
  const envBackup = { ...process.env };
  let repository: jest.Mocked<
    Pick<
      ScriptPayloadsRepository,
      'create' | 'findDeliverable' | 'findLatestForItem' | 'registerFetch' | 'wipe' | 'wipeForItem' | 'wipeExpired'
    >
  >;
  let providerRegistry: ProviderRegistryService;
  let service: ScriptDeliveryService;

  beforeEach(() => {
    process.env = { ...envBackup, BILLING_PUBLIC_API_URL: 'https://billing.example.com/api' };
    delete process.env['BILLING_SCRIPT_REMOTE_DELIVERY'];
    delete process.env['BILLING_SCRIPT_PAYLOAD_TTL_MINUTES'];
    repository = {
      create: jest.fn(async (data) => ({ id: PAYLOAD_ID, ...data }) as unknown as ScriptPayloadEntity),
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
    service = new ScriptDeliveryService(repository as unknown as ScriptPayloadsRepository, providerRegistry);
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
      expect(stub).toContain(`/public/scripts/payloads/${PAYLOAD_ID}'`);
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
      process.env['BILLING_SCRIPT_PAYLOAD_TTL_MINUTES'] = '15';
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
      ['remote delivery disabled', {}, { BILLING_SCRIPT_REMOTE_DELIVERY: 'false' }],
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
    const deliverable = (overrides: Partial<ScriptPayloadEntity> = {}) =>
      ({
        id: PAYLOAD_ID,
        tokenHash: sha256Hex(token),
        content: SCRIPT,
        expiresAt: new Date(Date.now() + 60_000),
        fetchedAt: null,
        ...overrides,
      }) as ScriptPayloadEntity;

    it('returns the content for a valid token and counts the fetch', async () => {
      repository.findDeliverable.mockResolvedValue(deliverable());

      await expect(service.deliver(PAYLOAD_ID, token)).resolves.toBe(SCRIPT);
      expect(repository.registerFetch).toHaveBeenCalledWith(PAYLOAD_ID, SCRIPT_PAYLOAD_MAX_FETCHES, expect.any(Date));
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
      repository.findDeliverable.mockResolvedValue(payload as ScriptPayloadEntity | null);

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
        installerMode: null,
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
      } as ScriptPayloadEntity);

      const status = await service.getDeliveryStatus('item-1');

      expect(status.mode).toBe('remote');
      expect(status.state).toBe(state);
      expect(status).not.toHaveProperty('content');
    });
  });
});

describe('ScriptDeliveryService (node agent delivery)', () => {
  const envBackup = { ...process.env };
  const INSTALLER = '#!/bin/bash\n# installer\n';

  function setup(
    options: { supportsNodeAgent?: boolean; supportsRemoteUserData?: boolean; installer?: string | null } = {},
  ) {
    const repository = {
      create: jest.fn(async (data: Record<string, unknown>) => ({ id: PAYLOAD_ID, ...data })),
      findLatestForItem: jest.fn().mockResolvedValue(null),
    };
    const providerRegistry = new ProviderRegistryService();

    providerRegistry.register({
      id: 'hetzner',
      displayName: 'Hetzner',
      supportsRemoteUserData: options.supportsRemoteUserData ?? false,
      supportsNodeAgent: options.supportsNodeAgent ?? true,
    });
    const installer = {
      buildForItem: jest.fn(async () =>
        options.installer === null ? null : { nodeAgentId: 'agent-1', script: options.installer ?? INSTALLER },
      ),
    };
    const actions = { enqueueExec: jest.fn(async () => ({ id: 'action-1' })) };
    const agents = { findForItem: jest.fn().mockResolvedValue({ id: 'agent-1' }) };
    const service = new ScriptDeliveryService(
      repository as never,
      providerRegistry,
      installer as never,
      actions as never,
      agents as never,
    );
    const prepare = (userData = SCRIPT_BASE64) =>
      runWithTenantId('acme', () =>
        service.prepareUserData({ provider: 'hetzner', subscriptionItemId: 'item-1', userData }),
      );

    return { service, repository, installer, actions, agents, prepare };
  }

  beforeEach(() => {
    process.env = {
      ...envBackup,
      BILLING_PUBLIC_API_URL: 'https://billing.example.com/api',
      BILLING_NODE_AGENT_DELIVERY: 'true',
    };
  });

  afterAll(() => {
    process.env = envBackup;
  });

  it('queues the script as a durable action and sends the installer inline', async () => {
    const t = setup();
    const userData = await t.prepare();

    expect(decodeStub(userData)).toBe(INSTALLER);
    expect(t.actions.enqueueExec).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeAgentId: 'agent-1',
        subscriptionItemId: 'item-1',
        purpose: 'provisioning-script',
        mode: 'durable',
        script: SCRIPT,
        scriptMode: 'file',
      }),
    );
    expect(t.repository.create).not.toHaveBeenCalled();
  });

  it('delivers the installer through the remote stub when the provider supports it', async () => {
    const t = setup({ supportsRemoteUserData: true });
    const stub = decodeStub(await t.prepare());

    expect(stub).toContain('Decabill remote cloud-init bootstrap');
    expect(t.repository.create).toHaveBeenCalledWith(expect.objectContaining({ content: INSTALLER }));
  });

  it('keeps cloud-init delivery when the setting is off, the provider lacks support or no installer is available', async () => {
    process.env['BILLING_NODE_AGENT_DELIVERY'] = 'false';
    expect(await setup().prepare()).toBe(SCRIPT_BASE64);

    process.env['BILLING_NODE_AGENT_DELIVERY'] = 'true';
    expect(await setup({ supportsNodeAgent: false }).prepare()).toBe(SCRIPT_BASE64);

    const noInstaller = setup({ installer: null });

    expect(await noInstaller.prepare()).toBe(SCRIPT_BASE64);
    expect(noInstaller.actions.enqueueExec).not.toHaveBeenCalled();
  });

  it('leaves #cloud-config user data with cloud-init', async () => {
    const cloudConfig = Buffer.from('#cloud-config\npackages: [curl]\n').toString('base64');
    const t = setup();

    expect(await t.prepare(cloudConfig)).toBe(cloudConfig);
    expect(t.installer.buildForItem).not.toHaveBeenCalled();
  });

  it('reports agent delivery in the status', async () => {
    const t = setup();

    await expect(runWithTenantId('acme', () => t.service.getDeliveryStatus('item-1'))).resolves.toMatchObject({
      mode: 'agent',
      installerMode: 'inline',
    });
  });
});
