import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import { SubscriptionStatus } from '../entities/subscription.entity';
import { OfferStatus } from '../offers/constants/offer-status.constants';
import { ProjectStatus, ProjectTicketStatus } from '../projects/entities/project.enums';

import { ADMIN_OVERVIEW_ALL_TENANTS, AdminOverviewService } from './admin-overview.service';

/** Per-tenant fixture values; every mock reads the tenant of its async context, like the real repositories. */
const FIXTURES: Record<string, { customers: number; revenue: number; expense: number; unbilled: number }> = {
  default: { customers: 3, revenue: 100.1, expense: 40, unbilled: 5.5 },
  acme: { customers: 7, revenue: 50.2, expense: 10, unbilled: 1 },
};
/** Functional currency per tenant (EUR unless a test sets another one). */
const CURRENCIES: Record<string, string> = {};

function tenantFixture() {
  return FIXTURES[getTenantIdOrDefault()] ?? { customers: 0, revenue: 0, expense: 0, unbilled: 0 };
}

/** Mock conversion: amounts in CHF are twice the EUR amounts. */
function inCurrency(amount: number, currency: string): number {
  return currency === 'CHF' ? Math.round(amount * 200) / 100 : amount;
}

describe('AdminOverviewService', () => {
  const globalViews = { isGlobalViewsAllowedForTenant: jest.fn() };
  const tenants = { getConfiguredTenants: jest.fn(), isValidTenant: jest.fn() };
  const seenTenants: string[] = [];
  const billingAdminService = {
    getGlobalSummary: jest.fn(async (currency: string) => {
      seenTenants.push(getTenantIdOrDefault());

      return {
        subscriptionsCount: 4,
        activeSubscriptionsCount: 2,
        openOverdueCount: 1,
        openOverdueTotal: inCurrency(19.99, currency),
        unbilledTotal: inCurrency(tenantFixture().unbilled, currency),
        currency,
        unconverted: getTenantIdOrDefault() === 'acme' ? [{ currency: 'USD', amount: 70 }] : [],
      };
    }),
  };
  const invoicesRepository = {
    countByStatus: jest.fn(async () => 1),
    sumPaidGrossByPeriod: jest.fn(async (_from: Date, _to: Date, groupBy: string, currency: string) => [
      {
        period: groupBy === 'month' ? '2026-11-01' : '2026-11-02',
        totalGross: inCurrency(tenantFixture().revenue, currency),
      },
    ]),
    findUnconvertedBilledInPeriod: jest.fn(async () =>
      getTenantIdOrDefault() === 'acme' ? [{ currency: 'USD', amount: 50 }] : [],
    ),
    countPaidInPeriod: jest.fn(async () => 2),
  };
  const subscriptionsRepository = { countByStatus: jest.fn(async () => 1) };
  const customerProfilesRepository = {
    findAll: jest.fn(async () => ({ items: [], total: tenantFixture().customers })),
  };
  const supplierProfilesRepository = { findAll: jest.fn(async () => ({ items: [], total: 2 })) };
  const supplierInvoicesRepository = {
    summaryStats: jest.fn(async (currency: string) => ({
      openCount: 1,
      openGross: inCurrency(30, currency),
      paidCount: 0,
      paidGross: 0,
      draftCount: 0,
      openUnconverted: [],
      paidUnconverted: [],
    })),
    sumExpenseGrossByPeriod: jest.fn(async (_from: Date, _to: Date, groupBy: string, currency: string) => [
      {
        period: groupBy === 'month' ? '2026-11-01' : '2026-11-03',
        totalGross: inCurrency(tenantFixture().expense, currency),
      },
    ]),
    findUnconvertedExpenseInPeriod: jest.fn(async () =>
      getTenantIdOrDefault() === 'acme' ? [{ currency: 'GBP', amount: 9 }] : [],
    ),
  };
  const offersRepository = {
    countByStatus: jest.fn(async (status: OfferStatus) => (status === OfferStatus.DRAFT ? 2 : 3)),
    sumGrossByStatus: jest.fn(async (_status: OfferStatus, currency: string) => ({
      total: inCurrency(300, currency),
      unconverted: [],
    })),
    countByTimestampField: jest.fn(async () => 1),
  };
  const projectsRepository = { countByStatus: jest.fn(async () => 2) };
  const projectTicketsRepository = { countByStatus: jest.fn(async (_status: ProjectTicketStatus) => 4) };
  const inventoryArticlesService = {
    summary: jest.fn(async () => ({
      warehouseCount: 1,
      compartmentCount: 2,
      articleCount: 10,
      lowStockArticleCount: 1,
      pendingRequestCount: 2,
      openLendingCount: 3,
      overdueLendingCount: 1,
    })),
  };
  const articleOrdersRepository = {
    countByStatus: jest.fn(
      async () =>
        new Map([
          ['pending_confirmation', 1],
          ['backordered', 2],
          ['confirmed', 3],
          ['shipped', 9],
        ]),
    ),
    countCreatedInPeriod: jest.fn(async () => 5),
  };
  const shipmentsRepository = {
    countByStatus: jest.fn(
      async () =>
        new Map([
          ['open', 1],
          ['shipped', 2],
          ['delivered', 7],
        ]),
    ),
    countDeliveredInPeriod: jest.fn(async () => 4),
  };
  const service = new AdminOverviewService(
    globalViews as never,
    tenants as never,
    billingAdminService as never,
    invoicesRepository as never,
    subscriptionsRepository as never,
    customerProfilesRepository as never,
    supplierProfilesRepository as never,
    supplierInvoicesRepository as never,
    offersRepository as never,
    projectsRepository as never,
    projectTicketsRepository as never,
    inventoryArticlesService as never,
    { functionalCurrency: () => CURRENCIES[getTenantIdOrDefault()] ?? 'EUR' } as never,
    articleOrdersRepository as never,
    shipmentsRepository as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    seenTenants.length = 0;

    for (const key of Object.keys(CURRENCIES)) delete CURRENCIES[key];

    globalViews.isGlobalViewsAllowedForTenant.mockReturnValue(false);
    tenants.getConfiguredTenants.mockReturnValue(['default', 'acme']);
    tenants.isValidTenant.mockImplementation((id: string) => ['default', 'acme'].includes(id));
  });

  it('returns the request tenant figures by default', async () => {
    const result = await runWithTenantId('default', () =>
      service.getOverview({ from: '2026-11-01', to: '2026-11-03' }),
    );

    expect(result.scope).toBe('tenant');
    expect(result.tenants.map((t) => t.tenantId)).toEqual(['default']);
    expect(seenTenants).toEqual(['default']);
    expect(result.from).toBe('2026-11-01');
    expect(result.to).toBe('2026-11-03');
    expect(result.groupBy).toBe('day');
    expect(result.combined.metrics).toEqual(result.tenants[0]?.metrics);
    expect(result.tenants[0]?.revenueInViewerCurrency).toBeUndefined();
    expect(result.tenants[0]?.currency).toBe('EUR');
    expect(result.combined.currency).toBe('EUR');
    expect(result.combined.unconverted).toEqual([]);
    expect(result.tenants[0]?.metrics).toEqual({
      customerCount: 3,
      subscriptionCount: 4,
      activeSubscriptionCount: 2,
      pendingBackorderSubscriptionCount: 1,
      openReceivableCount: 1,
      openReceivableTotal: 19.99,
      overdueInvoiceCount: 1,
      unbilledTotal: 5.5,
      revenueInPeriod: 100.1,
      paidInvoiceCountInPeriod: 2,
      supplierCount: 2,
      openPayableCount: 1,
      openPayableTotal: 30,
      expenseInPeriod: 40,
      draftOfferCount: 2,
      pendingOfferCount: 3,
      pendingOfferTotal: 300,
      acceptedOfferCountInPeriod: 1,
      activeProjectCount: 2,
      openTicketCount: 12,
      articleCount: 10,
      lowStockArticleCount: 1,
      pendingWithdrawalRequestCount: 2,
      openLendingCount: 3,
      overdueLendingCount: 1,
      // Orders and shipments: to ship = awaiting confirmation + backordered + confirmed (shipped orders are not).
      articleOrderCountInPeriod: 5,
      articleOrdersAwaitingConfirmationCount: 1,
      articleOrdersBackorderedCount: 2,
      ordersToShipCount: 6,
      shipmentsOpenCount: 1,
      shipmentsInTransitCount: 2,
      shipmentsDeliveredInPeriodCount: 4,
      projectBoundMinutesInPeriod: 0,
      projectRevenueInPeriod: 0,
      unbilledProjectEffortTotal: 0,
      // Internal costs are admin-only: removed without `includeCosts`.
      projectLabourCostInPeriod: null,
      projectMarginInPeriod: null,
    });
    expect(result.tenants[0]?.series).toEqual([
      { period: '2026-11-01', revenueGross: 0, expenseGross: 0, labourCost: null },
      { period: '2026-11-02', revenueGross: 100.1, expenseGross: 0, labourCost: null },
      { period: '2026-11-03', revenueGross: 0, expenseGross: 40, labourCost: null },
    ]);
    expect(subscriptionsRepository.countByStatus).toHaveBeenCalledWith(SubscriptionStatus.PENDING_BACKORDER);
    expect(invoicesRepository.countByStatus).toHaveBeenCalledWith(InvoiceStatus.OVERDUE);
    expect(offersRepository.countByStatus).toHaveBeenCalledWith(OfferStatus.ARCHIVED);
    expect(projectsRepository.countByStatus).toHaveBeenCalledWith(ProjectStatus.ACTIVE);
    expect(projectTicketsRepository.countByStatus.mock.calls.map(([status]) => status)).toEqual([
      ProjectTicketStatus.TODO,
      ProjectTicketStatus.IN_PROGRESS,
      ProjectTicketStatus.PROTOTYPE,
    ]);
  });

  it('treats viewTenantId equal to the request tenant as the own tenant without global access', async () => {
    const result = await runWithTenantId('acme', () => service.getOverview({ viewTenantId: 'acme' }));

    expect(result.tenants.map((t) => t.tenantId)).toEqual(['acme']);
    expect(seenTenants).toEqual(['acme']);
  });

  it('rejects a foreign tenant without global access', async () => {
    await expect(runWithTenantId('acme', () => service.getOverview({ viewTenantId: 'default' }))).rejects.toThrow(
      ForbiddenException,
    );
    expect(billingAdminService.getGlobalSummary).not.toHaveBeenCalled();
  });

  it('rejects all tenants without global access', async () => {
    await expect(
      runWithTenantId('acme', () => service.getOverview({ viewTenantId: ADMIN_OVERVIEW_ALL_TENANTS })),
    ).rejects.toThrow(ForbiddenException);
    expect(billingAdminService.getGlobalSummary).not.toHaveBeenCalled();
  });

  it('runs the queries of a foreign tenant in that tenant context with global access', async () => {
    globalViews.isGlobalViewsAllowedForTenant.mockReturnValue(true);

    const result = await runWithTenantId('default', () => service.getOverview({ viewTenantId: 'acme' }));

    expect(result.scope).toBe('tenant');
    expect(result.tenants.map((t) => t.tenantId)).toEqual(['acme']);
    expect(seenTenants).toEqual(['acme']);
    expect(result.tenants[0]?.metrics.customerCount).toBe(7);
  });

  it('rejects an unknown foreign tenant with global access', async () => {
    globalViews.isGlobalViewsAllowedForTenant.mockReturnValue(true);

    await expect(runWithTenantId('default', () => service.getOverview({ viewTenantId: 'ghost' }))).rejects.toThrow(
      BadRequestException,
    );
  });

  it('returns every configured tenant and the combined sums for all tenants', async () => {
    globalViews.isGlobalViewsAllowedForTenant.mockReturnValue(true);

    const result = await runWithTenantId('default', () =>
      service.getOverview({
        viewTenantId: ADMIN_OVERVIEW_ALL_TENANTS,
        from: '2026-10-15',
        to: '2026-11-20',
        groupBy: 'month',
      }),
    );

    expect(result.scope).toBe('all');
    expect(result.tenants.map((t) => t.tenantId)).toEqual(['default', 'acme']);
    expect(seenTenants).toEqual(['default', 'acme']);
    expect(result.combined.metrics.customerCount).toBe(10);
    expect(result.combined.metrics.unbilledTotal).toBe(6.5);
    expect(result.combined.metrics.revenueInPeriod).toBe(150.3);
    expect(result.combined.metrics.expenseInPeriod).toBe(50);
    expect(result.combined.metrics.openTicketCount).toBe(24);
    expect(result.combined.metrics.ordersToShipCount).toBe(12);
    expect(result.combined.metrics.shipmentsInTransitCount).toBe(4);
    expect(result.combined.series).toEqual([
      { period: '2026-10-01', revenueGross: 0, expenseGross: 0, labourCost: null },
      { period: '2026-11-01', revenueGross: 150.3, expenseGross: 50, labourCost: null },
    ]);
  });

  it('shows each tenant in its own currency and combines them in the viewer currency', async () => {
    globalViews.isGlobalViewsAllowedForTenant.mockReturnValue(true);
    CURRENCIES['acme'] = 'CHF';

    const result = await runWithTenantId('default', () =>
      service.getOverview({
        viewTenantId: ADMIN_OVERVIEW_ALL_TENANTS,
        from: '2026-10-15',
        to: '2026-11-20',
        groupBy: 'month',
      }),
    );
    const acme = result.tenants.find((tenant) => tenant.tenantId === 'acme');

    expect(acme?.currency).toBe('CHF');
    expect(acme?.metrics.revenueInPeriod).toBe(100.4);
    expect(acme?.metrics.unbilledTotal).toBe(2);
    expect(acme?.metrics.customerCount).toBe(7);
    // Revenue in the viewer currency (EUR) for comparing tenants; own-currency tenants carry the same value.
    expect(acme?.revenueInViewerCurrency).toBe(50.2);
    expect(result.tenants.find((tenant) => tenant.tenantId === 'default')?.revenueInViewerCurrency).toBe(100.1);
    // acme's money figures are queried a second time in EUR (the viewer's currency) for the combined sum.
    expect(invoicesRepository.sumPaidGrossByPeriod.mock.calls.map((call) => call[3])).toEqual(['EUR', 'CHF', 'EUR']);
    expect(result.combined.currency).toBe('EUR');
    expect(result.combined.metrics.revenueInPeriod).toBe(150.3);
    expect(result.combined.metrics.unbilledTotal).toBe(6.5);
    expect(result.combined.metrics.customerCount).toBe(10);
    expect(acme?.unconverted).toEqual([
      { currency: 'GBP', amount: 9 },
      { currency: 'USD', amount: 70 },
    ]);
    expect(result.combined.unconverted).toEqual(acme?.unconverted);
  });

  it('includes the request tenant in all tenants even when it is not configured', async () => {
    globalViews.isGlobalViewsAllowedForTenant.mockReturnValue(true);
    tenants.getConfiguredTenants.mockReturnValue(['acme']);

    const result = await runWithTenantId('default', () =>
      service.getOverview({ viewTenantId: ADMIN_OVERVIEW_ALL_TENANTS }),
    );

    expect(result.tenants.map((t) => t.tenantId)).toEqual(['default', 'acme']);
  });

  it.each([
    [{ groupBy: 'week' }, 'Invalid groupBy'],
    [{ from: '2026-11-05', to: '2026-11-01' }, 'from must be before to'],
    [{ from: '2026-1-5', to: '2026-11-01' }, 'expected YYYY-MM-DD'],
    [{ from: '2026-02-30', to: '2026-03-01' }, 'Invalid date range'],
    [{ from: "2026-01-01' OR 1=1", to: '2026-03-01' }, 'expected YYYY-MM-DD'],
    [{ from: '2024-01-01', to: '2026-01-01', groupBy: 'day' }, 'at most 366 days'],
    [{ from: '2000-01-01', to: '2026-01-01', groupBy: 'month' }, 'at most 3660 days'],
  ])('rejects invalid ranges %o', async (query, message) => {
    await expect(runWithTenantId('default', () => service.getOverview(query))).rejects.toThrow(message);
    expect(billingAdminService.getGlobalSummary).not.toHaveBeenCalled();
  });

  it('accepts a full year grouped by month', async () => {
    const result = await runWithTenantId('default', () =>
      service.getOverview({ from: '2026-01-01', to: '2026-12-31', groupBy: 'month' }),
    );

    expect(result.combined.series).toHaveLength(12);
  });

  it('adds the project figures and shows internal costs only with access', async () => {
    const projectStatistics = {
      overviewFigures: jest.fn().mockResolvedValue({
        boundMinutes: 600,
        revenueNet: 1000,
        labourCostNet: 400,
        unbilledValueNet: 250,
        labourSeries: [{ period: '2026-11-02', costNet: 400 }],
        unconverted: [],
      }),
    };
    const withProjects = new AdminOverviewService(
      globalViews as never,
      tenants as never,
      billingAdminService as never,
      invoicesRepository as never,
      subscriptionsRepository as never,
      customerProfilesRepository as never,
      supplierProfilesRepository as never,
      supplierInvoicesRepository as never,
      offersRepository as never,
      projectsRepository as never,
      projectTicketsRepository as never,
      inventoryArticlesService as never,
      { functionalCurrency: () => 'EUR' } as never,
      articleOrdersRepository as never,
      shipmentsRepository as never,
      projectStatistics as never,
    );
    const query = { from: '2026-11-01', to: '2026-11-03' };
    const admin = await runWithTenantId('default', () => withProjects.getOverview({ ...query, includeCosts: true }));
    const manager = await runWithTenantId('default', () => withProjects.getOverview(query));

    expect(projectStatistics.overviewFigures).toHaveBeenCalledWith(
      'default',
      expect.any(Date),
      expect.any(Date),
      'day',
      'EUR',
    );
    expect(admin.combined.metrics).toMatchObject({
      projectBoundMinutesInPeriod: 600,
      projectRevenueInPeriod: 1000,
      unbilledProjectEffortTotal: 250,
      projectLabourCostInPeriod: 400,
      projectMarginInPeriod: 600,
    });
    expect(admin.combined.series.find((p) => p.period === '2026-11-02')?.labourCost).toBe(400);
    expect(manager.combined.metrics).toMatchObject({
      projectRevenueInPeriod: 1000,
      projectLabourCostInPeriod: null,
      projectMarginInPeriod: null,
    });
    expect(manager.combined.series.every((p) => p.labourCost === null)).toBe(true);
  });
});
