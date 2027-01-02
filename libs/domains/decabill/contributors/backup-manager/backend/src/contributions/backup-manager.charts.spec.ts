import { BackupManagerCharts } from './backup-manager.charts';

it('BackupManagerCharts shows the charts of a service', async () => {
  const statistics = { getCharts: jest.fn().mockResolvedValue([]) };
  const query = { from: new Date(0), to: new Date(1) } as never;

  await new BackupManagerCharts(statistics as never).getMetrics({ subscriptionItemId: 'item-1' } as never, query);

  expect(statistics.getCharts).toHaveBeenCalledWith('item-1', query);
});
