import {
  type FxUnconverted,
  maxUnconverted,
  mergeUnconverted,
  type ExchangeRatesApi,
  EXCHANGE_RATES,
} from '@decabill/tax-currency-api';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException, ForbiddenException, Injectable, Optional, Inject } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import type {
  AdminOverviewGroupBy,
  AdminOverviewMetricsDto,
  AdminOverviewResponseDto,
  AdminOverviewSeriesPointDto,
  AdminOverviewTenantDto,
} from '../dto/admin-overview.dto';
import { SubscriptionStatus } from '../entities/subscription.entity';
import { InventoryArticlesService } from '../inventory/services/inventory-articles.service';
import { OfferStatus } from '../offers/constants/offer-status.constants';
import { OffersRepository } from '../offers/repositories/offers.repository';
import { ProjectStatus, ProjectTicketStatus } from '../projects/entities/project.enums';
import { ProjectTicketsRepository } from '../projects/repositories/project-tickets.repository';
import { ProjectsRepository } from '../projects/repositories/projects.repository';
import { ProjectStatisticsService } from '../projects/services/project-statistics.service';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { SupplierInvoicesRepository } from '../repositories/supplier-invoices.repository';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import { ShipmentStatus } from '../shipments/constants/shipment.constants';
import { ShipmentsRepository } from '../shipments/repositories/shipments.repository';
import { ARTICLE_ORDER_AWAITING_DISPATCH_STATUSES, ArticleOrderStatus } from '../shop/constants/shop.constants';
import { ArticleOrdersRepository } from '../shop/repositories/article-orders.repository';
import { resolveAdminViewTenant } from '../utils/admin-view-tenant.util';
import { fillMeterHistoryPeriodSeries } from '../utils/meter-history-date.util';

import { BillingAdminService } from './billing-admin.service';
import { BillingTenantService } from './billing-tenant.service';
import { TenantsGlobalViewsConfigService } from './tenants-global-views-config.service';

/** `viewTenantId` value of the cross-tenant view (every configured tenant plus the combined numbers). */
export const ADMIN_OVERVIEW_ALL_TENANTS = 'all';

/** Longest allowed range per grouping, so a request cannot build unbounded series (DoS). */
const MAX_RANGE_DAYS: Record<AdminOverviewGroupBy, number> = { day: 366, month: 3660 };
const DEFAULT_RANGE_DAYS = 30;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Ticket states that still need work (not draft, done or closed). */
const OPEN_TICKET_STATUSES: ProjectTicketStatus[] = [
  ProjectTicketStatus.TODO,
  ProjectTicketStatus.IN_PROGRESS,
  ProjectTicketStatus.PROTOTYPE,
];
const METRIC_KEYS: (keyof AdminOverviewMetricsDto)[] = [
  'customerCount',
  'subscriptionCount',
  'activeSubscriptionCount',
  'pendingBackorderSubscriptionCount',
  'openReceivableCount',
  'openReceivableTotal',
  'overdueInvoiceCount',
  'unbilledTotal',
  'revenueInPeriod',
  'paidInvoiceCountInPeriod',
  'supplierCount',
  'openPayableCount',
  'openPayableTotal',
  'expenseInPeriod',
  'draftOfferCount',
  'pendingOfferCount',
  'pendingOfferTotal',
  'acceptedOfferCountInPeriod',
  'activeProjectCount',
  'openTicketCount',
  'articleCount',
  'lowStockArticleCount',
  'pendingWithdrawalRequestCount',
  'openLendingCount',
  'overdueLendingCount',
  'articleOrderCountInPeriod',
  'articleOrdersAwaitingConfirmationCount',
  'articleOrdersBackorderedCount',
  'ordersToShipCount',
  'shipmentsOpenCount',
  'shipmentsInTransitCount',
  'shipmentsDeliveredInPeriodCount',
  'projectBoundMinutesInPeriod',
  'projectRevenueInPeriod',
  'unbilledProjectEffortTotal',
];
/** Internal cost metrics (admins only); summed like the others, removed for everyone else. */
const COST_METRIC_KEYS = ['projectLabourCostInPeriod', 'projectMarginInPeriod'] as const;

export interface AdminOverviewQuery {
  viewTenantId?: string;
  from?: string;
  to?: string;
  groupBy?: string;
  /** The caller may see internal employee costs (admins; see `canSeeInternalCosts`). */
  includeCosts?: boolean;
}

interface OverviewRange {
  from: Date;
  to: Date;
  fromKey: string;
  toKey: string;
  groupBy: AdminOverviewGroupBy;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Money figures of one tenant in one currency (see {@link AdminOverviewService.moneyFigures}). */
interface OverviewMoneyFigures {
  currency: string;
  openReceivableTotal: number;
  unbilledTotal: number;
  openPayableTotal: number;
  pendingOfferTotal: number;
  revenueSeries: { period: string; totalGross: number }[];
  expenseSeries: { period: string; totalGross: number }[];
  unconverted: FxUnconverted[];
  projects: {
    boundMinutes: number;
    revenueNet: number;
    labourCostNet: number;
    unbilledValueNet: number;
    labourSeries: Array<{ period: string; costNet: number }>;
  };
}

/** Figures of one tenant: the response row plus, when it differs, the same figures in the viewer's currency. */
interface OverviewTenantFigures {
  tenant: AdminOverviewTenantDto;
  /** Row in the viewer's currency for the combined sum (the row itself when the currencies match). */
  forCombine: AdminOverviewTenantDto;
}

/**
 * Admin overview (dashboard) of the key figures of a tenant. Tenants on TENANTS_ALLOW_GLOBAL_VIEWS may view another
 * configured tenant or `all` (every configured tenant plus combined sums). Each tenant's figures come from the
 * regular tenant-scoped repositories run inside that tenant's context, so no query bypasses the tenant filters.
 */
@Injectable()
export class AdminOverviewService {
  constructor(
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly tenants: BillingTenantService,
    private readonly billingAdminService: BillingAdminService,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly supplierProfilesRepository: SupplierProfilesRepository,
    private readonly supplierInvoicesRepository: SupplierInvoicesRepository,
    private readonly offersRepository: OffersRepository,
    private readonly projectsRepository: ProjectsRepository,
    private readonly projectTicketsRepository: ProjectTicketsRepository,
    private readonly inventoryArticlesService: InventoryArticlesService,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    private readonly articleOrdersRepository: ArticleOrdersRepository,
    private readonly shipmentsRepository: ShipmentsRepository,
    @Optional() private readonly projectStatistics?: ProjectStatisticsService,
  ) {}

  /**
   * Each tenant row is in that tenant's functional currency. The combined figures of `all` are in the viewer's (request
   * tenant's) functional currency: tenants with another currency are additionally computed in it for the sum.
   */
  async getOverview(query: AdminOverviewQuery): Promise<AdminOverviewResponseDto> {
    const { scope, tenantIds } = this.resolveTenants(query.viewTenantId);
    const range = this.parseRange(query.from, query.to, query.groupBy);
    // Captured in the request tenant's context, before switching to the viewed tenants.
    const viewerCurrency = scope === 'all' ? this.fx.functionalCurrency() : undefined;
    const figures: OverviewTenantFigures[] = [];

    // Sequential on purpose: one tenant at a time keeps the DB pool free for regular traffic.
    for (const tenantId of tenantIds) {
      figures.push(await runWithTenantId(tenantId, () => this.buildTenant(tenantId, range, viewerCurrency)));
    }

    // For `all`, each row also carries its revenue in the viewer's currency (the combined currency), so the
    // per-tenant shares are comparable even when the tenants use different functional currencies.
    const tenants = figures.map((entry) =>
      viewerCurrency
        ? { ...entry.tenant, revenueInViewerCurrency: entry.forCombine.metrics.revenueInPeriod }
        : entry.tenant,
    );
    const combined = this.combine(
      figures.map((entry) => entry.forCombine),
      range,
      viewerCurrency ?? tenants[0]?.currency ?? this.fx.functionalCurrency(),
    );

    // Internal costs are HR data: only admins see them (managers get null).
    return {
      scope,
      from: range.fromKey,
      to: range.toKey,
      groupBy: range.groupBy,
      tenants: tenants.map((tenant) => withCostAccess(tenant, query.includeCosts === true)),
      combined: withCostAccess(combined, query.includeCosts === true),
    };
  }

  private resolveTenants(viewTenantId?: string): { scope: 'tenant' | 'all'; tenantIds: string[] } {
    const requestTenantId = getTenantIdOrDefault();
    const requested = viewTenantId?.trim();

    if (requested === ADMIN_OVERVIEW_ALL_TENANTS) {
      if (!this.globalViews.isGlobalViewsAllowedForTenant(requestTenantId)) {
        throw new ForbiddenException('Cross-tenant admin views are not allowed for this tenant');
      }

      const configured = this.tenants.getConfiguredTenants();
      const tenantIds = configured.includes(requestTenantId) ? [...configured] : [requestTenantId, ...configured];

      return { scope: 'all', tenantIds };
    }

    const tenantId = resolveAdminViewTenant(this.globalViews, requested);

    if (tenantId !== requestTenantId && !this.tenants.isValidTenant(tenantId)) {
      throw new BadRequestException('Unknown tenant');
    }

    return { scope: 'tenant', tenantIds: [tenantId] };
  }

  private parseRange(from?: string, to?: string, groupBy?: string): OverviewRange {
    if (groupBy != null && groupBy !== 'day' && groupBy !== 'month') {
      throw new BadRequestException('Invalid groupBy: expected day or month');
    }

    const grouping: AdminOverviewGroupBy = groupBy === 'month' ? 'month' : 'day';
    const now = new Date();
    const defaultFrom = new Date(now.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);
    const fromKey = from?.trim() || defaultFrom.toISOString().slice(0, 10);
    const toKey = to?.trim() || now.toISOString().slice(0, 10);
    const fromDate = this.parseDateBoundary(fromKey, 'start');
    const toDate = this.parseDateBoundary(toKey, 'end');

    if (fromDate > toDate) {
      throw new BadRequestException('Invalid date range: from must be before to');
    }

    if (toDate.getTime() - fromDate.getTime() > MAX_RANGE_DAYS[grouping] * DAY_MS) {
      throw new BadRequestException(
        `Invalid date range: at most ${MAX_RANGE_DAYS[grouping]} days when grouped by ${grouping}`,
      );
    }

    return { from: fromDate, to: toDate, fromKey, toKey, groupBy: grouping };
  }

  private parseDateBoundary(value: string, boundary: 'start' | 'end'): Date {
    if (!DATE_ONLY.test(value)) {
      throw new BadRequestException('Invalid date range: expected YYYY-MM-DD');
    }

    const date = new Date(`${value}T${boundary === 'start' ? '00:00:00.000' : '23:59:59.999'}Z`);

    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new BadRequestException('Invalid date range');
    }

    return date;
  }

  /**
   * Figures of the tenant of the current async context (see `runWithTenantId` in {@link getOverview}), money in the
   * tenant's functional currency; with `combineCurrency` set to another currency, the money figures once more in it.
   */
  private async buildTenant(
    tenantId: string,
    range: OverviewRange,
    combineCurrency?: string,
  ): Promise<OverviewTenantFigures> {
    const currency = this.fx.functionalCurrency();
    const [
      billingSummary,
      pendingBackorderSubscriptionCount,
      overdueInvoiceCount,
      paidInvoiceCountInPeriod,
      customers,
      suppliers,
      payables,
      draftOfferCount,
      pendingOfferCount,
      acceptedOfferCountInPeriod,
      activeProjectCount,
      openTicketCounts,
      inventory,
      articleOrderCounts,
      shipmentCounts,
      articleOrderCountInPeriod,
      shipmentsDeliveredInPeriodCount,
    ] = await Promise.all([
      this.billingAdminService.getGlobalSummary(currency),
      this.subscriptionsRepository.countByStatus(SubscriptionStatus.PENDING_BACKORDER),
      this.invoicesRepository.countByStatus(InvoiceStatus.OVERDUE),
      this.invoicesRepository.countPaidInPeriod(range.from, range.to),
      this.customerProfilesRepository.findAll(1, 0),
      this.supplierProfilesRepository.findAll(1, 0),
      this.supplierInvoicesRepository.summaryStats(currency),
      this.offersRepository.countByStatus(OfferStatus.DRAFT),
      this.offersRepository.countByStatus(OfferStatus.ARCHIVED),
      this.offersRepository.countByTimestampField({ field: 'accepted_at', from: range.from, to: range.to }),
      this.projectsRepository.countByStatus(ProjectStatus.ACTIVE),
      Promise.all(OPEN_TICKET_STATUSES.map((status) => this.projectTicketsRepository.countByStatus(status))),
      this.inventoryArticlesService.summary(),
      this.articleOrdersRepository.countByStatus(),
      this.shipmentsRepository.countByStatus(),
      this.articleOrdersRepository.countCreatedInPeriod(range.from, range.to),
      this.shipmentsRepository.countDeliveredInPeriod(range.from, range.to),
    ]);
    const counts: AdminOverviewMetricsDto = {
      customerCount: customers.total,
      subscriptionCount: billingSummary.subscriptionsCount,
      activeSubscriptionCount: billingSummary.activeSubscriptionsCount,
      pendingBackorderSubscriptionCount,
      openReceivableCount: billingSummary.openOverdueCount,
      openReceivableTotal: 0,
      overdueInvoiceCount,
      unbilledTotal: 0,
      revenueInPeriod: 0,
      paidInvoiceCountInPeriod,
      supplierCount: suppliers.total,
      openPayableCount: payables.openCount,
      openPayableTotal: 0,
      expenseInPeriod: 0,
      draftOfferCount,
      pendingOfferCount,
      pendingOfferTotal: 0,
      acceptedOfferCountInPeriod,
      activeProjectCount,
      openTicketCount: openTicketCounts.reduce((sum, count) => sum + count, 0),
      articleCount: inventory.articleCount,
      lowStockArticleCount: inventory.lowStockArticleCount,
      pendingWithdrawalRequestCount: inventory.pendingRequestCount,
      openLendingCount: inventory.openLendingCount,
      overdueLendingCount: inventory.overdueLendingCount,
      articleOrderCountInPeriod,
      articleOrdersAwaitingConfirmationCount: articleOrderCounts.get(ArticleOrderStatus.PENDING_CONFIRMATION) ?? 0,
      articleOrdersBackorderedCount: articleOrderCounts.get(ArticleOrderStatus.BACKORDERED) ?? 0,
      ordersToShipCount: ARTICLE_ORDER_AWAITING_DISPATCH_STATUSES.reduce(
        (sum, status) => sum + (articleOrderCounts.get(status) ?? 0),
        0,
      ),
      shipmentsOpenCount: shipmentCounts.get(ShipmentStatus.OPEN) ?? 0,
      shipmentsInTransitCount: shipmentCounts.get(ShipmentStatus.SHIPPED) ?? 0,
      shipmentsDeliveredInPeriodCount,
      projectBoundMinutesInPeriod: 0,
      projectRevenueInPeriod: 0,
      unbilledProjectEffortTotal: 0,
      projectLabourCostInPeriod: 0,
      projectMarginInPeriod: 0,
    };
    const own = await this.moneyFigures(range, currency, billingSummary, payables);
    const tenant = this.tenantRow(tenantId, counts, own, range);
    const forCombine =
      combineCurrency && combineCurrency !== currency
        ? this.tenantRow(tenantId, counts, await this.moneyFigures(range, combineCurrency), range)
        : tenant;

    return { tenant, forCombine };
  }

  /**
   * Money figures in `currency`: open receivables, open payables and pending offers at today's rate, unbilled usage
   * (EUR) at today's rate, revenue and expenses at their document dates. `summary`/`payables` reuse figures already
   * queried in that currency.
   */
  private async moneyFigures(
    range: OverviewRange,
    currency: string,
    summary?: Awaited<ReturnType<BillingAdminService['getGlobalSummary']>>,
    payables?: Awaited<ReturnType<SupplierInvoicesRepository['summaryStats']>>,
  ): Promise<OverviewMoneyFigures> {
    const [
      billingSummary,
      payableStats,
      revenueSeries,
      revenueUnconverted,
      expenseSeries,
      expenseUnconverted,
      offers,
      projects,
    ] = await Promise.all([
      summary ?? this.billingAdminService.getGlobalSummary(currency),
      payables ?? this.supplierInvoicesRepository.summaryStats(currency),
      this.invoicesRepository.sumPaidGrossByPeriod(range.from, range.to, range.groupBy, currency),
      this.invoicesRepository.findUnconvertedBilledInPeriod(range.from, range.to, currency),
      this.supplierInvoicesRepository.sumExpenseGrossByPeriod(range.from, range.to, range.groupBy, currency),
      this.supplierInvoicesRepository.findUnconvertedExpenseInPeriod(range.from, range.to, currency),
      this.offersRepository.sumGrossByStatus(OfferStatus.ARCHIVED, currency),
      this.projectStatistics
        ? this.projectStatistics.overviewFigures(getTenantIdOrDefault(), range.from, range.to, range.groupBy, currency)
        : Promise.resolve(null),
    ]);

    return {
      currency,
      openReceivableTotal: billingSummary.openOverdueTotal,
      unbilledTotal: billingSummary.unbilledTotal,
      openPayableTotal: payableStats.openGross,
      pendingOfferTotal: offers.total,
      revenueSeries,
      expenseSeries,
      projects: projects ?? {
        boundMinutes: 0,
        revenueNet: 0,
        labourCostNet: 0,
        unbilledValueNet: 0,
        labourSeries: [],
      },
      // Open receivables and revenue (likewise payables and expenses) can contain the same documents.
      unconverted: mergeUnconverted(
        maxUnconverted(billingSummary.unconverted, revenueUnconverted),
        maxUnconverted(payableStats.openUnconverted, expenseUnconverted),
        offers.unconverted,
        projects?.unconverted ?? [],
      ),
    };
  }

  private tenantRow(
    tenantId: string,
    counts: AdminOverviewMetricsDto,
    money: OverviewMoneyFigures,
    range: OverviewRange,
  ): AdminOverviewTenantDto {
    const revenueInPeriod = money.revenueSeries.reduce((sum, point) => sum + point.totalGross, 0);
    const expenseInPeriod = money.expenseSeries.reduce((sum, point) => sum + point.totalGross, 0);

    return {
      tenantId,
      currency: money.currency,
      unconverted: money.unconverted,
      metrics: {
        ...counts,
        openReceivableTotal: roundMoney(money.openReceivableTotal),
        unbilledTotal: roundMoney(money.unbilledTotal),
        revenueInPeriod: roundMoney(revenueInPeriod),
        openPayableTotal: roundMoney(money.openPayableTotal),
        expenseInPeriod: roundMoney(expenseInPeriod),
        pendingOfferTotal: roundMoney(money.pendingOfferTotal),
        projectBoundMinutesInPeriod: money.projects.boundMinutes,
        projectRevenueInPeriod: roundMoney(money.projects.revenueNet),
        unbilledProjectEffortTotal: roundMoney(money.projects.unbilledValueNet),
        projectLabourCostInPeriod: roundMoney(money.projects.labourCostNet),
        projectMarginInPeriod: roundMoney(money.projects.revenueNet - money.projects.labourCostNet),
      },
      series: this.mergeSeries(money.revenueSeries, money.expenseSeries, range, money.projects.labourSeries),
    };
  }

  private mergeSeries(
    revenue: { period: string; totalGross: number }[],
    expenses: { period: string; totalGross: number }[],
    range: OverviewRange,
    labour: { period: string; costNet: number }[] = [],
  ): AdminOverviewSeriesPointDto[] {
    const byPeriod = new Map<string, AdminOverviewSeriesPointDto>();
    const point = (period: string) => {
      const key = period.slice(0, 10);
      let entry = byPeriod.get(key);

      if (!entry) {
        entry = { period: key, revenueGross: 0, expenseGross: 0, labourCost: 0 };
        byPeriod.set(key, entry);
      }

      return entry;
    };

    for (const row of revenue) point(row.period).revenueGross += row.totalGross;

    for (const row of expenses) point(row.period).expenseGross += row.totalGross;

    for (const row of labour) {
      const entry = point(row.period);

      entry.labourCost = (entry.labourCost ?? 0) + row.costNet;
    }

    const sparse = [...byPeriod.values()].map((entry) => ({
      period: entry.period,
      revenueGross: roundMoney(entry.revenueGross),
      expenseGross: roundMoney(entry.expenseGross),
      labourCost: roundMoney(entry.labourCost ?? 0),
    }));

    return fillMeterHistoryPeriodSeries(sparse, range.fromKey, range.toKey, range.groupBy, (period) => ({
      period,
      revenueGross: 0,
      expenseGross: 0,
      labourCost: 0,
    }));
  }

  /** Sum over `tenants`, whose money figures are all in `currency` already. */
  private combine(
    tenants: AdminOverviewTenantDto[],
    range: OverviewRange,
    currency: string,
  ): AdminOverviewResponseDto['combined'] {
    const metrics = Object.fromEntries(METRIC_KEYS.map((key) => [key, 0])) as unknown as AdminOverviewMetricsDto;

    for (const key of COST_METRIC_KEYS) metrics[key] = 0;

    for (const tenant of tenants) {
      for (const key of METRIC_KEYS) metrics[key] += tenant.metrics[key];

      for (const key of COST_METRIC_KEYS) metrics[key] = (metrics[key] ?? 0) + (tenant.metrics[key] ?? 0);
    }

    for (const key of METRIC_KEYS) metrics[key] = roundMoney(metrics[key]);

    for (const key of COST_METRIC_KEYS) metrics[key] = roundMoney(metrics[key] ?? 0);

    const revenue = tenants.flatMap((tenant) =>
      tenant.series.map((p) => ({ period: p.period, totalGross: p.revenueGross })),
    );
    const expenses = tenants.flatMap((tenant) =>
      tenant.series.map((p) => ({ period: p.period, totalGross: p.expenseGross })),
    );
    const labour = tenants.flatMap((tenant) =>
      tenant.series.map((p) => ({ period: p.period, costNet: p.labourCost ?? 0 })),
    );

    return {
      currency,
      // Tenants hold different documents: their left-out amounts add up.
      unconverted: mergeUnconverted(...tenants.map((tenant) => tenant.unconverted)),
      metrics,
      series: this.mergeSeries(revenue, expenses, range, labour),
    };
  }
}

/** Removes the internal cost figures for callers without access to them (managers). */
function withCostAccess<T extends Pick<AdminOverviewTenantDto, 'metrics' | 'series'>>(
  row: T,
  includeCosts: boolean,
): T {
  if (includeCosts) {
    return row;
  }

  return {
    ...row,
    metrics: { ...row.metrics, projectLabourCostInPeriod: null, projectMarginInPeriod: null },
    series: row.series.map((point) => ({ ...point, labourCost: null })),
  };
}
