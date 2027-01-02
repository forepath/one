import { BadRequestException } from '@nestjs/common';

import { WebhookAuthType, WebhookHttpMethod } from '../entities/webhook-endpoint.entity';

import { resolveActiveSigningSecrets, WebhookEndpointService } from './webhook-endpoint.service';

describe('WebhookEndpointService', () => {
  const options = {
    applicationId: 'decabill',
    eventCatalog: ['invoice.issued', 'invoice.created'],
    scopeMode: 'tenant_id' as const,
    controllerPath: 'admin/billing/webhooks',
    resolveScopeKey: () => 'tenant-a',
    assertAdmin: () => undefined,
  };
  const endpointsRepository = {
    findAllByScope: jest.fn(),
    findByIdAndScope: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };
  const deliveriesRepository = {
    deleteAllByEndpointId: jest.fn(),
  };
  const deliveryRetentionService = {
    applyRetentionForEndpointFireAndForget: jest.fn(),
  };
  let service: WebhookEndpointService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WebhookEndpointService(
      endpointsRepository as never,
      deliveriesRepository as never,
      deliveryRetentionService as never,
      options,
    );
  });

  it('creates endpoint in current scope', async () => {
    endpointsRepository.create.mockResolvedValue({
      id: 'endpoint-1',
      scopeKey: 'tenant-a',
      name: 'Primary',
      url: 'https://example.com/hook',
      httpMethod: WebhookHttpMethod.POST,
      subscribedEvents: ['invoice.issued'],
      enabled: true,
      authType: WebhookAuthType.NONE,
      consecutiveFailures: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.create({
      name: 'Primary',
      url: 'https://example.com/hook',
      httpMethod: WebhookHttpMethod.POST,
      subscribedEvents: ['invoice.issued'],
      authType: WebhookAuthType.NONE,
    });

    expect(endpointsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ scopeKey: 'tenant-a', name: 'Primary' }),
    );
    expect(result.signingSecret).toBeDefined();
  });

  it('lists one page of the current scope and forwards the search term', async () => {
    endpointsRepository.findAllByScope.mockResolvedValue([]);

    await expect(service.list(26, 25, 'billing')).resolves.toEqual([]);
    expect(endpointsRepository.findAllByScope).toHaveBeenCalledWith('tenant-a', 26, 25, 'billing');
  });

  it('rejects unsupported event types', async () => {
    await expect(
      service.create({
        name: 'Primary',
        url: 'https://example.com/hook',
        httpMethod: WebhookHttpMethod.POST,
        subscribedEvents: ['unknown.event'],
        authType: WebhookAuthType.NONE,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps events of removed contributors that are subscribed already', async () => {
    const entity = { id: 'endpoint-1', subscribedEvents: ['acme_scan.found'] };

    endpointsRepository.findByIdAndScope.mockResolvedValue(entity);
    endpointsRepository.save.mockImplementation(async (saved) => saved);

    await service.update('endpoint-1', { subscribedEvents: ['acme_scan.found', 'invoice.issued'] });
    expect(endpointsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ subscribedEvents: ['acme_scan.found', 'invoice.issued'] }),
    );
    await expect(service.update('endpoint-1', { subscribedEvents: ['acme_scan.failed'] })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('allows localhost webhook URLs in development', async () => {
    const previousNodeEnv = process.env.NODE_ENV;

    process.env.NODE_ENV = 'development';

    endpointsRepository.create.mockResolvedValue({
      id: 'endpoint-1',
      scopeKey: 'tenant-a',
      name: 'Local',
      url: 'http://localhost:4242/webhook',
      httpMethod: WebhookHttpMethod.POST,
      subscribedEvents: ['invoice.issued'],
      enabled: true,
      authType: WebhookAuthType.NONE,
      consecutiveFailures: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    try {
      await service.create({
        name: 'Local',
        url: 'http://localhost:4242/webhook',
        httpMethod: WebhookHttpMethod.POST,
        subscribedEvents: ['invoice.issued'],
        authType: WebhookAuthType.NONE,
      });

      expect(endpointsRepository.create).toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('returns not found when endpoint is outside current scope', async () => {
    endpointsRepository.findByIdAndScope.mockResolvedValue(null);

    await expect(service.get('endpoint-1')).rejects.toThrow('Webhook endpoint not found');
  });

  it('rejects GET webhooks for sensitive subscribed events', async () => {
    await expect(
      service.create({
        name: 'Invoice hook',
        url: 'https://example.com/hook',
        httpMethod: WebhookHttpMethod.GET,
        subscribedEvents: ['invoice.issued'],
        authType: WebhookAuthType.NONE,
      }),
    ).rejects.toThrow('GET webhooks cannot subscribe to sensitive event types');
  });

  it('rejects webhook URLs with embedded credentials', async () => {
    await expect(
      service.create({
        name: 'Bad URL',
        url: 'https://user:pass@example.com/hook',
        httpMethod: WebhookHttpMethod.POST,
        subscribedEvents: ['invoice.issued'],
        authType: WebhookAuthType.NONE,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('triggers retention pruning when retention settings are updated', async () => {
    const entity = {
      id: 'endpoint-1',
      scopeKey: 'tenant-a',
      name: 'Primary',
      url: 'https://example.com/hook',
      httpMethod: WebhookHttpMethod.POST,
      subscribedEvents: ['invoice.issued'],
      enabled: true,
      authType: WebhookAuthType.NONE,
      consecutiveFailures: 0,
      deliveryLogRetentionDays: 30,
      deliveryLogMaxEntries: 500,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    endpointsRepository.findByIdAndScope.mockResolvedValue(entity);
    endpointsRepository.save.mockResolvedValue({ ...entity, deliveryLogRetentionDays: 7 });

    await service.update('endpoint-1', { deliveryLogRetentionDays: 7 });

    expect(deliveryRetentionService.applyRetentionForEndpointFireAndForget).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'endpoint-1', deliveryLogRetentionDays: 7 }),
    );
  });

  it('deletes delivery logs before removing endpoint', async () => {
    const entity = {
      id: 'endpoint-1',
      scopeKey: 'tenant-a',
      name: 'Primary',
      url: 'https://example.com/hook',
      httpMethod: WebhookHttpMethod.POST,
      subscribedEvents: ['invoice.issued'],
      enabled: true,
      authType: WebhookAuthType.NONE,
      consecutiveFailures: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    endpointsRepository.findByIdAndScope.mockResolvedValue(entity);
    deliveriesRepository.deleteAllByEndpointId.mockResolvedValue(12);

    await service.delete('endpoint-1');

    expect(deliveriesRepository.deleteAllByEndpointId).toHaveBeenCalledWith('endpoint-1');
    expect(endpointsRepository.delete).toHaveBeenCalledWith(entity);
  });

  describe('rotateSigningSecret', () => {
    const stored = () => ({
      id: 'endpoint-1',
      scopeKey: 'tenant-a',
      name: 'Primary',
      url: 'https://example.com/hook',
      httpMethod: WebhookHttpMethod.POST,
      subscribedEvents: ['invoice.issued'],
      enabled: true,
      authType: WebhookAuthType.NONE,
      signingSecret: 'old-secret',
      previousSigningSecret: null,
      previousSigningSecretExpiresAt: null,
      consecutiveFailures: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    beforeEach(() => {
      endpointsRepository.save.mockImplementation(async (entity) => entity);
    });

    it('returns a new secret once and keeps the old one for the default 24h overlap', async () => {
      endpointsRepository.findByIdAndScope.mockResolvedValue(stored());
      const before = Date.now();
      const result = await service.rotateSigningSecret('endpoint-1');
      const saved = endpointsRepository.save.mock.calls[0][0];

      expect(endpointsRepository.findByIdAndScope).toHaveBeenCalledWith('endpoint-1', 'tenant-a');
      expect(result.signingSecret).toMatch(/^[0-9a-f]{64}$/);
      expect(result.signingSecret).not.toBe('old-secret');
      expect(saved.signingSecret).toBe(result.signingSecret);
      expect(saved.previousSigningSecret).toBe('old-secret');
      expect(saved.previousSigningSecretExpiresAt.getTime()).toBeGreaterThanOrEqual(before + 24 * 3_600_000);
      expect(result.previousSigningSecretExpiresAt).toEqual(saved.previousSigningSecretExpiresAt);
      expect(JSON.stringify(result)).not.toContain('old-secret');
    });

    it('revokes the previous secret immediately with overlapHours 0', async () => {
      endpointsRepository.findByIdAndScope.mockResolvedValue({
        ...stored(),
        previousSigningSecret: 'older-secret',
        previousSigningSecretExpiresAt: new Date(Date.now() + 60_000),
      });

      const result = await service.rotateSigningSecret('endpoint-1', 0);
      const saved = endpointsRepository.save.mock.calls[0][0];

      expect(saved.previousSigningSecret).toBeNull();
      expect(saved.previousSigningSecretExpiresAt).toBeNull();
      expect(result.previousSigningSecretExpiresAt).toBeNull();
    });

    it('caps the overlap at 7 days', async () => {
      endpointsRepository.findByIdAndScope.mockResolvedValue(stored());

      await service.rotateSigningSecret('endpoint-1', 10_000);
      const saved = endpointsRepository.save.mock.calls[0][0];

      expect(saved.previousSigningSecretExpiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 168 * 3_600_000);
    });

    it('returns not found for endpoints outside the current scope', async () => {
      endpointsRepository.findByIdAndScope.mockResolvedValue(null);

      await expect(service.rotateSigningSecret('endpoint-x')).rejects.toThrow('Webhook endpoint not found');
      expect(endpointsRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('resolveActiveSigningSecrets', () => {
    it('returns only the current secret without an active overlap', () => {
      const expired = {
        signingSecret: 'a',
        previousSigningSecret: 'b',
        previousSigningSecretExpiresAt: new Date(1_000),
      };

      expect(resolveActiveSigningSecrets({ signingSecret: 'a', previousSigningSecret: null })).toEqual(['a']);
      expect(resolveActiveSigningSecrets(expired, 2_000)).toEqual(['a']);
    });

    it('adds the previous secret while the overlap is active', () => {
      const active = {
        signingSecret: 'a',
        previousSigningSecret: 'b',
        previousSigningSecretExpiresAt: new Date(3_000),
      };

      expect(resolveActiveSigningSecrets(active, 2_000)).toEqual(['a', 'b']);
    });
  });
});
