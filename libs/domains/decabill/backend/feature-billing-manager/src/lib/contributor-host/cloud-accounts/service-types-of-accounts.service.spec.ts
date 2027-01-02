import { ServiceTypesOfAccountsService } from './service-types-of-accounts.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'default' }));

describe('ServiceTypesOfAccountsService', () => {
  const builder: Record<string, jest.Mock> = {};
  const find = jest.fn();
  const service = new ServiceTypesOfAccountsService({
    getRepository: () => ({ createQueryBuilder: () => builder, find }),
  } as never);

  beforeEach(() => {
    jest.clearAllMocks();

    for (const method of ['where', 'andWhere', 'orderBy']) builder[method] = jest.fn(() => builder);
  });

  it('lists active service types of the tenant with a plan that allows own accounts', async () => {
    builder['getMany'] = jest
      .fn()
      .mockResolvedValue([{ id: 'st-1', name: 'VM', provider: 'acme', allowedProviders: ['acme', 'umbrella'] }]);

    await expect(service.listConnectable()).resolves.toEqual([
      { id: 'st-1', name: 'VM', description: null, providerIds: ['acme', 'umbrella'] },
    ]);
    expect(builder['where']).toHaveBeenCalledWith('st.tenant_id = :tenantId', { tenantId: 'default' });
    expect(builder['andWhere']).toHaveBeenCalledWith(
      expect.stringContaining('plan.customer_cloud_account_mode <> :prohibited'),
      { prohibited: 'prohibited' },
    );
  });

  it('gives names by id and asks nothing without ids', async () => {
    find.mockResolvedValue([{ id: 'st-1', name: 'VM' }]);

    await expect(service.listNames(['st-1', 'st-gone'])).resolves.toEqual(new Map([['st-1', 'VM']]));
    await expect(service.listNames([])).resolves.toEqual(new Map());
    expect(find).toHaveBeenCalledTimes(1);
  });
});
