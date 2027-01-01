import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Amount per currency (balances and totals are never summed across currencies). */
export interface CurrencyAmount {
  currency: string;
  amount: number;
}

export interface CustomerOverviewCounts {
  activeSubscriptions: number;
  totalSubscriptions: number;
  openInvoices: number;
  overdueInvoices: number;
  totalInvoices: number;
  openBalance: CurrencyAmount[];
  lastInvoiceAt: Date | null;
  openDunningCases: number;
  highestDunningLevel: number;
  openCollectionCases: number;
  pendingOffers: number;
  projects: number;
  openOrders: number;
  totalOrders: number;
  openShipments: number;
  references: number;
  documents: number;
  openLendings: number;
}

export interface SupplierOverviewCounts {
  bookedInvoices: number;
  openInvoices: number;
  draftInvoices: number;
  openBalance: CurrencyAmount[];
  spendLast12Months: CurrencyAmount[];
  lastInvoiceAt: Date | null;
  contracts: number;
  articles: number;
  documents: number;
}

export interface EmployeeMonthlyHours {
  /** First day of the month (YYYY-MM-01). */
  month: string;
  minutes: number;
  cost: CurrencyAmount[];
}

export interface EmployeeOverviewCounts {
  minutesLast3Months: number;
  minutesLast12Months: number;
  costLast12Months: CurrencyAmount[];
  activeProjects: number;
  ticketsCreated: number;
  tripsLast12Months: number;
  kmLast12Months: number;
  fuelEntriesLast12Months: number;
  accidentsLast12Months: number;
  openLendings: number;
  documents: number;
  latestLicenceCheck: { result: string; checkedOn: string; nextCheckDue: string } | null;
  monthlyHours: EmployeeMonthlyHours[];
}

const OPEN_INVOICE_STATUSES = ['issued', 'partially_paid', 'overdue'];
const BOOKED_EXCLUDED = ['draft', 'void'];
const OPEN_ORDER_STATUSES = ['pending_confirmation', 'backordered', 'confirmed'];
const num = (value: unknown): number => Number(value ?? 0) || 0;
const date = (value: unknown): Date | null => (value == null ? null : new Date(value as string));
const amounts = (rows: Array<Record<string, unknown>>): CurrencyAmount[] =>
  rows
    .map((row) => ({ currency: String(row['currency'] ?? ''), amount: Math.round(num(row['amount']) * 100) / 100 }))
    .filter((row) => row.currency && row.amount !== 0);

/**
 * Read-only aggregates for the admin profile detail pages. Every query is bound to the current tenant: through
 * `tenant_id` where the table has one, otherwise through the account (`users.tenant_id`) or the supplier profile.
 */
@Injectable()
export class ProfileOverviewRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async customerCounts(userId: string, profileId: string): Promise<CustomerOverviewCounts> {
    const tenantId = getRequiredTenantId();
    const q = (sql: string, params: unknown[]) =>
      this.dataSource.query(sql, params) as Promise<Record<string, unknown>[]>;
    // The account must belong to the tenant: every user_id-only table below is reached through it.
    const accountInTenant = `EXISTS (SELECT 1 FROM users u WHERE u.id = $1 AND u.tenant_id = $2)`;
    const [subs, invoices, balance, dunning, collection, offers, projects, orders, shipments, refs, docs, lendings] =
      await Promise.all([
        q(
          `SELECT COUNT(*) FILTER (WHERE status <> 'canceled') AS active, COUNT(*) AS total
             FROM billing_subscriptions WHERE user_id = $1 AND ${accountInTenant}`,
          [userId, tenantId],
        ),
        q(
          `SELECT COUNT(*) FILTER (WHERE status::text = ANY($3::text[])) AS open,
                  COUNT(*) FILTER (WHERE status = 'overdue'
                    OR (status::text = ANY($3::text[]) AND due_date IS NOT NULL AND due_date < CURRENT_DATE)) AS overdue,
                  COUNT(*) FILTER (WHERE status <> 'draft') AS total,
                  MAX(COALESCE(issued_at, created_at)) FILTER (WHERE status <> 'draft') AS last_at
             FROM billing_invoices WHERE user_id = $1 AND ${accountInTenant}`,
          [userId, tenantId, OPEN_INVOICE_STATUSES],
        ),
        q(
          `SELECT currency, SUM(balance_due) AS amount
             FROM billing_invoices WHERE user_id = $1 AND ${accountInTenant} AND status::text = ANY($3::text[])
            GROUP BY currency`,
          [userId, tenantId, OPEN_INVOICE_STATUSES],
        ),
        q(
          `SELECT COUNT(*) AS open, COALESCE(MAX(level), 0) AS level
             FROM billing_dunning_cases WHERE user_id = $1 AND tenant_id = $2 AND status IN ('active', 'paused')`,
          [userId, tenantId],
        ),
        q(
          `SELECT COUNT(*) AS open FROM billing_collection_cases
            WHERE user_id = $1 AND tenant_id = $2 AND status <> 'closed'`,
          [userId, tenantId],
        ),
        q(
          `SELECT COUNT(*) AS pending FROM billing_offers
            WHERE user_id = $1 AND ${accountInTenant} AND status = 'archived'`,
          [userId, tenantId],
        ),
        q(`SELECT COUNT(*) AS total FROM billing_projects WHERE user_id = $1 AND ${accountInTenant}`, [
          userId,
          tenantId,
        ]),
        q(
          `SELECT COUNT(*) FILTER (WHERE status::text = ANY($3::text[])) AS open, COUNT(*) AS total
             FROM billing_article_orders WHERE user_id = $1 AND tenant_id = $2`,
          [userId, tenantId, OPEN_ORDER_STATUSES],
        ),
        q(`SELECT COUNT(*) AS open FROM billing_shipments WHERE user_id = $1 AND tenant_id = $2 AND status = 'open'`, [
          userId,
          tenantId,
        ]),
        q(`SELECT COUNT(*) AS total FROM billing_customer_references WHERE user_id = $1 AND ${accountInTenant}`, [
          userId,
          tenantId,
        ]),
        q(
          `SELECT COUNT(DISTINCT document_id) AS total FROM billing_document_links
            WHERE tenant_id = $1 AND link_type = 'customer_profile' AND target_id = $2`,
          [tenantId, profileId],
        ),
        q(
          `SELECT COUNT(*) AS open FROM billing_inventory_lendings
            WHERE borrower_user_id = $1 AND tenant_id = $2 AND status = 'open'`,
          [userId, tenantId],
        ),
      ]);

    return {
      activeSubscriptions: num(subs[0]?.['active']),
      totalSubscriptions: num(subs[0]?.['total']),
      openInvoices: num(invoices[0]?.['open']),
      overdueInvoices: num(invoices[0]?.['overdue']),
      totalInvoices: num(invoices[0]?.['total']),
      openBalance: amounts(balance),
      lastInvoiceAt: date(invoices[0]?.['last_at']),
      openDunningCases: num(dunning[0]?.['open']),
      highestDunningLevel: num(dunning[0]?.['level']),
      openCollectionCases: num(collection[0]?.['open']),
      pendingOffers: num(offers[0]?.['pending']),
      projects: num(projects[0]?.['total']),
      openOrders: num(orders[0]?.['open']),
      totalOrders: num(orders[0]?.['total']),
      openShipments: num(shipments[0]?.['open']),
      references: num(refs[0]?.['total']),
      documents: num(docs[0]?.['total']),
      openLendings: num(lendings[0]?.['open']),
    };
  }

  async supplierCounts(supplierId: string): Promise<SupplierOverviewCounts> {
    const tenantId = getRequiredTenantId();
    const q = (sql: string, params: unknown[]) =>
      this.dataSource.query(sql, params) as Promise<Record<string, unknown>[]>;
    const inTenant = `EXISTS (SELECT 1 FROM billing_supplier_profiles sp WHERE sp.id = $1 AND sp.tenant_id = $2)`;
    const [invoices, balance, spend, contracts, articles, docs] = await Promise.all([
      q(
        `SELECT COUNT(*) FILTER (WHERE status::text <> ALL($3::text[])) AS booked,
                COUNT(*) FILTER (WHERE status::text = ANY($4::text[])) AS open,
                COUNT(*) FILTER (WHERE status = 'draft') AS drafts,
                MAX(COALESCE(issue_date::timestamp, issued_at, created_at)) FILTER (WHERE status::text <> ALL($3::text[])) AS last_at
           FROM billing_supplier_invoices WHERE supplier_id = $1 AND ${inTenant}`,
        [supplierId, tenantId, BOOKED_EXCLUDED, OPEN_INVOICE_STATUSES],
      ),
      q(
        `SELECT currency, SUM(balance_due) AS amount FROM billing_supplier_invoices
          WHERE supplier_id = $1 AND ${inTenant} AND status::text = ANY($3::text[]) GROUP BY currency`,
        [supplierId, tenantId, OPEN_INVOICE_STATUSES],
      ),
      q(
        `SELECT currency, SUM(total_gross) AS amount FROM billing_supplier_invoices
          WHERE supplier_id = $1 AND ${inTenant} AND status::text <> ALL($3::text[])
            AND COALESCE(issue_date::timestamp, issued_at, created_at) >= now() - interval '12 months'
          GROUP BY currency`,
        [supplierId, tenantId, BOOKED_EXCLUDED],
      ),
      q(`SELECT COUNT(*) AS total FROM billing_supplier_contracts WHERE supplier_id = $1 AND ${inTenant}`, [
        supplierId,
        tenantId,
      ]),
      q(`SELECT COUNT(*) AS total FROM billing_inventory_articles WHERE supplier_id = $1 AND tenant_id = $2`, [
        supplierId,
        tenantId,
      ]),
      q(
        `SELECT COUNT(DISTINCT document_id) AS total FROM billing_document_links
          WHERE tenant_id = $2 AND link_type = 'supplier_profile' AND target_id = $1`,
        [supplierId, tenantId],
      ),
    ]);

    return {
      bookedInvoices: num(invoices[0]?.['booked']),
      openInvoices: num(invoices[0]?.['open']),
      draftInvoices: num(invoices[0]?.['drafts']),
      openBalance: amounts(balance),
      spendLast12Months: amounts(spend),
      lastInvoiceAt: date(invoices[0]?.['last_at']),
      contracts: num(contracts[0]?.['total']),
      articles: num(articles[0]?.['total']),
      documents: num(docs[0]?.['total']),
    };
  }

  async employeeCounts(userId: string, profileId: string): Promise<EmployeeOverviewCounts> {
    const tenantId = getRequiredTenantId();
    const q = (sql: string, params: unknown[]) =>
      this.dataSource.query(sql, params) as Promise<Record<string, unknown>[]>;
    // Time entries and tickets are tenant-scoped through their project's customer account.
    const entryInTenant = `EXISTS (SELECT 1 FROM billing_projects p INNER JOIN users pu ON pu.id = p.user_id
                                   WHERE p.id = te.project_id AND pu.tenant_id = $2)`;
    const [time, monthly, tickets, trips, fuel, accidents, lendings, docs, licence] = await Promise.all([
      q(
        `SELECT COALESCE(SUM(duration_minutes) FILTER (WHERE started_at >= now() - interval '3 months'), 0) AS m3,
                COALESCE(SUM(duration_minutes), 0) AS m12,
                COUNT(DISTINCT project_id) FILTER (WHERE started_at >= now() - interval '90 days') AS projects
           FROM billing_project_time_entries te
          WHERE COALESCE(employee_user_id, recorded_by_user_id) = $1 AND started_at >= now() - interval '12 months' AND ${entryInTenant}`,
        [userId, tenantId],
      ),
      q(
        `SELECT to_char(date_trunc('month', started_at), 'YYYY-MM-01') AS month,
                COALESCE(cost_currency, '') AS currency,
                SUM(duration_minutes) AS minutes,
                SUM(duration_minutes * COALESCE(cost_rate_net, 0) / 60.0) AS amount
           FROM billing_project_time_entries te
          WHERE COALESCE(employee_user_id, recorded_by_user_id) = $1 AND started_at >= date_trunc('month', now()) - interval '11 months'
            AND ${entryInTenant}
          GROUP BY 1, 2
          ORDER BY 1`,
        [userId, tenantId],
      ),
      q(
        `SELECT COUNT(*) AS total FROM billing_project_tickets t
          WHERE t.created_by_user_id = $1
            AND EXISTS (SELECT 1 FROM billing_projects p INNER JOIN users pu ON pu.id = p.user_id
                         WHERE p.id = t.project_id AND pu.tenant_id = $2)`,
        [userId, tenantId],
      ),
      q(
        `SELECT COUNT(*) AS total, COALESCE(SUM(GREATEST(end_odometer_km - start_odometer_km, 0)), 0) AS km
           FROM billing_vehicle_trips
          WHERE driver_user_id = $1 AND tenant_id = $2 AND status <> 'voided' AND started_at >= now() - interval '12 months'`,
        [userId, tenantId],
      ),
      q(
        `SELECT COUNT(*) AS total FROM billing_vehicle_fuel_entries
          WHERE driver_user_id = $1 AND tenant_id = $2 AND voided_at IS NULL AND fueled_at >= now() - interval '12 months'`,
        [userId, tenantId],
      ),
      q(
        `SELECT COUNT(*) AS total FROM billing_vehicle_accidents
          WHERE driver_user_id = $1 AND tenant_id = $2 AND occurred_at >= now() - interval '12 months'`,
        [userId, tenantId],
      ),
      q(
        `SELECT COUNT(*) AS open FROM billing_inventory_lendings
          WHERE borrower_user_id = $1 AND tenant_id = $2 AND status = 'open'`,
        [userId, tenantId],
      ),
      q(
        `SELECT COUNT(DISTINCT document_id) AS total FROM billing_document_links
          WHERE tenant_id = $1 AND link_type = 'employee_profile' AND target_id = $2`,
        [tenantId, profileId],
      ),
      q(
        `SELECT result, checked_on::text AS checked_on, next_check_due::text AS next_check_due
           FROM billing_vehicle_licence_checks WHERE driver_user_id = $1 AND tenant_id = $2
          ORDER BY checked_on DESC, created_at DESC LIMIT 1`,
        [userId, tenantId],
      ),
    ]);
    const byMonth = new Map<string, EmployeeMonthlyHours>();

    for (const row of monthly) {
      const month = String(row['month']);
      const entry = byMonth.get(month) ?? { month, minutes: 0, cost: [] };

      entry.minutes += num(row['minutes']);

      if (row['currency']) {
        entry.cost.push(...amounts([{ currency: row['currency'], amount: row['amount'] }]));
      }

      byMonth.set(month, entry);
    }

    const costTotals = new Map<string, number>();

    for (const entry of byMonth.values()) {
      for (const cost of entry.cost) {
        costTotals.set(cost.currency, (costTotals.get(cost.currency) ?? 0) + cost.amount);
      }
    }

    const latest = licence[0];

    return {
      minutesLast3Months: num(time[0]?.['m3']),
      minutesLast12Months: num(time[0]?.['m12']),
      costLast12Months: [...costTotals.entries()].map(([currency, amount]) => ({
        currency,
        amount: Math.round(amount * 100) / 100,
      })),
      activeProjects: num(time[0]?.['projects']),
      ticketsCreated: num(tickets[0]?.['total']),
      tripsLast12Months: num(trips[0]?.['total']),
      kmLast12Months: num(trips[0]?.['km']),
      fuelEntriesLast12Months: num(fuel[0]?.['total']),
      accidentsLast12Months: num(accidents[0]?.['total']),
      openLendings: num(lendings[0]?.['open']),
      documents: num(docs[0]?.['total']),
      latestLicenceCheck: latest
        ? {
            result: String(latest['result']),
            checkedOn: String(latest['checked_on']),
            nextCheckDue: String(latest['next_check_due']),
          }
        : null,
      monthlyHours: [...byMonth.values()],
    };
  }
}
