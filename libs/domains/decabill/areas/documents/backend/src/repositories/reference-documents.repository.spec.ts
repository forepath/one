import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { ReferenceDocumentsRepository } from './reference-documents.repository';

describe('ReferenceDocumentsRepository', () => {
  const table = {
    find: jest.fn(async () => [{ id: 'd1' }]),
    findOne: jest.fn(async () => null),
    count: jest.fn(async () => 3),
    save: jest.fn(async (row: object) => row),
    delete: jest.fn(),
  };
  const repository = new ReferenceDocumentsRepository(table as never);
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('t1', work);

  beforeEach(() => jest.clearAllMocks());

  it('only reads documents of the tenant', async () => {
    await inTenant(() => repository.findById('d1'));
    await inTenant(() => repository.listByOwners('customer_reference', ['r1']));
    await expect(inTenant(() => repository.countByOwner('supplier_invoice', 'i1'))).resolves.toBe(3);
    await expect(inTenant(() => repository.countByCustomer('u1'))).resolves.toBe(3);

    expect(table.findOne).toHaveBeenCalledWith({ where: { id: 'd1', tenantId: 't1' } });
    expect(table.find).toHaveBeenCalledWith({
      where: { ownerType: 'customer_reference', ownerId: expect.anything(), tenantId: 't1' },
      order: { createdAt: 'ASC' },
    });
    expect(table.count.mock.calls).toEqual([
      [{ where: { tenantId: 't1', ownerType: 'supplier_invoice', ownerId: 'i1' } }],
      [{ where: { tenantId: 't1', userId: 'u1' } }],
    ]);
  });

  it('asks nothing without owners', async () => {
    await expect(repository.listByOwners('customer_reference', [])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
  });

  it('writes the tenant and deletes', async () => {
    await expect(inTenant(() => repository.create({ id: 'd1' }))).resolves.toEqual({ id: 'd1', tenantId: 't1' });
    await repository.delete('d1');
    expect(table.delete).toHaveBeenCalledWith({ id: 'd1' });
  });

  it('deletes with the owner, in the transaction of the caller', async () => {
    const own = { delete: jest.fn() };
    const where = { ownerType: 'customer_reference', ownerId: 'r1', tenantId: 't1' };

    await inTenant(() => repository.deleteByOwner('customer_reference', 'r1', { getRepository: () => own } as never));
    expect(own.delete).toHaveBeenCalledWith(where);
    expect(table.delete).not.toHaveBeenCalled();

    await inTenant(() => repository.deleteByOwner('customer_reference', 'r1'));
    expect(table.delete).toHaveBeenCalledWith(where);
  });
});
