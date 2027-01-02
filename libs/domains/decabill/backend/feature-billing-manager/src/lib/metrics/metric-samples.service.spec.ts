import type { AddonMetricSamplesRepository } from './addon-metric-samples.repository';
import { MetricSamplesService } from './metric-samples.service';

describe('MetricSamplesService', () => {
  const target = { subscriptionId: 'sub-1', itemId: 'item-1', subscriptionAddonId: 'sa-1' };
  const sample = {
    chartKey: 'events',
    chartTitle: 'Events',
    unit: 'count',
    seriesKey: 'blocks',
    seriesLabel: 'Blocks',
    value: 3,
    collectedAt: new Date('2027-01-01T10:00:00Z'),
  };
  const repository = { insertMany: jest.fn(), findInWindow: jest.fn() };
  const service = new MetricSamplesService(repository as unknown as AddonMetricSamplesRepository);
  const from = new Date('2027-01-01T00:00:00Z');
  const to = new Date('2027-01-02T00:00:00Z');

  beforeEach(() => jest.clearAllMocks());

  it('stores values with the add-on that measured them', async () => {
    await service.addSamples(target, [sample]);

    expect(repository.insertMany).toHaveBeenCalledWith([{ ...sample, ...target }]);
  });

  it('draws the values of one service only', async () => {
    repository.findInWindow.mockResolvedValue([
      { ...sample, ...target },
      { ...sample, ...target, itemId: 'item-2', value: 9 },
    ]);

    const charts = await service.findCharts(target, from, to);

    expect(repository.findInWindow).toHaveBeenCalledWith('sa-1', from, to);
    expect(charts).toEqual([
      expect.objectContaining({
        key: 'events',
        series: [{ key: 'blocks', label: 'Blocks', points: [[sample.collectedAt.getTime(), 3]] }],
      }),
    ]);
  });

  it('says that there are no values', async () => {
    repository.findInWindow.mockResolvedValue([]);

    expect(await service.findCharts(target, from, to)).toBeNull();
  });
});
