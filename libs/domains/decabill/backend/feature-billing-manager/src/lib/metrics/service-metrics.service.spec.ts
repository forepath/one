import { METRICS_SOURCE_UNAVAILABLE } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { SubscriptionStatus } from '../entities/subscription.entity';

import { ServiceMetricsService } from './service-metrics.service';

describe('ServiceMetricsService', () => {
  const now = Date.now();
  let subscription: { id: string; userId: string; status: SubscriptionStatus };
  let item: Record<string, unknown>;
  let providerModule: { getServerMetrics: jest.Mock };
  let addonRows: unknown[];
  let addonModule: { getMetrics: jest.Mock };
  let samples: jest.Mock;
  let service: ServiceMetricsService;

  beforeEach(() => {
    subscription = { id: 'sub-1', userId: 'user-1', status: SubscriptionStatus.ACTIVE };
    item = {
      id: 'item-1',
      providerReference: '12345',
      serviceType: { provider: 'hetzner', providerDefaults: {} },
      configSnapshot: { provider: 'hetzner' },
      suspendedAt: null,
    };
    providerModule = {
      getServerMetrics: jest.fn().mockResolvedValue([
        {
          key: 'cpu',
          title: 'CPU',
          unit: 'percent',
          series: [{ key: 'cpu', label: 'CPU', points: [[now - 1000, 5]] }],
        },
      ]),
    };
    addonModule = {
      getMetrics: jest.fn().mockResolvedValue([
        {
          key: 'requests',
          title: 'CPU per container',
          unit: 'percent',
          series: [{ key: 'web', label: 'web', points: [[now - 1000, 1]] }],
        },
      ]),
    };
    addonRows = [
      {
        id: 'sa-1',
        subscriptionId: 'sub-1',
        status: 'active',
        addon: {
          id: 'a1',
          key: 'example-module',
          name: 'Example module',
          implementationType: 'module',
          moduleKey: 'example-module',
        },
      },
      {
        id: 'sa-2',
        subscriptionId: 'sub-1',
        status: 'active',
        addon: {
          id: 'a2',
          key: 'nginx-stats',
          name: 'Nginx stats',
          implementationType: 'script',
          metricsScriptTemplate: 'echo {}',
        },
      },
      {
        id: 'sa-3',
        subscriptionId: 'sub-1',
        status: 'active',
        addon: {
          id: 'a3',
          key: 'backup',
          name: 'Backup',
          implementationType: 'script',
          metricsScriptTemplate: null,
        },
      },
    ];
    samples = jest.fn().mockResolvedValue([
      {
        chartKey: 'requests',
        chartTitle: 'Requests',
        unit: 'count',
        seriesKey: 'total',
        seriesLabel: 'Total',
        value: 7,
        collectedAt: new Date(now - 1000),
      },
    ]);
    service = new ServiceMetricsService(
      { findByIdOrThrow: jest.fn(async () => subscription) } as never,
      { findByIdAndSubscriptionId: jest.fn(async () => item) } as never,
      { findActiveBySubscriptionId: jest.fn(async () => addonRows) } as never,
      { get: jest.fn((id: string) => (id === 'hetzner' ? providerModule : undefined)) } as never,
      { getProvider: jest.fn(() => ({ displayName: 'Hetzner Cloud' })) } as never,
      { get: jest.fn((key: string) => (key === 'example-module' ? addonModule : undefined)) } as never,
      { findInWindow: samples } as never,
    );
  });

  it('combines provider, module add-on and script add-on sources', async () => {
    const result = await service.getMetrics('sub-1', 'item-1', { userId: 'user-1' }, '24h');

    expect(result.sources.map((s) => [s.sourceType, s.sourceKey, s.status, s.charts.map((c) => c.key)])).toEqual([
      ['provider', 'hetzner', 'ok', ['cpu']],
      ['addon', 'example-module', 'ok', ['requests']],
      ['addon', 'nginx-stats', 'ok', ['requests']],
    ]);
    expect(providerModule.getServerMetrics).toHaveBeenCalledWith(
      '12345',
      expect.objectContaining({ range: '24h' }),
      expect.anything(),
    );
    expect(addonModule.getMetrics).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionItemId: 'item-1' }),
      expect.anything(),
    );
  });

  it('asks only the wanted sources', async () => {
    const wants = jest.fn((type: string, key: string) => type === 'addon' && key === 'nginx-stats');
    const result = await service.getMetrics('sub-1', 'item-1', { asAdmin: true }, '24h', wants);

    expect(result.sources.map((source) => source.sourceKey)).toEqual(['nginx-stats']);
    expect(wants).toHaveBeenCalledWith('provider', 'hetzner');
    expect(providerModule.getServerMetrics).not.toHaveBeenCalled();
    expect(addonModule.getMetrics).not.toHaveBeenCalled();
  });

  it('caches provider metrics for a minute', async () => {
    await service.getMetrics('sub-1', 'item-1', { userId: 'user-1' }, '24h');
    await service.getMetrics('sub-1', 'item-1', { userId: 'user-1' }, '24h');

    expect(providerModule.getServerMetrics).toHaveBeenCalledTimes(1);
  });

  it('reports failing sources as unavailable: generic for customers, the message for admins', async () => {
    providerModule.getServerMetrics.mockRejectedValue(
      new BadRequestException('HETZNER_API_TOKEN environment variable is not set'),
    );
    addonModule.getMetrics.mockRejectedValue(new Error('boom'));

    const customer = await service.getMetrics('sub-1', 'item-1', { userId: 'user-1' }, '1h');
    const admin = await service.getMetrics('sub-1', 'item-1', { asAdmin: true }, '7d');

    expect(customer.sources[0]).toEqual(
      expect.objectContaining({ status: 'unavailable', reason: METRICS_SOURCE_UNAVAILABLE, charts: [] }),
    );
    expect(customer.sources[1]?.status).toBe('unavailable');
    expect(admin.sources[0]?.reason).toBe('HETZNER_API_TOKEN environment variable is not set');
  });

  it('enforces ownership, live status and suspension', async () => {
    await expect(service.getMetrics('sub-1', 'item-1', { userId: 'other' }, '24h')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    item['suspendedAt'] = new Date();
    await expect(service.getMetrics('sub-1', 'item-1', { userId: 'user-1' }, '24h')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.getMetrics('sub-1', 'item-1', { asAdmin: true }, '24h')).resolves.toBeDefined();

    subscription.status = SubscriptionStatus.CANCELED;
    await expect(service.getMetrics('sub-1', 'item-1', { asAdmin: true }, '24h')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('shows no provider source without a provider hook or server', async () => {
    item['providerReference'] = null;

    const result = await service.getMetrics('sub-1', 'item-1', { userId: 'user-1' }, '24h');

    expect(result.sources.some((s) => s.sourceType === 'provider')).toBe(false);
  });
});
