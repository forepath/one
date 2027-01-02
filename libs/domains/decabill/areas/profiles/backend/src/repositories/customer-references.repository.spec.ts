import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { NotFoundException } from '@nestjs/common';
import { Brackets } from 'typeorm';

import { CustomerReferencesRepository } from './customer-references.repository';

describe('CustomerReferencesRepository', () => {
  const query = {
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    take: jest.fn(),
    skip: jest.fn(),
    getOne: jest.fn(),
    getMany: jest.fn(),
    getManyAndCount: jest.fn(),
  };
  const transactionRows = { createQueryBuilder: jest.fn(), findOne: jest.fn(), delete: jest.fn() };
  const manager = { getRepository: () => transactionRows } as never;
  const rows = {
    createQueryBuilder: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    manager: { transaction: jest.fn() },
  };
  const repository = new CustomerReferencesRepository(rows as never);
  const inTenant = async <T>(run: () => Promise<T>): Promise<T> => await runWithTenantId('acme', run);

  beforeEach(() => {
    jest.resetAllMocks();
    rows.createQueryBuilder.mockReturnValue(query);
    transactionRows.createQueryBuilder.mockReturnValue(query);
    rows.manager.transaction.mockImplementation(async (work) => await work(manager));

    for (const method of ['where', 'andWhere', 'orderBy', 'addOrderBy', 'take', 'skip'] as const) {
      query[method].mockReturnValue(query);
    }
  });

  it('only finds references of the own tenant, and of the given customer', async () => {
    rows.findOne.mockResolvedValueOnce({ id: 'r1' }).mockResolvedValueOnce({ id: 'r1' }).mockResolvedValue(null);

    await expect(inTenant(() => repository.getById('r1'))).resolves.toEqual({ id: 'r1' });
    await expect(inTenant(() => repository.getOfCustomer('u1', 'r1'))).resolves.toEqual({ id: 'r1' });
    await expect(inTenant(() => repository.getById('r2'))).rejects.toThrow(NotFoundException);
    await expect(inTenant(() => repository.getOfCustomer('u1', 'r2'))).rejects.toThrow(NotFoundException);
    expect(rows.findOne.mock.calls.slice(0, 2)).toEqual([
      [{ where: { id: 'r1', tenantId: 'acme' } }],
      [{ where: { id: 'r1', userId: 'u1', tenantId: 'acme' } }],
    ]);
  });

  it('ignores upper and lower case of a value', async () => {
    query.getOne.mockResolvedValue(null);

    await expect(inTenant(() => repository.findByValue('u1', 'order', 'po-1'))).resolves.toBeNull();
    expect(query.where).toHaveBeenCalledWith(expect.any(String), { tenantId: 'acme', userId: 'u1' });
    expect(query.andWhere).toHaveBeenCalledWith('lower(ref.value) = lower(:value)', { value: 'po-1' });
  });

  it('searches for the text as it is, also with placeholders in it', async () => {
    query.getManyAndCount.mockResolvedValue([[], 0]);

    await inTenant(() => repository.listPage('u1', { kind: 'order', search: '50%_a', limit: 10, offset: 20 }));

    expect(query.andWhere).toHaveBeenCalledWith('ref.kind = :kind', { kind: 'order' });
    expect(query.andWhere).toHaveBeenCalledWith(expect.stringContaining('ILIKE'), { search: '%50\\%\\_a%' });
    expect(query.take).toHaveBeenCalledWith(10);
    expect(query.skip).toHaveBeenCalledWith(20);
  });

  it('looks up several values at once, in the transaction of the caller', async () => {
    query.getMany.mockResolvedValue([{ id: 'r1' }]);

    await expect(repository.listByValues('u1', [])).resolves.toEqual([]);
    await expect(
      inTenant(() => repository.listByValues('u1', [{ kind: 'order', value: 'PO-1' }], manager)),
    ).resolves.toEqual([{ id: 'r1' }]);
    expect(transactionRows.createQueryBuilder).toHaveBeenCalled();
    expect(rows.createQueryBuilder).not.toHaveBeenCalled();

    const any = { orWhere: jest.fn() };
    const [brackets] = query.andWhere.mock.calls[0] as [Brackets];

    brackets.whereFactory(any as never);
    expect(any.orWhere).toHaveBeenCalledWith(expect.stringContaining('lower(:value0)'), {
      kind0: 'order',
      value0: 'PO-1',
    });
  });

  it('adds the tenant to a new reference', async () => {
    rows.create.mockImplementation((fields) => fields);
    rows.save.mockImplementation(async (fields) => fields);
    rows.count.mockResolvedValue(3);

    await expect(inTenant(() => repository.create({ userId: 'u1', value: 'PO-1' }))).resolves.toEqual({
      userId: 'u1',
      value: 'PO-1',
      tenantId: 'acme',
    });
    await repository.update('r1', { label: 'x' });
    expect(rows.update).toHaveBeenCalledWith({ id: 'r1' }, { label: 'x' });
    await expect(inTenant(() => repository.countOfCustomer('u1'))).resolves.toBe(3);
  });

  it('deletes a reference together with what belongs to it', async () => {
    const alongside = jest.fn();

    await repository.delete('r1', alongside);

    expect(alongside).toHaveBeenCalledWith(manager);
    expect(transactionRows.delete).toHaveBeenCalledWith({ id: 'r1' });

    alongside.mockRejectedValue(new Error('down'));
    transactionRows.delete.mockClear();
    await expect(repository.delete('r1', alongside)).rejects.toThrow('down');
    expect(transactionRows.delete).not.toHaveBeenCalled();
  });

  it('finds the customers of changed references in the own tenant only', async () => {
    rows.find.mockResolvedValue([{ id: 'r1', userId: 'u1' }]);

    await expect(inTenant(() => repository.listOwners(['r1']))).resolves.toEqual([{ id: 'r1', userId: 'u1' }]);
    expect(rows.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: 'acme' }) }),
    );
    await expect(repository.listOwners([])).resolves.toEqual([]);
  });
});
