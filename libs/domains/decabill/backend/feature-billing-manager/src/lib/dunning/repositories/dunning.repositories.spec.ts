import { CollectionCaseStatus } from '../constants/collection.constants';

import { CollectionCasesRepository } from './dunning.repositories';

jest.mock('../../utils/tenant-query.utils', () => ({ getRequiredTenantId: () => 'tenant-1' }));

describe('CollectionCasesRepository.findPage', () => {
  const qb = {
    leftJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
  };
  const repository = new CollectionCasesRepository({ createQueryBuilder: jest.fn(() => qb) } as never, {} as never);

  beforeEach(() => jest.clearAllMocks());

  it('narrows the tenant cases to one customer, combined with status and search', async () => {
    await repository.findPage({
      statuses: [CollectionCaseStatus.PENDING],
      limit: 25,
      offset: 0,
      search: 'INV',
      userId: 'u1',
    });

    expect(qb.where).toHaveBeenCalledWith('c.tenant_id = :tenantId', { tenantId: 'tenant-1' });
    expect(qb.andWhere).toHaveBeenCalledWith('c.status IN (:...statuses)', {
      statuses: [CollectionCaseStatus.PENDING],
    });
    expect(qb.andWhere).toHaveBeenCalledWith('c.user_id = :userId', { userId: 'u1' });
    expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('ILIKE :caseSearch'), { caseSearch: '%INV%' });
  });

  it('does not filter by customer without a user id', async () => {
    await repository.findPage({ limit: 25, offset: 0 });

    expect(qb.andWhere).not.toHaveBeenCalledWith('c.user_id = :userId', expect.anything());
  });
});
