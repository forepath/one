/** Grouping of the overview's period series. */
export type AdminOverviewGroupBy = 'day' | 'month';

/** Tenant scope of an overview response: one tenant, or every configured tenant plus the combined numbers. */
export type AdminOverviewScope = 'tenant' | 'all';

/**
 * Key figures of one tenant (or the sum over tenants). Counts are plain numbers, amounts are gross in the row's
 * `currency`. `*InPeriod` fields cover the requested `from`–`to` range; all other fields are the current state.
 */
export interface AdminOverviewMetricsDto {
  customerCount: number;
  subscriptionCount: number;
  activeSubscriptionCount: number;
  pendingBackorderSubscriptionCount: number;
  openReceivableCount: number;
  openReceivableTotal: number;
  overdueInvoiceCount: number;
  unbilledTotal: number;
  revenueInPeriod: number;
  paidInvoiceCountInPeriod: number;
  supplierCount: number;
  openPayableCount: number;
  openPayableTotal: number;
  expenseInPeriod: number;
  draftOfferCount: number;
  pendingOfferCount: number;
  pendingOfferTotal: number;
  acceptedOfferCountInPeriod: number;
  activeProjectCount: number;
  openTicketCount: number;
  articleCount: number;
  lowStockArticleCount: number;
  pendingWithdrawalRequestCount: number;
  openLendingCount: number;
  overdueLendingCount: number;
  /** Goods (article) orders placed in the period. */
  articleOrderCountInPeriod: number;
  /** Goods orders waiting for an administrator's confirmation. */
  articleOrdersAwaitingConfirmationCount: number;
  /** Goods orders backordered (stock short). */
  articleOrdersBackorderedCount: number;
  /** Goods orders not dispatched yet (awaiting confirmation, backordered or confirmed). */
  ordersToShipCount: number;
  /** Shipments being put together (not dispatched yet). */
  shipmentsOpenCount: number;
  /** Dispatched shipments not delivered yet. */
  shipmentsInTransitCount: number;
  /** Shipments marked delivered in the period. */
  shipmentsDeliveredInPeriodCount: number;
  /** Work and driving time booked on projects in the period (minutes). */
  projectBoundMinutesInPeriod: number;
  /** Net invoiced for projects in the period (credit notes deducted). */
  projectRevenueInPeriod: number;
  /** Unbilled project work and travel at today's billing rates (today's exchange rate). */
  unbilledProjectEffortTotal: number;
  /**
   * Internal cost of the project hours of the period (employee cost rates; calculated, never booked). Admins only:
   * `null` for managers and tokens without `employee_profile:admin`.
   */
  projectLabourCostInPeriod: number | null;
  /** `projectRevenueInPeriod` less `projectLabourCostInPeriod`; null like it. */
  projectMarginInPeriod: number | null;
}

/** Revenue (issued customer invoices) and expenses (supplier invoices) of one period bucket. */
export interface AdminOverviewSeriesPointDto {
  /** `YYYY-MM-DD` (day) or first day of the month (`YYYY-MM-01`). */
  period: string;
  revenueGross: number;
  expenseGross: number;
  /** Internal cost of the project hours of the bucket; null without access to internal costs. */
  labourCost?: number | null;
}

export interface AdminOverviewTenantDto {
  tenantId: string;
  /**
   * ISO 4217 code of the money figures: the tenant's functional currency (for `combined` of `scope: 'all'`, the
   * viewer's functional currency). Open amounts convert at today's rate, revenue and expenses at their document dates.
   */
  currency: string;
  /** Amounts left out of the money figures (no exchange rate), per original currency. */
  unconverted: { currency: string; amount: number }[];
  /**
   * Only on `tenants` rows of `scope: 'all'`: `metrics.revenueInPeriod` in the viewer's functional currency (the
   * currency of `combined`), for comparing tenants with different currencies.
   */
  revenueInViewerCurrency?: number;
  metrics: AdminOverviewMetricsDto;
  series: AdminOverviewSeriesPointDto[];
}

export interface AdminOverviewResponseDto {
  scope: AdminOverviewScope;
  from: string;
  to: string;
  groupBy: AdminOverviewGroupBy;
  /** One entry per tenant in scope (a single one for `scope: 'tenant'`). */
  tenants: AdminOverviewTenantDto[];
  /** Sum over `tenants` (equal to the single tenant for `scope: 'tenant'`). */
  combined: Omit<AdminOverviewTenantDto, 'tenantId'>;
}
