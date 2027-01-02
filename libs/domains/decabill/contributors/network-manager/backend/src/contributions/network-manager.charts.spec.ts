import { NetworkManagerCharts } from './network-manager.charts';

it('NetworkManagerCharts shows the charts of IDS / IPS for the service', async () => {
  const ipsCollect = { getMetrics: jest.fn().mockResolvedValue([]) };
  const query = { from: new Date(0), to: new Date(1) } as never;

  await new NetworkManagerCharts(ipsCollect as never).getMetrics(
    { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' } as never,
    query,
  );

  expect(ipsCollect.getMetrics).toHaveBeenCalledWith('sub-1', 'item-1', query);
});
