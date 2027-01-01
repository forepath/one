import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  type CostCenterBookingsPage,
  type CostCenterBudget,
  type CostCenterDetail,
  CostCentersFacade,
  type CostCenterStatistics,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingDateRange } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueListComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  type FpcKeyValueItem,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { map } from 'rxjs';

import { accountingMoney, accountingToday, accountingYearStart } from '../../accounting/accounting-ui';
import { FxNoticeComponent } from '../../shared/fx-notice/fx-notice.component';
import { dbServerPaging } from '../../shared/server-paging';
import { costCenterBookingColumns } from '../cost-center-bookings';
import { CostCenterChartComponent } from '../cost-center-chart/cost-center-chart.component';
import { CostCentersNavComponent } from '../cost-centers-nav/cost-centers-nav.component';
import {
  COST_CENTERS_ALL_TENANTS,
  CostCentersTenantSwitchComponent,
} from '../cost-centers-tenant-switch/cost-centers-tenant-switch.component';
import {
  costCenterKindLabel,
  costCenterMonthlyChart,
  costCenterPercent,
  costCenterResultChart,
  costCenterSourceChart,
  costCenterTargetLabel,
  emptyCostCenterResource,
} from '../cost-centers-ui';

interface BudgetForm {
  year: number;
  incomeBudget: number | string;
  expenseBudget: number | string;
  note: string;
}

function toAmount(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;

  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;

  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
}

/**
 * One cost center: master data, period figures (own and sub cost centers), monthly income vs expense and result,
 * sources, yearly budgets (plan vs. actual), default assignments, sub cost centers and its bookings.
 */
@Component({
  selector: 'framework-cost-center-detail-page',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    FxNoticeComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    CostCenterChartComponent,
    CostCentersNavComponent,
    CostCentersTenantSwitchComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueListComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcListToolbarComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
  ],
  templateUrl: './cost-center-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './cost-center-detail-page.component.scss',
})
export class CostCenterDetailPageComponent {
  private readonly facade = inject(CostCentersFacade);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);

  readonly backLabel = $localize`:@@featureCostCenterDetail-back:Back to cost centers`;
  readonly detailsTitle = $localize`:@@featureCostCenterDetail-details:Details`;
  readonly budgetsTitle = $localize`:@@featureCostCenterDetail-budgets:Budgets`;
  readonly assignmentsTitle = $localize`:@@featureCostCenterDetail-assignments:Default for`;
  readonly childrenTitle = $localize`:@@featureCostCenterDetail-children:Sub cost centers`;
  readonly bookingsTitle = $localize`:@@featureCostCenterDetail-bookings:Bookings`;
  readonly monthlyTitle = $localize`:@@featureCostCenterDetail-chartMonthly:Income vs expense per month`;
  readonly resultTitle = $localize`:@@featureCostCenterDetail-chartResult:Result`;
  readonly sourceTitle = $localize`:@@featureCostCenterDetail-chartSources:Volume by source`;
  readonly filtersPanelTitle = $localize`:@@featureCostCenterDetail-period:Period`;
  readonly incomeLabel = $localize`:@@featureCostCenterDetail-kpiIncome:Income`;
  readonly expenseLabel = $localize`:@@featureCostCenterDetail-kpiExpense:Expense`;
  readonly resultLabel = $localize`:@@featureCostCenterDetail-kpiResult:Result`;
  readonly marginLabel = $localize`:@@featureCostCenterDetail-kpiMargin:Margin`;
  readonly budgetLabel = $localize`:@@featureCostCenterDetail-kpiBudget:Expense budget (period)`;
  readonly utilisationLabel = $localize`:@@featureCostCenterDetail-kpiUtilisation:Budget used`;
  readonly labourLabel = $localize`:@@featureCostCenterStatistics-kpiLabour:Internal labour (calculated)`;
  readonly resultAfterLabourLabel = $localize`:@@featureCostCenterStatistics-kpiResultAfterLabour:Result after labour`;
  readonly addBudgetLabel = $localize`:@@featureCostCenterDetail-addBudget:Set budget`;
  readonly manageAssignmentsLabel = $localize`:@@featureCostCenterDetail-manageAssignments:Manage assignments`;
  readonly targetLabel = costCenterTargetLabel;
  readonly money = (value: number | null | undefined) =>
    value === null || value === undefined
      ? '-'
      : accountingMoney(value, this.statistics().data?.currency ?? this.detail().data?.currency);
  readonly percent = costCenterPercent;
  readonly formatDate = (value: string | null | undefined) => formatBillingDate(value ?? null);

  readonly costCenterId = toSignal(this.route.paramMap.pipe(map((p) => p.get('costCenterId') ?? '')), {
    initialValue: '',
  });
  readonly detail = toSignal(this.facade.detail$, { initialValue: emptyCostCenterResource<CostCenterDetail>() });
  readonly current = computed(() => {
    const data = this.detail().data;

    return data && data.id === this.costCenterId() ? data : null;
  });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === COST_CENTERS_ALL_TENANTS);
  readonly items = computed<FpcKeyValueItem[]>(() => {
    const c = this.current();

    if (!c) return [];

    return [
      { key: 'number', label: $localize`:@@featureCostCenterDetail-number:Number`, value: c.number, mono: true },
      { key: 'kind', label: $localize`:@@featureCostCenterDetail-kind:Kind`, value: costCenterKindLabel(c.kind) },
      {
        key: 'parent',
        label: $localize`:@@featureCostCenterDetail-parent:Parent cost center`,
        value: c.parent ? `${c.parent.number} ${c.parent.name}` : '-',
      },
      {
        key: 'responsible',
        label: $localize`:@@featureCostCenterDetail-responsible:Responsible`,
        value: c.responsible ?? '-',
      },
      {
        key: 'validity',
        label: $localize`:@@featureCostCenterDetail-validity:Validity`,
        value: c.validFrom || c.validTo ? formatBillingDateRange(c.validFrom ?? '', c.validTo ?? '', '') : '-',
      },
      {
        key: 'tenant',
        label: $localize`:@@featureCostCenterDetail-tenant:Tenant`,
        value: billingTenantDisplayName(c.tenantId),
      },
      {
        key: 'description',
        label: $localize`:@@featureCostCenterDetail-description:Description`,
        value: c.description ?? '-',
      },
    ];
  });

  // ---- Period ----

  readonly filtersCollapsed = signal(true);
  readonly fromDate = signal(accountingYearStart());
  readonly toDate = signal(accountingToday());
  readonly filterState = fpcListQueryState({
    filters: { from: this.fromDate, to: this.toDate },
    open: computed(() => !this.filtersCollapsed()),
    changed: () => this.onApplyPeriod(),
    defaults: () => ({ from: accountingYearStart(), to: accountingToday() }),
  });
  readonly activePeriodFilterCount = computed(() => {
    const f = this.filterState.applied();

    return f.from !== accountingYearStart() || f.to !== accountingToday() ? 1 : 0;
  });
  readonly periodLabel = computed(() => formatBillingDateRange(this.fromDate(), this.toDate(), ''));
  readonly statistics = toSignal(this.facade.statistics$, {
    initialValue: emptyCostCenterResource<CostCenterStatistics>(),
  });
  readonly kpis = computed(() => this.statistics().data?.kpis ?? null);
  /** Calculated internal labour of project hours (admins only; null for managers): never booked. */
  readonly labour = computed(() => this.statistics().data?.labour ?? null);
  readonly monthlyChart = computed(() => costCenterMonthlyChart(this.statistics().data));
  readonly resultChart = computed(() => costCenterResultChart(this.statistics().data));
  readonly sourceChart = computed(() => costCenterSourceChart(this.statistics().data, this.theme.isDarkMode()));

  // ---- Bookings ----

  readonly bookingColumns = costCenterBookingColumns({ showCostCenter: true });
  readonly paging = dbServerPaging(
    (query) => {
      const id = untracked(this.costCenterId);

      if (!id) return;

      this.facade.load({
        key: 'bookings',
        params: {
          costCenterId: id,
          from: untracked(this.fromDate),
          to: untracked(this.toDate),
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { filters: () => [this.costCenterId(), this.fromDate(), this.toDate()] },
  );
  readonly bookings = toSignal(this.facade.bookings$, {
    initialValue: emptyCostCenterResource<CostCenterBookingsPage>(),
  });

  // ---- Budgets ----

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });
  readonly budgetOpen = signal(false);
  budgetForm: BudgetForm = { year: new Date().getFullYear(), incomeBudget: '', expenseBudget: '', note: '' };
  readonly confirmBudgetDeleteOpen = signal(false);
  readonly budgetToDelete = signal<CostCenterBudget | null>(null);

  constructor() {
    this.capabilities.loadCapabilities();
    this.facade.clearMutation();

    effect(() => {
      const id = this.costCenterId();

      if (id) untracked(() => this.loadAll(id));
    });

    effect(() => {
      const last = this.lastMutation();

      if (last) {
        untracked(() => {
          if (last.kind === 'saveBudget') this.budgetOpen.set(false);

          if (last.kind === 'deleteBudget') this.confirmBudgetDeleteOpen.set(false);
        });
      }
    });
  }

  loadAll(id: string): void {
    this.facade.load({ key: 'detail', id });
    this.loadStatistics(id);
  }

  loadStatistics(id = this.costCenterId()): void {
    if (!id) return;

    this.facade.load({ key: 'statistics', params: { from: this.fromDate(), to: this.toDate(), costCenterId: id } });
  }

  onApplyPeriod(): void {
    this.filtersCollapsed.set(true);
    this.loadStatistics();
  }

  onResetPeriod(): void {
    this.fromDate.set(accountingYearStart());
    this.toDate.set(accountingToday());
    this.onApplyPeriod();
  }

  openBudget(budget?: CostCenterBudget): void {
    this.facade.clearMutation();
    this.budgetForm = budget
      ? {
          year: budget.year,
          incomeBudget: budget.incomeBudget,
          expenseBudget: budget.expenseBudget,
          note: budget.note ?? '',
        }
      : { year: new Date().getFullYear(), incomeBudget: '', expenseBudget: '', note: '' };
    showModal(this.budgetOpen);
  }

  budgetValid(): boolean {
    const year = Number(this.budgetForm.year);

    return (
      Number.isInteger(year) &&
      year >= 2000 &&
      year <= 2100 &&
      !Number.isNaN(toAmount(this.budgetForm.incomeBudget)) &&
      !Number.isNaN(toAmount(this.budgetForm.expenseBudget))
    );
  }

  submitBudget(): void {
    const id = this.costCenterId();

    if (!id || !this.budgetValid()) return;

    this.facade.mutate({
      kind: 'saveBudget',
      id,
      year: Number(this.budgetForm.year),
      dto: {
        incomeBudget: toAmount(this.budgetForm.incomeBudget),
        expenseBudget: toAmount(this.budgetForm.expenseBudget),
        note: this.budgetForm.note.trim() || null,
      },
    });
  }

  askDeleteBudget(budget: CostCenterBudget): void {
    this.facade.clearMutation();
    this.budgetToDelete.set(budget);
    this.confirmBudgetDeleteOpen.set(true);
  }

  runDeleteBudget(): void {
    const id = this.costCenterId();
    const budget = this.budgetToDelete();

    if (id && budget) this.facade.mutate({ kind: 'deleteBudget', id, year: budget.year });
  }

  openChild(id: string): void {
    void this.router.navigate(['/administration/cost-centers', id]);
  }

  openAssignments(): void {
    void this.router.navigate(['/administration/cost-centers/assignments']);
  }

  assignmentsLink(targetType: string): Record<string, string> {
    return { targetType, costCenterId: this.costCenterId() };
  }
}
