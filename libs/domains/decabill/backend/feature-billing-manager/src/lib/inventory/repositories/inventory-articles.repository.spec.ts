import { InventoryArticlesRepository } from './inventory-articles.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-1' }));

describe('InventoryArticlesRepository.findAll', () => {
  const qb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
  };
  const repository = new InventoryArticlesRepository({ createQueryBuilder: jest.fn(() => qb) } as never);

  beforeEach(() => jest.clearAllMocks());

  it('narrows the tenant articles to one supplier, combined with the other filters', async () => {
    await repository.findAll(25, 0, { supplierId: 's1', activeOnly: true, search: 'router' });

    expect(qb.where).toHaveBeenCalledWith('article.tenant_id = :tenantId', { tenantId: 'tenant-1' });
    expect(qb.andWhere).toHaveBeenCalledWith('article.is_active = true');
    expect(qb.andWhere).toHaveBeenCalledWith('article.supplier_id = :supplierId', { supplierId: 's1' });
    expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('ILIKE :term'), expect.anything());
  });

  it('does not filter by supplier without the parameter', async () => {
    await repository.findAll(25, 0, {});

    expect(qb.andWhere).not.toHaveBeenCalledWith('article.supplier_id = :supplierId', expect.anything());
  });
});
