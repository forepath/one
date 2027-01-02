import { ContainerSwarmNodesRepository } from './container-swarm-nodes.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerSwarmNodesRepository', () => {
  const table = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const repository = new ContainerSwarmNodesRepository(table as never);

  beforeEach(() => jest.clearAllMocks());

  it('plans a new server as an active one', async () => {
    await expect(repository.create({ swarmId: 's1', role: 'worker' } as never)).resolves.toMatchObject({
      tenantId: 'tenant-a',
      availability: 'active',
      state: 'planned',
    });
  });

  it('asks nothing without ids', async () => {
    await expect(repository.listBySwarmIds([])).resolves.toEqual([]);
    await expect(repository.listByItemIds([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
  });

  it('lists the oldest first: the first manager creates the swarm', async () => {
    await repository.listBySwarmIds(['s1']);
    expect(table.find.mock.calls[0][0]).toMatchObject({ order: { createdAt: 'ASC', id: 'ASC' } });
  });

  it('keeps a leaving server leaving', async () => {
    await repository.patch('n1', { state: 'ready', error: 'x'.repeat(400) });
    await repository.patch('n1', { state: 'leaving' });
    await repository.patch('n1', { taskCount: 3 });

    const [ready, leaving, count] = table.update.mock.calls;

    expect(ready[0].state).toMatchObject({ _type: 'not', _value: 'leaving' });
    expect(ready[1].error).toHaveLength(300);
    expect(leaving[0]).toEqual({ id: 'n1', tenantId: 'tenant-a' });
    expect(count[0]).toEqual({ id: 'n1', tenantId: 'tenant-a' });
  });

  it('stays inside the tenant', async () => {
    await repository.findByIdAndSwarmId('n1', 's1');
    await repository.listBySubscriptionId('sub-1');
    await repository.delete('n1');

    expect(table.findOne.mock.calls[0][0].where).toEqual({ id: 'n1', swarmId: 's1', tenantId: 'tenant-a' });
    expect(table.find.mock.calls[0][0].where).toEqual({ subscriptionId: 'sub-1', tenantId: 'tenant-a' });
    expect(table.delete).toHaveBeenCalledWith({ id: 'n1', tenantId: 'tenant-a' });
  });
});
