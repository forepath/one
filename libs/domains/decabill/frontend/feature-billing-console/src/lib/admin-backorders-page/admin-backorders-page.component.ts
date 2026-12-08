import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AdminBackordersFacade,
  isAdminBackorderRetryable,
  isAdminPlanBackorderCancellable,
  type AdminBackorderKind,
  type AdminBackorderMutationOutcome,
  type AdminBackorderRow,
  type AdminBackorderStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  fpcFormatRelative,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';

import { articleOrderState } from '../admin-article-orders-page/admin-article-orders-page.component';
import { billingLocale, formatBillingDateTime } from '../billing-format';
import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { getBackorderStatusLabel } from '../billing-status-labels';
import { dbBulkSummary, dbCopyIdItem, type DbBulkResult } from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';
import { backorderState } from '../shared/table-states';
import { getArticleOrderStatusLabel } from '../shop/shop-labels';

const BACKORDER_KINDS: readonly AdminBackorderKind[] = ['plan', 'article'];
const PLAN_STATUSES: readonly AdminBackorderStatus[] = ['pending', 'retrying', 'fulfilling', 'failed'];
const ARTICLE_STATUSES: readonly AdminBackorderStatus[] = ['backordered'];

function backorderRowState(row: AdminBackorderRow): FpcTableState {
  return row.kind === 'plan' ? backorderState(row.status) : articleOrderState('backordered');
}

/**
 * Backorders of all customers: plan backorders (waiting, retrying, failed) and backordered article orders in one
 * server-paged list, oldest first. Rows are retried, cancelled (plans) or declined (article orders) from the row menu;
 * selected rows are retried in bulk.
 */
@Component({
  selector: 'framework-admin-backorders-page',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTableCellDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-backorders-page.component.html',
})
export class AdminBackordersPageComponent implements OnInit {
  private readonly facade = inject(AdminBackordersFacade);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureShopAdmin-backorders:Backorders`;
  readonly searchPlaceholder = $localize`:@@featureBackordersAdmin-search:Search customer, plan, order number, article`;
  readonly summaryPlanWaitingLabel = $localize`:@@featureBackordersAdmin-summaryPlanWaiting:Plan backorders waiting`;
  readonly summaryPlanRetryingLabel = $localize`:@@featureBilling-backorderStatusRetrying:Retrying`;
  readonly summaryPlanFailedLabel = $localize`:@@featureBilling-backorderStatusFailed:Failed`;
  readonly summaryArticleLabel = $localize`:@@featureBackordersAdmin-summaryArticleBackordered:Article backorders`;
  readonly retryLabel = $localize`:@@featureBackordersAdmin-retryNow:Retry now`;
  readonly cancelPlanLabel = $localize`:@@featureBackordersAdmin-cancelBackorder:Cancel backorder`;
  readonly declineLabel = $localize`:@@featureShopAdmin-declineOrder:Decline order`;
  readonly kinds = BACKORDER_KINDS;

  readonly rows = toSignal(this.facade.backorders$, { initialValue: [] as AdminBackorderRow[] });
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly summary = toSignal(this.facade.summary$, { initialValue: null });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });

  /** Applied filters; the drafts live in the filter panel. */
  readonly kind = signal<AdminBackorderKind | 'all'>('all');
  readonly status = signal<AdminBackorderStatus | 'all'>('all');
  readonly filtersOpen = signal(false);
  kindDraft: AdminBackorderKind | 'all' = 'all';
  statusDraft: AdminBackorderStatus | 'all' = 'all';

  readonly filtersActive = computed(() => (this.kind() === 'all' ? 0 : 1) + (this.status() === 'all' ? 0 : 1));

  readonly paging = dbServerPaging(
    (query) => {
      const kind = this.kind();
      const status = this.status();

      this.facade.load({
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        search: query.search,
        ...(kind === 'all' ? {} : { kind }),
        ...(status === 'all' ? {} : { status }),
      });
    },
    { url: 'bo-', filters: () => [this.kind(), this.status()] },
  );

  /** Plan backorders and article orders have separate id spaces: the row id carries the kind. */
  readonly rowId = (row: AdminBackorderRow): string => `${row.kind}:${row.id}`;

  readonly selected = signal<readonly string[]>([]);
  /** Selected rows that can be retried (waiting plan backorders and backordered article orders). */
  readonly retryableSelection = computed(() => {
    const ids = new Set(this.selected());

    return this.rows().filter((row) => ids.has(this.rowId(row)) && isAdminBackorderRetryable(row));
  });

  /** Result of the last action (page-level, dismissible). */
  readonly result = signal<DbBulkResult | null>(null);

  readonly columns: FpcTableColumn<AdminBackorderRow>[] = [
    {
      id: 'status',
      label: $localize`:@@featureShopAdmin-colStatus:Status`,
      type: 'state',
      state: (row) => backorderRowState(row),
    },
    {
      id: 'type',
      label: $localize`:@@featureShop-colType:Type`,
      value: (row) => this.kindLabel(row.kind),
      priority: 2,
    },
    {
      id: 'number',
      label: $localize`:@@featureShopAdmin-colOrderNumber:Order`,
      value: (row) => row.number ?? '—',
      mono: true,
      priority: 2,
    },
    {
      id: 'customer',
      label: $localize`:@@featureShopAdmin-colCustomer:Customer`,
      value: (row) => row.customerName || row.customerEmail || '—',
      priority: 1,
    },
    {
      id: 'item',
      label: $localize`:@@featureBackordersAdmin-colItem:Item`,
      value: (row) => this.itemText(row),
      required: true,
    },
    {
      id: 'reason',
      label: $localize`:@@featureInventoryRequests-reason:Reason`,
      value: (row) => row.reason ?? '',
      priority: 3,
    },
    {
      id: 'createdAt',
      label: $localize`:@@featureShipmentsAdmin-createdAt:Created`,
      value: (row) => formatBillingDateTime(row.createdAt),
      priority: 3,
    },
    {
      id: 'waitingSince',
      label: $localize`:@@featureBackordersAdmin-colWaitingSince:Waiting since`,
      value: (row) => fpcFormatRelative(row.createdAt, billingLocale(), { absoluteAfterDays: 30, fallback: '—' }),
      priority: 1,
    },
  ];

  readonly rowMenu = (row: AdminBackorderRow): FpcMenuItem[] =>
    row.kind === 'plan'
      ? [
          ...(isAdminBackorderRetryable(row) ? [{ id: 'retry', label: this.retryLabel, icon: 'arrow-repeat' }] : []),
          ...(isAdminPlanBackorderCancellable(row)
            ? [{ id: 'cancel', label: this.cancelPlanLabel, icon: 'x-circle', danger: true, dividerBefore: true }]
            : []),
          dbCopyIdItem(),
        ]
      : [
          { id: 'retry', label: this.retryLabel, icon: 'arrow-repeat' },
          {
            id: 'open-order',
            label: $localize`:@@featureBackordersAdmin-openArticleOrder:Open article order`,
            icon: 'box-arrow-up-right',
          },
          { id: 'decline', label: this.declineLabel, icon: 'x-lg', danger: true, dividerBefore: true },
          {
            id: 'copy-number',
            label: $localize`:@@featureShopAdmin-copyOrderNumber:Copy order number`,
            icon: 'clipboard',
            dividerBefore: true,
          },
          dbCopyIdItem(),
        ];

  // ---- Dialogs ----

  readonly target = signal<AdminBackorderRow | null>(null);
  readonly cancelOpen = signal(false);
  readonly declineOpen = signal(false);
  declineNote = '';

  readonly cancelMessage = computed(() => {
    const row = this.target();

    if (!row) return null;

    const title = row.title;
    const customer = this.customerText(row);

    return $localize`:@@featureBackordersAdmin-cancelMessage:The backorder of ${title}:plan: for ${customer}:customer: is cancelled. No subscription is created.`;
  });

  readonly declineMessage = computed(() => {
    const row = this.target();

    if (!row) return null;

    const number = row.number ?? '';

    return $localize`:@@featureShopAdmin-declineArticleOrderMessage:Order ${number}:number: is declined and its reserved stock is released. Nothing was invoiced.`;
  });

  /** The row of the last single-row action (names it in the result alert). */
  private actionRow: AdminBackorderRow | null = null;

  constructor() {
    watchBillingMutationModalClose({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      open: this.cancelOpen,
      destroyRef: this.destroyRef,
    });
    watchBillingMutationModalClose({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      open: this.declineOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => (this.declineNote = ''),
    });

    this.facade.mutated$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ kind, outcome, bulk }) => {
      if (bulk) {
        this.result.set(dbBulkSummary(bulk, (row) => this.rowName(row)));
        this.selected.set([]);

        return;
      }

      const row = this.actionRow;

      if (row) this.result.set(this.outcomeResult(kind, row, outcome));
    });

    // Retries run without a dialog: their errors go to the page alert (dialogs show their own errors).
    this.facade.mutationFailed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ kind, error }) => {
      if (kind === 'retryPlan' || kind === 'retryArticle' || kind === 'bulkRetry') {
        this.result.set({ tone: 'danger', message: error });
      }
    });
  }

  ngOnInit(): void {
    this.facade.loadSummary();
  }

  onRefresh(): void {
    this.paging.reload();
    this.facade.loadSummary();
  }

  applyFilters(): void {
    this.kind.set(this.kindDraft);
    this.status.set(this.statusDraft);
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.kindDraft = 'all';
    this.statusDraft = 'all';
    this.kind.set('all');
    this.status.set('all');
  }

  /** Statuses offered in the filter (narrowed by the drafted type). */
  statusOptions(): readonly AdminBackorderStatus[] {
    if (this.kindDraft === 'plan') return PLAN_STATUSES;

    if (this.kindDraft === 'article') return ARTICLE_STATUSES;

    return [...PLAN_STATUSES, ...ARTICLE_STATUSES];
  }

  onKindDraftChange(kind: AdminBackorderKind | 'all'): void {
    this.kindDraft = kind;

    if (this.statusDraft !== 'all' && !this.statusOptions().includes(this.statusDraft)) this.statusDraft = 'all';
  }

  statusLabel(status: AdminBackorderStatus): string {
    return status === 'backordered' ? getArticleOrderStatusLabel('backordered') : getBackorderStatusLabel(status);
  }

  kindLabel(kind: AdminBackorderKind): string {
    return kind === 'plan'
      ? $localize`:@@featureShop-backorderTypePlan:Plan`
      : $localize`:@@featureBackordersAdmin-typeArticleOrder:Article order`;
  }

  /** The plan name, or the first article and how many more the order has. */
  itemText(row: AdminBackorderRow): string {
    if (row.kind === 'article' && row.itemCount > 1) {
      const first = row.title;
      const count = row.itemCount - 1;

      return $localize`:@@featureBackordersAdmin-itemAndMore:${first}:first: and ${count}:count: more`;
    }

    return row.title;
  }

  onRowAction(row: AdminBackorderRow, action: string): void {
    switch (action) {
      case 'retry':
        if (!isAdminBackorderRetryable(row)) return;

        this.result.set(null);
        this.actionRow = row;
        this.facade.mutate(
          row.kind === 'plan' ? { kind: 'retryPlan', id: row.id } : { kind: 'retryArticle', id: row.id },
        );
        break;
      case 'cancel':
        if (!isAdminPlanBackorderCancellable(row)) return;

        this.facade.clearError();
        this.target.set(row);
        showBillingModal(this.cancelOpen);
        break;
      case 'decline':
        if (row.kind !== 'article') return;

        this.facade.clearError();
        this.target.set(row);
        this.declineNote = '';
        showBillingModal(this.declineOpen);
        break;
      case 'open-order':
        if (row.number) {
          void this.router.navigate(['/administration/article-orders'], { queryParams: { 'ord-q': row.number } });
        }

        break;
      case 'copy-number':
        if (row.number) fpcCopyText(row.number);

        break;
      case 'copy-id':
        fpcCopyText(row.id);
        break;
    }
  }

  /** Bulk "Retry now": one retry per selected retryable row; each row is reported in the result alert. */
  retrySelected(): void {
    const rows = this.retryableSelection();

    if (rows.length === 0) return;

    this.result.set(null);
    this.facade.mutate({ kind: 'bulkRetry', rows });
  }

  runCancel(): void {
    const row = this.target();

    if (!row || row.kind !== 'plan') return;

    this.actionRow = row;
    this.facade.mutate({ kind: 'cancelPlan', id: row.id });
  }

  runDecline(): void {
    const row = this.target();

    if (!row || row.kind !== 'article') return;

    this.actionRow = row;
    this.facade.mutate({ kind: 'declineArticle', id: row.id, note: this.declineNote.trim() || null });
  }

  customerText(row: AdminBackorderRow): string {
    return row.customerName || row.customerEmail || '—';
  }

  /** Name of a row in result messages: the order number of an article order, else the plan name. */
  private rowName(row: AdminBackorderRow): string {
    return row.kind === 'article' && row.number ? row.number : row.title;
  }

  private outcomeResult(
    kind: string,
    row: AdminBackorderRow,
    outcome: AdminBackorderMutationOutcome | null,
  ): DbBulkResult {
    const name = this.rowName(row);
    const reason = outcome?.reason ? ` ${outcome.reason}` : '';

    switch (kind) {
      case 'retryPlan':
        return outcome?.status === 'fulfilled'
          ? {
              tone: 'success',
              message: $localize`:@@featureBackordersAdmin-planFulfilled:The backorder of ${name}:name: was fulfilled.`,
            }
          : {
              tone: 'warning',
              message:
                $localize`:@@featureBackordersAdmin-planStillWaiting:The backorder of ${name}:name: could not be fulfilled yet.` +
                reason,
            };
      case 'retryArticle':
        return outcome?.status === 'backordered'
          ? {
              tone: 'warning',
              message:
                $localize`:@@featureBackordersAdmin-articleStillShort:Order ${name}:name: is still short of stock.` +
                reason,
            }
          : {
              tone: 'success',
              message: $localize`:@@featureBackordersAdmin-articleReserved:The stock of order ${name}:name: is reserved.`,
            };
      case 'cancelPlan':
        return {
          tone: 'success',
          message: $localize`:@@featureBackordersAdmin-planCancelled:The backorder of ${name}:name: was cancelled.`,
        };
      default:
        return {
          tone: 'success',
          message: $localize`:@@featureBackordersAdmin-articleDeclined:Order ${name}:name: was declined.`,
        };
    }
  }
}
