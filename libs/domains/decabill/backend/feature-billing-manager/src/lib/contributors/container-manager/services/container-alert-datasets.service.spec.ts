import { ContainerAlertDatasetsService } from './container-alert-datasets.service';

describe('ContainerAlertDatasetsService', () => {
  const task = (slot: number, id: string) => `shop_web.${slot}.${id.repeat(25)}`;
  const samples = {
    findContainerNames: jest.fn(async () => ['db', task(1, 'a'), task(1, 'b')]),
    findNamedPoints: jest.fn(async () => [[1, 2]]),
  };
  const service = new ContainerAlertDatasetsService(samples as never);
  const ctx = { subscriptionItemId: 'item' } as never;
  const window = { from: new Date(0), to: new Date(1) };

  it('offers every container once, by its lasting name', async () => {
    const datasets = await service.list(ctx);

    expect(datasets.map((dataset) => dataset.key)).toEqual([
      'cpu:db',
      'memory:db',
      'memory-bytes:db',
      'cpu:shop_web.1',
      'memory:shop_web.1',
      'memory-bytes:shop_web.1',
    ]);
    expect(datasets[2]).toEqual({ key: 'memory-bytes:db', label: 'Memory', group: 'db', unit: 'bytes' });
  });

  it('reads the samples of every container that had the name', async () => {
    await expect(service.read(ctx, 'memory:shop_web.1', window)).resolves.toEqual([[1, 2]]);
    expect(samples.findNamedPoints).toHaveBeenCalledWith(
      'item',
      [task(1, 'a'), task(1, 'b')],
      'memoryPercent',
      window.from,
      window.to,
    );
    await expect(service.read(ctx, 'constructor:db', window)).resolves.toEqual([]);
    await expect(service.read(ctx, 'db', window)).resolves.toEqual([]);
  });
});
