import { DomainRegistrarStatesRepository } from './domain-registrar-states.repository';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'tenant-a' }));

describe('DomainRegistrarStatesRepository', () => {
  const table = { upsert: jest.fn(), delete: jest.fn() };
  const repository = new DomainRegistrarStatesRepository(table as never);

  it('has one state per registrar and tenant', async () => {
    const state = {
      providerId: 'opensrs',
      balance: '5.00',
      currency: 'USD',
      balanceLow: true,
      errorCode: null,
      checkedAt: new Date(),
    };

    await repository.save(state);

    expect(table.upsert).toHaveBeenCalledWith({ ...state, tenantId: 'tenant-a' }, ['tenantId', 'providerId']);
  });

  it('forgets registrars that no plan uses', async () => {
    await repository.removeOthers(['opensrs']);
    await repository.removeOthers([]);

    expect(table.delete.mock.calls).toEqual([
      [{ tenantId: 'tenant-a', providerId: expect.objectContaining({ _type: 'not' }) }],
      [{ tenantId: 'tenant-a' }],
    ]);
  });
});
