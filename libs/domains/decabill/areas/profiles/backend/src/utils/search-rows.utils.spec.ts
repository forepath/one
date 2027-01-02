import { pageOfTenant } from './search-rows.utils';

describe('pageOfTenant', () => {
  it('reads one page of a tenant, always in the same order', () => {
    const query = { alias: 'profile', where: jest.fn(), orderBy: jest.fn(), skip: jest.fn(), take: jest.fn() };

    for (const method of ['where', 'orderBy', 'skip', 'take'] as const) query[method].mockReturnValue(query);

    expect(pageOfTenant(query as never, 'user.tenant_id', { tenantId: 'acme', offset: 200, limit: 100 })).toBe(query);
    expect(query.where).toHaveBeenCalledWith('user.tenant_id = :tenantId', { tenantId: 'acme' });
    expect(query.orderBy).toHaveBeenCalledWith('profile.createdAt', 'ASC');
    expect(query.skip).toHaveBeenCalledWith(200);
    expect(query.take).toHaveBeenCalledWith(100);
  });
});
