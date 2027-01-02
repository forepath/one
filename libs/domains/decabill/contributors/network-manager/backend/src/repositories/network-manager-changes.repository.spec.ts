import { NetworkManagerChangesRepository } from './network-manager-changes.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('NetworkManagerChangesRepository', () => {
  const table = {
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    find: jest.fn().mockResolvedValue([]),
    delete: jest.fn(),
  };
  const repository = new NetworkManagerChangesRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('records a change as open for the current tenant', async () => {
    await expect(repository.create({ kind: 'bond.create' } as never)).resolves.toMatchObject({
      tenantId: 'tenant-a',
      kind: 'bond.create',
      status: 'pending',
    });
  });

  it('says whether this call made the transition, and keeps errors short', async () => {
    await expect(repository.transitionStatus('c1', ['pending'], 'failed', { error: 'x'.repeat(400) })).resolves.toBe(
      true,
    );
    expect(table.update.mock.calls[0]).toEqual([
      expect.objectContaining({ id: 'c1', tenantId: 'tenant-a' }),
      { status: 'failed', error: 'x'.repeat(300) },
    ]);

    table.update.mockResolvedValueOnce({ affected: 0 });
    await expect(repository.transitionStatus('c1', ['pending'], 'applied')).resolves.toBe(false);
  });

  it('asks nothing without ids', async () => {
    await expect(repository.listByIdsAndItemId([], 'item-1')).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
  });

  it('keeps open changes in the history', async () => {
    await repository.deleteFinishedOlderThan(new Date());

    expect(table.delete.mock.calls[0][0]).toMatchObject({
      tenantId: 'tenant-a',
      status: { _value: ['applied', 'rolled_back', 'failed'] },
    });
  });
});
