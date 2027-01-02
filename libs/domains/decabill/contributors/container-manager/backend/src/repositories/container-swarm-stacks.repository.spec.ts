import { ContainerSwarmStacksRepository } from './container-swarm-stacks.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerSwarmStacksRepository', () => {
  const builder = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([{ swarmId: 's1', count: '2' }]),
  };
  const table = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn(),
    delete: jest.fn(),
    createQueryBuilder: jest.fn(() => builder),
  };
  const repository = new ContainerSwarmStacksRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('queues new stacks, and changed ones as a new version', async () => {
    await expect(repository.create({ swarmId: 's1', name: 'shop' } as never)).resolves.toMatchObject({
      tenantId: 'tenant-a',
      state: 'pending',
      revision: 1,
    });

    const stack = { state: 'failed', error: 'x', revision: 4, composeYaml: 'old' } as never;

    await repository.requeue(stack, { composeYaml: 'new' } as never);
    expect(stack).toMatchObject({ state: 'pending', error: null, revision: 5, composeYaml: 'new' });
    await repository.markRemoving(stack);
    expect(stack).toMatchObject({ state: 'removing', revision: 6 });
  });

  it('ignores the result for a version that was replaced', async () => {
    await repository.setState({ id: 'k1', revision: 4 }, 'failed', { error: 'x'.repeat(3_000) });

    expect(table.update).toHaveBeenCalledWith(
      { id: 'k1', revision: 4, tenantId: 'tenant-a' },
      { state: 'failed', waitingSince: null, error: 'x'.repeat(2_000) },
    );
  });

  it('starts every stack anew except those that go', async () => {
    await repository.requeueAll('s1');

    const [where, patch] = table.update.mock.calls[0];

    expect(where).toMatchObject({ swarmId: 's1', tenantId: 'tenant-a', state: { _type: 'not', _value: 'removing' } });
    expect(patch).toMatchObject({ state: 'pending', claimed: false, lastDeployedAt: null });
  });

  it('notes the name and services that stopped without a new version', async () => {
    const stack = { id: 'k1', claimed: false } as never as { claimed: boolean };

    await repository.claim(stack as never);
    await repository.setStopped('k1', ['web']);

    expect(stack.claimed).toBe(true);
    expect(table.update.mock.calls.map(([, patch]) => patch)).toEqual([
      { claimed: true },
      { stoppedServices: ['web'] },
    ]);
  });

  it('counts stacks per swarm and asks nothing without ids', async () => {
    await expect(repository.countBySwarmIds(['s1'])).resolves.toEqual(new Map([['s1', 2]]));
    table.createQueryBuilder.mockClear();
    await expect(repository.countBySwarmIds([])).resolves.toEqual(new Map());
    await expect(repository.listOwned([], 'application-store')).resolves.toEqual([]);
    expect(table.createQueryBuilder).not.toHaveBeenCalled();
    expect(table.find).not.toHaveBeenCalled();
  });

  it('stays inside the tenant', async () => {
    await repository.listBySwarmId('s1');
    await repository.findByIdAndSwarmId('k1', 's1');
    await repository.delete('k1');

    expect(table.find.mock.calls[0][0].where).toEqual({ swarmId: 's1', tenantId: 'tenant-a' });
    expect(table.findOne.mock.calls[0][0].where).toEqual({ id: 'k1', swarmId: 's1', tenantId: 'tenant-a' });
    expect(table.delete).toHaveBeenCalledWith({ id: 'k1', tenantId: 'tenant-a' });
  });
});
