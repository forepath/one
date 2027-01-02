import { ContainerManagerDatasets } from './container-manager.datasets';

describe('ContainerManagerDatasets', () => {
  const task = (slot: number, id: string) => `shop_web.${slot}.${id.repeat(25)}`;
  const samples = {
    listContainerNames: jest.fn(async () => ['db', task(1, 'a'), task(1, 'b')]),
    listNamedPoints: jest.fn(async () => [[1, 2]]),
  };
  const datasets = new ContainerManagerDatasets(samples as never);
  const ctx = { subscriptionItemId: 'item' } as never;
  const window = { from: new Date(0), to: new Date(1) };

  it('offers every container once, by its lasting name', async () => {
    const offered = await datasets.list(ctx);

    expect(offered.map((dataset) => dataset.key)).toEqual([
      'cpu:db',
      'memory:db',
      'memory-bytes:db',
      'cpu:shop_web.1',
      'memory:shop_web.1',
      'memory-bytes:shop_web.1',
    ]);
    expect(offered[2]).toEqual({ key: 'memory-bytes:db', label: 'Memory', group: 'db', unit: 'bytes' });
  });

  it('reads the samples of every container that had the name', async () => {
    await expect(datasets.read(ctx, 'memory:shop_web.1', window)).resolves.toEqual([[1, 2]]);
    expect(samples.listNamedPoints).toHaveBeenCalledWith(
      'item',
      [task(1, 'a'), task(1, 'b')],
      'memoryPercent',
      window.from,
      window.to,
    );
    await expect(datasets.read(ctx, 'constructor:db', window)).resolves.toEqual([]);
    await expect(datasets.read(ctx, 'db', window)).resolves.toEqual([]);
  });
});
