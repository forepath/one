import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminArticleOrdersFacade,
  type ArticleOrder,
  type ArticleOrderLine,
  type ArticleOrderStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTableRowDetailDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';

import { formatBillingDateTime, formatBillingMoney } from '../billing-format';
import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { LinkedDocumentsComponent } from '../documents/linked-documents/linked-documents.component';
import { formatInventoryQuantity, inventoryRequestState } from '../inventory/inventory-labels';
import { dbCopyIdItem } from '../shared/data-list';
import { watchMutationFeedback } from '../shared/mutation-feedback';
import { dbServerPaging } from '../shared/server-paging';
import { DeliveryAddressLinesComponent } from '../shop/delivery-address-lines/delivery-address-lines.component';
import {
  formatArticleOrderWithdrawalResult,
  getArticleOrderLineShippedLabel,
  getArticleOrderLineWithdrawnLabel,
  getArticleOrderStatusBadgeTone,
  getArticleOrderStatusLabel,
  isArticleOrderWithdrawable,
} from '../shop/shop-labels';

const ARTICLE_ORDER_STATUSES: readonly ArticleOrderStatus[] = [
  'pending_confirmation',
  'backordered',
  'confirmed',
  'shipped',
  'partially_rejected',
  'declined',
  'cancelled',
  'withdrawn',
];
const STATUS_ICONS: Record<ArticleOrderStatus, string> = {
  pending_confirmation: 'hourglass-split',
  backordered: 'clock-history',
  confirmed: 'check2',
  shipped: 'truck',
  partially_rejected: 'exclamation-triangle',
  declined: 'x-circle',
  cancelled: 'slash-circle',
  withdrawn: 'box-arrow-left',
};

export function articleOrderState(status: ArticleOrderStatus): FpcTableState {
  return {
    label: getArticleOrderStatusLabel(status),
    tone: getArticleOrderStatusBadgeTone(status),
    icon: STATUS_ICONS[status],
  };
}

/**
 * Shop orders of articles (all customers): summary, status filter, server-paged list with the lines, delivery address
 * and notes in the row detail; orders that wait for confirmation are confirmed or declined from the row menu, and a
 * statutory withdrawal received outside the console is recorded for the customer until fulfilment started.
 *
 * Embedded (`embeddedUserId` set, e.g. a tab of the customer profile): one customer's orders with the same actions;
 * no page header, summary or customer column.
 */
@Component({
  selector: 'framework-admin-article-orders-page',
  standalone: true,
  imports: [
    LinkedDocumentsComponent,
    DeliveryAddressLinesComponent,
    FormsModule,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTableRowDetailDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-article-orders-page.component.html',
})
export class AdminArticleOrdersPageComponent implements OnInit {
  private readonly facade = inject(AdminArticleOrdersFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  /** Customer whose orders the page shows inside another page (profile tab); null = the routed page (all customers). */
  readonly embeddedUserId = input<string | null>(null);
  readonly embedded = computed(() => !!this.embeddedUserId());

  readonly pageTitle = $localize`:@@featureShopAdmin-articleOrdersTitle:Goods`;
  readonly searchPlaceholder = $localize`:@@featureShopAdmin-articleOrdersSearch:Search order number, customer`;
  readonly summaryTotalLabel = $localize`:@@featureShopAdmin-summaryTotal:Orders`;
  readonly summaryOpenLabel = $localize`:@@featureShopAdmin-summaryOpen:Open`;
  readonly summaryPendingLabel = $localize`:@@featureShopAdmin-summaryPending:Awaiting confirmation`;
  readonly summaryBackorderedLabel = $localize`:@@featureShopAdmin-summaryBackordered:Backordered`;
  readonly linesLabel = $localize`:@@featureShopAdmin-orderLines:Articles`;
  readonly confirmLabel = $localize`:@@featureShopAdmin-confirmOrder:Confirm order`;
  readonly declineLabel = $localize`:@@featureShopAdmin-declineOrder:Decline order`;
  readonly closeLabel = $localize`:@@featureShopAdmin-closeWithoutShipment:Close without shipment`;
  readonly withdrawLabel = $localize`:@@featureShopAdmin-withdrawForCustomer:Withdraw for customer`;
  readonly statuses = ARTICLE_ORDER_STATUSES;
  readonly statusLabel = getArticleOrderStatusLabel;

  readonly orders = toSignal(this.facade.orders$, { initialValue: [] as ArticleOrder[] });
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly deciding = toSignal(this.facade.deciding$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  /** Failed decision / withdrawal: shown in the open dialog. */
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly summary = toSignal(this.facade.summary$, { initialValue: null });

  /** Applied status filter; the draft lives in the filter panel. */
  readonly status = signal<ArticleOrderStatus | 'all'>('all');
  readonly filtersOpen = signal(false);
  statusDraft: ArticleOrderStatus | 'all' = 'all';

  readonly paging = dbServerPaging(
    (query) => {
      const status = this.status();
      const userId = this.embeddedUserId();

      this.facade.load({
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        search: query.search,
        ...(status === 'all' ? {} : { status }),
        ...(userId ? { userId } : {}),
      });
    },
    { url: 'ord-', filters: () => [this.status(), this.embeddedUserId()] },
  );

  readonly expandedId = signal<string | null>(null);

  readonly columns: FpcTableColumn<ArticleOrder>[] = [
    {
      id: 'status',
      label: $localize`:@@featureShopAdmin-colStatus:Status`,
      type: 'state',
      state: (row) => articleOrderState(row.status),
    },
    {
      id: 'number',
      label: $localize`:@@featureShopAdmin-colOrderNumber:Order`,
      value: (row) => row.orderNumber,
      required: true,
      mono: true,
    },
    {
      id: 'customer',
      label: $localize`:@@featureShopAdmin-colCustomer:Customer`,
      value: (row) => row.customerEmail ?? '',
      priority: 1,
    },
    {
      id: 'date',
      label: $localize`:@@featureShopAdmin-colDate:Ordered`,
      value: (row) => formatBillingDateTime(row.createdAt),
      priority: 2,
    },
    {
      id: 'articles',
      label: $localize`:@@featureShopAdmin-colArticles:Articles`,
      value: (row) => row.lines.map((line) => line.name).join(', '),
      priority: 3,
    },
    {
      id: 'total',
      label: $localize`:@@featureShopAdmin-colTotalNet:Total (net)`,
      value: (row) => formatBillingMoney(row.totalNet, row.currency),
      align: 'end',
    },
  ];

  /** Embedded: one customer's orders, so no customer column. */
  readonly tableColumns = computed(() =>
    this.embedded() ? this.columns.filter((column) => column.id !== 'customer') : this.columns,
  );

  // Store rows are immutable: cache per order so change detection gets the same arrays (no table re-render).
  private readonly lineColumnsCache = new WeakMap<ArticleOrder, FpcTableColumn<ArticleOrderLine>[]>();
  private readonly detailItemsCache = new WeakMap<ArticleOrder, FpcKeyValueItem[]>();

  /** Lines of an order in the row detail. */
  readonly lineColumns = (order: ArticleOrder): FpcTableColumn<ArticleOrderLine>[] => {
    let columns = this.lineColumnsCache.get(order);

    if (!columns) {
      columns = this.buildLineColumns(order);
      this.lineColumnsCache.set(order, columns);
    }

    return columns;
  };

  private readonly buildLineColumns = (order: ArticleOrder): FpcTableColumn<ArticleOrderLine>[] => [
    {
      id: 'fulfillment',
      label: $localize`:@@featureShopAdmin-colFulfillment:Fulfilment`,
      type: 'state',
      state: (line) => this.fulfillmentState(line),
    },
    {
      id: 'article',
      label: $localize`:@@featureShopAdmin-colArticle:Article`,
      value: (line) => line.name,
      required: true,
    },
    {
      id: 'articleNumber',
      label: $localize`:@@featureShopAdmin-colArticleNumber:Article number`,
      value: (line) => line.articleNumber,
      mono: true,
      priority: 2,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureShopAdmin-colQuantity:Quantity`,
      value: (line) => formatInventoryQuantity(line.quantity, line.unit),
      align: 'end',
    },
    {
      id: 'unitPrice',
      label: $localize`:@@featureShopAdmin-colUnitPrice:Unit price (net)`,
      value: (line) => formatBillingMoney(line.unitPriceNet, order.currency),
      align: 'end',
      priority: 2,
    },
    {
      id: 'lineNet',
      label: $localize`:@@featureShopAdmin-colLineNet:Amount (net)`,
      value: (line) => formatBillingMoney(line.lineNet, order.currency),
      align: 'end',
    },
  ];

  readonly rowMenu = (row: ArticleOrder): FpcMenuItem[] => [
    ...(row.status === 'pending_confirmation' ? [{ id: 'confirm', label: this.confirmLabel, icon: 'check-lg' }] : []),
    ...(row.status === 'pending_confirmation' || row.status === 'backordered'
      ? [{ id: 'decline', label: this.declineLabel, icon: 'x-lg', danger: true }]
      : []),
    ...(row.status === 'confirmed' ? [{ id: 'close', label: this.closeLabel, icon: 'box-arrow-right' }] : []),
    // Statutory withdrawal received outside the console (letter, e-mail), until fulfilment started.
    ...(isArticleOrderWithdrawable(row)
      ? [{ id: 'withdraw', label: this.withdrawLabel, icon: 'box-arrow-left', danger: true }]
      : []),
    {
      id: 'copy-number',
      label: $localize`:@@featureShopAdmin-copyOrderNumber:Copy order number`,
      icon: 'clipboard',
      dividerBefore: true,
    },
    dbCopyIdItem(),
  ];

  readonly confirmOpen = signal(false);
  readonly declineOpen = signal(false);
  readonly closeOpen = signal(false);
  readonly withdrawOpen = signal(false);
  readonly target = signal<ArticleOrder | null>(null);
  declineNote = '';
  closeNote = '';
  withdrawNote = '';
  /** What the last withdrawal did (voided invoice, credit notes, refund), shown above the table until dismissed. */
  /** The decision of the last confirm / decline / close (names its success toast). */
  private lastDecision: { kind: 'confirm' | 'decline' | 'close'; number: string } | null = null;

  readonly withdrawMessage = computed(() => {
    const order = this.target();

    if (!order) return null;

    const number = order.orderNumber;

    return $localize`:@@featureShopAdmin-withdrawArticleOrderMessage:Order ${number}:number: is withdrawn on behalf of the customer (statutory withdrawal before fulfilment started). Reserved stock is released, an open invoice is voided, and a paid invoice is credited and the payment refunded automatically.`;
  });

  readonly closeMessage = computed(() => {
    const order = this.target();

    if (!order) return null;

    const number = order.orderNumber;

    return $localize`:@@featureShopAdmin-closeArticleOrderMessage:Order ${number}:number: is marked as shipped: its articles left without a shipment, for example picked up or handed over. Every article must be withdrawn and none may wait in an open shipment.`;
  });

  readonly confirmMessage = computed(() => {
    const order = this.target();

    if (!order) return null;

    const number = order.orderNumber;

    return $localize`:@@featureShopAdmin-confirmArticleOrderMessage:Order ${number}:number: is invoiced and its articles are requested from the inventory.`;
  });

  readonly declineMessage = computed(() => {
    const order = this.target();

    if (!order) return null;

    const number = order.orderNumber;

    return $localize`:@@featureShopAdmin-declineArticleOrderMessage:Order ${number}:number: is declined and its reserved stock is released. Nothing was invoiced.`;
  });

  constructor() {
    watchBillingMutationModalClose({
      loading$: this.facade.deciding$,
      error$: this.facade.mutationError$,
      open: this.confirmOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => this.target.set(null),
    });
    watchBillingMutationModalClose({
      loading$: this.facade.deciding$,
      error$: this.facade.mutationError$,
      open: this.declineOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.target.set(null);
        this.declineNote = '';
      },
    });
    watchBillingMutationModalClose({
      loading$: this.facade.deciding$,
      error$: this.facade.mutationError$,
      open: this.closeOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.target.set(null);
        this.closeNote = '';
      },
    });
    watchBillingMutationModalClose({
      loading$: this.facade.deciding$,
      error$: this.facade.mutationError$,
      open: this.withdrawOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.target.set(null);
        this.withdrawNote = '';
      },
    });
    this.facade.withdrawn$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => this.notify.success(formatArticleOrderWithdrawalResult(response)));
    // Every decision runs from a dialog: errors stay there, successes become a toast.
    watchMutationFeedback({
      loading$: this.facade.deciding$,
      error$: this.facade.mutationError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
      success: () => this.decisionSuccessMessage(),
      inline: () => true,
    });
  }

  ngOnInit(): void {
    // The summary counts all customers: not shown embedded.
    if (!this.embedded()) this.facade.loadSummary();
  }

  onRefresh(): void {
    this.paging.reload();

    if (!this.embedded()) this.facade.loadSummary();
  }

  applyFilters(): void {
    this.status.set(this.statusDraft);
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.statusDraft = 'all';
    this.status.set('all');
  }

  toggleExpanded(order: ArticleOrder): void {
    this.expandedId.update((id) => (id === order.id ? null : order.id));
  }

  onRowAction(order: ArticleOrder, action: string): void {
    switch (action) {
      case 'confirm':
        this.target.set(order);
        this.facade.clearMutationError();
        showBillingModal(this.confirmOpen);
        break;
      case 'decline':
        this.target.set(order);
        this.declineNote = '';
        this.facade.clearMutationError();
        showBillingModal(this.declineOpen);
        break;
      case 'close':
        this.target.set(order);
        this.closeNote = '';
        this.facade.clearMutationError();
        showBillingModal(this.closeOpen);
        break;
      case 'withdraw':
        this.target.set(order);
        this.withdrawNote = '';
        this.facade.clearMutationError();
        showBillingModal(this.withdrawOpen);
        break;
      case 'copy-number':
        fpcCopyText(order.orderNumber);
        break;
      case 'copy-id':
        fpcCopyText(order.id);
        break;
    }
  }

  runConfirm(): void {
    const order = this.target();

    if (!order) return;

    this.lastDecision = { kind: 'confirm', number: order.orderNumber };
    this.facade.confirm(order.id);
  }

  runClose(): void {
    const order = this.target();

    if (!order) return;

    this.lastDecision = { kind: 'close', number: order.orderNumber };
    this.facade.close(order.id, this.closeNote.trim() || null);
  }

  runDecline(): void {
    const order = this.target();

    if (!order) return;

    this.lastDecision = { kind: 'decline', number: order.orderNumber };
    this.facade.decline(order.id, this.declineNote.trim() || null);
  }

  runWithdraw(): void {
    const order = this.target();

    if (!order) return;

    this.lastDecision = null;
    this.facade.withdraw(order.id, this.withdrawNote.trim() || null);
  }

  /** Success text of the last confirm / decline / close (withdrawals report their own result). */
  private decisionSuccessMessage(): string | null {
    const decision = this.lastDecision;

    this.lastDecision = null;

    if (!decision) return null;

    const number = decision.number;

    switch (decision.kind) {
      case 'confirm':
        return $localize`:@@featureShopAdmin-toastOrderConfirmed:Order ${number}:number: was confirmed.`;
      case 'decline':
        return $localize`:@@featureShopAdmin-toastOrderDeclined:Order ${number}:number: was declined.`;
      case 'close':
        return $localize`:@@featureShopAdmin-toastOrderClosed:Order ${number}:number: was marked as shipped.`;
    }
  }

  /** Facts of an order in the row detail (each fact its own field; the address as separate lines). */
  detailItems(order: ArticleOrder): FpcKeyValueItem[] {
    let items = this.detailItemsCache.get(order);

    if (!items) {
      items = this.buildDetailItems(order);
      this.detailItemsCache.set(order, items);
    }

    return items;
  }

  private buildDetailItems(order: ArticleOrder): FpcKeyValueItem[] {
    return [
      {
        key: 'deliveryAddress',
        label: $localize`:@@featureShopAdmin-deliveryAddress:Delivery address`,
        value: '',
      },
      {
        key: 'customerNote',
        label: $localize`:@@featureShopAdmin-customerNote:Customer note`,
        value: order.customerNote || '—',
      },
      ...(order.customerReferences?.orderReference
        ? [
            {
              key: 'customerReference',
              label: $localize`:@@featureCustomerReferences-orderReferenceNeutral:Order reference`,
              value: order.customerReferences.orderReference,
            },
          ]
        : []),
      ...(order.shippingNet !== null && order.shippingNet !== undefined
        ? [
            {
              key: 'shipping',
              label: $localize`:@@featureShopAdmin-shipping:Shipping (net)`,
              value: formatBillingMoney(order.shippingNet, order.currency),
            },
          ]
        : []),
      ...(order.decisionNote
        ? [
            {
              key: 'decisionNote',
              label: $localize`:@@featureShopAdmin-decisionNote:Decision note`,
              value: order.decisionNote,
            },
          ]
        : []),
      ...(order.backorderReason
        ? [
            {
              key: 'backorderReason',
              label: $localize`:@@featureShopAdmin-backorderReason:Backorder reason`,
              value: order.backorderReason,
            },
          ]
        : []),
      ...(order.invoiceId
        ? [
            {
              key: 'invoiceId',
              label: $localize`:@@featureShopAdmin-invoiceId:Invoice ID`,
              value: order.invoiceId,
              mono: true,
            },
          ]
        : []),
      ...(order.confirmedAt
        ? [
            {
              key: 'confirmedAt',
              label: $localize`:@@featureShopAdmin-confirmedAt:Confirmed`,
              value: formatBillingDateTime(order.confirmedAt),
            },
          ]
        : []),
      ...(order.closedAt
        ? [
            {
              key: 'closedAt',
              label: $localize`:@@featureShopAdmin-closedAt:Closed`,
              value: formatBillingDateTime(order.closedAt),
            },
          ]
        : []),
      ...(order.withdrawnAt
        ? [
            {
              key: 'withdrawnAt',
              label: $localize`:@@featureShopAdmin-withdrawnAt:Withdrawn`,
              value: formatBillingDateTime(order.withdrawnAt),
            },
          ]
        : []),
    ];
  }

  private fulfillmentState(line: ArticleOrderLine): FpcTableState {
    const status = line.fulfillmentStatus;

    // `accepted`: withdrawn from stock, not shipped yet; `shipped`: in a dispatched shipment.
    if (status === 'accepted') {
      return { label: getArticleOrderLineWithdrawnLabel(), tone: 'info', icon: 'box-arrow-up' };
    }

    if (status === 'shipped') {
      return { label: getArticleOrderLineShippedLabel(), tone: 'success', icon: 'truck' };
    }

    if (status === 'pending' || status === 'rejected' || status === 'cancelled') {
      return inventoryRequestState(status);
    }

    return {
      label: $localize`:@@featureShopAdmin-fulfillmentNotRequested:Not requested yet`,
      tone: 'neutral',
      icon: 'dash-circle',
    };
  }
}
