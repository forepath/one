import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  BillingCapabilitiesFacade,
  billingTenantDisplayName,
  type CostCenterInput,
  type CostCenterKind,
  type CostCenterListItem,
  CostCentersFacade,
  type CostCenterStatistics,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateRange } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, DB_DL_EDIT, DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcBoardLaneComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcLaneHeaderComponent,
  FpcListToolbarComponent,
  fpcListQueryState,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSectionColumnComponent,
  FpcSectionRowComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';
import { ThemeService } from '@forepath/shared/frontend/util-theme';

import { accountingMoney, accountingToday, accountingYearStart } from '../../accounting/accounting-ui';
import { CostCenterChartComponent } from '../cost-center-chart/cost-center-chart.component';
import {
  CostCenterSelectComponent,
  resetCostCenterOptionsCache,
} from '../cost-center-select/cost-center-select.component';
import { CostCentersNavComponent } from '../cost-centers-nav/cost-centers-nav.component';
import { CostCentersSummaryComponent } from '../cost-centers-summary/cost-centers-summary.component';
import {
  COST_CENTERS_ALL_TENANTS,
  CostCentersTenantSwitchComponent,
} from '../cost-centers-tenant-switch/cost-centers-tenant-switch.component';
import {
  COST_CENTER_KINDS,
  costCenterByCenterChart,
  costCenterKindLabel,
  costCenterMonthlyChart,
  costCenterOriginChart,
  emptyCostCenterResource,
} from '../cost-centers-ui';

type OverviewTab = 'statistics' | 'centers';

export interface CostCenterTreeRow extends CostCenterListItem {
  depth: number;
}

interface CostCenterForm {
  id: string | null;
  number: string;
  name: string;
  description: string;
  kind: CostCenterKind;
  parentId: string;
  responsible: string;
  isDefault: boolean;
  active: boolean;
  validFrom: string;
  validTo: string;
}

function emptyForm(): CostCenterForm {
  return {
    id: null,
    number: '',
    name: '',
    description: '',
    kind: 'primary',
    parentId: '',
    responsible: '',
    isDefault: false,
    active: true,
    validFrom: '',
    validTo: '',
  };
}

/** Depth-first order of the hierarchy (children below their parent; orphans of a filtered list at the top level). */
export function costCenterTree(items: readonly CostCenterListItem[]): CostCenterTreeRow[] {
  const ids = new Set(items.map((i) => i.id));
  const children = new Map<string | null, CostCenterListItem[]>();

  for (const item of items) {
    const parent = item.parentId && ids.has(item.parentId) ? item.parentId : null;

    children.set(parent, [...(children.get(parent) ?? []), item]);
  }

  const rows: CostCenterTreeRow[] = [];
  const seen = new Set<string>();
  const visit = (parent: string | null, depth: number) => {
    for (const item of [...(children.get(parent) ?? [])].sort((a, b) => a.number.localeCompare(b.number))) {
      if (seen.has(item.id)) continue;

      seen.add(item.id);
      rows.push({ ...item, depth });
      visit(item.id, depth + 1);
    }
  };

  visit(null, 0);

  return rows;
}

/**
 * Cost centers (Kostenstellen): statistics lane (income vs expense per month, per cost center, assignment quality)
 * next to the cost center hierarchy with period figures (own and including sub cost centers); create / edit /
 * delete, "sync now" and rebuild of a period. Internal controlling only.
 */
@Component({
  selector: 'framework-cost-centers-page',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    CommonModule,
    FormsModule,
    CostCenterChartComponent,
    CostCenterSelectComponent,
    CostCentersNavComponent,
    CostCentersSummaryComponent,
    CostCentersTenantSwitchComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcBoardLaneComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcLaneHeaderComponent,
    FpcListToolbarComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSectionColumnComponent,
    FpcSectionRowComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    FpcFormCheckComponent,
  ],
  templateUrl: './cost-centers-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './cost-centers-page.component.scss',
})
export class CostCentersPageComponent implements OnInit {
  private readonly facade = inject(CostCentersFacade);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureCostCenters-title:Cost accounting`;
  readonly statisticsTitle = $localize`:@@featureCostCenters-statistics:Statistics`;
  readonly centersTitle = $localize`:@@featureCostCenters-centers:Cost centers`;
  readonly filtersPanelTitle = $localize`:@@featureCostCenters-filters:Filters`;
  readonly searchPlaceholder = $localize`:@@featureCostCenters-search:Search number or name`;
  readonly createLabel = $localize`:@@featureCostCenters-create:New cost center`;
  readonly editLabel = $localize`:@@featureCostCenters-edit:Edit cost center`;
  readonly syncLabel = $localize`:@@featureCostCenters-sync:Book new documents now`;
  readonly rebuildLabel = $localize`:@@featureCostCenters-rebuild:Rebuild period`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly deleteMessage = $localize`:@@featureCostCenters-deleteMessage:Only cost centers without bookings, sub cost centers and allocation keys can be deleted; deactivate used ones instead.`;
  readonly monthlyTitle = $localize`:@@featureCostCenters-chartMonthly:Income vs expense per month`;
  readonly byCenterTitle = $localize`:@@featureCostCenters-chartByCenter:By cost center`;
  readonly originTitle = $localize`:@@featureCostCenters-chartOrigin:How bookings were assigned`;
  readonly kinds = COST_CENTER_KINDS;
  readonly kindLabel = costCenterKindLabel;
  readonly money = (value: number | null | undefined) =>
    value === null || value === undefined ? '-' : accountingMoney(value, this.currency());

  // ---- Period (statistics + list figures) ----

  readonly activeTab = signal<OverviewTab>('centers');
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
  /** Currency of every figure on the page (the viewer's functional currency). */
  readonly currency = computed(() => this.statistics().data?.currency ?? null);
  readonly monthlyChart = computed(() => costCenterMonthlyChart(this.statistics().data));
  readonly byCenterChart = computed(() => costCenterByCenterChart(this.statistics().data));
  readonly originChart = computed(() => costCenterOriginChart(this.statistics().data, this.theme.isDarkMode()));

  // ---- List ----

  readonly list = toSignal(this.facade.list$, { initialValue: emptyCostCenterResource<CostCenterListItem[]>() });
  readonly search = signal('');
  readonly activeOnly = signal(false);
  readonly listFiltersOpen = signal(false);
  activeOnlyDraft = false;
  readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    const items = (this.list().data ?? []).filter(
      (i) =>
        (!this.activeOnly() || i.active) &&
        (!term || i.number.toLowerCase().includes(term) || i.name.toLowerCase().includes(term)),
    );

    return costCenterTree(items);
  });
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly aggregate = computed(() => this.viewTenantId() === COST_CENTERS_ALL_TENANTS);
  readonly globalViews = toSignal(this.capabilities.globalViewsAllowed$, { initialValue: false });

  readonly columns: FpcTableColumn<CostCenterTreeRow>[] = [
    {
      id: 'number',
      label: $localize`:@@featureCostCenters-colCostCenter:Cost center`,
      value: (row) => row.number,
      required: true,
      sortable: false,
      priority: 1,
    },
    {
      id: 'kind',
      label: $localize`:@@featureCostCenters-colKind:Kind`,
      value: (row) => costCenterKindLabel(row.kind),
      sortable: false,
      priority: 3,
    },
    {
      id: 'responsible',
      label: $localize`:@@featureCostCenters-colResponsible:Responsible`,
      value: (row) => row.responsible ?? '',
      sortable: false,
      priority: 3,
    },
    {
      id: 'income',
      label: $localize`:@@featureCostCenters-colIncome:Income`,
      value: (row) => accountingMoney(row.totalIncome, this.currency()),
      align: 'end',
      sortable: false,
      priority: 1,
    },
    {
      id: 'expense',
      label: $localize`:@@featureCostCenters-colExpense:Expense`,
      value: (row) => accountingMoney(row.totalExpense, this.currency()),
      align: 'end',
      sortable: false,
      priority: 1,
    },
    {
      id: 'result',
      label: $localize`:@@featureCostCenters-colResult:Result`,
      value: (row) => accountingMoney(row.totalResult, this.currency()),
      align: 'end',
      sortable: false,
      priority: 2,
    },
    {
      id: 'budget',
      label: $localize`:@@featureCostCenters-colBudget:Expense budget (year)`,
      value: (row) => (row.budgetExpense === null ? '-' : accountingMoney(row.budgetExpense, this.currency())),
      align: 'end',
      sortable: false,
      priority: 3,
    },
    {
      id: 'tenant',
      label: $localize`:@@featureCostCenters-colTenant:Tenant`,
      value: (row) => billingTenantDisplayName(row.tenantId),
      sortable: false,
      priority: 3,
      hidden: true,
    },
  ];

  readonly rowMenu = (row: CostCenterTreeRow): FpcMenuItem[] =>
    this.aggregate()
      ? [{ id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' }, dbCopyIdItem()]
      : [
          { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
          {
            id: 'delete',
            label: DB_DL_DELETE,
            icon: 'trash',
            danger: true,
            dividerBefore: true,
            disabled: row.bookingCount > 0,
          },
          dbCopyIdItem(),
        ];

  // ---- Mutations ----

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly formOpen = signal(false);
  form: CostCenterForm = emptyForm();
  /** Ids not offered as parent in the dialog (set when it opens). */
  parentExcluded: string[] = [];
  readonly noParentLabel = $localize`:@@featureCostCenters-noParentSearch:Top level (search to choose a parent)`;
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<CostCenterTreeRow | null>(null);
  readonly rebuildOpen = signal(false);
  rebuildFrom = accountingYearStart();
  rebuildTo = accountingToday();

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last) untracked(() => this.onMutationDone(last.kind, last.result));
    });
  }

  ngOnInit(): void {
    this.capabilities.loadCapabilities();
    this.facade.clearMutation();
    this.loadPeriod();
    // Failures of page actions (sync) become toasts; the dialogs show theirs inline.
    watchMutationFeedback({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
      inline: () => this.formOpen() || this.rebuildOpen() || this.confirmDeleteOpen(),
    });
  }

  loadPeriod(): void {
    const range = { from: this.fromDate(), to: this.toDate() };

    this.facade.load({ key: 'list', params: range });
    this.facade.load({ key: 'statistics', params: range });
  }

  onApplyPeriod(): void {
    this.filtersCollapsed.set(true);
    this.loadPeriod();
  }

  onResetPeriod(): void {
    this.fromDate.set(accountingYearStart());
    this.toDate.set(accountingToday());
    this.onApplyPeriod();
  }

  onTabChange(tabId: string | null): void {
    if (tabId === 'statistics' || tabId === 'centers') this.activeTab.set(tabId);
  }

  tabLabel(tab: OverviewTab): string {
    return tab === 'statistics' ? this.statisticsTitle : this.centersTitle;
  }

  applyListFilters(): void {
    this.activeOnly.set(this.activeOnlyDraft);
    this.listFiltersOpen.set(false);
  }

  clearListFilters(): void {
    this.activeOnlyDraft = false;
    this.activeOnly.set(false);
  }

  open(row: CostCenterListItem): void {
    void this.router.navigate(['/administration/cost-centers', row.id]);
  }

  onRowAction(row: CostCenterTreeRow, action: string): void {
    if (action === 'open') this.open(row);
    else if (action === 'edit') this.openForm(row);
    else if (action === 'delete') {
      this.facade.clearMutation();
      this.deleteTarget.set(row);
      this.confirmDeleteOpen.set(true);
    }
  }

  openForm(row?: CostCenterListItem): void {
    this.facade.clearMutation();
    this.form = row
      ? {
          id: row.id,
          number: row.number,
          name: row.name,
          description: row.description ?? '',
          kind: row.kind,
          parentId: row.parentId ?? '',
          responsible: row.responsible ?? '',
          isDefault: row.isDefault,
          active: row.active,
          validFrom: row.validFrom ?? '',
          validTo: row.validTo ?? '',
        }
      : emptyForm();
    this.parentExcluded = this.excludedParents(this.form.id);
    showModal(this.formOpen);
  }

  formValid(): boolean {
    return /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(this.form.number.trim()) && this.form.name.trim().length > 0;
  }

  submitForm(): void {
    if (!this.formValid()) return;

    const dto: CostCenterInput = {
      number: this.form.number.trim(),
      name: this.form.name.trim(),
      description: this.form.description.trim() || null,
      kind: this.form.kind,
      parentId: this.form.parentId || null,
      responsible: this.form.responsible.trim() || null,
      isDefault: this.form.isDefault,
      active: this.form.active,
      validFrom: this.form.validFrom || null,
      validTo: this.form.validTo || null,
    };

    this.facade.mutate(this.form.id ? { kind: 'update', id: this.form.id, dto } : { kind: 'create', dto });
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) this.facade.mutate({ kind: 'delete', id: target.id });
  }

  sync(): void {
    this.facade.mutate({ kind: 'sync' });
  }

  openRebuild(): void {
    this.facade.clearMutation();
    this.rebuildFrom = this.fromDate();
    this.rebuildTo = this.toDate();
    showModal(this.rebuildOpen);
  }

  submitRebuild(): void {
    if (!this.rebuildFrom || !this.rebuildTo || this.rebuildFrom > this.rebuildTo) return;

    this.facade.mutate({ kind: 'rebuild', range: { from: this.rebuildFrom, to: this.rebuildTo } });
  }

  /** The edited cost center and its descendants (never a valid parent). */
  private excludedParents(id: string | null): string[] {
    if (!id) return [];

    const excluded = new Set<string>([id]);
    let grew = true;

    while (grew) {
      grew = false;

      for (const row of this.list().data ?? []) {
        if (row.parentId && excluded.has(row.parentId) && !excluded.has(row.id)) {
          excluded.add(row.id);
          grew = true;
        }
      }
    }

    return [...excluded];
  }

  indent(depth: number): string {
    return `${depth * 1.25}rem`;
  }

  private onMutationDone(kind: string, result: unknown): void {
    if (kind === 'create' || kind === 'update') {
      this.formOpen.set(false);
      resetCostCenterOptionsCache();
    } else if (kind === 'delete') {
      this.confirmDeleteOpen.set(false);
      this.deleteTarget.set(null);
      resetCostCenterOptionsCache();
    } else if (kind === 'rebuild') {
      this.rebuildOpen.set(false);
      this.notify.success(
        $localize`:@@featureCostCenters-rebuildDone:The period was rebuilt with the current assignments.`,
      );
    } else if (kind === 'sync') {
      const booked = Object.values(
        ((result as { result?: Record<string, number> | null })?.result ?? {}) as Record<string, number>,
      ).reduce((s, v) => s + (Number(v) || 0), 0);

      this.notify.success($localize`:@@featureCostCenters-syncDone:${booked}:count: new document events booked.`);
    }
  }
}
