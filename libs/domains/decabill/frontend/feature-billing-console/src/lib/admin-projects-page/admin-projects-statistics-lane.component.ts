import { ChangeDetectionStrategy, Component, computed, inject, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminProjectsService,
  type ProjectsStatisticsParams,
  type ProjectsStatisticsProject,
  type ProjectsStatisticsResponse,
  type ProjectStatisticsEmployee,
  type ProjectStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBoardLaneComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcLaneHeaderComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcKeyValueItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { catchError, map, of, Subject, switchMap } from 'rxjs';

import { accountingPercent, accountingToday, accountingYearStart } from '../accounting/accounting-ui';
import { formatBillingDateRange, formatBillingMoney } from '../billing-format';
import { formatProjectMinutes, getProjectPricingModelLabel } from '../billing-status-labels';
import { CostCenterChartComponent } from '../cost-centers/cost-center-chart.component';
import { FxNoticeComponent } from '../shared/fx-notice.component';
import { projectState } from '../shared/table-states';

import { projectsActivityChart, projectsStatisticsGroupBy } from './admin-projects-statistics';

type StatusFilter = '' | ProjectStatus;
type TopProjectRow = ProjectsStatisticsProject & { id: string };
type PricingModelRow = ProjectsStatisticsResponse['byPricingModel'][number] & { id: string };
type EmployeeRow = ProjectStatisticsEmployee & { id: string };

interface StatisticsResult {
  data: ProjectsStatisticsResponse | null;
  error: string | null;
}

/**
 * Statistics lane of the admin projects page: key figures, activity over time, top projects, revenue by pricing
 * model and (admins) hours and internal cost by employee, for a period and project status. Amounts are in the
 * functional currency; internal cost and margin come only for admins (null for managers) and stay hidden otherwise.
 */
@Component({
  selector: 'framework-admin-projects-statistics-lane',
  standalone: true,
  imports: [
    FormsModule,
    CostCenterChartComponent,
    FpcAlertComponent,
    FpcBoardLaneComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcListToolbarComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FxNoticeComponent,
  ],
  templateUrl: './admin-projects-statistics-lane.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        width: 100%;
        min-height: 0;
      }
    `,
  ],
})
export class AdminProjectsStatisticsLaneComponent implements OnInit {
  private readonly service = inject(AdminProjectsService);

  /** A top project was clicked (project id). */
  readonly projectOpen = output<string>();

  readonly filtersPanelTitle = $localize`:@@featureAdminProjects-statsFilters:Filters`;
  readonly kpiTitle = $localize`:@@featureAdminProjects-statsKpis:Key figures`;
  readonly activityTitle = $localize`:@@featureAdminProjects-statsActivity:Project activity over time`;
  readonly topProjectsTitle = $localize`:@@featureAdminProjects-statsTopProjects:Top projects`;
  readonly pricingModelsTitle = $localize`:@@featureAdminProjects-statsByPricingModel:Revenue by pricing model`;
  readonly employeesTitle = $localize`:@@featureAdminProjects-statsByEmployee:Hours and cost by employee`;
  readonly noDataLabel = $localize`:@@featureAdminProjects-statsNoData:No project activity in the selected period.`;
  readonly loadErrorLabel = $localize`:@@featureAdminProjects-statsLoadError:The project statistics could not be loaded.`;

  readonly filtersCollapsed = signal(true);
  readonly fromDate = signal(accountingYearStart());
  readonly toDate = signal(accountingToday());
  readonly status = signal<StatusFilter>('');
  /** Applied period and status in the URL (`?sf=`, own key next to the project list). */
  readonly filterState = fpcListQueryState({
    filters: { from: this.fromDate, to: this.toDate, status: this.status },
    open: computed(() => !this.filtersCollapsed()),
    changed: () => this.onApply(),
    defaults: () => ({ from: accountingYearStart(), to: accountingToday(), status: '' as StatusFilter }),
    url: { search: 'sq', filters: 'sf', page: 'sp', pageSize: 'sn', sort: 'ss' },
  });
  readonly activeFilterCount = computed(() => {
    const f = this.filterState.applied();

    return (f.from !== accountingYearStart() || f.to !== accountingToday() ? 1 : 0) + (f.status ? 1 : 0);
  });
  readonly scopeLabel = computed(() => formatBillingDateRange(this.fromDate() || null, this.toDate() || null, ''));

  readonly loading = signal(false);
  readonly statistics = signal<ProjectsStatisticsResponse | null>(null);
  readonly error = signal<string | null>(null);
  /** Internal cost and margin are only sent to admins. */
  readonly withCosts = computed(() => this.statistics()?.costs != null);
  readonly currency = computed(() => this.statistics()?.currency ?? null);

  readonly activityChart = computed(() => projectsActivityChart(this.statistics()));

  readonly kpiItems = computed<FpcKeyValueItem[]>(() => {
    const stats = this.statistics();

    if (!stats) return [];

    const k = stats.kpis;
    const money = (value: number) => formatBillingMoney(value, stats.currency);
    const items: FpcKeyValueItem[] = [
      { key: 'projects', label: $localize`:@@featureAdminProjects-statsProjects:Projects`, value: k.projectCount },
      {
        key: 'active',
        label: $localize`:@@featureAdminProjects-statsActive:Active projects`,
        value: k.activeProjectCount,
      },
      {
        key: 'workHours',
        label: $localize`:@@featureAdminProjects-statsWorkHours:Work hours`,
        value: formatProjectMinutes(k.workMinutes),
      },
      {
        key: 'travelHours',
        label: $localize`:@@featureAdminProjects-statsTravelHours:Travel hours`,
        value: formatProjectMinutes(k.travelMinutes),
      },
      {
        key: 'revenue',
        label: $localize`:@@featureAdminProjects-statsRevenue:Revenue (net)`,
        value: money(k.revenueNet),
      },
      {
        key: 'unbilled',
        label: $localize`:@@featureAdminProjects-statsUnbilledValue:Unbilled value (net)`,
        value: money(k.unbilledValueNet),
      },
    ];
    const costs = stats.costs;

    if (costs) {
      items.push(
        {
          key: 'cost',
          label: $localize`:@@featureAdminProjects-statsCost:Internal cost (net)`,
          value: money(costs.totalCostNet),
        },
        {
          key: 'margin',
          label: $localize`:@@featureAdminProjects-statsMargin:Margin (net)`,
          value: money(costs.marginNet),
        },
        {
          key: 'marginPercent',
          label: $localize`:@@featureAdminProjects-statsMarginPercent:Margin %`,
          value: costs.marginPercent === null ? '-' : accountingPercent(costs.marginPercent / 100),
        },
        {
          key: 'unvalued',
          label: $localize`:@@featureAdminProjects-statsUnvaluedHours:Hours without cost rate`,
          value: formatProjectMinutes(costs.unvaluedMinutes),
        },
      );
    }

    return items;
  });

  readonly topProjectRows = computed<TopProjectRow[]>(() =>
    (this.statistics()?.byProject ?? []).map((row) => ({ ...row, id: row.projectId })),
  );
  readonly pricingModelRows = computed<PricingModelRow[]>(() =>
    (this.statistics()?.byPricingModel ?? []).map((row) => ({ ...row, id: row.pricingModel })),
  );
  readonly employeeRows = computed<EmployeeRow[]>(() =>
    (this.statistics()?.byEmployee ?? []).map((row) => ({ ...row, id: row.userId })),
  );

  readonly topProjectColumns = computed<FpcTableColumn<TopProjectRow>[]>(() => [
    {
      id: 'status',
      label: $localize`:@@featureProjects-colStatus:Status`,
      type: 'state',
      state: (row) => projectState(row.status),
    },
    {
      id: 'name',
      label: $localize`:@@featureProjects-colProject:Project`,
      value: (row) => row.name,
      required: true,
      priority: 1,
    },
    {
      id: 'hours',
      label: $localize`:@@featureAdminProjects-statsColHours:Hours`,
      value: (row) => formatProjectMinutes(row.workMinutes),
      align: 'end',
      priority: 2,
    },
    {
      id: 'revenue',
      label: $localize`:@@featureAdminProjects-statsColRevenue:Revenue`,
      value: (row) => formatBillingMoney(row.revenueNet, this.currency()),
      align: 'end',
      priority: 1,
    },
    ...(this.withCosts()
      ? [
          <FpcTableColumn<TopProjectRow>>{
            id: 'margin',
            label: $localize`:@@featureAdminProjects-statsColMargin:Margin`,
            value: (row: TopProjectRow) =>
              row.marginNet === null ? '-' : formatBillingMoney(row.marginNet, this.currency()),
            align: 'end' as const,
            priority: 1,
          },
        ]
      : []),
  ]);

  readonly pricingModelColumns: FpcTableColumn<PricingModelRow>[] = [
    {
      id: 'model',
      label: $localize`:@@featureAdminProjects-pricingModelLabel:Pricing`,
      value: (row) => getProjectPricingModelLabel(row.pricingModel),
      required: true,
      priority: 1,
    },
    {
      id: 'projects',
      label: $localize`:@@featureAdminProjects-statsColProjects:Projects`,
      value: (row) => String(row.projectCount),
      align: 'end',
      priority: 2,
    },
    {
      id: 'hours',
      label: $localize`:@@featureAdminProjects-statsColHours:Hours`,
      value: (row) => formatProjectMinutes(row.workMinutes),
      align: 'end',
      priority: 2,
    },
    {
      id: 'revenue',
      label: $localize`:@@featureAdminProjects-statsColRevenue:Revenue`,
      value: (row) => formatBillingMoney(row.revenueNet, this.currency()),
      align: 'end',
      priority: 1,
    },
  ];

  readonly employeeColumns: FpcTableColumn<EmployeeRow>[] = [
    {
      id: 'name',
      label: $localize`:@@featureAdminProjects-statsColEmployee:Employee`,
      value: (row) => row.name,
      required: true,
      priority: 1,
    },
    {
      id: 'number',
      label: $localize`:@@featureAdminProjects-statsColEmployeeNumber:Number`,
      value: (row) => row.employeeNumber ?? '-',
      mono: true,
      priority: 3,
    },
    {
      id: 'work',
      label: $localize`:@@featureAdminProjects-statsColWork:Work`,
      value: (row) => formatProjectMinutes(row.workMinutes),
      align: 'end',
      priority: 1,
    },
    {
      id: 'travel',
      label: $localize`:@@featureAdminProjects-statsColTravel:Travel`,
      value: (row) => formatProjectMinutes(row.travelMinutes),
      align: 'end',
      priority: 2,
    },
    {
      id: 'cost',
      label: $localize`:@@featureAdminProjects-statsColCost:Cost`,
      value: (row) => (row.costNet === null ? '-' : formatBillingMoney(row.costNet, this.currency())),
      align: 'end',
      priority: 1,
    },
    {
      id: 'unvalued',
      label: $localize`:@@featureAdminProjects-statsColUnvalued:Without cost rate`,
      value: (row) => (row.unvaluedMinutes ? formatProjectMinutes(row.unvaluedMinutes) : '-'),
      align: 'end',
      priority: 3,
    },
  ];

  private readonly requests = new Subject<ProjectsStatisticsParams>();

  constructor() {
    this.requests
      .pipe(
        switchMap((params) =>
          this.service.getStatistics(params).pipe(
            map((data): StatisticsResult => ({ data, error: null })),
            catchError(() => of<StatisticsResult>({ data: null, error: this.loadErrorLabel })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this.statistics.set(result.data);
        this.error.set(result.error);
        this.loading.set(false);
      });
  }

  ngOnInit(): void {
    this.load();
  }

  /** Loads the statistics of the applied period and status (also after changes in the project list). */
  load(): void {
    const from = this.fromDate() || accountingYearStart();
    const to = this.toDate() || accountingToday();
    const status = this.status();

    this.loading.set(true);
    this.requests.next({
      from,
      to,
      groupBy: projectsStatisticsGroupBy(from, to),
      ...(status ? { status } : {}),
    });
  }

  onApply(): void {
    this.filtersCollapsed.set(true);
    this.load();
  }

  onReset(): void {
    this.fromDate.set(accountingYearStart());
    this.toDate.set(accountingToday());
    this.status.set('');
    this.onApply();
  }

  openProject(row: TopProjectRow): void {
    this.projectOpen.emit(row.projectId);
  }
}
