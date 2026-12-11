/** `viewTenantId` of the admin overview's cross-tenant view (every configured tenant plus combined sums). */
export const ADMIN_OVERVIEW_ALL_TENANTS = 'all';

export type AdminOverviewGroupBy = 'day' | 'month';

/** Query of `GET /admin/billing/overview`. */
export interface AdminOverviewParams {
  /** Tenant to show, or {@link ADMIN_OVERVIEW_ALL_TENANTS}; omitted = the request tenant. */
  viewTenantId?: string | null;
  from?: string;
  to?: string;
  groupBy?: AdminOverviewGroupBy;
}

/** Key figures of a tenant; `*InPeriod` fields cover the requested range, the rest is the current state. */
export interface AdminOverviewMetrics {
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
  /** Goods orders placed in the period. */
  articleOrderCountInPeriod: number;
  articleOrdersAwaitingConfirmationCount: number;
  articleOrdersBackorderedCount: number;
  /** Goods orders not dispatched yet (awaiting confirmation, backordered or confirmed). */
  ordersToShipCount: number;
  /** Shipments being put together. */
  shipmentsOpenCount: number;
  /** Dispatched shipments not delivered yet. */
  shipmentsInTransitCount: number;
  shipmentsDeliveredInPeriodCount: number;
  /** Work and driving time booked on projects in the period (minutes). */
  projectBoundMinutesInPeriod?: number;
  /** Net invoiced for projects in the period. */
  projectRevenueInPeriod?: number;
  /** Unbilled project work and travel at today's billing rates. */
  unbilledProjectEffortTotal?: number;
  /** Internal cost of the project hours (admins only; null for managers). */
  projectLabourCostInPeriod?: number | null;
  /** Project revenue less internal cost (admins only; null for managers). */
  projectMarginInPeriod?: number | null;
}

export interface AdminOverviewSeriesPoint {
  period: string;
  revenueGross: number;
  expenseGross: number;
  /** Internal cost of the project hours of the bucket (admins only; null for managers). */
  labourCost?: number | null;
}

export interface AdminOverviewTenant {
  tenantId: string;
  /**
   * ISO 4217 code of the money figures: the tenant's functional currency (`combined` of `all`: the viewer's
   * functional currency).
   */
  currency?: string;
  /** Amounts left out of the money figures (no exchange rate), per original currency. */
  unconverted?: { currency: string; amount: number }[];
  /**
   * Only on `tenants` rows of `scope: 'all'`: `metrics.revenueInPeriod` in the viewer's functional currency (the
   * currency of `combined`), for comparing tenants with different currencies.
   */
  revenueInViewerCurrency?: number;
  metrics: AdminOverviewMetrics;
  series: AdminOverviewSeriesPoint[];
}

export interface AdminOverviewResponse {
  scope: 'tenant' | 'all';
  from: string;
  to: string;
  groupBy: AdminOverviewGroupBy;
  tenants: AdminOverviewTenant[];
  combined: Omit<AdminOverviewTenant, 'tenantId'>;
}
