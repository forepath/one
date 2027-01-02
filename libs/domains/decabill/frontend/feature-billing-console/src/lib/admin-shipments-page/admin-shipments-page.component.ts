import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  signal,
  type WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminShipmentsFacade,
  type AdminShipmentMutation,
  AdminShipmentsService,
  type InventoryWithdrawalRequest,
  normalizeInventoryError,
  type Shipment,
  type ShipmentCarrier,
  type ShipmentItem,
  type ShipmentStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
  FpcTableCellDirective,
  FpcTableRowDetailDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { showModal, watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';

import { CostCenterSelectComponent } from '../cost-centers/cost-center-select/cost-center-select.component';
import { formatInventoryQuantity } from '../inventory/inventory-labels';
import { CurrencySelectComponent } from '../shared/currency-select/currency-select.component';
import { dbServerPaging } from '../shared/server-paging';
import { ShipmentCarrierFieldsComponent } from '../shipments/shipment-carrier-fields/shipment-carrier-fields.component';
import {
  emptyShipmentCarrierForm,
  getShipmentStatusLabel,
  isShipmentCarrierFormValid,
  SHIPMENT_STATUSES,
  shipmentCarrierDto,
  shipmentCarrierFormFrom,
  shipmentCarrierText,
  shipmentState,
  type ShipmentCarrierForm,
} from '../shipments/shipment-labels';
import { ShipmentsNavComponent } from '../shipments/shipments-nav/shipments-nav.component';
import { DeliveryAddressLinesComponent } from '../shop/delivery-address-lines/delivery-address-lines.component';
import { getWithdrawalRequestKindLabel } from '../shop/shop-labels';

/**
 * Shipments of withdrawn articles (all customers): summary, status filter, server-paged list with the contents,
 * delivery address and carrier data in the row detail. Open shipments are edited, filled and marked shipped from the
 * row menu; shipped ones are marked delivered.
 *
 * Embedded (`embeddedUserId` set, e.g. a tab of the customer profile): one customer's shipments with the same
 * actions; no page header, navigation, summary or customer column.
 */
@Component({
  selector: 'framework-admin-shipments-page',
  standalone: true,
  imports: [
    ShipmentsNavComponent,
    CostCenterSelectComponent,
    CurrencySelectComponent,
    DeliveryAddressLinesComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSummaryBarComponent,
    FpcSummaryCardComponent,
    FpcTableCellDirective,
    FpcTableRowDetailDirective,
    ShipmentCarrierFieldsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-shipments-page.component.html',
})
export class AdminShipmentsPageComponent implements OnInit {
  private readonly facade = inject(AdminShipmentsFacade);
  private readonly notify = inject(NotifyService);
  private readonly service = inject(AdminShipmentsService);
  private readonly destroyRef = inject(DestroyRef);

  /** Customer whose shipments the page shows inside another page (profile tab); null = the routed page. */
  readonly embeddedUserId = input<string | null>(null);
  readonly embedded = computed(() => !!this.embeddedUserId());

  readonly pageTitle = $localize`:@@featureShipmentsAdmin-title:Shipments`;
  readonly searchPlaceholder = $localize`:@@featureShipmentsAdmin-search:Search shipment number, customer, tracking number`;
  readonly summaryOpenLabel = $localize`:@@featureShipmentsAdmin-summaryOpen:Open`;
  readonly summaryShippedLabel = $localize`:@@featureShipmentsAdmin-summaryShipped:Shipped`;
  readonly summaryDeliveredLabel = $localize`:@@featureShipmentsAdmin-summaryDelivered:Delivered`;
  readonly contentsLabel = $localize`:@@featureShipmentsAdmin-contents:Contents`;
  readonly candidatesLabel = $localize`:@@featureShipmentsAdmin-candidates:Withdrawn articles of this customer and address`;
  readonly editCarrierLabel = $localize`:@@featureShipmentsAdmin-editCarrier:Edit carrier and tracking`;
  readonly carrierCostLabel = $localize`:@@featureShipmentsAdmin-carrierCost:Carrier cost`;
  readonly noCostCenterLabel = $localize`:@@featureShipmentsAdmin-carrierCostCenterDefault:Cost center of the goods`;
  readonly addRequestsLabel = $localize`:@@featureShipmentsAdmin-addRequests:Add requests`;
  readonly shipLabel = $localize`:@@featureShipmentsAdmin-markShipped:Mark as shipped`;
  readonly deliverLabel = $localize`:@@featureShipmentsAdmin-markDelivered:Mark as delivered`;
  readonly deleteLabel = $localize`:@@featureShipmentsAdmin-delete:Delete shipment`;
  readonly removeLabel = $localize`:@@featureShipmentsAdmin-removeItem:Remove from shipment`;
  readonly statuses = SHIPMENT_STATUSES;
  readonly statusLabel = getShipmentStatusLabel;
  readonly kindLabel = getWithdrawalRequestKindLabel;

  readonly shipments = toSignal(this.facade.shipments$, { initialValue: [] as Shipment[] });
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly summary = toSignal(this.facade.summary$, { initialValue: null });
  readonly carriers = toSignal(this.facade.carriers$, { initialValue: [] as ShipmentCarrier[] });
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });

  /** Applied status filter; the draft lives in the filter panel. */
  readonly status = signal<ShipmentStatus | 'all'>('all');
  readonly filtersOpen = signal(false);
  statusDraft: ShipmentStatus | 'all' = 'all';

  /** `?ashp-q=SHP-…` opens the list searched for one shipment (links from the inventory requests). */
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
    { url: 'ashp-', filters: () => [this.status(), this.embeddedUserId()] },
  );

  readonly expandedId = signal<string | null>(null);

  readonly columns: FpcTableColumn<Shipment>[] = [
    {
      id: 'status',
      label: $localize`:@@featureShipmentsAdmin-colStatus:Status`,
      type: 'state',
      state: (row) => shipmentState(row.status),
    },
    {
      id: 'number',
      label: $localize`:@@featureShipmentsAdmin-colNumber:Shipment`,
      value: (row) => row.shipmentNumber,
      required: true,
      mono: true,
    },
    {
      id: 'customer',
      label: $localize`:@@featureShipmentsAdmin-colCustomer:Customer`,
      value: (row) => row.customerEmail ?? '',
      priority: 1,
    },
    {
      id: 'destination',
      label: $localize`:@@featureShipmentsAdmin-colDestination:Destination`,
      value: (row) => [row.deliveryAddress?.recipientName, row.deliveryAddress?.city].filter(Boolean).join(' '),
      priority: 2,
    },
    {
      id: 'carrier',
      label: $localize`:@@featureShipmentsAdmin-colCarrier:Delivery service`,
      value: (row) => shipmentCarrierText(row),
      priority: 2,
    },
    {
      id: 'trackingNumber',
      label: $localize`:@@featureShipmentsAdmin-colTrackingNumber:Tracking number`,
      value: (row) => row.trackingNumber ?? '',
      mono: true,
      priority: 3,
    },
    {
      id: 'items',
      label: $localize`:@@featureShipmentsAdmin-colItems:Articles`,
      value: (row) => row.items.length,
      align: 'end',
      priority: 3,
    },
    {
      id: 'shippedAt',
      label: $localize`:@@featureShipmentsAdmin-colShipped:Shipped`,
      value: (row) => (row.shippedAt ? formatBillingDateTime(row.shippedAt) : ''),
      priority: 2,
    },
  ];

  /** Embedded: one customer's shipments, so no customer column. */
  readonly tableColumns = computed(() =>
    this.embedded() ? this.columns.filter((column) => column.id !== 'customer') : this.columns,
  );

  readonly contentColumns: FpcTableColumn<ShipmentItem>[] = [
    {
      id: 'article',
      label: $localize`:@@featureShipmentsAdmin-colArticle:Article`,
      value: (item) => item.name,
      required: true,
    },
    {
      id: 'articleNumber',
      label: $localize`:@@featureShipmentsAdmin-colArticleNumber:Article number`,
      value: (item) => item.articleNumber,
      mono: true,
      priority: 2,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureShipmentsAdmin-colQuantity:Quantity`,
      value: (item) => formatInventoryQuantity(item.quantity, item.unit),
      align: 'end',
    },
    {
      id: 'source',
      label: $localize`:@@featureShipmentsAdmin-colSource:Source`,
      value: (item) => item.sourceLabel,
      priority: 1,
    },
    {
      id: 'kind',
      label: $localize`:@@featureShipmentsAdmin-colKind:Kind`,
      value: (item) => getWithdrawalRequestKindLabel(item.kind),
      priority: 2,
    },
  ];

  readonly contentRowId = (item: ShipmentItem): string => item.requestId;

  readonly candidateColumns: FpcTableColumn<InventoryWithdrawalRequest>[] = [
    {
      id: 'article',
      label: $localize`:@@featureShipmentsAdmin-colArticle:Article`,
      value: (row) => row.article.name,
      required: true,
    },
    {
      id: 'articleNumber',
      label: $localize`:@@featureShipmentsAdmin-colArticleNumber:Article number`,
      value: (row) => row.article.articleNumber,
      mono: true,
      priority: 2,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureShipmentsAdmin-colQuantity:Quantity`,
      value: (row) => formatInventoryQuantity(row.quantity, row.article.unit),
      align: 'end',
    },
    {
      id: 'source',
      label: $localize`:@@featureShipmentsAdmin-colSource:Source`,
      value: (row) => row.sourceLabel,
      priority: 1,
    },
    {
      id: 'kind',
      label: $localize`:@@featureShipmentsAdmin-colKind:Kind`,
      value: (row) => getWithdrawalRequestKindLabel(row.kind),
      priority: 3,
    },
  ];

  readonly rowMenu = (row: Shipment): FpcMenuItem[] => [
    ...(row.status === 'open'
      ? [
          { id: 'edit', label: this.editCarrierLabel, icon: 'pencil' },
          { id: 'add', label: this.addRequestsLabel, icon: 'plus-lg' },
          { id: 'ship', label: this.shipLabel, icon: 'truck' },
        ]
      : []),
    ...(row.status === 'shipped' ? [{ id: 'deliver', label: this.deliverLabel, icon: 'house-check' }] : []),
    { id: 'carrier-cost', label: this.carrierCostLabel, icon: 'cash-coin' },
    ...(row.status === 'open'
      ? [{ id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true }]
      : []),
    {
      id: 'copy-number',
      label: $localize`:@@featureShipmentsAdmin-copyNumber:Copy shipment number`,
      icon: 'clipboard',
      dividerBefore: true,
    },
    dbCopyIdItem(),
  ];

  // Store rows are immutable: cache per shipment so change detection gets the same values (no table re-render).
  private readonly contentMenuCache = new WeakMap<Shipment, ((item: ShipmentItem) => FpcMenuItem[]) | null>();
  private readonly detailItemsCache = new WeakMap<Shipment, FpcKeyValueItem[]>();

  /** Contents menu of an open shipment (remove one request); shipped contents are locked. */
  contentMenu(shipment: Shipment): ((item: ShipmentItem) => FpcMenuItem[]) | null {
    if (!this.contentMenuCache.has(shipment)) {
      this.contentMenuCache.set(
        shipment,
        shipment.status === 'open'
          ? () => [{ id: 'remove', label: this.removeLabel, icon: 'x-lg', danger: true }]
          : null,
      );
    }

    return this.contentMenuCache.get(shipment) ?? null;
  }

  // ---- Dialogs ----

  readonly target = signal<Shipment | null>(null);
  readonly carrierOpen = signal(false);
  /** Carrier cost (any status): net amount (input text), currency and an optional explicit cost center. */
  readonly costOpen = signal(false);
  readonly costForm = signal<{ amount: string; currency: string; costCenterId: string | null }>({
    amount: '',
    currency: 'EUR',
    costCenterId: null,
  });
  readonly shipOpen = signal(false);
  readonly addOpen = signal(false);
  readonly deliverOpen = signal(false);
  readonly deleteOpen = signal(false);
  readonly removeOpen = signal(false);
  readonly removeItem = signal<ShipmentItem | null>(null);
  readonly carrierForm = signal<ShipmentCarrierForm>(emptyShipmentCarrierForm());
  readonly carrierFormValid = computed(() => isShipmentCarrierFormValid(this.carrierForm(), false));
  readonly shipFormValid = computed(() => isShipmentCarrierFormValid(this.carrierForm(), true));
  readonly candidates = signal<InventoryWithdrawalRequest[]>([]);
  readonly candidatesLoading = signal(false);
  /** Loading the candidates failed: shown instead of the empty state, adding is disabled. */
  readonly candidatesError = signal<string | null>(null);
  readonly selectedCandidates = signal<readonly string[]>([]);

  readonly targetNumber = computed(() => this.target()?.shipmentNumber ?? '');

  readonly deliverMessage = computed(() => {
    const number = this.targetNumber();

    return $localize`:@@featureShipmentsAdmin-deliverMessage:Shipment ${number}:number: is marked as delivered.`;
  });

  readonly deleteMessage = computed(() => {
    const number = this.targetNumber();

    return $localize`:@@featureShipmentsAdmin-deleteMessage:Shipment ${number}:number: is deleted. Its articles can be added to another shipment.`;
  });

  readonly removeMessage = computed(() => {
    const item = this.removeItem();
    const name = item?.name ?? '';
    const number = this.targetNumber();

    return $localize`:@@featureShipmentsAdmin-removeMessage:${name}:article: is removed from shipment ${number}:number:. It can be added to another shipment.`;
  });

  /** The write this page started last (its success becomes a toast). */
  private pendingKind: AdminShipmentMutation['kind'] | null = null;

  constructor() {
    for (const open of [
      this.carrierOpen,
      this.costOpen,
      this.shipOpen,
      this.addOpen,
      this.deliverOpen,
      this.deleteOpen,
      this.removeOpen,
    ]) {
      watchMutationModalClose({
        loading$: this.facade.mutating$,
        error$: this.facade.mutationError$,
        open,
        destroyRef: this.destroyRef,
      });
    }

    // Every write runs from a dialog (errors stay there); a success of this page's write becomes a toast.
    this.facade.mutated$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ kind }) => {
      if (kind !== this.pendingKind) return;

      this.pendingKind = null;

      const message = shipmentMutationSuccessMessage(kind);

      if (message) this.notify.success(message);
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

  toggleExpanded(shipment: Shipment): void {
    this.expandedId.update((id) => (id === shipment.id ? null : shipment.id));
  }

  onRowAction(shipment: Shipment, action: string): void {
    switch (action) {
      case 'edit':
        this.openCarrierDialog(shipment, this.carrierOpen);
        break;
      case 'ship':
        this.openCarrierDialog(shipment, this.shipOpen);
        break;
      case 'add':
        this.openAddRequests(shipment);
        break;
      case 'carrier-cost':
        this.openCarrierCost(shipment);
        break;
      case 'deliver':
        this.facade.clearError();
        this.target.set(shipment);
        showModal(this.deliverOpen);
        break;
      case 'delete':
        this.facade.clearError();
        this.target.set(shipment);
        showModal(this.deleteOpen);
        break;
      case 'copy-number':
        fpcCopyText(shipment.shipmentNumber);
        break;
      case 'copy-id':
        fpcCopyText(shipment.id);
        break;
    }
  }

  onContentAction(shipment: Shipment, item: ShipmentItem, action: string): void {
    if (action !== 'remove' || shipment.status !== 'open') return;

    this.facade.clearError();
    this.target.set(shipment);
    this.removeItem.set(item);
    showModal(this.removeOpen);
  }

  private openCarrierDialog(shipment: Shipment, open: WritableSignal<boolean>): void {
    this.facade.clearError();
    this.facade.loadCarriers();
    this.target.set(shipment);
    this.carrierForm.set(shipmentCarrierFormFrom(shipment));
    showModal(open);
  }

  private openAddRequests(shipment: Shipment): void {
    this.facade.clearError();
    this.target.set(shipment);
    this.candidates.set([]);
    this.selectedCandidates.set([]);
    this.candidatesError.set(null);
    this.candidatesLoading.set(true);
    showModal(this.addOpen);
    this.service
      .listCandidates(shipment.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (candidates) => {
          this.candidates.set(candidates);
          this.candidatesLoading.set(false);
        },
        error: (error: unknown) => {
          this.candidatesError.set(normalizeInventoryError(error));
          this.candidatesLoading.set(false);
        },
      });
  }

  private openCarrierCost(shipment: Shipment): void {
    this.facade.clearError();
    this.target.set(shipment);
    this.costForm.set({
      amount:
        shipment.carrierCostNet === null || shipment.carrierCostNet === undefined
          ? ''
          : String(shipment.carrierCostNet),
      currency: shipment.carrierCostCurrency ?? 'EUR',
      costCenterId: shipment.carrierCostCenterId ?? null,
    });
    showModal(this.costOpen);
  }

  patchCostForm(patch: Partial<{ amount: string; currency: string; costCenterId: string | null }>): void {
    this.costForm.update((form) => ({ ...form, ...patch }));
  }

  /** Empty amount clears the cost; otherwise a number of at least 0 with a currency. */
  readonly costFormValid = computed(() => {
    const form = this.costForm();
    const amount = numberInputValue(form.amount);

    return form.amount.trim() === '' || (amount !== null && amount >= 0 && !!form.currency);
  });

  saveCarrierCost(): void {
    const shipment = this.target();
    const form = this.costForm();

    if (!shipment || !this.costFormValid()) return;

    const amount = form.amount.trim() === '' ? null : numberInputValue(form.amount);

    this.pendingKind = 'carrierCost';
    this.facade.mutate({
      kind: 'carrierCost',
      id: shipment.id,
      dto:
        amount === null
          ? { carrierCostNet: null }
          : { carrierCostNet: amount, carrierCostCurrency: form.currency, carrierCostCenterId: form.costCenterId },
    });
  }

  saveCarrier(): void {
    const shipment = this.target();

    if (!shipment || !this.carrierFormValid()) return;

    this.pendingKind = 'update';
    this.facade.mutate({ kind: 'update', id: shipment.id, dto: shipmentCarrierDto(this.carrierForm()) });
  }

  markShipped(): void {
    const shipment = this.target();

    if (!shipment || !this.shipFormValid()) return;

    this.pendingKind = 'ship';
    this.facade.mutate({ kind: 'ship', id: shipment.id, dto: shipmentCarrierDto(this.carrierForm()) });
  }

  addSelected(): void {
    const shipment = this.target();
    const requestIds = [...this.selectedCandidates()];

    if (!shipment || requestIds.length === 0) return;

    this.pendingKind = 'addRequests';
    this.facade.mutate({ kind: 'addRequests', id: shipment.id, requestIds });
  }

  runDeliver(): void {
    const shipment = this.target();

    if (!shipment) return;

    this.pendingKind = 'deliver';
    this.facade.mutate({ kind: 'deliver', id: shipment.id });
  }

  runDelete(): void {
    const shipment = this.target();

    if (!shipment) return;

    this.pendingKind = 'delete';
    this.facade.mutate({ kind: 'delete', id: shipment.id });
  }

  runRemove(): void {
    const shipment = this.target();
    const item = this.removeItem();

    if (!shipment || !item) return;

    this.pendingKind = 'removeRequest';
    this.facade.mutate({ kind: 'removeRequest', id: shipment.id, requestId: item.requestId });
  }

  /** Facts of a shipment in the row detail (each fact its own field; the address as separate lines). */
  detailItems(shipment: Shipment): FpcKeyValueItem[] {
    let items = this.detailItemsCache.get(shipment);

    if (!items) {
      items = this.buildDetailItems(shipment);
      this.detailItemsCache.set(shipment, items);
    }

    return items;
  }

  private buildDetailItems(shipment: Shipment): FpcKeyValueItem[] {
    return [
      {
        key: 'deliveryAddress',
        label: $localize`:@@featureShipmentsAdmin-deliveryAddress:Delivery address`,
        value: '',
      },
      {
        key: 'customer',
        label: $localize`:@@featureShipmentsAdmin-colCustomer:Customer`,
        value: shipment.customerEmail || '—',
      },
      {
        key: 'carrier',
        label: $localize`:@@featureShipmentsAdmin-colCarrier:Delivery service`,
        value: shipmentCarrierText(shipment) || '—',
      },
      {
        key: 'trackingNumber',
        label: $localize`:@@featureShipmentsAdmin-colTrackingNumber:Tracking number`,
        value: shipment.trackingNumber || '—',
        mono: true,
      },
      {
        key: 'note',
        label: $localize`:@@featureShipmentsAdmin-note:Internal note`,
        value: shipment.note || '—',
      },
      {
        key: 'carrierCost',
        label: this.carrierCostLabel,
        value:
          shipment.carrierCostNet === null || shipment.carrierCostNet === undefined
            ? '—'
            : formatBillingMoney(shipment.carrierCostNet, shipment.carrierCostCurrency ?? 'EUR'),
      },
      {
        key: 'createdAt',
        label: $localize`:@@featureShipmentsAdmin-createdAt:Created`,
        value: formatBillingDateTime(shipment.createdAt),
      },
      ...(shipment.shippedAt
        ? [
            {
              key: 'shippedAt',
              label: $localize`:@@featureShipmentsAdmin-colShipped:Shipped`,
              value: formatBillingDateTime(shipment.shippedAt),
            },
          ]
        : []),
      ...(shipment.deliveredAt
        ? [
            {
              key: 'deliveredAt',
              label: $localize`:@@featureShipmentsAdmin-deliveredAt:Delivered`,
              value: formatBillingDateTime(shipment.deliveredAt),
            },
          ]
        : []),
    ];
  }
}

/** Success toast text per shipment write. */
export function shipmentMutationSuccessMessage(kind: AdminShipmentMutation['kind']): string | null {
  switch (kind) {
    case 'update':
      return $localize`:@@featureShipmentsAdmin-toastCarrierSaved:The carrier data was saved.`;
    case 'carrierCost':
      return $localize`:@@featureShipmentsAdmin-toastCarrierCostSaved:The carrier cost was saved.`;
    case 'ship':
      return $localize`:@@featureShipmentsAdmin-toastShipped:The shipment was marked as shipped.`;
    case 'addRequests':
      return $localize`:@@featureShipmentsAdmin-toastRequestsAdded:The articles were added to the shipment.`;
    case 'removeRequest':
      return $localize`:@@featureShipmentsAdmin-toastRequestRemoved:The article was removed from the shipment.`;
    case 'deliver':
      return $localize`:@@featureShipmentsAdmin-toastDelivered:The shipment was marked as delivered.`;
    case 'delete':
      return $localize`:@@featureShipmentsAdmin-toastDeleted:The shipment was deleted.`;
    default:
      return null;
  }
}
