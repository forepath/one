import { NO_CUSTOMER_COUNTS, NO_EMPLOYEE_COUNTS, NO_SUPPLIER_COUNTS } from '../constants/overview-counts.constants';

import { ProfileOverviewService } from './profile-overview.service';

describe('ProfileOverviewService', () => {
  const customers = { getById: jest.fn() };
  const suppliers = { getById: jest.fn() };
  const employees = { getById: jest.fn() };
  const references = { countOfCustomer: jest.fn() };
  const accounts = { findByUserId: jest.fn() };
  const trust = () => ({
    ensureFreshSnapshot: jest.fn(),
    getSummaryForProfileId: jest.fn(),
    recomputeForProfileId: jest.fn(),
  });
  const customerTrust = trust();
  const supplierTrust = trust();
  const employeeTrust = trust();
  const contributions = {
    countForCustomer: jest.fn(),
    countForSupplier: jest.fn(),
    countForEmployee: jest.fn(),
    listTimeEntries: jest.fn(),
  };
  const service = new ProfileOverviewService(
    customers as never,
    suppliers as never,
    employees as never,
    references as never,
    customerTrust as never,
    supplierTrust as never,
    employeeTrust as never,
    contributions as never,
    accounts,
  );
  const summary = { score: 100, level: 'yellow', baseScore: 100, factors: [], computedAt: new Date(), sources: [] };

  beforeEach(() => {
    jest.resetAllMocks();

    for (const { ensureFreshSnapshot } of [customerTrust, supplierTrust, employeeTrust]) {
      ensureFreshSnapshot.mockImplementation(async (profile) => ({ ...profile, trustScore: 130, trustLevel: 'green' }));
    }
  });

  it('builds the overview of a customer from its account and the counts of all areas', async () => {
    customers.getById.mockResolvedValue({ id: 'p1', userId: 'u1' });
    accounts.findByUserId.mockResolvedValue({ userId: 'u1', lockedAt: null });
    contributions.countForCustomer.mockResolvedValue({ openInvoices: 2 });
    references.countOfCustomer.mockResolvedValue(4);

    await expect(service.getCustomerOverview('p1')).resolves.toEqual({
      profileId: 'p1',
      userId: 'u1',
      trust: { score: 130, level: 'green', updatedAt: null },
      account: { userId: 'u1', lockedAt: null },
      counts: { ...NO_CUSTOMER_COUNTS, openInvoices: 2, references: 4 },
    });
    expect(contributions.countForCustomer).toHaveBeenCalledWith({ userId: 'u1', profileId: 'p1' });
  });

  it('does not read the account for who may not see it', async () => {
    customers.getById.mockResolvedValue({ id: 'p1', userId: 'u1' });
    employees.getById.mockResolvedValue({ id: 'e1', userId: 'u1' });

    await expect(service.getCustomerOverview('p1', false)).resolves.toMatchObject({ account: undefined });
    await expect(service.getEmployeeOverview('e1', false)).resolves.toMatchObject({
      account: undefined,
      counts: NO_EMPLOYEE_COUNTS,
    });
    expect(accounts.findByUserId).not.toHaveBeenCalled();
  });

  it('has no account for suppliers', async () => {
    suppliers.getById.mockResolvedValue({ id: 's1' });
    contributions.countForSupplier.mockResolvedValue({ contracts: 1 });

    const overview = await service.getSupplierOverview('s1');

    expect(overview).not.toHaveProperty('account');
    expect(overview.counts).toEqual({ ...NO_SUPPLIER_COUNTS, contracts: 1 });
  });

  it('reads trust scores or calculates them again', async () => {
    suppliers.getById.mockResolvedValue({ id: 's1' });
    employees.getById.mockResolvedValue({ id: 'e1', userId: 'u9' });

    for (const { getSummaryForProfileId, recomputeForProfileId } of [supplierTrust, employeeTrust]) {
      getSummaryForProfileId.mockResolvedValue(summary);
      recomputeForProfileId.mockResolvedValue(summary);
    }

    await expect(service.getSupplierTrustScore('s1')).resolves.toMatchObject({ profileId: 's1', userId: null });
    await expect(service.getEmployeeTrustScore('e1')).resolves.toMatchObject({ profileId: 'e1', userId: 'u9' });
    expect(supplierTrust.recomputeForProfileId).not.toHaveBeenCalled();
    expect(employeeTrust.recomputeForProfileId).not.toHaveBeenCalled();

    await service.recomputeSupplierTrustScore('s1');
    await service.recomputeEmployeeTrustScore('e1');

    expect(supplierTrust.recomputeForProfileId).toHaveBeenCalledWith('s1');
    expect(employeeTrust.recomputeForProfileId).toHaveBeenCalledWith('e1');
  });

  it('lists the time of the account of an employee', async () => {
    employees.getById.mockResolvedValue({ id: 'e1', userId: 'u9' });
    contributions.listTimeEntries.mockResolvedValue({ items: [], total: 0 });

    await expect(service.listEmployeeTimeEntries('e1', { limit: 25, offset: 0 })).resolves.toEqual({
      items: [],
      total: 0,
      limit: 25,
      offset: 0,
    });
    expect(contributions.listTimeEntries).toHaveBeenCalledWith('u9', { limit: 25, offset: 0 });
  });
});
