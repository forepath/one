import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  AdminCostCentersService,
  type CostCenterBooking,
  type CostCenterBookingsPage,
  type CostCenterBookingsParams,
  type CostCenterDirection,
  type CostCenterListItem,
  type CostCenterOrigin,
  CostCentersFacade,
  type CostCenterSourceType,
  COST_CENTER_UNASSIGNED,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  type FpcMenuItem,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';
import { firstValueFrom } from 'rxjs';

import { accountingMoney, accountingToday } from '../../accounting/accounting-ui';
import { FxNoticeComponent } from '../../shared/fx-notice/fx-notice.component';
import { dbServerPaging } from '../../shared/server-paging';
import { costCenterBookingColumns } from '../cost-center-bookings';
import { CostCenterSelectComponent } from '../cost-center-select/cost-center-select.component';
import { CostCentersNavComponent } from '../cost-centers-nav/cost-centers-nav.component';
import {
  COST_CENTERS_ALL_TENANTS,
  CostCentersTenantSwitchComponent,
} from '../cost-centers-tenant-switch/cost-centers-tenant-switch.component';
import {
  COST_CENTER_DIRECTIONS,
  COST_CENTER_ORIGINS,
  COST_CENTER_SOURCE_TYPES,
  costCenterDirectionLabel,
  costCenterOriginLabel,
  costCenterSourceLabel,
  emptyCostCenterResource,
  unassignedLabel,
} from '../cost-centers-ui';

type JournalFilters = Omit<CostCenterBookingsParams, 'search' | 'limit' | 'offset'>;

/**
 * Cost center journal: every booking (documents, accounting entries, reallocations, allocations) with filters,
 * period totals, CSV export, manual reallocations between cost centers and their reversal.
 */
@Component({
  selector: 'framework-cost-center-journal-page',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    FxNoticeComponent,
    CommonModule,
    FormsModule,
    CostCenterSelectComponent,
    CostCentersNavComponent,
    CostCentersTenantSwitchComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
  ],
  templateUrl: './cost-center-journal-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './cost-center-journal-page.component.scss',
})
export class CostCenterJournalPageComponent implements OnInit {
  private readonly facade = inject(CostCentersFacade);
  private readonly service = inject(AdminCostCentersService);
  private readonly route = inject(ActivatedRoute);
  private readonly notify = inject(NotifyService);

  /** Stable main title of the cost accounting section (the tabs name the page). */
  readonly pageTitle = $localize`:@@featureCostCenters-title:Cost accounting`;
  readonly tableTitle = $localize`:@@featureCostCenterJournal-title:Cost center journal`;
  readonly searchCostCenterLabel = $localize`:@@featureCostCenterAssignments-typeahead:Search cost center`;
  readonly searchPlaceholder = $localize`:@@featureCostCenterJournal-search:Search description or document`;
  readonly reallocateLabel = $localize`:@@featureCostCenterJournal-reallocate:Reallocate`;
  readonly exportLabel = $localize`:@@featureCostCenterJournal-export:Export CSV`;
  readonly reverseLabel = $localize`:@@featureCostCenterJournal-reverse:Reverse`;
  readonly reverseMessage = $localize`:@@featureCostCenterJournal-reverseMessage:Both bookings of the reallocation are counter-booked.`;
  readonly unassigned = COST_CENTER_UNASSIGNED;
  readonly unassignedLabel = unassignedLabel();
  readonly directions = COST_CENTER_DIRECTIONS;
  readonly sources = COST_CENTER_SOURCE_TYPES;
  readonly origins = COST_CENTER_ORIGINS;
  readonly directionLabel = costCenterDirectionLabel;
  readonly sourceLabel = costCenterSourceLabel;
  readonly originLabel = costCenterOriginLabel;

  readonly columns = costCenterBookingColumns();
  readonly options = toSignal(this.facade.options$, { initialValue: emptyCostCenterResource<CostCenterListItem[]>() });
  readonly centerOptions = computed(() =>
    [...(this.options().data ?? [])].sort((a, b) => a.number.localeCompare(b.number)),
  );
  readonly viewTenantId = toSignal(this.facade.viewTenantId$, { initialValue: null as string | null });
  readonly readOnly = computed(() => this.viewTenantId() === COST_CENTERS_ALL_TENANTS);

  // ---- Filters ----

  readonly filters = signal<JournalFilters>({});
  readonly filtersOpen = signal(false);
  readonly filtersActive = computed(
    () => Object.values(this.filters()).filter((v) => v !== undefined && v !== '').length,
  );
  draft: Required<Record<keyof JournalFilters, string>> = {
    from: '',
    to: '',
    costCenterId: '',
    direction: '',
    sourceType: '',
    origin: '',
  };

  readonly paging = dbServerPaging(
    (query) =>
      this.facade.load({
        key: 'bookings',
        params: {
          ...untracked(this.filters),
          search: query.search,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      }),
    { url: 'b-', filters: () => this.filters() },
  );
  readonly bookings = toSignal(this.facade.bookings$, {
    initialValue: emptyCostCenterResource<CostCenterBookingsPage>(),
  });

  // ---- Key figures of the current filter and search ----

  readonly bookingsCountLabel = $localize`:@@featureCostCenterJournal-summaryBookings:Bookings`;
  readonly incomeLabel = $localize`:@@featureCostCenterJournal-summaryIncome:Income`;
  readonly expenseLabel = $localize`:@@featureCostCenterJournal-summaryExpense:Expense`;
  readonly resultLabel = $localize`:@@featureCostCenterJournal-summaryResult:Result`;
  readonly bookingsCount = computed(() => {
    const page = this.bookings().data;

    return page ? String(page.total) : '-';
  });
  readonly result = computed(() => {
    const page = this.bookings().data;

    return page ? page.income - page.expense : null;
  });
  /** Reallocations are booked in the ledger currency of the viewed tenant. */
  readonly amountHint = computed(() => {
    const currency = this.bookings().data?.tenantCurrency;

    return currency ? $localize`:@@featureCostCenterJournal-amountCurrency:In ${currency}:currency:` : null;
  });
  readonly money = (value: number | null | undefined) =>
    value === null || value === undefined ? '-' : accountingMoney(value, this.bookings().data?.currency);

  readonly rowMenu = (row: CostCenterBooking): FpcMenuItem[] => [
    ...(!this.readOnly() && row.sourceType === 'reallocation' && !row.reversed && row.groupId
      ? [{ id: 'reverse', label: this.reverseLabel, icon: 'arrow-counterclockwise', danger: true }]
      : []),
    dbCopyIdItem(),
  ];

  // ---- Reallocation ----

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly lastMutation = toSignal(this.facade.lastMutation$, { initialValue: null });
  readonly reallocateOpen = signal(false);
  reallocation = {
    date: accountingToday(),
    fromCostCenterId: '',
    toCostCenterId: '',
    direction: 'expense' as CostCenterDirection,
    amount: '' as number | string,
    description: '',
  };
  readonly reverseTarget = signal<CostCenterBooking | null>(null);
  readonly confirmReverseOpen = signal(false);
  readonly exporting = signal(false);

  constructor() {
    effect(() => {
      const last = this.lastMutation();

      if (last) {
        untracked(() => {
          if (last.kind === 'reallocate') this.reallocateOpen.set(false);

          if (last.kind === 'reverseReallocation') this.confirmReverseOpen.set(false);
        });
      }
    });
  }

  ngOnInit(): void {
    this.facade.clearMutation();
    this.facade.load({ key: 'options' });

    const params = this.route.snapshot.queryParamMap;
    const costCenterId = params.get('costCenterId') ?? '';
    const sourceType = params.get('sourceType') ?? '';

    if (costCenterId || sourceType) {
      this.draft.costCenterId = costCenterId;
      this.draft.sourceType = sourceType;
      this.applyFilters();
    }
  }

  applyFilters(): void {
    const d = this.draft;

    this.filters.set({
      from: d.from || undefined,
      to: d.to || undefined,
      costCenterId: d.costCenterId || undefined,
      direction: (d.direction || undefined) as CostCenterDirection | undefined,
      sourceType: (d.sourceType || undefined) as CostCenterSourceType | undefined,
      origin: (d.origin || undefined) as CostCenterOrigin | undefined,
    });
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.draft = { from: '', to: '', costCenterId: '', direction: '', sourceType: '', origin: '' };
    this.filters.set({});
  }

  onRowAction(row: CostCenterBooking, action: string): void {
    if (action === 'reverse') {
      this.facade.clearMutation();
      this.reverseTarget.set(row);
      this.confirmReverseOpen.set(true);
    }
  }

  runReverse(): void {
    const groupId = this.reverseTarget()?.groupId;

    if (groupId) this.facade.mutate({ kind: 'reverseReallocation', groupId });
  }

  openReallocate(): void {
    this.facade.clearMutation();
    this.reallocation = {
      date: accountingToday(),
      fromCostCenterId: '',
      toCostCenterId: '',
      direction: 'expense',
      amount: '',
      description: '',
    };
    showModal(this.reallocateOpen);
  }

  reallocationAmount(): number {
    const raw = this.reallocation.amount;
    const n = typeof raw === 'string' ? Number(raw.replace(',', '.')) : raw;

    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }

  reallocationValid(): boolean {
    const r = this.reallocation;

    return (
      Boolean(r.date) &&
      Boolean(r.fromCostCenterId) &&
      Boolean(r.toCostCenterId) &&
      r.fromCostCenterId !== r.toCostCenterId &&
      this.reallocationAmount() > 0 &&
      r.description.trim().length > 0
    );
  }

  submitReallocation(): void {
    if (!this.reallocationValid()) return;

    const r = this.reallocation;

    this.facade.mutate({
      kind: 'reallocate',
      dto: {
        date: r.date,
        fromCostCenterId: r.fromCostCenterId,
        toCostCenterId: r.toCostCenterId,
        direction: r.direction,
        amount: this.reallocationAmount(),
        description: r.description.trim(),
      },
    });
  }

  async exportCsv(): Promise<void> {
    this.exporting.set(true);

    try {
      const blob = await firstValueFrom(
        this.service.exportBookings(
          { ...this.filters(), search: this.paging.search().trim() || undefined },
          this.viewTenantId() ?? undefined,
        ),
      );

      saveFile(blob, `cost-center-journal-${accountingToday()}.csv`);
    } catch {
      this.notify.error($localize`:@@featureCostCenterJournal-exportFailed:The export could not be created.`);
    } finally {
      this.exporting.set(false);
    }
  }
}
