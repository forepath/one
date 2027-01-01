import { ContainerManagerCollectService } from './container-manager-collect.service';

describe('ContainerManagerCollectService', () => {
  const servicesRepository = { findCollectable: jest.fn() };
  const nodeExecution = { canExecute: jest.fn() };
  const samplesRepository = {
    insertSample: jest.fn().mockResolvedValue(undefined),
    deleteOlderThan: jest.fn().mockResolvedValue(undefined),
  };
  const summariesRepository = {
    upsertSummary: jest.fn().mockResolvedValue(undefined),
  };
  const containerManagerService = {
    collectLiveContainersForItem: jest.fn(),
    notifyCollectionFailed: jest.fn().mockResolvedValue(undefined),
  };
  const eligibleItem = {
    id: 'item-1',
    subscriptionId: 'sub-1',
    providerReference: 'srv-1',
    sshPrivateKey: 'KEY',
    serverInfoSnapshot: { publicIp: '1.2.3.4' },
  };
  const service = new ContainerManagerCollectService(
    servicesRepository as never,
    nodeExecution as never,
    samplesRepository as never,
    summariesRepository as never,
    containerManagerService as never,
  );
  const ctx = {
    tenantId: 'default',
    now: new Date('2026-08-17T12:00:00.000Z'),
    source: 'addon' as const,
    sourceKey: 'container-manager',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    servicesRepository.findCollectable.mockResolvedValue([eligibleItem]);
    nodeExecution.canExecute.mockResolvedValue(true);
  });

  it('persists samples (with container name), applies the 30-day retention and updates the summary', async () => {
    containerManagerService.collectLiveContainersForItem.mockResolvedValue({
      collectedAt: '2026-08-17T12:00:00.000Z',
      containers: [
        {
          id: 'abcdef123456',
          name: 'web',
          image: 'nginx',
          state: 'running',
          status: 'Up',
          createdAt: null,
          stats: {
            cpuPercent: 1.5,
            memoryPercent: 10,
            memoryUsageBytes: 10,
            memoryLimitBytes: 100,
            blockReadBytes: 1,
            blockWriteBytes: 2,
            networkRxBytes: 3,
            networkTxBytes: 4,
          },
        },
      ],
    });

    await service.collectTenant(ctx);

    expect(samplesRepository.insertSample).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        containerId: 'abcdef123456',
      }),
    );
    expect(samplesRepository.insertSample).toHaveBeenCalledWith(
      expect.objectContaining({ stats: expect.objectContaining({ containerName: expect.any(String) }) }),
    );
    const [retainedItem, before] = samplesRepository.deleteOlderThan.mock.calls[0] as [string, Date];

    expect(retainedItem).toBe('item-1');
    expect(Date.now() - before.getTime()).toBeGreaterThan(29 * 86_400_000);
    expect(summariesRepository.upsertSummary).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'item-1',
        containerCount: 1,
        healthyCount: 1,
      }),
    );
  });

  it('collects from servers that are only reachable through the node agent', async () => {
    servicesRepository.findCollectable.mockResolvedValue([
      { ...eligibleItem, sshPrivateKey: null, serverInfoSnapshot: null },
    ]);
    containerManagerService.collectLiveContainersForItem.mockResolvedValue({
      collectedAt: '2026-08-17T12:00:00.000Z',
      containers: [],
    });

    await service.collectTenant(ctx);

    expect(summariesRepository.upsertSummary).toHaveBeenCalled();
  });

  it('skips servers that cannot be reached at all', async () => {
    nodeExecution.canExecute.mockResolvedValue(false);

    await service.collectTenant(ctx);

    expect(containerManagerService.collectLiveContainersForItem).not.toHaveBeenCalled();
    expect(containerManagerService.notifyCollectionFailed).not.toHaveBeenCalled();
  });

  it('publishes a webhook and does not throw when SSH collection fails', async () => {
    containerManagerService.collectLiveContainersForItem.mockRejectedValue(new Error('ssh down'));

    await expect(service.collectTenant(ctx)).resolves.toBeUndefined();
    expect(containerManagerService.notifyCollectionFailed).toHaveBeenCalledWith('sub-1', 'item-1', expect.any(Error));
    expect(samplesRepository.insertSample).not.toHaveBeenCalled();
  });
});
