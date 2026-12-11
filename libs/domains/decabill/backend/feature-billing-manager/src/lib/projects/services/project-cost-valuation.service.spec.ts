import { CatalogPriceTargetType } from '../../constants/catalog-price.constants';

import { ProjectCostValuationService } from './project-cost-valuation.service';

describe('ProjectCostValuationService', () => {
  const updates: Array<{ sql: string; params: unknown[] }> = [];
  let entries: unknown[] = [];
  let trips: unknown[] = [];
  const dataSource = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('SELECT DISTINCT tenant_id')) return [{ tenant_id: 't1' }];

      if (sql.includes('FROM billing_project_time_entries e')) return entries;

      if (sql.includes('FROM billing_vehicle_trips t')) return trips;

      if (sql.includes('SET cost_rate_net = $1')) {
        updates.push({ sql, params });

        return [[], 1];
      }

      return [[], 0];
    }),
  };
  const catalogPrices = { findForTargets: jest.fn() };
  const fx = { findRate: jest.fn() };
  let service: ProjectCostValuationService;

  beforeEach(() => {
    jest.clearAllMocks();
    updates.length = 0;
    entries = [];
    trips = [];
    delete process.env.BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY;
    catalogPrices.findForTargets.mockResolvedValue([]);
    service = new ProjectCostValuationService(dataSource as never, catalogPrices as never, fx as never);
  });

  it('freezes the profile rate when it is in the functional currency', async () => {
    entries = [
      { id: 'e1', started_at: '2026-12-01T09:00:00Z', profile_id: 'ep1', rate: '55.0000', rate_currency: 'EUR' },
    ];

    const result = await service.valuePending({ tenantId: 't1' });

    expect(result).toMatchObject({ timeEntries: 1, trips: 0 });
    expect(updates[0]?.sql).toContain('UPDATE billing_project_time_entries');
    expect(updates[0]?.params).toEqual(['55.0000', 'EUR', 'e1']);
    expect(fx.findRate).not.toHaveBeenCalled();
  });

  it('prefers an explicit rate in the functional currency and converts others at the day rate', async () => {
    entries = [
      { id: 'e1', started_at: '2026-12-01T09:00:00Z', profile_id: 'ep1', rate: '100', rate_currency: 'USD' },
      { id: 'e2', started_at: '2026-12-02T09:00:00Z', profile_id: 'ep2', rate: '110', rate_currency: 'USD' },
    ];
    trips = [{ id: 'trip1', started_at: '2026-12-03T07:00:00Z', profile_id: 'ep2', rate: '110', rate_currency: 'USD' }];
    catalogPrices.findForTargets.mockResolvedValue([{ targetId: 'ep1', currency: 'EUR', amount: '90.0000' }]);
    // 1.1 USD per EUR
    fx.findRate.mockResolvedValue({ rate: 1.1, rateDate: '2026-12-01', source: 'ecb' });

    const result = await service.valuePending({ tenantId: 't1' });

    expect(catalogPrices.findForTargets).toHaveBeenCalledWith(
      CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE,
      expect.any(Array),
      'EUR',
    );
    expect(result).toMatchObject({ timeEntries: 2, trips: 1 });
    expect(updates.map((u) => u.params)).toEqual([
      ['90.0000', 'EUR', 'e1'],
      ['100.0000', 'EUR', 'e2'],
      ['100.0000', 'EUR', 'trip1'],
    ]);
  });

  it('leaves hours unvalued without an exchange rate (retried by the next run)', async () => {
    entries = [{ id: 'e1', started_at: '2026-12-01T09:00:00Z', profile_id: 'ep1', rate: '100', rate_currency: 'CHF' }];
    fx.findRate.mockResolvedValue(null);

    const result = await service.valuePending({ tenantId: 't1' });

    expect(result).toMatchObject({ timeEntries: 0 });
    expect(updates).toHaveLength(0);
  });

  it('runs every tenant with rates when no tenant is given', async () => {
    await service.valuePending();

    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('SELECT DISTINCT tenant_id'));
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('FROM billing_project_time_entries e'), [
      't1',
      null,
    ]);
  });
});
