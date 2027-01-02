import { createCollectWorld, type CollectWorld } from '../../testing/interconnect-collect.testing';
import { ITEM_ID, SUB_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectSamplesService', () => {
  let world: CollectWorld;

  beforeEach(async () => {
    world = await createCollectWorld();
  });

  it('serves metric charts of the service from the stored samples', async () => {
    const { samples, services } = world;
    const stored = [
      {
        key: 'interconnect_links_up',
        title: 'Interconnect links',
        unit: 'count',
        series: [{ key: 'up', label: 'Up', points: [[1, 2]] }],
      },
    ];

    samples.findCharts.mockResolvedValue(stored);

    const charts = await services.samples.getMetrics(SUB_ID, ITEM_ID, {
      range: '24h',
      from: new Date(0),
      to: new Date(),
      stepSeconds: 60,
    });

    expect(samples.findCharts).toHaveBeenCalledWith(
      { itemId: ITEM_ID, subscriptionAddonId: 'sa-1' },
      new Date(0),
      expect.any(Date),
    );
    expect(charts).toBe(stored);
  });

  it('names the charts to come while there are no samples', async () => {
    const { samples, services } = world;

    samples.findCharts.mockResolvedValue(null);

    const charts = await services.samples.getMetrics(SUB_ID, ITEM_ID, {
      range: '24h',
      from: new Date(0),
      to: new Date(),
      stepSeconds: 60,
    });

    expect(charts.map((chart) => chart.title)).toContain('Interconnect links');
    expect(charts).toHaveLength(4);
    expect(charts.flatMap((chart) => chart.series).every((series) => series.points.length === 0)).toBe(true);
  });
});
