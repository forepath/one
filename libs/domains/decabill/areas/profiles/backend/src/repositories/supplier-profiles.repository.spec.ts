import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { NotFoundException } from '@nestjs/common';

import { SupplierProfilesRepository } from './supplier-profiles.repository';

const createQueryBuilder = () => ({
  select: jest.fn().mockReturnThis(),
  where: jest.fn().mockReturnThis(),
  andWhere: jest.fn().mockReturnThis(),
  orderBy: jest.fn().mockReturnThis(),
  take: jest.fn().mockReturnThis(),
  skip: jest.fn().mockReturnThis(),
  getCount: jest.fn(),
  getMany: jest.fn(),
  getOne: jest.fn(),
});

describe('SupplierProfilesRepository', () => {
  let qb: ReturnType<typeof createQueryBuilder>;
  let rows: Record<'create' | 'save' | 'update' | 'delete' | 'createQueryBuilder', jest.Mock>;
  let repository: SupplierProfilesRepository;
  const inTenant = <T>(run: () => Promise<T>): Promise<T> => runWithTenantId('acme', run);

  beforeEach(() => {
    qb = createQueryBuilder();
    rows = {
      create: jest.fn((dto) => dto),
      save: jest.fn(async (entity) => entity),
      update: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    };
    repository = new SupplierProfilesRepository(rows as never);
  });

  it('only loads a profile of the own tenant', async () => {
    qb.getOne.mockResolvedValue({ id: 'p1' });

    await expect(inTenant(() => repository.getById('p1'))).resolves.toEqual({ id: 'p1' });
    expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('.tenant_id = :tenantId'), { tenantId: 'acme' });
  });

  it('refuses a profile that does not exist', async () => {
    qb.getOne.mockResolvedValue(null);

    await expect(inTenant(() => repository.getById('p1'))).rejects.toThrow(NotFoundException);
    await expect(inTenant(() => repository.delete('p1'))).rejects.toThrow(NotFoundException);
    expect(rows.delete).not.toHaveBeenCalled();
  });

  it('lists a page, the latest change first', async () => {
    qb.getCount.mockResolvedValue(7);
    qb.getMany.mockResolvedValue([{ id: 'p1' }]);

    await expect(inTenant(() => repository.listPage(10, 20))).resolves.toEqual({ items: [{ id: 'p1' }], total: 7 });
    expect(qb.orderBy).toHaveBeenCalledWith(expect.stringContaining('.updatedAt'), 'DESC');
    expect(qb.take).toHaveBeenCalledWith(10);
    expect(qb.skip).toHaveBeenCalledWith(20);
    expect(JSON.stringify([qb.where.mock.calls, qb.andWhere.mock.calls])).toContain('acme');
  });

  it('looks for the text in the database', async () => {
    qb.getCount.mockResolvedValue(0);
    qb.getMany.mockResolvedValue([]);

    await inTenant(() => repository.listPage(10, 0, ' Muster '));

    expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('supplier.supplier_number'), { term: '%muster%' });
  });

  it('adds the tenant to a new profile', async () => {
    await expect(inTenant(() => repository.create({ firstName: 'Ada' }))).resolves.toEqual({
      firstName: 'Ada',
      tenantId: 'acme',
    });
  });

  it('changes only the given fields', async () => {
    qb.getOne.mockResolvedValue({ id: 'p1', firstName: 'Ada', city: 'Berlin' });

    await expect(inTenant(() => repository.update('p1', { city: 'Bonn' }))).resolves.toEqual({
      id: 'p1',
      firstName: 'Ada',
      city: 'Bonn',
    });
  });

  it('writes the trust score without loading the profile again', async () => {
    await repository.saveTrustScoreSnapshot('p1', { trustScore: 90 } as never);

    expect(rows.update).toHaveBeenCalledWith({ id: 'p1' }, { trustScore: 90 });
    expect(rows.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('deletes a profile of the own tenant', async () => {
    qb.getOne.mockResolvedValue({ id: 'p1' });

    await inTenant(() => repository.delete('p1'));

    expect(rows.delete).toHaveBeenCalledWith('p1');
  });

  it('counts the suppliers of the own tenant', async () => {
    qb.getCount.mockResolvedValue(3);

    await expect(inTenant(() => repository.countAll())).resolves.toBe(3);
    expect(JSON.stringify([qb.where.mock.calls, qb.andWhere.mock.calls])).toContain('acme');
  });
});
