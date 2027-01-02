import { NetworkManagerPresetAssignmentsRepository } from './network-manager-preset-assignments.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('NetworkManagerPresetAssignmentsRepository', () => {
  const table = {
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    find: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const repository = new NetworkManagerPresetAssignmentsRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('starts with a service that waits for its rollout', async () => {
    await expect(repository.create({ presetId: 'p1' } as never)).resolves.toMatchObject({
      tenantId: 'tenant-a',
      state: 'pending',
      overrides: {},
    });
  });

  it('ends the waiting of a stopped rollout only with a new state', async () => {
    await repository.update('a1', { state: 'sync' });
    await repository.update('a1', { overrides: {} });

    expect(table.update.mock.calls.map(([, changes]) => changes)).toEqual([
      { state: 'sync', rolloutHeld: false, busyRounds: 0, busyAt: null },
      { overrides: {} },
    ]);
  });

  it('says that an assignment is gone', async () => {
    table.update.mockResolvedValueOnce({ affected: 0 });

    await expect(repository.update('a1', { overrides: {} })).resolves.toBe(false);
  });

  it('holds only the waiting services of one customer', async () => {
    await repository.holdPending('p1', 'user-1');

    expect(table.update).toHaveBeenCalledWith(
      { presetId: 'p1', ownerUserId: 'user-1', state: 'pending', tenantId: 'tenant-a' },
      { rolloutHeld: true },
    );
  });
});
