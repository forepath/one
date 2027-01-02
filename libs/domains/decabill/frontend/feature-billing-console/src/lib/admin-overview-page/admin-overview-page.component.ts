import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  ADMIN_OVERVIEW_ALL_TENANTS,
  AdminOverviewFacade,
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  resolveBillingTenantDisplayName,
  type AdminOverviewGroupBy,
  type AdminOverviewMetrics,
  type AdminOverviewSeriesPoint,
  type AdminOverviewTenant,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  BillingTenantSwitchComponent,
  type BillingTenantSwitchOption,
} from '@forepath/decabill/frontend/feature-tenant-switch';
import {
  BILLING_CHART_RESPONSIVE,
  billingChartTimeAxis,
  formatBillingDateRange,
  formatBillingMoney,
} from '@forepath/decabill/frontend/ui-billing-format';
import { FxNoticeComponent } from '@forepath/decabill/frontend/ui-currency';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import {
  AdminUpdatesFacade,
  type DependencyHealthStatus,
  type UpdatesFullState,
  type UpdateState,
} from '@forepath/shared/frontend/data-access-updates';
import { FpcEmptyChartComponent } from '@forepath/shared/frontend/ui-charts';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcSummaryCardValueDirective,
  FPC_CHART_AREA_FILL,
  FPC_CHART_GRID,
  FPC_CHART_LEGEND,
  FPC_CHART_LEGEND_SCROLL,
  FPC_CHART_LINE_STROKE,
  FPC_CHART_SLICE_LABELS,
  FPC_CHART_SLICE_TOOLTIP,
  fpcChart,
  fpcChartCategorical,
  fpcChartColor,
  fpcChartValueAxis,
  type FpcBadgeTone,
  type FpcKeyValueItem,
  type FpcSummaryCardTone,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexLegend,
  ApexNonAxisChartSeries,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
} from 'ng-apexcharts';
import { NgApexchartsModule } from 'ng-apexcharts';
import { filter, map, take, withLatestFrom } from 'rxjs';

import { formatProjectMinutes } from '../billing-status-labels';

/** One row of the per-tenant comparison table (all tenants view). */
interface AdminOverviewTenantRow {
  id: string;
  tenantId: string;
  label: string;
  /** Currency of the row's money figures (the tenant's functional currency). */
  currency: string | undefined;
  metrics: AdminOverviewMetrics;
}

/** One area panel of the overview (customers, receivables, …) with its facts and console page. */
interface AdminOverviewSection {
  id: string;
  title: string;
  link: string;
  items: FpcKeyValueItem[];
}

const DEFAULT_RANGE_DAYS = 30;

/**
 * Admin overview (dashboard): the key figures of the tenant across customers, receivables, payables, offers,
 * projects and inventory, plus revenue and expenses of a period. Laid out like Agenstra's audit overview (summary bar,
 * filter strip, panel grid of charts). Tenants with cross-tenant access (TENANTS_ALLOW_GLOBAL_VIEWS) switch to another
 * tenant or to "All tenants" (combined numbers plus a per-tenant comparison) with the header tenant chip; they start on
 * "All tenants".
 */
@Component({
  selector: 'framework-admin-overview-page',
  standalone: true,
  imports: [
    FpcEmptyChartComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    NgApexchartsModule,
    BillingTenantSwitchComponent,
    FxNoticeComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcListToolbarComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcSummaryCardValueDirective,
  ],
  providers: [DatePipe],
  templateUrl: './admin-overview-page.component.html',
  styleUrl: './admin-overview-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminOverviewPageComponent implements OnInit {
  private readonly facade = inject(AdminOverviewFacade);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly themeService = inject(ThemeService);
  private readonly datePipe = inject(DatePipe);
  private readonly updatesFacade = inject(AdminUpdatesFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureAdminOverview-title:Dashboard`;
  readonly filtersPanelTitle = $localize`:@@featureAdminOverview-filtersTitle:Dashboard filters`;
  readonly loadingLabel = $localize`:@@featureAdminOverview-loading:Loading overview…`;
  readonly customersLabel = $localize`:@@featureAdminOverview-kpiCustomers:Customers`;
  readonly activeSubscriptionsLabel = $localize`:@@featureAdminOverview-kpiActiveSubscriptions:Active subscriptions`;
  readonly revenueLabel = $localize`:@@featureAdminOverview-kpiRevenue:Revenue in period`;
  readonly expensesLabel = $localize`:@@featureAdminOverview-kpiExpenses:Expenses in period`;
  readonly receivablesLabel = $localize`:@@featureAdminOverview-kpiReceivables:Open receivables`;
  readonly payablesLabel = $localize`:@@featureAdminOverview-kpiPayables:Open payables`;
  readonly deliveriesLabel = $localize`:@@featureAdminOverview-kpiDeliveries:Deliveries`;
  readonly toShipLabel = $localize`:@@featureAdminOverview-toShip:To ship`;
  readonly onTheWayLabel = $localize`:@@featureAdminOverview-onTheWay:On the way`;
  readonly cashflowChartTitle = $localize`:@@featureAdminOverview-chartCashflow:Revenue and expenses`;
  readonly resultChartTitle = $localize`:@@featureAdminOverview-chartResult:Result in period`;
  readonly tenantRevenueChartTitle = $localize`:@@featureAdminOverview-chartTenantRevenue:Revenue by tenant`;
  readonly tenantsTableTitle = $localize`:@@featureAdminOverview-tenantsTable:Tenants`;
  readonly openLabel = $localize`:@@featureAdminOverview-openPage:Open`;

  // ---- System (instance meta: health, versions, update check) ----

  readonly systemTitle = $localize`:@@featureAdminOverview-sectionSystem:System`;
  private readonly updatesState = toSignal(this.updatesFacade.fullState$, { initialValue: null });
  /** Combined dependency health of every instance (database, queue, Redis, OpenSearch; checks that do not apply skipped). */
  readonly systemHealth = computed<DependencyHealthStatus>(() => systemHealthOf(this.updatesState()));
  readonly systemHealthBadge = computed(() => healthBadge(this.systemHealth()));
  readonly systemUpdateBadge = computed(() => updateStateBadge(this.updatesState()?.updateState));
  readonly systemItems = computed<FpcKeyValueItem[]>(() => {
    const state = this.updatesState();
    const dash = '-';

    return [
      { key: 'health', label: $localize`:@@featureAdminOverview-systemHealth:Health` },
      { key: 'updateState', label: $localize`:@@featureAdminOverview-systemUpdateState:Update state` },
      {
        key: 'installedVersion',
        label: $localize`:@@featureAdminOverview-systemInstalledVersion:Installed version`,
        value: state?.installedVersion || dash,
        mono: true,
      },
      {
        key: 'latestVersion',
        label: $localize`:@@featureAdminOverview-systemLatestVersion:Latest version`,
        value: state?.latestVersion || dash,
        mono: true,
      },
      {
        key: 'instances',
        label: $localize`:@@featureAdminOverview-systemInstances:Instances`,
        value: state ? String(state.instanceCount) : dash,
      },
      {
        key: 'outdatedInstances',
        label: $localize`:@@featureAdminOverview-systemOutdatedInstances:Outdated instances`,
        value: state ? String(state.outdatedInstanceCount) : dash,
      },
      {
        key: 'lastCheck',
        label: $localize`:@@featureAdminOverview-systemLastCheck:Last update check`,
        value: state?.lastCheckAt ? (this.datePipe.transform(state.lastCheckAt, 'medium') ?? dash) : dash,
      },
    ];
  });
  readonly allTenantsLabel = $localize`:@@featureAdminOverview-allTenants:All tenants`;
  private readonly revenueSeriesLabel = $localize`:@@featureAdminOverview-seriesRevenue:Revenue`;
  private readonly expenseSeriesLabel = $localize`:@@featureAdminOverview-seriesExpenses:Expenses`;
  private readonly labourSeriesLabel = $localize`:@@featureAdminOverview-seriesLabour:Internal labour (calculated)`;
  private readonly homeNote = $localize`:@@featureAdminOverview-homeTenant:Home tenant`;
  private readonly allNote = $localize`:@@featureAdminOverview-allTenantsNote:Combined numbers of all tenants`;

  readonly homeTenantId = this.environment.billing?.tenantId?.trim() || 'default';
  private readonly homeTenantLabel = resolveBillingTenantDisplayName(this.environment);

  readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  private readonly globalViewsAllowed = toSignal(this.capabilities.globalViewsAllowed$, { initialValue: false });
  private readonly viewableTenants = toSignal(this.capabilities.viewableTenants$, { initialValue: [] as string[] });

  /**
   * Viewed tenant: `null` = the home tenant, a tenant id, or {@link ADMIN_OVERVIEW_ALL_TENANTS} (the start view when
   * global views are allowed).
   */
  readonly viewTenantId = signal<string | null>(null);
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly groupBy = signal<AdminOverviewGroupBy>('day');
  readonly filtersOpen = signal(false);
  private readonly defaultDates = signal({ from: '', to: '' });
  /** Applied range and grouping in the URL (`?f=`); the strip edits a draft until Apply (3.38 R12). */
  readonly filterState = fpcListQueryState({
    filters: { from: this.fromDate, to: this.toDate, groupBy: this.groupBy },
    open: this.filtersOpen,
    changed: () => this.load(),
    defaults: () => this.defaultDates(),
  });
  readonly activeFilterCount = computed(() => {
    const applied = this.filterState.applied();
    const defaults = this.defaultDates();

    return [applied.from !== defaults.from || applied.to !== defaults.to, applied.groupBy !== 'day'].filter(Boolean)
      .length;
  });

  readonly tenantSwitchVisible = computed(() => this.globalViewsAllowed() === true);
  readonly tenantSwitchOptions = computed<BillingTenantSwitchOption[]>(() => {
    const viewable = this.viewableTenants() ?? [];
    const tenants = viewable.includes(this.homeTenantId) ? viewable : [this.homeTenantId, ...viewable];

    return [
      ...tenants.map((tenantId) => ({
        id: tenantId,
        label: this.tenantLabel(tenantId),
        description: tenantId === this.homeTenantId ? this.homeNote : undefined,
      })),
      { id: ADMIN_OVERVIEW_ALL_TENANTS, label: this.allTenantsLabel, icon: 'buildings', description: this.allNote },
    ];
  });
  readonly activeTenantSwitchId = computed(() => this.viewTenantId() ?? this.homeTenantId);
  /** Links to the console pages only make sense for the home tenant (those pages show the home tenant). */
  readonly showPageLinks = computed(() => this.overview()?.tenants.length === 1 && !this.isForeignTenant());
  readonly isAllTenants = computed(() => this.overview()?.scope === 'all');
  readonly metrics = computed(() => this.overview()?.combined.metrics ?? null);
  /** Currency of the combined figures (the viewed tenant's, or for all tenants the viewer's functional currency). */
  readonly currency = computed(() => this.overview()?.combined.currency);
  readonly scopeLabel = computed(() => {
    const applied = this.filterState.applied();
    const range = formatBillingDateRange(applied.from || null, applied.to || null);
    const grouping =
      applied.groupBy === 'month'
        ? $localize`:@@featureAdminOverview-scopeByMonth:by month`
        : $localize`:@@featureAdminOverview-scopeByDay:by day`;

    return `${range}, ${grouping}`;
  });

  readonly sections = computed<AdminOverviewSection[]>(() => {
    const m = this.metrics();

    return m ? this.buildSections(m) : [];
  });
  readonly cashflowChartOptions = computed(() =>
    this.buildCashflowChart(this.overview()?.combined.series ?? [], this.currency()),
  );
  /**
   * Revenue share per tenant in the viewer's currency (the currency of the combined figures): each row's
   * `revenueInViewerCurrency`, so tenants with different functional currencies stay comparable.
   */
  readonly tenantRevenueChartOptions = computed(() =>
    this.isAllTenants() ? this.buildTenantRevenueChart(this.overview()?.tenants ?? [], this.currency()) : null,
  );
  readonly tenantRows = computed<AdminOverviewTenantRow[]>(() =>
    (this.overview()?.tenants ?? []).map((tenant) => ({
      id: tenant.tenantId,
      tenantId: tenant.tenantId,
      label: this.tenantLabel(tenant.tenantId),
      currency: tenant.currency,
      metrics: tenant.metrics,
    })),
  );
  readonly tenantColumns: FpcTableColumn<AdminOverviewTenantRow>[] = [
    {
      id: 'tenant',
      label: $localize`:@@featureAdminOverview-colTenant:Tenant`,
      value: (row) => row.label,
      required: true,
    },
    {
      id: 'customers',
      label: this.customersLabel,
      value: (row) => row.metrics.customerCount,
      align: 'end',
    },
    {
      id: 'activeSubscriptions',
      label: this.activeSubscriptionsLabel,
      value: (row) => row.metrics.activeSubscriptionCount,
      align: 'end',
    },
    {
      id: 'revenue',
      label: this.revenueLabel,
      value: (row) => formatBillingMoney(row.metrics.revenueInPeriod, row.currency),
      align: 'end',
    },
    {
      id: 'expenses',
      label: this.expensesLabel,
      value: (row) => formatBillingMoney(row.metrics.expenseInPeriod, row.currency),
      align: 'end',
      priority: 3,
    },
    {
      id: 'receivables',
      label: this.receivablesLabel,
      value: (row) => formatBillingMoney(row.metrics.openReceivableTotal, row.currency),
      align: 'end',
    },
    {
      id: 'payables',
      label: this.payablesLabel,
      value: (row) => formatBillingMoney(row.metrics.openPayableTotal, row.currency),
      align: 'end',
      priority: 3,
    },
  ];

  ngOnInit(): void {
    this.setDefaultDates();
    this.updatesFacade.loadFull();
    // The start view depends on the capabilities (global views): refresh them and load once they are settled. A failed
    // request settles too and falls back to the home tenant.
    this.capabilities.loadCapabilities();
    this.capabilities.loading$
      .pipe(
        filter((loading) => !loading),
        take(1),
        withLatestFrom(this.capabilities.globalViewsAllowed$),
        map(([, globalViewsAllowed]) => globalViewsAllowed === true),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((globalViewsAllowed) => {
        if (globalViewsAllowed) this.viewTenantId.set(ADMIN_OVERVIEW_ALL_TENANTS);

        this.load();
      });
  }

  tenantLabel(tenantId: string): string {
    if (tenantId === ADMIN_OVERVIEW_ALL_TENANTS) return this.allTenantsLabel;

    if (tenantId === this.homeTenantId) return this.homeTenantLabel;

    return billingTenantDisplayName(tenantId);
  }

  /** Combined figures in their currency (see {@link currency}). */
  money(value: number | null | undefined): string {
    return formatBillingMoney(value ?? 0, this.currency());
  }

  resultTone(m: AdminOverviewMetrics): FpcSummaryCardTone {
    const result = m.revenueInPeriod - m.expenseInPeriod;

    if (result > 0) return 'success';

    if (result < 0) return 'danger';

    return 'default';
  }

  onSelectTenant(tenantId: string): void {
    if (!tenantId || tenantId === this.activeTenantSwitchId()) return;

    this.viewTenantId.set(tenantId === this.homeTenantId ? null : tenantId);
    this.load();
  }

  onTenantRowActivate(row: AdminOverviewTenantRow): void {
    this.onSelectTenant(row.tenantId);
  }

  onFiltersOpenChange(open: boolean): void {
    this.filtersOpen.set(open);
  }

  onResetFilters(): void {
    this.filterState.clear();
  }

  readonly tenantRowId = (row: AdminOverviewTenantRow): string => row.id;

  private isForeignTenant(): boolean {
    const viewed = this.viewTenantId();

    return viewed !== null && viewed !== this.homeTenantId;
  }

  private load(): void {
    this.facade.load({
      viewTenantId: this.viewTenantId(),
      from: this.fromDate() || undefined,
      to: this.toDate() || undefined,
      groupBy: this.groupBy(),
    });
  }

  private setDefaultDates(): void {
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    from.setUTCDate(from.getUTCDate() - DEFAULT_RANGE_DAYS);
    const defaults = { from: from.toISOString().slice(0, 10), to };

    this.defaultDates.set(defaults);

    // A range from the URL (`?f=`) wins over the defaults.
    if (!this.fromDate()) this.fromDate.set(defaults.from);

    if (!this.toDate()) this.toDate.set(defaults.to);
  }

  private buildSections(m: AdminOverviewMetrics): AdminOverviewSection[] {
    const count = (value: number) => String(value);

    return [
      {
        id: 'customers',
        title: $localize`:@@featureAdminOverview-sectionCustomers:Customers and subscriptions`,
        link: '/administration/customer-profiles',
        items: [
          { key: 'customers', label: this.customersLabel, value: count(m.customerCount) },
          {
            key: 'subscriptions',
            label: $localize`:@@featureAdminOverview-subscriptions:Subscriptions`,
            value: count(m.subscriptionCount),
          },
          { key: 'activeSubscriptions', label: this.activeSubscriptionsLabel, value: count(m.activeSubscriptionCount) },
          {
            key: 'backorders',
            label: $localize`:@@featureAdminOverview-backorders:Waiting for capacity`,
            value: count(m.pendingBackorderSubscriptionCount),
          },
        ],
      },
      {
        id: 'receivables',
        title: $localize`:@@featureAdminOverview-sectionReceivables:Receivables`,
        link: '/administration/billing',
        items: [
          {
            key: 'openReceivables',
            label: this.receivablesLabel,
            value: this.money(m.openReceivableTotal),
            hint: $localize`:@@featureAdminOverview-openInvoicesHint:${m.openReceivableCount}:count: open invoices`,
          },
          {
            key: 'overdue',
            label: $localize`:@@featureAdminOverview-overdueInvoices:Overdue invoices`,
            value: count(m.overdueInvoiceCount),
          },
          {
            key: 'unbilled',
            label: $localize`:@@featureAdminOverview-unbilled:Not yet billed`,
            value: this.money(m.unbilledTotal),
          },
          {
            key: 'revenue',
            label: this.revenueLabel,
            value: this.money(m.revenueInPeriod),
            hint: $localize`:@@featureAdminOverview-paidInvoicesHint:${m.paidInvoiceCountInPeriod}:count: paid invoices`,
          },
        ],
      },
      {
        id: 'payables',
        title: $localize`:@@featureAdminOverview-sectionPayables:Payables`,
        link: '/administration/supplier-profiles',
        items: [
          {
            key: 'suppliers',
            label: $localize`:@@featureAdminOverview-suppliers:Suppliers`,
            value: count(m.supplierCount),
          },
          {
            key: 'openPayables',
            label: this.payablesLabel,
            value: this.money(m.openPayableTotal),
            hint: $localize`:@@featureAdminOverview-openSupplierInvoicesHint:${m.openPayableCount}:count: open supplier invoices`,
          },
          { key: 'expenses', label: this.expensesLabel, value: this.money(m.expenseInPeriod) },
        ],
      },
      {
        id: 'offers',
        title: $localize`:@@featureAdminOverview-sectionOffers:Offers`,
        link: '/administration/offers',
        items: [
          {
            key: 'pendingOffers',
            label: $localize`:@@featureAdminOverview-pendingOffers:Awaiting response`,
            value: count(m.pendingOfferCount),
            hint: this.money(m.pendingOfferTotal),
          },
          {
            key: 'draftOffers',
            label: $localize`:@@featureAdminOverview-draftOffers:Drafts`,
            value: count(m.draftOfferCount),
          },
          {
            key: 'acceptedOffers',
            label: $localize`:@@featureAdminOverview-acceptedOffers:Accepted in period`,
            value: count(m.acceptedOfferCountInPeriod),
          },
        ],
      },
      {
        id: 'projects',
        title: $localize`:@@featureAdminOverview-sectionProjects:Projects`,
        link: '/administration/projects',
        items: [
          {
            key: 'activeProjects',
            label: $localize`:@@featureAdminOverview-activeProjects:Active projects`,
            value: count(m.activeProjectCount),
          },
          {
            key: 'openTickets',
            label: $localize`:@@featureAdminOverview-openTickets:Open tickets`,
            value: count(m.openTicketCount),
          },
          ...this.projectFigureItems(m),
        ],
      },
      {
        id: 'inventory',
        title: $localize`:@@featureAdminOverview-sectionInventory:Inventory`,
        link: '/administration/inventory',
        items: [
          {
            key: 'articles',
            label: $localize`:@@featureAdminOverview-articles:Articles`,
            value: count(m.articleCount),
          },
          {
            key: 'lowStock',
            label: $localize`:@@featureAdminOverview-lowStock:Low stock`,
            value: count(m.lowStockArticleCount),
          },
          {
            key: 'requests',
            label: $localize`:@@featureAdminOverview-pendingRequests:Pending withdrawal requests`,
            value: count(m.pendingWithdrawalRequestCount),
          },
          {
            key: 'lendings',
            label: $localize`:@@featureAdminOverview-openLendings:Open lendings`,
            value: count(m.openLendingCount),
            hint:
              m.overdueLendingCount > 0
                ? $localize`:@@featureAdminOverview-overdueLendingsHint:${m.overdueLendingCount}:count: overdue`
                : null,
          },
        ],
      },
      {
        id: 'goods',
        title: $localize`:@@featureAdminOverview-sectionGoods:Goods orders`,
        link: '/administration/article-orders',
        items: [
          {
            key: 'goodsOrdersInPeriod',
            label: $localize`:@@featureAdminOverview-goodsOrdersInPeriod:Placed in period`,
            value: count(m.articleOrderCountInPeriod),
          },
          {
            key: 'goodsAwaitingConfirmation',
            label: $localize`:@@featureAdminOverview-goodsAwaitingConfirmation:Awaiting confirmation`,
            value: count(m.articleOrdersAwaitingConfirmationCount),
          },
          {
            key: 'goodsBackordered',
            label: $localize`:@@featureAdminOverview-goodsBackordered:Backordered`,
            value: count(m.articleOrdersBackorderedCount),
          },
          { key: 'goodsToShip', label: this.toShipLabel, value: count(m.ordersToShipCount) },
        ],
      },
      {
        id: 'shipments',
        title: $localize`:@@featureAdminOverview-sectionShipments:Shipments`,
        link: '/administration/shipments',
        items: [
          {
            key: 'shipmentsOpen',
            label: $localize`:@@featureAdminOverview-shipmentsOpen:Being packed`,
            value: count(m.shipmentsOpenCount),
          },
          { key: 'shipmentsInTransit', label: this.onTheWayLabel, value: count(m.shipmentsInTransitCount) },
          {
            key: 'shipmentsDelivered',
            label: $localize`:@@featureAdminOverview-shipmentsDelivered:Delivered in period`,
            value: count(m.shipmentsDeliveredInPeriodCount),
          },
        ],
      },
    ];
  }

  /**
   * Project figures of the period: bound hours, project revenue, unbilled effort; for admins (values not null) the
   * calculated internal labour cost of the hours and the margin after it.
   */
  private projectFigureItems(m: AdminOverviewMetrics): FpcKeyValueItem[] {
    const items: FpcKeyValueItem[] = [];

    if (m.projectBoundMinutesInPeriod !== undefined && m.projectBoundMinutesInPeriod !== null) {
      items.push({
        key: 'projectHours',
        label: $localize`:@@featureAdminOverview-projectHours:Project hours in period`,
        value: formatProjectMinutes(m.projectBoundMinutesInPeriod),
      });
    }

    if (m.projectRevenueInPeriod !== undefined && m.projectRevenueInPeriod !== null) {
      items.push({
        key: 'projectRevenue',
        label: $localize`:@@featureAdminOverview-projectRevenue:Project revenue in period`,
        value: this.money(m.projectRevenueInPeriod),
        hint: $localize`:@@featureAdminOverview-projectRevenueHint:Net`,
      });
    }

    if (m.unbilledProjectEffortTotal !== undefined && m.unbilledProjectEffortTotal !== null) {
      items.push({
        key: 'unbilledProjectEffort',
        label: $localize`:@@featureAdminOverview-unbilledProjectEffort:Unbilled project effort`,
        value: this.money(m.unbilledProjectEffortTotal),
      });
    }

    if (m.projectLabourCostInPeriod !== undefined && m.projectLabourCostInPeriod !== null) {
      items.push({
        key: 'projectLabourCost',
        label: $localize`:@@featureAdminOverview-projectLabourCost:Internal project cost`,
        value: this.money(m.projectLabourCostInPeriod),
        hint: $localize`:@@featureAdminOverview-projectLabourCostHint:Calculated from employee cost rates, never booked`,
      });
    }

    if (m.projectMarginInPeriod !== undefined && m.projectMarginInPeriod !== null) {
      items.push({
        key: 'projectMargin',
        label: $localize`:@@featureAdminOverview-projectMargin:Project margin`,
        value: this.money(m.projectMarginInPeriod),
        hint: $localize`:@@featureAdminOverview-projectMarginHint:Project revenue less internal cost`,
      });
    }

    return items;
  }

  private buildCashflowChart(series: AdminOverviewSeriesPoint[], currency: string | undefined) {
    if (series.length === 0) return null;

    // Internal labour only for admins (managers get null): calculated, not part of the expenses.
    const withLabour = series.some((p) => p.labourCost !== null && p.labourCost !== undefined);

    return {
      series: [
        { name: this.revenueSeriesLabel, data: series.map((p) => p.revenueGross) },
        { name: this.expenseSeriesLabel, data: series.map((p) => p.expenseGross) },
        ...(withLabour ? [{ name: this.labourSeriesLabel, data: series.map((p) => p.labourCost ?? 0) }] : []),
      ] as ApexAxisChartSeries,
      chart: fpcChart('area', 260) as ApexChart,
      colors: [fpcChartColor(0), fpcChartColor(1), ...(withLabour ? [fpcChartColor(2)] : [])],
      stroke: FPC_CHART_LINE_STROKE as ApexStroke,
      fill: FPC_CHART_AREA_FILL as ApexFill,
      dataLabels: { enabled: false } as ApexDataLabels,
      xaxis: billingChartTimeAxis(series.map((p) => this.formatPeriodLabel(p.period))) as ApexXAxis,
      yaxis: fpcChartValueAxis((value) => formatBillingMoney(value, currency, { compact: true })) as ApexYAxis,
      grid: FPC_CHART_GRID,
      legend: { ...FPC_CHART_LEGEND, position: 'top', horizontalAlign: 'left' } as ApexLegend,
      tooltip: { y: { formatter: (value: number) => formatBillingMoney(value, currency) } } as ApexTooltip,
      responsive: BILLING_CHART_RESPONSIVE,
    };
  }

  private buildTenantRevenueChart(tenants: AdminOverviewTenant[], currency: string | undefined) {
    // Older responses without the viewer-currency figure: the row's own revenue (same currency then).
    const revenue = (tenant: AdminOverviewTenant): number =>
      tenant.revenueInViewerCurrency ?? tenant.metrics.revenueInPeriod;
    const items = tenants.filter((tenant) => revenue(tenant) > 0);

    if (items.length === 0) return null;

    return {
      series: items.map(revenue) as ApexNonAxisChartSeries,
      chart: fpcChart('donut', 260) as ApexChart,
      labels: items.map((tenant) => this.tenantLabel(tenant.tenantId)),
      colors: fpcChartCategorical(items.length, this.themeService.isDarkMode()),
      dataLabels: {
        ...FPC_CHART_SLICE_LABELS,
        enabled: true,
        formatter: (percent: number) => `${percent.toFixed(1)}%`,
        style: { ...FPC_CHART_SLICE_LABELS.style, fontSize: '10px' },
      } as ApexDataLabels,
      legend: FPC_CHART_LEGEND_SCROLL as ApexLegend,
      responsive: BILLING_CHART_RESPONSIVE,
      tooltip: {
        ...FPC_CHART_SLICE_TOOLTIP,
        y: { formatter: (value: number) => formatBillingMoney(value, currency) },
      } as ApexTooltip,
    };
  }

  /** Period keys are calendar dates (UTC); short axis labels, the year sits in the range filter. */
  private formatPeriodLabel(period: string): string {
    const format = this.groupBy() === 'month' ? 'MMM y' : 'MMM d';

    return this.datePipe.transform(`${period}T12:00:00.000Z`, format, 'UTC') ?? period;
  }
}

/** One health for the instance: degraded when any check of any instance is, healthy when every applicable one is. */
export function systemHealthOf(state: Pick<UpdatesFullState, 'instances'> | null): DependencyHealthStatus {
  const statuses = (state?.instances ?? [])
    .flatMap((instance) => Object.values(instance.dependencies ?? {}) as DependencyHealthStatus[])
    .filter((status) => status !== 'not_applicable');

  if (statuses.length === 0) return 'unknown';

  if (statuses.includes('degraded')) return 'degraded';

  return statuses.every((status) => status === 'healthy') ? 'healthy' : 'unknown';
}

function healthBadge(status: DependencyHealthStatus): { label: string; tone: FpcBadgeTone } {
  switch (status) {
    case 'healthy':
      return { label: $localize`:@@featureUpdates-dependencyHealthy:Healthy`, tone: 'success' };
    case 'degraded':
      return { label: $localize`:@@featureUpdates-dependencyDegraded:Degraded`, tone: 'warning' };
    default:
      return { label: $localize`:@@featureUpdates-dependencyUnknown:Unknown`, tone: 'neutral' };
  }
}

function updateStateBadge(state: UpdateState | undefined): { label: string; tone: FpcBadgeTone } {
  switch (state) {
    case 'update_available':
      return { label: $localize`:@@featureUpdates-statusUpdateAvailable:Update available`, tone: 'warning' };
    case 'up_to_date':
      return { label: $localize`:@@featureUpdates-statusUpToDate:Up to date`, tone: 'success' };
    default:
      return { label: $localize`:@@featureUpdates-statusUnknown:Unknown`, tone: 'neutral' };
  }
}
