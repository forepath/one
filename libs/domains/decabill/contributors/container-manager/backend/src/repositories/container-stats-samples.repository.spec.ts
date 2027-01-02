import { ContainerStatsSamplesRepository } from './container-stats-samples.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerStatsSamplesRepository', () => {
  const table = {
    create: jest.fn((row: object) => row),
    save: jest.fn(),
    delete: jest.fn(),
    query: jest.fn(),
    find: jest.fn(),
  };
  const repository = new ContainerStatsSamplesRepository(table as never);
  const [from, to] = [new Date(0), new Date(60_000)];

  beforeEach(() => jest.clearAllMocks());

  it('stores and deletes samples of the tenant', async () => {
    await repository.insertSample({ itemId: 'item-1', containerId: 'c' } as never);
    await repository.deleteOlderThan('item-1', from);

    expect(table.save).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-a', containerId: 'c' }));
    expect(table.delete).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-a', itemId: 'item-1' }));
  });

  it('lets the database build the averages', async () => {
    table.query.mockResolvedValue([{ bucket: from, cpuPercent: '1.5', memoryPercent: null }]);

    await expect(repository.listBucketedPoints('item-1', 'c', from, to, 300)).resolves.toEqual([
      expect.objectContaining({ timestamp: from.toISOString(), cpuPercent: 1.5, memoryPercent: null }),
    ]);
    expect(table.query.mock.calls[0][1]).toEqual(['tenant-a', 'item-1', 'c', from, 300, to]);
  });

  it('reads one value of containers by name', async () => {
    table.query.mockResolvedValue([
      { at: from, value: '2' },
      { at: to, value: null },
    ]);

    await expect(repository.listNamedPoints('item-1', ['web'], 'cpuPercent', from, to)).resolves.toEqual([[0, 2]]);
    expect(table.query.mock.calls[0][1]).toEqual(['tenant-a', 'item-1', ['web'], from, to, 'cpuPercent']);
    table.query.mockClear();
    await expect(repository.listNamedPoints('item-1', [], 'cpuPercent', from, to)).resolves.toEqual([]);
    expect(table.query).not.toHaveBeenCalled();
  });

  it('leaves out containers without a name', async () => {
    table.query.mockResolvedValue([{ name: 'web' }, { name: null }]);
    await expect(repository.listContainerNames('item-1', from)).resolves.toEqual(['web']);
  });

  it('returns the latest points, the oldest first', async () => {
    table.find.mockResolvedValue([
      { collectedAt: to, stats: { cpuPercent: 2 } },
      { collectedAt: from, stats: {} },
    ]);

    const points = await repository.listLatestPoints('item-1', 'c', 2);

    expect(points.map(({ timestamp, cpuPercent }) => [timestamp, cpuPercent])).toEqual([
      [from.toISOString(), null],
      [to.toISOString(), 2],
    ]);
  });
});
