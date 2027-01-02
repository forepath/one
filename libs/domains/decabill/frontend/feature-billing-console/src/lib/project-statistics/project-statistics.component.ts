import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AdminProjectsService,
  type ProjectStatisticsBucket,
  type ProjectStatisticsEmployee,
  type ProjectStatisticsGroupBy,
  type ProjectStatisticsInvoice,
  type ProjectStatisticsResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  billingLocale,
  formatBillingDate,
  formatBillingDateRange,
  formatBillingMoney,
} from '@forepath/decabill/frontend/ui-billing-format';
import { FxNoticeComponent } from '@forepath/decabill/frontend/ui-currency';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcDataTableComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcTableColumn,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { finalize, type Subscription } from 'rxjs';

import {
  formatProjectMinutes,
  getInvoiceStatusBadgeTone,
  getInvoiceStatusLabel,
  getProjectPricingModelLabel,
  getProjectStatusLabel,
} from '../billing-status-labels';
import { CostCenterChartComponent } from '../cost-centers/cost-center-chart/cost-center-chart.component';

import {
  formatProjectStatisticsPercent,
  projectHoursChart,
  projectRevenueChart,
  projectStatisticsDefaultFrom,
  projectStatisticsToday,
} from './project-statistics-ui';

type EmployeeRow = ProjectStatisticsEmployee & { id: string };
type BucketRow = ProjectStatisticsBucket & { rowId: string };

/**
 * Statistics tab of an admin project: hours (work / travel, billed / unbilled), revenue and outstanding amounts,
 * budget use (target hours, maximum / fixed price, burn rate, projection), internal cost and margin (admins only),
 * per employee, milestone and ticket, and the project's invoices. Amounts are in the tenant's functional currency.
 */
@Component({
  selector: 'framework-project-statistics',
  standalone: true,
  imports: [
    FpcEmptyStateComponent,
    FormsModule,
    CostCenterChartComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcDataTableComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueListComponent,
    FpcListToolbarComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
    FxNoticeComponent,
  ],
  templateUrl: './project-statistics.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './project-statistics.component.scss',
})
export class ProjectStatisticsComponent {
  private readonly adminProjectsService = inject(AdminProjectsService);

  readonly projectId = input('');

  readonly filtersPanelTitle = $localize`:@@featureProjectStatistics-filters:Filters`;
  readonly hoursTitle = $localize`:@@featureProjectStatistics-hours:Hours`;
  readonly revenueTitle = $localize`:@@featureProjectStatistics-revenue:Revenue`;
  readonly costsTitle = $localize`:@@featureProjectStatistics-costs:Internal costs`;
  readonly budgetTitle = $localize`:@@featureProjectStatistics-budget:Budget`;
  readonly hoursChartTitle = $localize`:@@featureProjectStatistics-chartHours:Hours over time`;
  readonly revenueChartTitleWithCosts = $localize`:@@featureProjectStatistics-chartRevenueCost:Revenue vs internal cost`;
  readonly revenueChartTitleOnly = $localize`:@@featureProjectStatistics-chartRevenueOnly:Revenue over time`;
  readonly byEmployeeTitle = $localize`:@@featureProjectStatistics-byEmployee:Per employee`;
  readonly byMilestoneTitle = $localize`:@@featureProjectStatistics-byMilestone:Per milestone`;
  readonly byTicketTitle = $localize`:@@featureProjectStatistics-byTicket:Top tickets`;
  readonly invoicesTitle = $localize`:@@featureProjectStatistics-invoices:Invoices`;
  readonly noDataLabel = $localize`:@@featureProjectStatistics-noData:No effort or revenue in the selected period.`;
  readonly noInvoicesLabel = $localize`:@@featureProjectStatistics-noInvoices:No invoices in the selected period.`;
  readonly archivedLabel = getProjectStatusLabel('archived');
  readonly archivedTitle = $localize`:@@featureProjectStatistics-archivedHint:The project is archived: no new effort is expected, the figures stay available.`;
  readonly loadFailedLabel = $localize`:@@featureProjectStatistics-loadFailed:Failed to load the project statistics.`;

  readonly filtersCollapsed = signal(true);
  readonly fromDate = signal(projectStatisticsDefaultFrom());
  readonly toDate = signal(projectStatisticsToday());
  readonly groupBy = signal<ProjectStatisticsGroupBy>('month');
  readonly filterState = fpcListQueryState({
    filters: { from: this.fromDate, to: this.toDate, groupBy: this.groupBy },
    open: computed(() => !this.filtersCollapsed()),
    changed: () => this.onApply(),
    defaults: () => ({ from: projectStatisticsDefaultFrom(), to: projectStatisticsToday(), groupBy: 'month' }),
    url: { filters: 'sf' },
  });
  readonly activeFilterCount = computed(() => {
    const f = this.filterState.applied();
    const range = f.from !== projectStatisticsDefaultFrom() || f.to !== projectStatisticsToday() ? 1 : 0;

    return range + (f.groupBy !== 'month' ? 1 : 0);
  });

  readonly statistics = signal<ProjectStatisticsResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  private request?: Subscription;

  readonly scopeLabel = computed(() => {
    const stats = this.statistics();

    return formatBillingDateRange(stats?.from ?? this.fromDate(), stats?.to ?? this.toDate(), '');
  });
  readonly currency = computed(() => this.statistics()?.currency ?? null);
  readonly archived = computed(() => this.statistics()?.status === 'archived');
  /** Internal costs are admin-only: managers get `costs: null` and no cost columns. */
  readonly costsVisible = computed(() => this.statistics()?.costs != null);

  readonly hoursChart = computed(() => projectHoursChart(this.statistics()));
  readonly revenueChart = computed(() => projectRevenueChart(this.statistics()));
  readonly revenueChartTitle = computed(() =>
    this.costsVisible() ? this.revenueChartTitleWithCosts : this.revenueChartTitleOnly,
  );

  private readonly loadOnProject = effect(() => {
    const projectId = this.projectId();

    if (projectId) untracked(() => this.load());
  });

  readonly hoursItems = computed<FpcKeyValueItem[]>(() => {
    const k = this.statistics()?.kpis;

    if (!k) return [];

    return [
      {
        key: 'work',
        label: $localize`:@@featureProjectStatistics-workHours:Work`,
        value: formatProjectMinutes(k.workMinutes),
        hint: `${$localize`:@@featureProjectStatistics-timeEntries:Time entries`}: ${k.timeEntryCount}`,
      },
      {
        key: 'travel',
        label: $localize`:@@featureProjectStatistics-travelHours:Travel`,
        value: formatProjectMinutes(k.travelMinutes),
        hint: `${$localize`:@@featureProjectStatistics-trips:Trips`}: ${k.tripCount}, ${this.formatKm(k.travelKm)}`,
      },
      {
        key: 'bound',
        label: $localize`:@@featureProjectStatistics-boundHours:Bound time`,
        value: formatProjectMinutes(k.boundMinutes),
        hint: $localize`:@@featureProjectStatistics-boundHoursHint:Work and travel`,
      },
      {
        key: 'billed',
        label: $localize`:@@featureProjectStatistics-billedHours:Billed work`,
        value: formatProjectMinutes(k.billedWorkMinutes),
      },
      {
        key: 'unbilled',
        label: $localize`:@@featureProjectStatistics-unbilledHours:Unbilled work`,
        value: formatProjectMinutes(k.unbilledWorkMinutes),
      },
    ];
  });

  readonly revenueItems = computed<FpcKeyValueItem[]>(() => {
    const k = this.statistics()?.kpis;

    if (!k) return [];

    return [
      {
        key: 'revenue',
        label: $localize`:@@featureProjectStatistics-revenueNet:Revenue (net)`,
        value: this.money(k.revenueNet),
        hint: `${$localize`:@@featureProjectStatistics-invoiceCount:Invoices`}: ${k.invoiceCount}`,
      },
      {
        key: 'travelRevenue',
        label: $localize`:@@featureProjectStatistics-travelRevenueNet:Travel revenue (net)`,
        value: this.money(k.travelRevenueNet),
      },
      {
        key: 'credited',
        label: $localize`:@@featureProjectStatistics-creditedNet:Credited (net)`,
        value: this.money(k.creditedNet),
      },
      {
        key: 'outstanding',
        label: $localize`:@@featureProjectStatistics-outstanding:Outstanding`,
        value: this.money(k.outstandingNet),
      },
      {
        key: 'unbilledValue',
        label: $localize`:@@featureProjectStatistics-unbilledValue:Unbilled value (net)`,
        value: this.money(k.unbilledValueNet),
      },
      {
        key: 'listRate',
        label: $localize`:@@featureProjectStatistics-listRate:List hourly rate`,
        value: this.money(k.listHourlyRateNet),
      },
      {
        key: 'effectiveRate',
        label: $localize`:@@featureProjectStatistics-effectiveRate:Effective hourly rate`,
        value: this.money(k.effectiveHourlyRateNet),
        hint: $localize`:@@featureProjectStatistics-effectiveRateHint:Billed work revenue per billed hour`,
      },
    ];
  });

  readonly costItems = computed<FpcKeyValueItem[]>(() => {
    const c = this.statistics()?.costs;

    if (!c) return [];

    return [
      {
        key: 'cost',
        label: $localize`:@@featureProjectStatistics-internalCost:Internal cost`,
        value: this.money(c.totalCostNet),
        hint: `${$localize`:@@featureProjectStatistics-workCost:Work`}: ${this.money(c.workCostNet)}, ${$localize`:@@featureProjectStatistics-travelCost:Travel`}: ${this.money(c.travelCostNet)}`,
      },
      {
        key: 'margin',
        label: $localize`:@@featureProjectStatistics-margin:Margin`,
        value: this.money(c.marginNet),
      },
      {
        key: 'marginPercent',
        label: $localize`:@@featureProjectStatistics-marginPercent:Margin %`,
        value: formatProjectStatisticsPercent(c.marginPercent),
      },
      {
        key: 'averageCost',
        label: $localize`:@@featureProjectStatistics-averageCost:Average cost per hour`,
        value: this.money(c.averageCostPerHour),
      },
      {
        key: 'unvalued',
        label: $localize`:@@featureProjectStatistics-unvalued:Unvalued hours`,
        value: formatProjectMinutes(c.unvaluedMinutes),
        hint: $localize`:@@featureProjectStatistics-unvaluedHint:Hours of employees without an hourly cost`,
      },
    ];
  });

  readonly budgetItems = computed<FpcKeyValueItem[]>(() => {
    const stats = this.statistics();

    if (!stats) return [];

    const b = stats.budget;
    const items: FpcKeyValueItem[] = [
      {
        key: 'pricingModel',
        label: $localize`:@@featureProjectStatistics-pricingModel:Pricing`,
        value: getProjectPricingModelLabel(stats.pricingModel),
      },
    ];
    const tracked = formatProjectMinutes(b.totalWorkMinutes);

    if (b.targetHours != null && b.targetHours > 0) {
      items.push({
        key: 'target',
        label: $localize`:@@featureProjectStatistics-trackedVsTarget:Tracked vs target`,
        value: `${tracked} / ${formatProjectMinutes(b.targetHours * 60)}`,
        hint: `${$localize`:@@featureProjectStatistics-targetUsed:Used`}: ${formatProjectStatisticsPercent(b.targetUsedPercent)}`,
      });
    } else {
      items.push({
        key: 'target',
        label: $localize`:@@featureProjectStatistics-tracked:Tracked work`,
        value: tracked,
        hint: $localize`:@@featureProjectStatistics-noTarget:No target hours set`,
      });
    }

    items.push({
      key: 'burnRate',
      label: $localize`:@@featureProjectStatistics-burnRate:Burn rate`,
      value: $localize`:@@featureProjectStatistics-burnRateValue:${formatProjectMinutes(b.burnMinutesPerDay)}:duration: per day`,
      hint: $localize`:@@featureProjectStatistics-burnRateHint:Average work of the last 30 days`,
    });

    if (b.targetHours != null && b.targetHours > 0) {
      items.push({
        key: 'projection',
        label: $localize`:@@featureProjectStatistics-projectedTarget:Target reached on`,
        value: this.projectionValue(stats),
      });
    }

    if (stats.pricingModel === 'capped' || stats.pricingModel === 'fixed') {
      items.push({
        key: 'priceLimit',
        label:
          stats.pricingModel === 'fixed'
            ? $localize`:@@featureProjectStatistics-fixedPriceUsed:Fixed price billed`
            : $localize`:@@featureProjectStatistics-maxPriceUsed:Maximum price billed`,
        value: `${this.money(b.billedAmountNet)} / ${this.money(b.priceLimitNet)}`,
        hint: `${$localize`:@@featureProjectStatistics-priceUsed:Used`}: ${formatProjectStatisticsPercent(b.priceLimitUsedPercent)}`,
      });
    }

    return items;
  });

  readonly employeeRows = computed<EmployeeRow[]>(() =>
    (this.statistics()?.byEmployee ?? []).map((row) => ({ ...row, id: row.userId })),
  );
  readonly milestoneRows = computed<BucketRow[]>(() =>
    (this.statistics()?.byMilestone ?? []).map((row, index) => ({
      ...row,
      rowId: row.id ?? `none-${index}`,
      name: row.id === null ? $localize`:@@featureProjectStatistics-withoutMilestone:Without milestone` : row.name,
    })),
  );
  readonly ticketRows = computed<BucketRow[]>(() =>
    (this.statistics()?.byTicket ?? []).map((row, index) => ({
      ...row,
      rowId: row.id ?? `other-${index}`,
      name: row.id === null ? $localize`:@@featureProjectStatistics-otherTickets:Other tickets` : row.name,
    })),
  );
  readonly invoiceRows = computed<ProjectStatisticsInvoice[]>(() => this.statistics()?.invoices ?? []);
  readonly bucketRowId = (row: BucketRow): string => row.rowId;

  readonly employeeColumns = computed<FpcTableColumn<EmployeeRow>[]>(() => {
    const columns: FpcTableColumn<EmployeeRow>[] = [
      {
        id: 'name',
        label: $localize`:@@featureProjectStatistics-colEmployee:Employee`,
        value: (row) => row.name,
        required: true,
        priority: 1,
      },
      {
        id: 'number',
        label: $localize`:@@featureProjectStatistics-colEmployeeNumber:Number`,
        value: (row) => row.employeeNumber ?? '-',
        mono: true,
        priority: 3,
      },
      {
        id: 'work',
        label: $localize`:@@featureProjectStatistics-colWork:Work`,
        value: (row) => formatProjectMinutes(row.workMinutes),
        align: 'end',
        priority: 1,
      },
      {
        id: 'travel',
        label: $localize`:@@featureProjectStatistics-colTravel:Travel`,
        value: (row) => formatProjectMinutes(row.travelMinutes),
        align: 'end',
        priority: 2,
      },
    ];

    if (!this.costsVisible()) return columns;

    return [
      ...columns,
      {
        id: 'cost',
        label: $localize`:@@featureProjectStatistics-colCost:Internal cost`,
        value: (row) => this.money(row.costNet),
        align: 'end',
        priority: 1,
      },
      {
        id: 'unvalued',
        label: $localize`:@@featureProjectStatistics-colUnvalued:Unvalued`,
        value: (row) => (row.unvaluedMinutes ? formatProjectMinutes(row.unvaluedMinutes) : '-'),
        align: 'end',
        priority: 3,
      },
    ];
  });

  readonly bucketColumns: FpcTableColumn<BucketRow>[] = [
    {
      id: 'name',
      label: $localize`:@@featureProjectStatistics-colName:Name`,
      value: (row) => row.name || '-',
      required: true,
      priority: 1,
    },
    {
      id: 'hours',
      label: $localize`:@@featureProjectStatistics-colHours:Hours`,
      value: (row) => formatProjectMinutes(row.minutes),
      align: 'end',
      priority: 1,
    },
  ];

  readonly invoiceColumns: FpcTableColumn<ProjectStatisticsInvoice>[] = [
    {
      id: 'number',
      label: $localize`:@@featureProjectStatistics-colInvoice:Invoice`,
      value: (row) => row.invoiceNumber ?? row.id,
      mono: true,
      required: true,
      priority: 1,
    },
    {
      id: 'issued',
      label: $localize`:@@featureProjectStatistics-colIssued:Issued`,
      value: (row) => row.issuedAt,
      priority: 1,
    },
    {
      id: 'status',
      label: $localize`:@@featureProjectStatistics-colStatus:Status`,
      value: (row) => getInvoiceStatusLabel(row.status),
      priority: 2,
    },
    {
      id: 'net',
      label: $localize`:@@featureProjectStatistics-colNet:Net`,
      value: (row) => formatBillingMoney(row.subtotalNet, row.currency),
      align: 'end',
      priority: 1,
    },
    {
      id: 'converted',
      label: $localize`:@@featureProjectStatistics-colConverted:Net (converted)`,
      value: (row) => this.money(row.amountNet),
      align: 'end',
      priority: 2,
    },
    {
      id: 'balance',
      label: $localize`:@@featureProjectStatistics-colBalance:Balance due`,
      value: (row) => formatBillingMoney(row.balanceDue, row.currency),
      align: 'end',
      priority: 3,
    },
  ];

  load(): void {
    const projectId = this.projectId();

    if (!projectId) return;

    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.adminProjectsService
      .getProjectStatistics(projectId, {
        from: this.fromDate() || undefined,
        to: this.toDate() || undefined,
        groupBy: this.groupBy(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (stats) => this.statistics.set(stats),
        error: () => {
          this.statistics.set(null);
          this.error.set(this.loadFailedLabel);
        },
      });
  }

  onApply(): void {
    this.filtersCollapsed.set(true);
    this.load();
  }

  onReset(): void {
    this.fromDate.set(projectStatisticsDefaultFrom());
    this.toDate.set(projectStatisticsToday());
    this.groupBy.set('month');
    this.onApply();
  }

  invoiceIssued(row: ProjectStatisticsInvoice): string {
    return formatBillingDate(row.issuedAt);
  }

  invoiceStatusLabel(row: ProjectStatisticsInvoice): string {
    return getInvoiceStatusLabel(row.status);
  }

  invoiceStatusTone(row: ProjectStatisticsInvoice) {
    return getInvoiceStatusBadgeTone(row.status);
  }

  private projectionValue(stats: ProjectStatisticsResponse): string {
    const b = stats.budget;

    if (stats.status === 'archived') return '-';

    if (b.targetUsedPercent != null && b.targetUsedPercent >= 100) {
      return $localize`:@@featureProjectStatistics-targetReached:Already reached`;
    }

    return b.projectedTargetDate ? formatBillingDate(b.projectedTargetDate) : '-';
  }

  private money(value: number | null | undefined): string {
    return value === null || value === undefined ? '-' : formatBillingMoney(value, this.currency());
  }

  private formatKm(km: number): string {
    return `${new Intl.NumberFormat(billingLocale(), { maximumFractionDigits: 1 }).format(Number.isFinite(km) ? km : 0)} km`;
  }
}
