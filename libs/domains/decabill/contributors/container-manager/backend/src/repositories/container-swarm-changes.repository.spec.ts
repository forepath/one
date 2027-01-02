import { ContainerSwarmChangesRepository } from './container-swarm-changes.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerSwarmChangesRepository', () => {
  const table = { create: jest.fn((row: object) => row), save: jest.fn(), find: jest.fn(), delete: jest.fn() };
  const repository = new ContainerSwarmChangesRepository(table as never);

  it('keeps errors short', async () => {
    await repository.create({ swarmId: 's1', error: 'x'.repeat(400) } as never);
    await repository.create({ swarmId: 's1' } as never);

    expect(table.save.mock.calls.map(([row]) => [row.tenantId, row.error])).toEqual([
      ['tenant-a', 'x'.repeat(300)],
      ['tenant-a', null],
    ]);
  });

  it('reads the latest first and deletes old ones of the tenant', async () => {
    await repository.listRecent('s1', 20);
    await repository.deleteOlderThan(new Date());

    expect(table.find).toHaveBeenCalledWith({
      where: { swarmId: 's1', tenantId: 'tenant-a' },
      order: { createdAt: 'DESC' },
      take: 20,
    });
    expect(table.delete).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-a' }));
  });
});
