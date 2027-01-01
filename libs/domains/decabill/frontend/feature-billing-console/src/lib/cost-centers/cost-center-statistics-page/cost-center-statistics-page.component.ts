import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  billingTenantDisplayName,
  type CostCenterListItem,
  CostCentersFacade,
  type CostCenterStatistics,
  COST_CENTER_UNASSIGNED,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateRange } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { ThemeService } from '@forepath/shared/frontend/util-theme';

import { accountingMoney, accountingToday, accountingYearStart } from '../../accounting/accounting-ui';
import { FxNoticeComponent } from '../../shared/fx-notice/fx-notice.component';
import { CostCenterChartComponent } from '../cost-center-chart/cost-center-chart.component';
import { CostCentersNavComponent } from '../cost-centers-nav/cost-centers-nav.component';
import {
  COST_CENTERS_ALL_TENANTS,
  CostCentersTenantSwitchComponent,
} from '../cost-centers-tenant-switch/cost-centers-tenant-switch.component';
import {
  costCenterBudgetChart,
  costCenterByCenterChart,
  costCenterMonthlyChart,
  costCenterOriginChart,
  costCenterPercent,
  costCenterResultChart,
  costCenterSourceChart,
  costCenterTenantChart,
  emptyCostCenterResource,
  unassignedLabel,
} from '../cost-centers-ui';

/**
 * Controlling dashboard of the cost accounting: KPIs (income, expense, result, margin, unassigned share, budget use)
 * and a grid of charts (monthly income vs expense, result trend, per cost center, sources, assignment quality, plan
 * vs. actual, per tenant in the aggregate view), filtered by period and cost center (sub cost centers included).
 */
@Component({
  selector: 'framework-cost-center-statistics-page',
  standalone: true,
  imports: [
    FxNoticeComponent,
    CommonModule,
    FormsModule,
    CostCenterChartComponent,
    CostCentersNavComponent,
    CostCentersTenantSwitchComponent,
    FpcAlertComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListToolbarComponent,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
  ],
  templateUrl: './cost-center-statistics-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './cost-center-statistics-page.component.scss',
})
export class CostCenterStatisticsPageComponent implements OnInit {
  private readonly facade = inject(CostCentersFacade);
  private readonly theme = inject(ThemeService);

  /** Stable main title of the cost accounting section (the tabs name the page). */
  readonly pageTitle = $localize`:@@featureCostCenters-title:Cost accounting`;
  readonly filtersPanelTitle = $localize`:@@featureCostCenterStatistics-filters:Filters`;
  readonly incomeLabel = $localize`:@@featureCostCenterStatistics-kpiIncome:Income`;
  readonly expenseLabel = $localize`:@@featureCostCenterStatistics-kpiExpense:Expense`;
  readonly resultLabel = $localize`:@@featureCostCenterStatistics-kpiResult:Result`;
  readonly marginLabel = $localize`:@@featureCostCenterStatistics-kpiMargin:Margin`;
  readonly unassignedShareLabel = $localize`:@@featureCostCenterStatistics-kpiUnassigned:Unassigned share`;
  readonly utilisationLabel = $localize`:@@featureCostCenterStatistics-kpiUtilisation:Budget used`;
  readonly labourLabel = $localize`:@@featureCostCenterStatistics-kpiLabour:Internal labour (calculated)`;
  readonly resultAfterLabourLabel = $localize`:@@featureCostCenterStatistics-kpiResultAfterLabour:Result after labour`;
  readonly monthlyTitle = $localize`:@@featureCostCenters-chartMonthly:Income vs expense per month`;
  readonly resultTitle = $localize`:@@featureCostCenterStatistics-chartResult:Result and cumulative result`;
  readonly byCenterTitle = $localize`:@@featureCostCenters-chartByCenter:By cost center`;
  readonly sourceTitle = $localize`:@@featureCostCenterStatistics-chartSources:Volume by source`;
  readonly originTitle = $localize`:@@featureCostCenters-chartOrigin:How bookings were assigned`;
  readonly budgetTitle = $localize`:@@featureCostCenterStatistics-chartBudget:Plan vs. actual (budgets prorated to the period)`;
  readonly tenantTitle = $localize`:@@featureCostCenterStatistics-chartTenants:By tenant`;
  readonly noBudgets = $localize`:@@featureCostCenterStatistics-noBudgets:No budgets for the selected period.`;
  readonly unassigned = COST_CENTER_UNASSIGNED;
  readonly unassignedLabel = unassignedLabel();
  readonly money = (value: number | null | undefined) =>
    value === null || value === undefined ? '-' : accountingMoney(value, this.statistics().data?.currency);
  readonly percent = costCenterPercent;

  readonly filtersCollapsed = signal(true);
  readonly fromDate = signal(accountingYearStart());
  readonly toDate = signal(accountingToday());
  readonly costCenterId = signal('');
  readonly filterState = fpcListQueryState({
    filters: { from: this.fromDate, to: this.toDate, costCenterId: this.costCenterId },
    open: computed(() => !this.filtersCollapsed()),
    changed: () => this.onApply(),
    defaults: () => ({ from: accountingYearStart(), to: accountingToday(), costCenterId: '' }),
  });
  readonly activeFilterCount = computed(() => {
    const f = this.filterState.applied();

    return (f.from !== accountingYearStart() || f.to !== accountingToday() ? 1 : 0) + (f.costCenterId ? 1 : 0);
  });
  readonly scopeLabel = computed(() => {
    const range = formatBillingDateRange(this.fromDate(), this.toDate(), '');
    const id = this.costCenterId();

    if (!id) return range;

    if (id === COST_CENTER_UNASSIGNED) return `${range}, ${this.unassignedLabel}`;

    const center = this.centerOptions().find((c) => c.id === id);

    return center ? `${range}, ${center.number} ${center.name}` : range;
  });

  readonly options = toSignal(this.facade.options$, { initialValue: emptyCostCenterResource<CostCenterListItem[]>() });
  readonly centerOptions = computed(() =>
    [...(this.options().data ?? [])].sort((a, b) => a.number.localeCompare(b.number)),
  );
  readonly statistics = toSignal(this.facade.statistics$, {
    initialValue: emptyCostCenterResource<CostCenterStatistics>(),
  });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly aggregate = computed(() => this.viewTenantId() === COST_CENTERS_ALL_TENANTS);
  readonly kpis = computed(() => this.statistics().data?.kpis ?? null);
  /** Calculated internal labour of project hours (admins only; null for managers): never booked. */
  readonly labour = computed(() => this.statistics().data?.labour ?? null);
  readonly loading = computed(() => this.statistics().loading);

  readonly monthlyChart = computed(() => costCenterMonthlyChart(this.statistics().data));
  readonly resultChart = computed(() => costCenterResultChart(this.statistics().data));
  readonly byCenterChart = computed(() => costCenterByCenterChart(this.statistics().data));
  readonly sourceChart = computed(() => costCenterSourceChart(this.statistics().data, this.theme.isDarkMode()));
  readonly originChart = computed(() => costCenterOriginChart(this.statistics().data, this.theme.isDarkMode()));
  readonly budgetChart = computed(() => costCenterBudgetChart(this.statistics().data));
  readonly tenantChart = computed(() => costCenterTenantChart(this.statistics().data, billingTenantDisplayName));

  ngOnInit(): void {
    this.facade.load({ key: 'options' });
    this.load();
  }

  load(): void {
    this.facade.load({
      key: 'statistics',
      params: { from: this.fromDate(), to: this.toDate(), costCenterId: this.costCenterId() || undefined },
    });
  }

  onApply(): void {
    this.filtersCollapsed.set(true);
    this.load();
  }

  onReset(): void {
    this.fromDate.set(accountingYearStart());
    this.toDate.set(accountingToday());
    this.costCenterId.set('');
    this.onApply();
  }
}
