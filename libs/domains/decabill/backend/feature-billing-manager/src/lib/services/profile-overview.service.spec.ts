import { ProfileOverviewService } from './profile-overview.service';

describe('ProfileOverviewService', () => {
  const customers = { findByIdOrThrow: jest.fn() };
  const suppliers = { findByIdOrThrow: jest.fn() };
  const employees = { findByIdOrThrow: jest.fn() };
  const overview = { customerCounts: jest.fn(), supplierCounts: jest.fn(), employeeCounts: jest.fn() };
  const accounts = { findByUserId: jest.fn() };
  const customerTrust = {
    ensureFreshSnapshot: jest.fn((p) => Promise.resolve({ ...p, trustScore: 130, trustLevel: 'green' })),
  };
  const supplierTrust = {
    ensureFreshSnapshot: jest.fn((p) => Promise.resolve(p)),
    getSummaryForProfileId: jest.fn(),
    recomputeForProfileId: jest.fn(),
  };
  const employeeTrust = {
    ensureFreshSnapshot: jest.fn((p) => Promise.resolve(p)),
    getSummaryForProfileId: jest.fn(),
    recomputeForProfileId: jest.fn(),
  };
  const activity = { listTimeEntries: jest.fn() };
  const service = new ProfileOverviewService(
    customers as never,
    suppliers as never,
    employees as never,
    overview as never,
    accounts as never,
    customerTrust as never,
    supplierTrust as never,
    employeeTrust as never,
    activity as never,
  );
  const summary = {
    score: 100,
    level: 'yellow',
    baseScore: 100,
    factors: [],
    computedAt: new Date('2026-12-20T00:00:00Z'),
    sources: [],
  };

  beforeEach(() => jest.clearAllMocks());

  it('builds the customer overview from the tenant-scoped profile, its account and counts', async () => {
    customers.findByIdOrThrow.mockResolvedValue({ id: 'p1', userId: 'u1' });
    accounts.findByUserId.mockResolvedValue({ userId: 'u1', lockedAt: null });
    overview.customerCounts.mockResolvedValue({ openInvoices: 2 });

    const result = await service.customerOverview('p1');

    expect(customers.findByIdOrThrow).toHaveBeenCalledWith('p1');
    expect(overview.customerCounts).toHaveBeenCalledWith('u1', 'p1');
    expect(result).toEqual({
      profileId: 'p1',
      userId: 'u1',
      trust: { score: 130, level: 'green', updatedAt: null },
      account: { userId: 'u1', lockedAt: null },
      counts: { openInvoices: 2 },
    });
  });

  it('never exposes an account for suppliers', async () => {
    suppliers.findByIdOrThrow.mockResolvedValue({ id: 's1' });
    overview.supplierCounts.mockResolvedValue({ contracts: 1 });

    const result = await service.supplierOverview('s1');

    expect(result).not.toHaveProperty('account');
    expect(accounts.findByUserId).not.toHaveBeenCalled();
  });

  it('reads or recomputes supplier and employee trust scores', async () => {
    suppliers.findByIdOrThrow.mockResolvedValue({ id: 's1' });
    employees.findByIdOrThrow.mockResolvedValue({ id: 'e1', userId: 'u9' });
    supplierTrust.getSummaryForProfileId.mockResolvedValue(summary);
    employeeTrust.recomputeForProfileId.mockResolvedValue(summary);

    await expect(service.supplierTrustScore('s1')).resolves.toEqual(
      expect.objectContaining({ profileId: 's1', userId: null, score: 100 }),
    );
    await expect(service.employeeTrustScore('e1', true)).resolves.toEqual(
      expect.objectContaining({ profileId: 'e1', userId: 'u9' }),
    );
    expect(supplierTrust.recomputeForProfileId).not.toHaveBeenCalled();
    expect(employeeTrust.recomputeForProfileId).toHaveBeenCalledWith('e1');
  });

  it('lists time entries of the employee account behind the profile', async () => {
    employees.findByIdOrThrow.mockResolvedValue({ id: 'e1', userId: 'u9' });
    activity.listTimeEntries.mockResolvedValue({ items: [], total: 0 });

    await expect(service.employeeTimeEntries('e1', { limit: 25, offset: 0 })).resolves.toEqual({
      items: [],
      total: 0,
      limit: 25,
      offset: 0,
    });
    expect(activity.listTimeEntries).toHaveBeenCalledWith('u9', { limit: 25, offset: 0 });
  });
});
