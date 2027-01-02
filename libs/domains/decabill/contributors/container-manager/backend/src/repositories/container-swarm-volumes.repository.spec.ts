import { ContainerSwarmVolumesRepository } from './container-swarm-volumes.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerSwarmVolumesRepository', () => {
  const create = () => ({
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn(),
    manager: { transaction: jest.fn() },
  });
  let volumes: ReturnType<typeof create>;
  let copies: ReturnType<typeof create>;
  let repository: ContainerSwarmVolumesRepository;
  /** The condition on a column as the database gets it. */
  const sql = (value: unknown) => (value as { getSql(column: string): string }).getSql('decision');

  beforeEach(() => {
    volumes = create();
    copies = create();
    repository = new ContainerSwarmVolumesRepository(volumes as never, copies as never);
  });

  it('plans new volumes and copies', async () => {
    await expect(repository.create({ key: 'data' } as never)).resolves.toMatchObject({
      tenantId: 'tenant-a',
      state: 'planned',
      candidates: [],
    });
    await expect(repository.createCopy({ volumeId: 'v1', itemId: 'a' })).resolves.toMatchObject({
      tenantId: 'tenant-a',
      state: 'creating',
      count: 0,
      used: false,
      held: false,
    });
  });

  it('locks the swarm while a plan is saved', async () => {
    const swarm = { findOne: jest.fn() };
    const manager = { getRepository: jest.fn(() => swarm) };

    volumes.manager.transaction.mockImplementation(async (work: (value: unknown) => unknown) => await work(manager));

    await expect(repository.transaction('s1', async (inside) => Object.keys(inside))).resolves.toEqual([
      'volumes',
      'stacks',
    ]);
    expect(swarm.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 's1', tenantId: 'tenant-a' }, lock: { mode: 'pessimistic_write' } }),
    );
  });

  it('changes nothing of a volume that is being deleted', async () => {
    volumes.update.mockResolvedValueOnce({ affected: 0 });

    await expect(repository.patchKept('v1', { state: 'ready' })).resolves.toBe(false);
    expect(sql(volumes.update.mock.calls[0][0].decision)).toBe("(decision IS NULL OR decision->>'action' <> 'delete')");
  });

  it('writes a question only while nobody has decided and, if wanted, nobody asked another one', async () => {
    await expect(repository.patchUndecided('v1', { state: 'question' })).resolves.toBe(true);
    await repository.patchUndecided('v1', { state: 'question' }, { state: 'question', reason: null, candidates: [] });

    const [first, second] = volumes.update.mock.calls.map(([where]) => where);

    expect(first.decision).toMatchObject({ _type: 'isNull' });
    expect(first).not.toHaveProperty('candidates');
    expect(second).toMatchObject({ state: 'question', reason: { _type: 'isNull' } });
    expect(second.candidates.objectLiteralParameters).toEqual({ seen: '[]' });
  });

  it('claims a deletion, also of data that is used when that is wanted', async () => {
    await repository.claimDeletion('v1', true);
    await repository.claimDeletion('v1', false);

    const [unused, used] = volumes.update.mock.calls.map(([where]) => where);

    expect(sql(unused.decision)).toContain('placed_at IS NULL');
    expect(unused).toHaveProperty('users');
    expect(sql(used.decision)).not.toContain('placed_at');
    expect(used).not.toHaveProperty('users');
  });

  it('asks nothing without ids and stays inside the tenant', async () => {
    await expect(repository.listCopies([])).resolves.toEqual([]);
    expect(copies.find).not.toHaveBeenCalled();

    await repository.listBySwarmId('s1');
    await repository.findByIdAndSwarmId('v1', 's1');
    await repository.patch('v1', { state: 'ready' });
    await repository.delete('v1');
    await repository.listCopies(['v1']);
    await repository.patchCopy('c1', { count: 2 });
    await repository.deleteCopy('c1');

    expect(volumes.find.mock.calls[0][0].where).toEqual({ swarmId: 's1', tenantId: 'tenant-a' });
    expect(volumes.findOne.mock.calls[0][0].where).toEqual({ id: 'v1', swarmId: 's1', tenantId: 'tenant-a' });
    expect(volumes.update.mock.calls[0][0]).toEqual({ id: 'v1', tenantId: 'tenant-a' });
    expect(volumes.delete).toHaveBeenCalledWith({ id: 'v1', tenantId: 'tenant-a' });
    expect(copies.find.mock.calls[0][0].where).toMatchObject({ tenantId: 'tenant-a' });
    expect(copies.update.mock.calls[0][0]).toEqual({ id: 'c1', tenantId: 'tenant-a' });
    expect(copies.delete).toHaveBeenCalledWith({ id: 'c1', tenantId: 'tenant-a' });
  });
});
