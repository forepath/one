import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { runWithTenantId } from '@forepath/shared/backend';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { CatalogPriceTargetType, roundToDecimals } from '../../constants/catalog-price.constants';
import { CatalogPricesRepository } from '../../repositories/catalog-prices.repository';

/** Upper bound of rows valued per kind and tenant in one run (the next run continues). */
const BATCH = 2_000;

export interface ProjectCostValuationResult {
  timeEntries: number;
  trips: number;
  /** Rows reset because they were valued in another functional currency. */
  reset: number;
}

interface PendingRow {
  id: string;
  started_at: Date | string;
  profile_id: string;
  rate: string;
  rate_currency: string | null;
}

/**
 * Values employee time at the internal hourly cost rate of the employee profile, frozen per time entry and business
 * trip (like a subscription's price basis or the billed rates of a trip): the rate in the tenant's functional currency
 * on the day of the work (an explicit rate in that currency, else the profile rate converted at that day's rate).
 * A later rate change never rewrites valued hours; {@link revalue} re-resolves a period on purpose (like the
 * cost-center rebuild). Hours without a rate (no profile, no rate, no exchange rate) stay unvalued and are retried by
 * every run. Calculated costs only: nothing is booked into the cost-center ledger, the accounting journal or DATEV.
 */
@Injectable()
export class ProjectCostValuationService {
  private readonly logger = new Logger(ProjectCostValuationService.name);
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly catalogPrices: CatalogPricesRepository,
    @Optional() @Inject(EXCHANGE_RATES) private readonly fx?: ExchangeRatesApi<EntityManager>,
  ) {}

  /**
   * Values every unvalued time entry and trip (one tenant, or all tenants one by one so each uses its own functional
   * currency); `projectId` limits the time entries and trips to one project. Returns null while a full run is busy.
   */
  async valuePending(
    options: { tenantId?: string | null; projectId?: string } = {},
  ): Promise<ProjectCostValuationResult | null> {
    const full = !options.tenantId && !options.projectId;

    if (full && this.running) {
      return null;
    }

    if (full) {
      this.running = true;
    }

    try {
      const tenants = options.tenantId ? [options.tenantId] : await this.tenantsWithRates();
      const total: ProjectCostValuationResult = { timeEntries: 0, trips: 0, reset: 0 };

      for (const tenantId of tenants) {
        const result = await runWithTenantId(tenantId, () => this.valueTenant(tenantId, options.projectId));

        total.timeEntries += result.timeEntries;
        total.trips += result.trips;
        total.reset += result.reset;
      }

      return total;
    } catch (error) {
      this.logger.warn(`Employee cost valuation failed: ${(error as Error).message}`);

      return { timeEntries: 0, trips: 0, reset: 0 };
    } finally {
      if (full) {
        this.running = false;
      }
    }
  }

  /**
   * Re-resolves the frozen cost rates of one employee in a period (after a rate correction): clears them and values
   * the hours again at the rate the profile has now.
   */
  async revalue(
    tenantId: string,
    employeeUserId: string,
    range: { from?: string | null; to?: string | null } = {},
  ): Promise<{ cleared: number; result: ProjectCostValuationResult | null }> {
    const params: unknown[] = [employeeUserId, tenantId, range.from ?? null, range.to ?? null];
    const entries = await this.dataSource.query(
      `UPDATE billing_project_time_entries e SET cost_rate_net = NULL, cost_currency = NULL
         FROM billing_projects p JOIN users u ON u.id = p.user_id
        WHERE p.id = e.project_id AND u.tenant_id = $2
          AND COALESCE(e.employee_user_id, e.recorded_by_user_id) = $1
          AND ($3::date IS NULL OR e.started_at >= $3::date)
          AND ($4::date IS NULL OR e.started_at < ($4::date + 1))`,
      params,
    );
    const trips = await this.dataSource.query(
      `UPDATE billing_vehicle_trips t SET cost_rate_net = NULL, cost_currency = NULL
        WHERE t.driver_user_id = $1 AND t.tenant_id = $2
          AND ($3::date IS NULL OR t.started_at >= $3::date)
          AND ($4::date IS NULL OR t.started_at < ($4::date + 1))`,
      params,
    );

    return {
      cleared: affected(entries) + affected(trips),
      result: await this.valuePending({ tenantId }),
    };
  }

  /** Clears the frozen cost rate of a trip whose driver or times changed (valued again by the next run). */
  async resetTrip(tripId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE billing_vehicle_trips SET cost_rate_net = NULL, cost_currency = NULL WHERE id = $1`,
      [tripId],
    );
  }

  private async valueTenant(tenantId: string, projectId?: string): Promise<ProjectCostValuationResult> {
    const functional = tenantFunctionalCurrency();
    // Valued in another functional currency (setting changed): value again in the current one.
    const resetEntries = await this.dataSource.query(
      `UPDATE billing_project_time_entries e SET cost_rate_net = NULL, cost_currency = NULL
         FROM billing_projects p JOIN users u ON u.id = p.user_id
        WHERE p.id = e.project_id AND u.tenant_id = $1 AND e.cost_currency IS NOT NULL AND e.cost_currency <> $2`,
      [tenantId, functional],
    );
    const resetTrips = await this.dataSource.query(
      `UPDATE billing_vehicle_trips SET cost_rate_net = NULL, cost_currency = NULL
        WHERE tenant_id = $1 AND cost_currency IS NOT NULL AND cost_currency <> $2`,
      [tenantId, functional],
    );
    const entries: PendingRow[] = await this.dataSource.query(
      `SELECT e.id, e.started_at, ep.id AS profile_id, ep.hourly_cost_rate_net AS rate,
              ep.hourly_cost_rate_currency AS rate_currency
         FROM billing_project_time_entries e
         JOIN billing_projects p ON p.id = e.project_id
         JOIN users u ON u.id = p.user_id
         JOIN billing_employee_profiles ep
           ON ep.user_id = COALESCE(e.employee_user_id, e.recorded_by_user_id) AND ep.tenant_id = u.tenant_id
        WHERE e.cost_rate_net IS NULL AND ep.hourly_cost_rate_net IS NOT NULL AND u.tenant_id = $1
          AND ($2::uuid IS NULL OR e.project_id = $2::uuid)
        ORDER BY e.started_at LIMIT ${BATCH}`,
      [tenantId, projectId ?? null],
    );
    const trips: PendingRow[] = await this.dataSource.query(
      `SELECT t.id, t.started_at, ep.id AS profile_id, ep.hourly_cost_rate_net AS rate,
              ep.hourly_cost_rate_currency AS rate_currency
         FROM billing_vehicle_trips t
         JOIN billing_employee_profiles ep ON ep.user_id = t.driver_user_id AND ep.tenant_id = t.tenant_id
        WHERE t.cost_rate_net IS NULL AND t.voided_at IS NULL AND ep.hourly_cost_rate_net IS NOT NULL
          AND t.tenant_id = $1 AND ($2::uuid IS NULL OR t.project_id = $2::uuid)
        ORDER BY t.started_at LIMIT ${BATCH}`,
      [tenantId, projectId ?? null],
    );

    return {
      reset: affected(resetEntries) + affected(resetTrips),
      timeEntries: await this.valueRows('billing_project_time_entries', entries, functional),
      trips: await this.valueRows('billing_vehicle_trips', trips, functional),
    };
  }

  private async valueRows(table: string, rows: PendingRow[], functional: string): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }

    const explicit = new Map(
      (
        await this.catalogPrices.findForTargets(
          CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE,
          [...new Set(rows.map((row) => row.profile_id))],
          functional,
        )
      ).map((price) => [price.targetId, Number(price.amount)]),
    );
    const rates = new Map<string, Promise<number | null>>();
    let valued = 0;

    for (const row of rows) {
      const base = normalizeCurrency(row.rate_currency ?? functional);
      const date = toBookingDate(row.started_at instanceof Date ? row.started_at : new Date(row.started_at));
      let rate: number | null;
      const explicitRate = explicit.get(row.profile_id);

      if (base === functional) {
        rate = Number(row.rate);
      } else if (explicitRate !== undefined) {
        rate = explicitRate;
      } else {
        const key = `${base}|${date}`;
        let lookup = rates.get(key);

        if (!lookup) {
          // Units of the profile currency per 1 functional currency.
          lookup = this.fx
            ? this.fx.findRate(base, date, functional).then((found) => (found ? found.rate : null))
            : Promise.resolve(null);
          rates.set(key, lookup);
        }

        const fxRate = await lookup;

        rate = fxRate ? roundToDecimals(Number(row.rate) / fxRate, 4) : null;
      }

      if (rate === null || !Number.isFinite(rate)) {
        continue;
      }

      // Table names are constants of this class (never user input).
      const result = await this.dataSource.query(
        `UPDATE ${table} SET cost_rate_net = $1, cost_currency = $2 WHERE id = $3 AND cost_rate_net IS NULL`,
        [rate.toFixed(4), functional, row.id],
      );

      valued += affected(result) > 0 ? 1 : 0;
    }

    return valued;
  }

  private async tenantsWithRates(): Promise<string[]> {
    const rows: Array<{ tenant_id: string }> = await this.dataSource.query(
      `SELECT DISTINCT tenant_id FROM billing_employee_profiles WHERE hourly_cost_rate_net IS NOT NULL`,
    );

    return rows.map((row) => row.tenant_id);
  }
}

/** Tenant functional currency (tenant-scoped setting, read inside the tenant context). */
export function tenantFunctionalCurrency(): string {
  return ((process.env.BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY ?? 'EUR').trim().toUpperCase() || 'EUR').slice(0, 3);
}

/** Row count of a raw pg UPDATE (`[rows, count]`). */
function affected(result: unknown): number {
  return Array.isArray(result) && typeof result[1] === 'number' ? result[1] : 0;
}
