import { NetworkManagerPresetRolloutsRepository } from './network-manager-preset-rollouts.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

it('NetworkManagerPresetRolloutsRepository keeps one row per preset and customer', async () => {
  const table = { upsert: jest.fn(), findOne: jest.fn().mockResolvedValue(null) };
  const repository = new NetworkManagerPresetRolloutsRepository(table as never);
  const failedAt = new Date();

  await repository.save('p1', 'user-1', { failedAt });
  await expect(repository.findOne('p1', 'user-1')).resolves.toBeNull();

  expect(table.upsert).toHaveBeenCalledWith({ presetId: 'p1', ownerUserId: 'user-1', tenantId: 'tenant-a', failedAt }, [
    'presetId',
    'ownerUserId',
  ]);
});
