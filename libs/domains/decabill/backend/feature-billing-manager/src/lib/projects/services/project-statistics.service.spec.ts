import { runWithTenantId } from '@forepath/shared/backend';

import { ProjectPricingModel, ProjectStatus } from '../entities/project.enums';

import { ProjectStatisticsService, periodOf, resolveRange } from './project-statistics.service';

describe('project statistics helpers', () => {
  it('buckets days by day, Monday of the week and month', () => {
    expect(periodOf('2026-12-10', 'day')).toBe('2026-12-10');
    expect(periodOf('2026-12-10', 'week')).toBe('2026-12-07');
    expect(periodOf('2026-12-13', 'week')).toBe('2026-12-07');
    expect(periodOf('2026-12-14', 'week')).toBe('2026-12-14');
    expect(periodOf('2026-12-10', 'month')).toBe('2026-12');
  });

  it('rejects ranges too long for the bucket size', () => {
    expect(() => resolveRange({ from: '2020-01-01', to: '2026-01-01', groupBy: 'day' })).toThrow('at most 366 days');
    expect(() => resolveRange({ from: '2000-01-01', to: '2026-01-01', groupBy: 'month' })).toThrow('at most 3660 days');
    expect(resolveRange({ from: '2025-01-01', to: '2025-12-31', groupBy: 'day' }).groupBy).toBe('day');
  });

  it('defaults to the last 12 months grouped by month and orders a reversed range', () => {
    expect(resolveRange({}, new Date('2026-12-10T12:00:00Z'))).toEqual({
      from: '2026-01-01',
      to: '2026-12-10',
      groupBy: 'month',
    });
    expect(resolveRange({ from: '2026-05-01', to: '2026-04-01', groupBy: 'week' })).toEqual({
      from: '2026-04-01',
      to: '2026-05-01',
      groupBy: 'week',
    });
  });
});

describe('ProjectStatisticsService.forProject', () => {
  const rows: Record<string, unknown[]> = {};
  const dataSource = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('FROM billing_project_time_entries e')) return rows['entries'] ?? [];

      if (sql.includes('FROM billing_vehicle_trips t\n         JOIN billing_projects')) return rows['trips'] ?? [];

      if (sql.includes('FROM billing_invoices i\n         JOIN billing_projects')) return rows['invoices'] ?? [];

      if (sql.includes('FROM billing_invoice_credit_documents')) return [];

      if (sql.includes('FILTER (WHERE billed_at IS NOT NULL)')) return [{ work: 300, billed: 120 }];

      if (sql.includes('AS work_net')) return [{ currency: 'EUR', work_net: '300' }];

      if (sql.includes('started_at >= $2')) return [{ minutes: 60 }];

      if (sql.includes('FROM users u LEFT JOIN billing_employee_profiles')) {
        return [
          { id: 'e1', email: 'e1@example.com', first_name: 'Ada', last_name: 'L', employee_number: 'EMP-000001' },
        ];
      }

      return [];
    }),
  };
  const projectsRepository = {
    findByIdOrThrow: jest.fn(async () => ({
      id: 'p1',
      userId: 'u1',
      name: 'P',
      status: ProjectStatus.ACTIVE,
      pricingModel: ProjectPricingModel.FIXED,
      currency: 'EUR',
      targetHours: 10,
      billingCurrency: 'EUR',
    })),
  };
  const projectsService = {
    buildSummary: jest.fn(async () => ({ openBillableAmountNet: 50, billedAmountNet: 300, amountCurrency: 'EUR' })),
    resolveTerms: jest.fn(),
    mapListItem: jest.fn(),
  };
  const batch = {
    convert: jest.fn(async (amount: number) => Math.round(amount * 100) / 100),
    unconverted: jest.fn(() => []),
  };
  const fx = { functionalCurrency: () => 'EUR', batch: () => batch };
  const billingTerms = {
    resolveMany: jest.fn(async () => [
      {
        currency: 'EUR',
        terms: {
          currency: 'EUR',
          hourlyRateNet: 100,
          priceLimitNet: 1000,
          travelPricePerKmNet: null,
          travelPricePerHourNet: null,
        },
      },
    ]),
  };
  const costValuation = { valuePending: jest.fn(async () => null) };
  let service: ProjectStatisticsService;

  beforeEach(() => {
    jest.clearAllMocks();
    rows['entries'] = [
      {
        project_id: 'p1',
        started_at: '2026-12-01T09:00:00Z',
        duration_minutes: 120,
        billed: true,
        ticket_id: 't1',
        ticket_title: 'Ticket',
        milestone_id: null,
        milestone_name: null,
        employee_id: 'e1',
        cost_rate_net: '60.0000',
        cost_currency: 'EUR',
      },
      {
        project_id: 'p1',
        started_at: '2026-12-02T09:00:00Z',
        duration_minutes: 60,
        billed: false,
        ticket_id: null,
        ticket_title: null,
        milestone_id: null,
        milestone_name: null,
        employee_id: 'e1',
        cost_rate_net: null,
        cost_currency: null,
      },
    ];
    rows['trips'] = [
      {
        project_id: 'p1',
        started_at: '2026-12-01T07:00:00Z',
        minutes: 30,
        km: 25,
        driver_user_id: 'e1',
        cost_rate_net: '60.0000',
        cost_currency: 'EUR',
      },
    ];
    rows['invoices'] = [
      {
        id: 'i1',
        project_id: 'p1',
        invoice_number: 'INV-1',
        issued_at: '2026-12-05T00:00:00Z',
        status: 'issued',
        currency: 'EUR',
        subtotal_net: '400',
        balance_due: '476',
        travel_net: '100',
      },
    ];
    service = new ProjectStatisticsService(
      dataSource as never,
      projectsRepository as never,
      projectsService as never,
      fx as never,
      billingTerms as never,
      costValuation as never,
    );
  });

  const run = (includeCosts: boolean) =>
    runWithTenantId('t1', () =>
      service.forProject('p1', { from: '2026-12-01', to: '2026-12-31', groupBy: 'month' }, includeCosts),
    );

  it('adds up hours, revenue and internal cost (work and driving time at the frozen rates)', async () => {
    const stats = await run(true);

    expect(costValuation.valuePending).toHaveBeenCalledWith({ tenantId: 't1', projectId: 'p1' });
    expect(stats.kpis).toMatchObject({
      workMinutes: 180,
      travelMinutes: 30,
      boundMinutes: 210,
      billedWorkMinutes: 120,
      unbilledWorkMinutes: 60,
      revenueNet: 400,
      travelRevenueNet: 100,
      unbilledValueNet: 50,
      listHourlyRateNet: 100,
      // 300 work revenue over 120 billed minutes
      effectiveHourlyRateNet: 150,
    });
    expect(stats.costs).toMatchObject({
      workCostNet: 120,
      travelCostNet: 30,
      totalCostNet: 150,
      marginNet: 250,
      marginPercent: 62.5,
      unvaluedMinutes: 60,
    });
    expect(stats.budget).toMatchObject({
      targetHours: 10,
      targetUsedPercent: 50,
      priceLimitNet: 1000,
      priceLimitUsedPercent: 30,
    });
    expect(stats.series).toEqual([
      expect.objectContaining({
        period: '2026-12',
        workMinutes: 180,
        revenueNet: 400,
        costNet: 150,
        cumulativeMarginNet: 250,
      }),
    ]);
    expect(stats.byEmployee).toEqual([
      expect.objectContaining({ userId: 'e1', name: 'Ada L', workMinutes: 180, travelMinutes: 30, costNet: 150 }),
    ]);
    expect(stats.byTicket).toEqual([
      { id: 't1', name: 'Ticket', minutes: 120 },
      { id: null, name: '', minutes: 60 },
    ]);
  });

  it('leaves internal costs out for callers without access (managers)', async () => {
    const stats = await run(false);

    expect(costValuation.valuePending).not.toHaveBeenCalled();
    expect(stats.costs).toBeNull();
    expect(stats.series.every((point) => point.costNet === null && point.cumulativeMarginNet === null)).toBe(true);
    expect(stats.byEmployee[0]).toMatchObject({ costNet: null, unvaluedMinutes: null, workMinutes: 180 });
  });
});
