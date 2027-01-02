import { ContainerComposeProjectsRepository } from './container-compose-projects.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('ContainerComposeProjectsRepository', () => {
  const table = {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    create: jest.fn((row: object) => row),
    save: jest.fn(async (row: object) => row),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const repository = new ContainerComposeProjectsRepository(table as never);
  const data = { subscriptionItemId: 'item-1', name: 'shop', managed: false, composeYaml: 'x' } as never;

  beforeEach(() => {
    jest.clearAllMocks();
    table.findOne.mockResolvedValue(null);
  });

  it('creates a project of the customer', async () => {
    await expect(repository.upsert(data)).resolves.toMatchObject({
      tenantId: 'tenant-a',
      name: 'shop',
      ownerModule: null,
      ownerRef: null,
      origin: null,
    });
  });

  it('keeps owner, origin and folder of a project that is saved again', async () => {
    table.findOne.mockResolvedValue({
      managed: true,
      ownerModule: 'application-store',
      ownerRef: 'inst-1',
      origin: 'o',
    });

    await expect(repository.upsert(data)).resolves.toMatchObject({
      managed: true,
      ownerModule: 'application-store',
      ownerRef: 'inst-1',
      origin: 'o',
      composeYaml: 'x',
    });
  });

  it('gives a name to the first one only, and hides no other error', async () => {
    await expect(repository.claim(data)).resolves.toBe(true);
    table.insert.mockRejectedValueOnce({ driverError: { code: '23505' } });
    await expect(repository.claim(data)).resolves.toBe(false);
    table.insert.mockRejectedValueOnce(new Error('no database'));
    await expect(repository.claim(data)).rejects.toThrow('no database');
  });

  it('asks for the projects of one add-on or of all', async () => {
    await repository.listOwnedByItem('item-1', 'application-store');
    await repository.listOwnedByItem('item-1');

    expect(table.find.mock.calls[0][0].where).toMatchObject({ tenantId: 'tenant-a', ownerModule: 'application-store' });
    expect(table.find.mock.calls[1][0].where.ownerModule).toMatchObject({ _type: 'not' });
  });

  it('stays inside the tenant', async () => {
    await repository.deleteOwned('item-1', 'application-store');
    await repository.delete('item-1', 'shop');
    await repository.markDeployed('item-1', 'shop', new Date(0));

    for (const [where] of [...table.delete.mock.calls, ...table.update.mock.calls]) {
      expect(where).toMatchObject({ subscriptionItemId: 'item-1', tenantId: 'tenant-a' });
    }
  });
});
