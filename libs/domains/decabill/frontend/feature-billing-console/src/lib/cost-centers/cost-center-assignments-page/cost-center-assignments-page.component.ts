import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  type CostCenterAssignmentCoverage,
  type CostCenterAssignmentTarget,
  type CostCenterAssignmentTargetItem,
  type CostCenterAssignmentTargetsPage,
  type CostCenterListItem,
  CostCentersFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { dbServerPaging } from '../../shared/server-paging';
import { CostCenterSelectComponent } from '../cost-center-select/cost-center-select.component';
import { CostCentersNavComponent } from '../cost-centers-nav/cost-centers-nav.component';
import {
  COST_CENTERS_ALL_TENANTS,
  CostCentersTenantSwitchComponent,
} from '../cost-centers-tenant-switch/cost-centers-tenant-switch.component';
import { COST_CENTER_ASSIGNMENT_TARGETS, costCenterTargetLabel, emptyCostCenterResource } from '../cost-centers-ui';

/**
 * Default cost centers of master data (defaults chain): service plans, addons, projects, inventory articles and
 * suppliers, one table per type with an inline cost center choice. Documents issued later book onto it unless their
 * line names another cost center.
 */
/** Card icons of the record types (same as the master data pages). */
const TARGET_ICONS: Record<CostCenterAssignmentTarget, string> = {
  service_plan: 'card-list',
  addon: 'puzzle',
  project: 'kanban',
  inventory_article: 'box-seam',
  supplier: 'truck',
  vehicle: 'car-front',
};

@Component({
  selector: 'framework-cost-center-assignments-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CostCenterSelectComponent,
    CostCentersNavComponent,
    CostCentersTenantSwitchComponent,
    FpcBadgeComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './cost-center-assignments-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './cost-center-assignments-page.component.scss',
})
export class CostCenterAssignmentsPageComponent implements OnInit {
  private readonly facade = inject(CostCentersFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  /** Stable main title of the cost accounting section (the tabs name the page). */
  readonly pageTitle = $localize`:@@featureCostCenters-title:Cost accounting`;
  readonly tableTitle = $localize`:@@featureCostCenterAssignments-title:Assignments`;
  readonly searchPlaceholder = $localize`:@@featureCostCenterAssignments-search:Search`;
  readonly noneLabel = $localize`:@@featureCostCenterAssignments-typeahead:Search cost center`;
  readonly targets = COST_CENTER_ASSIGNMENT_TARGETS;
  readonly targetLabel = costCenterTargetLabel;

  readonly targetType = signal<CostCenterAssignmentTarget>('service_plan');
  readonly filterCostCenterId = signal('');
  readonly filtersOpen = signal(false);
  filterDraft = '';

  readonly options = toSignal(this.facade.options$, { initialValue: emptyCostCenterResource<CostCenterListItem[]>() });
  readonly centerOptions = computed(() =>
    [...(this.options().data ?? [])].sort((a, b) => a.number.localeCompare(b.number)),
  );
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly aggregate = computed(() => this.viewTenantId() === COST_CENTERS_ALL_TENANTS);
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });

  readonly paging = dbServerPaging(
    (query) => {
      if (untracked(this.aggregate)) return;

      this.facade.load({
        key: 'assignmentTargets',
        params: {
          targetType: untracked(this.targetType),
          costCenterId: untracked(this.filterCostCenterId) || undefined,
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      });
    },
    { url: 'a-', filters: () => [this.targetType(), this.filterCostCenterId(), this.viewTenantId()] },
  );
  readonly items = toSignal(this.facade.assignmentTargets$, {
    initialValue: emptyCostCenterResource<CostCenterAssignmentTargetsPage>(),
  });

  // ---- Coverage of every record type (independent of the selected tab) ----

  private readonly coverage = toSignal(this.facade.assignmentCoverage$, {
    initialValue: emptyCostCenterResource<CostCenterAssignmentCoverage[]>(),
  });
  readonly coverageCards = computed(() =>
    COST_CENTER_ASSIGNMENT_TARGETS.map((targetType) => {
      const row = this.coverage().data?.find((entry) => entry.targetType === targetType);

      return {
        targetType,
        icon: TARGET_ICONS[targetType],
        label: costCenterTargetLabel(targetType),
        value: row ? `${row.assigned} / ${row.total}` : '-',
        tone: row && row.total > 0 && row.assigned < row.total ? ('warning' as const) : ('default' as const),
      };
    }),
  );

  private readonly allColumns: FpcTableColumn<CostCenterAssignmentTargetItem>[] = [
    {
      id: 'label',
      label: $localize`:@@featureCostCenterAssignments-colName:Name`,
      value: (row) => row.label ?? '',
      required: true,
      sortable: false,
      priority: 1,
    },
    {
      id: 'secondary',
      label: $localize`:@@featureCostCenterAssignments-colDetail:Detail`,
      value: (row) => row.secondary ?? '',
      mono: true,
      sortable: false,
      priority: 3,
    },
    {
      id: 'costCenter',
      label: $localize`:@@featureCostCenterAssignments-colCostCenter:Default cost center`,
      sortable: false,
      priority: 1,
      width: '22rem',
    },
  ];

  /** Projects, articles and suppliers carry a detail (owner email, number); plans and addons do not. */
  readonly columns = computed(() =>
    ['service_plan', 'addon'].includes(this.targetType())
      ? this.allColumns.filter((column) => column.id !== 'secondary')
      : this.allColumns,
  );

  ngOnInit(): void {
    this.facade.clearMutation();
    // Assignments are changed in the table rows: failures become toasts.
    watchMutationFeedback({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
    });
    this.facade.load({ key: 'options' });
    this.facade.load({ key: 'assignmentCoverage' });

    const params = this.route.snapshot.queryParamMap;
    const target = params.get('targetType') as CostCenterAssignmentTarget | null;

    if (target && COST_CENTER_ASSIGNMENT_TARGETS.includes(target)) this.targetType.set(target);

    const center = params.get('costCenterId');

    if (center) {
      this.filterDraft = center;
      this.filterCostCenterId.set(center);
    }
  }

  onTargetChange(id: string | null): void {
    if (id && COST_CENTER_ASSIGNMENT_TARGETS.includes(id as CostCenterAssignmentTarget)) {
      this.targetType.set(id as CostCenterAssignmentTarget);
    }
  }

  applyFilters(): void {
    this.filterCostCenterId.set(this.filterDraft);
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.filterDraft = '';
    this.filterCostCenterId.set('');
  }

  assign(row: CostCenterAssignmentTargetItem, costCenterId: string): void {
    this.facade.mutate({
      kind: 'setAssignment',
      dto: { targetType: this.targetType(), targetId: row.id, costCenterId: costCenterId || null },
    });
  }
}
