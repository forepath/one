import { BackupManagerSummary } from './backup-manager.summary';

it('BackupManagerSummary shows the plans of a service', async () => {
  const statistics = { getSummary: jest.fn().mockResolvedValue({ planCount: 1 }) };

  await expect(
    new BackupManagerSummary(statistics as never).getServiceSummary({ subscriptionItemId: 'item-1' } as never),
  ).resolves.toEqual({ planCount: 1 });
  expect(statistics.getSummary).toHaveBeenCalledWith('item-1');
});
