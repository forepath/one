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
import {
  type CostCenterAllocationKey,
  type CostCenterAllocationPreview,
  type CostCenterAllocationRun,
  type CostCenterAllocationRunsPage,
  type CostCenterListItem,
  CostCentersFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, DB_DL_EDIT, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBoardLaneComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcLaneHeaderComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSectionColumnComponent,
  FpcSectionRowComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcInputGroupComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';

import { accountingMoney } from '../../accounting/accounting-ui';
import { dbServerPaging } from '../../shared/server-paging';
import { CostCenterSelectComponent } from '../cost-center-select/cost-center-select.component';
import { CostCentersNavComponent } from '../cost-centers-nav/cost-centers-nav.component';
import {
  COST_CENTERS_ALL_TENANTS,
  CostCentersTenantSwitchComponent,
} from '../cost-centers-tenant-switch/cost-centers-tenant-switch.component';
import { costCenterPreviousPeriod, emptyCostCenterResource } from '../cost-centers-ui';

interface KeyForm {
  id: string | null;
  name: string;
  description: string;
  sourceCostCenterId: string;
  shares: Array<{ costCenterId: string; percent: number | string }>;
  active: boolean;
}

function percentValue(value: number | string): number {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;

  return Number.isFinite(n) ? n : NaN;
}

/**
 * Allocation keys (Umlagen): a sender's monthly expenses are distributed to receivers by percent. Keys with their
 * shares, a preview per month before booking, booked runs (manual or automatic) and their reversal.
 */
@Component({
  selector: 'framework-cost-center-allocations-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CostCenterSelectComponent,
    CostCentersNavComponent,
    CostCentersTenantSwitchComponent,
    FpcAlertComponent,
    FpcBoardLaneComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcLaneHeaderComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSectionColumnComponent,
    FpcSectionRowComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcFormCheckComponent,
    FpcInputGroupComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './cost-center-allocations-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './cost-center-allocations-page.component.scss',
})
export class CostCenterAllocationsPageComponent implements OnInit {
  private readonly facade = inject(CostCentersFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  /** Stable main title of the cost accounting section (the tabs name the page). */
  readonly pageTitle = $localize`:@@featureCostCenters-title:Cost accounting`;
  readonly searchCostCenterLabel = $localize`:@@featureCostCenterAssignments-typeahead:Search cost center`;
  readonly keysTitle = $localize`:@@featureCostCenterAllocations-keys:Allocation keys`;
  readonly runsTitle = $localize`:@@featureCostCenterAllocations-runs:Runs`;
  readonly addShareLabel = $localize`:@@featureCostCenterAllocations-addShare:Add receiver`;
  readonly sharePercentLabel = $localize`:@@featureCostCenterAllocations-sharePercent:Percent`;
  private readonly receiverWord = $localize`:@@featureCostCenterAllocations-receiverItem:Receiver`;
  readonly shareItemLabel = (_share: KeyForm['shares'][number], index: number): string =>
    `${this.receiverWord} ${index + 1}`;
  readonly createLabel = $localize`:@@featureCostCenterAllocations-create:New allocation key`;
  readonly editLabel = $localize`:@@featureCostCenterAllocations-edit:Edit allocation key`;
  readonly runLabel = $localize`:@@featureCostCenterAllocations-run:Allocate`;
  readonly reverseLabel = $localize`:@@featureCostCenterAllocations-reverse:Reverse`;
  readonly deleteLabel = DB_DL_DELETE;
  /** Preview figures are in the ledger currency of the allocated tenant. */
  readonly money = (value: number | null | undefined) =>
    value === null || value === undefined ? '-' : accountingMoney(value, this.preview().data?.currency);

  readonly keys = toSignal(this.facade.allocationKeys$, {
    initialValue: emptyCostCenterResource<CostCenterAllocationKey[]>(),
  });
  /** Runs are paged on the server; the key figures come from the server over every run of the scope. */
  readonly runsPaging = dbServerPaging(
    (query) =>
      this.facade.load({
        key: 'allocationRuns',
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      }),
    { url: 'r-' },
  );
  readonly runs = toSignal(this.facade.allocationRuns$, {
    initialValue: emptyCostCenterResource<CostCenterAllocationRunsPage>(),
  });
  readonly preview = toSignal(this.facade.allocationPreview$, {
    initialValue: emptyCostCenterResource<CostCenterAllocationPreview>(),
  });
  readonly options = toSignal(this.facade.options$, { initialValue: emptyCostCenterResource<CostCenterListItem[]>() });

  // ---- Key figures (all keys; runs counted on the server over the whole scope) ----

  readonly activeKeysLabel = $localize`:@@featureCostCenterAllocations-summaryActiveKeys:Active keys`;
  readonly bookedRunsLabel = $localize`:@@featureCostCenterAllocations-summaryBookedRuns:Booked runs`;
  readonly automaticRunsLabel = $localize`:@@featureCostCenterAllocations-summaryAutomaticRuns:Automatic runs`;
  readonly lastPeriodLabel = $localize`:@@featureCostCenterAllocations-summaryLastPeriod:Last allocated period`;
  readonly keysFigure = computed(() => {
    const keys = this.keys().data;

    return keys ? `${keys.filter((k) => k.active).length} / ${keys.length}` : '-';
  });
  readonly bookedRunsFigure = computed(() => {
    const runs = this.runs().data;

    return runs?.summary ? String(runs.summary.booked) : '-';
  });
  readonly automaticRunsFigure = computed(() => {
    const runs = this.runs().data;

    return runs?.summary ? String(runs.summary.automatic) : '-';
  });
  readonly lastPeriodFigure = computed(() => this.runs().data?.summary?.lastPeriod ?? '-');
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === COST_CENTERS_ALL_TENANTS);
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });

  readonly keyColumns: FpcTableColumn<CostCenterAllocationKey>[] = [
    {
      id: 'state',
      label: $localize`:@@featureCostCenterAllocations-colState:State`,
      type: 'state',
      state: (row) =>
        row.active
          ? { label: $localize`:@@featureCostCenterAllocations-active:Active`, tone: 'success' }
          : { label: $localize`:@@featureCostCenterAllocations-inactive:Inactive`, tone: 'neutral' },
    },
    {
      id: 'name',
      label: $localize`:@@featureCostCenterAllocations-colName:Name`,
      value: (row) => row.name,
      required: true,
      priority: 1,
    },
    {
      id: 'sender',
      label: $localize`:@@featureCostCenterAllocations-colSender:Sender`,
      value: (row) => `${row.sourceNumber} ${row.sourceName}`,
      priority: 1,
    },
    {
      id: 'receivers',
      label: $localize`:@@featureCostCenterAllocations-colReceivers:Receivers`,
      value: (row) => row.shares.map((s) => `${s.number ?? '?'} ${s.percent} %`).join(', '),
      priority: 2,
    },
    {
      id: 'lastPeriod',
      label: $localize`:@@featureCostCenterAllocations-colLastPeriod:Last allocated`,
      value: (row) => row.lastPeriod ?? '-',
      priority: 3,
    },
  ];
  readonly runColumns: FpcTableColumn<CostCenterAllocationRun>[] = [
    {
      id: 'state',
      label: $localize`:@@featureCostCenterAllocations-colRunState:State`,
      type: 'state',
      state: (row) =>
        row.status === 'booked'
          ? { label: $localize`:@@featureCostCenterAllocations-booked:Booked`, tone: 'success' }
          : { label: $localize`:@@featureCostCenterAllocations-reversed:Reversed`, tone: 'neutral' },
    },
    {
      id: 'period',
      label: $localize`:@@featureCostCenterAllocations-colPeriod:Period`,
      value: (row) => row.period,
      mono: true,
      required: true,
      priority: 1,
    },
    {
      id: 'key',
      label: $localize`:@@featureCostCenterAllocations-colKey:Key`,
      value: (row) => row.keyName,
      priority: 1,
    },
    {
      id: 'base',
      label: $localize`:@@featureCostCenterAllocations-colBase:Allocated`,
      value: (row) => accountingMoney(row.baseAmount, row.currency),
      align: 'end',
      priority: 1,
    },
    {
      id: 'trigger',
      label: $localize`:@@featureCostCenterAllocations-colTrigger:Trigger`,
      value: (row) =>
        row.trigger === 'automatic'
          ? $localize`:@@featureCostCenterAllocations-automatic:Automatic`
          : $localize`:@@featureCostCenterAllocations-manual:Manual`,
      priority: 3,
    },
    {
      id: 'created',
      label: $localize`:@@featureCostCenterAllocations-colCreated:Booked at`,
      value: (row) => formatBillingDateTime(row.createdAt),
      priority: 3,
    },
  ];

  readonly keyMenu = (): FpcMenuItem[] =>
    this.readOnly()
      ? [dbCopyIdItem()]
      : [
          { id: 'run', label: this.runLabel, icon: 'play' },
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
          { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
          dbCopyIdItem(),
        ];
  readonly runMenu = (row: CostCenterAllocationRun): FpcMenuItem[] => [
    ...(!this.readOnly() && row.status === 'booked'
      ? [{ id: 'reverse', label: this.reverseLabel, icon: 'arrow-counterclockwise', danger: true }]
      : []),
    dbCopyIdItem(),
  ];

  // ---- Key editor ----

  readonly keyOpen = signal(false);
  form: KeyForm = this.emptyForm();
  readonly confirmDeleteOpen = signal(false);
  readonly deleteTarget = signal<CostCenterAllocationKey | null>(null);

  // ---- Run ----

  readonly runOpen = signal(false);
  readonly runKey = signal<CostCenterAllocationKey | null>(null);
  period = costCenterPreviousPeriod();
  readonly confirmReverseOpen = signal(false);
  readonly reverseTarget = signal<CostCenterAllocationRun | null>(null);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last) {
        untracked(() => {
          if (last.kind === 'saveAllocationKey') this.keyOpen.set(false);

          if (last.kind === 'deleteAllocationKey') this.confirmDeleteOpen.set(false);

          if (last.kind === 'runAllocation') this.runOpen.set(false);

          if (last.kind === 'reverseAllocationRun') this.confirmReverseOpen.set(false);
        });
      }
    });
  }

  ngOnInit(): void {
    this.facade.clearMutation();
    this.facade.load({ key: 'options' });
    this.facade.load({ key: 'allocationKeys' });
    // Failures outside the dialogs become toasts; open dialogs show theirs inline.
    watchMutationFeedback({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
      inline: () => this.keyOpen() || this.runOpen() || this.confirmDeleteOpen() || this.confirmReverseOpen(),
    });
  }

  reload(): void {
    this.facade.load({ key: 'allocationKeys' });
    this.runsPaging.reload();
  }

  onKeyAction(row: CostCenterAllocationKey, action: string): void {
    if (action === 'run') this.openRun(row);
    else if (action === 'edit') this.openKey(row);
    else if (action === 'delete') {
      this.facade.clearMutation();
      this.deleteTarget.set(row);
      this.confirmDeleteOpen.set(true);
    }
  }

  onRunAction(row: CostCenterAllocationRun, action: string): void {
    if (action === 'reverse') {
      this.facade.clearMutation();
      this.reverseTarget.set(row);
      this.confirmReverseOpen.set(true);
    }
  }

  openKey(row?: CostCenterAllocationKey): void {
    this.facade.clearMutation();
    this.form = row
      ? {
          id: row.id,
          name: row.name,
          description: row.description ?? '',
          sourceCostCenterId: row.sourceCostCenterId,
          shares: row.shares.map((s) => ({ costCenterId: s.costCenterId, percent: s.percent })),
          active: row.active,
        }
      : this.emptyForm();
    showModal(this.keyOpen);
  }

  addShare(): void {
    this.form.shares = [...this.form.shares, { costCenterId: '', percent: '' }];
  }

  removeShare(index: number): void {
    this.form.shares = this.form.shares.filter((_, i) => i !== index);
  }

  shareTotal(): number {
    return Math.round(this.form.shares.reduce((s, x) => s + (percentValue(x.percent) || 0), 0) * 10000) / 10000;
  }

  keyValid(): boolean {
    const ids = this.form.shares.map((s) => s.costCenterId);

    return (
      this.form.name.trim().length > 0 &&
      Boolean(this.form.sourceCostCenterId) &&
      this.form.shares.length > 0 &&
      ids.every((id) => id && id !== this.form.sourceCostCenterId) &&
      new Set(ids).size === ids.length &&
      this.form.shares.every((s) => percentValue(s.percent) > 0) &&
      this.shareTotal() === 100
    );
  }

  submitKey(): void {
    if (!this.keyValid()) return;

    this.facade.mutate({
      kind: 'saveAllocationKey',
      id: this.form.id ?? undefined,
      dto: {
        name: this.form.name.trim(),
        description: this.form.description.trim() || null,
        sourceCostCenterId: this.form.sourceCostCenterId,
        shares: this.form.shares.map((s) => ({ costCenterId: s.costCenterId, percent: percentValue(s.percent) })),
        active: this.form.active,
      },
    });
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (target) this.facade.mutate({ kind: 'deleteAllocationKey', id: target.id });
  }

  openRun(row: CostCenterAllocationKey): void {
    this.facade.clearMutation();
    this.runKey.set(row);
    this.period = costCenterPreviousPeriod();
    this.loadPreview();
    showModal(this.runOpen);
  }

  loadPreview(): void {
    const key = this.runKey();

    if (key && /^\d{4}-(0[1-9]|1[0-2])$/.test(this.period)) {
      this.facade.load({ key: 'allocationPreview', keyId: key.id, period: this.period });
    }
  }

  submitRun(): void {
    const key = this.runKey();

    if (key) this.facade.mutate({ kind: 'runAllocation', keyId: key.id, period: this.period });
  }

  runReverse(): void {
    const target = this.reverseTarget();

    if (target) this.facade.mutate({ kind: 'reverseAllocationRun', id: target.id });
  }

  private emptyForm(): KeyForm {
    return {
      id: null,
      name: '',
      description: '',
      sourceCostCenterId: '',
      shares: [{ costCenterId: '', percent: 100 }],
      active: true,
    };
  }
}
