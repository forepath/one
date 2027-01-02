import { InterconnectCharts } from './interconnect.charts';

it('InterconnectCharts shows the charts of the links of a service', async () => {
  const samples = { getMetrics: jest.fn().mockResolvedValue([]) };
  const query = { from: new Date(0), to: new Date(1) } as never;

  await new InterconnectCharts(samples as never).getMetrics(
    { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' } as never,
    query,
  );

  expect(samples.getMetrics).toHaveBeenCalledWith('sub-1', 'item-1', query);
});
