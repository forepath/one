import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ShipmentsFacade,
  type Shipment,
  type ShipmentItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';

import { formatInventoryQuantity } from '../../inventory/inventory-labels';
import { dbServerPaging } from '../../shared/server-paging';
import { DeliveryAddressLinesComponent } from '../../shop/delivery-address-lines/delivery-address-lines.component';
import {
  getShipmentStatusBadgeTone,
  getShipmentStatusLabel,
  shipmentCarrierText,
  shipmentState,
} from '../shipment-labels';

/**
 * Shipments tab of the Orders page (customers): shipped and delivered parcels with carrier and tracking link;
 * Details shows the delivery address and the articles.
 */
@Component({
  selector: 'framework-customer-shipments-tab',
  standalone: true,
  imports: [
    DeliveryAddressLinesComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcItemCardComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcTableCellDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  templateUrl: './customer-shipments-tab.component.html',
})
export class CustomerShipmentsTabComponent {
  private readonly facade = inject(ShipmentsFacade);

  readonly shipmentsLabel = $localize`:@@featureShipments-title:Shipments`;
  readonly detailsTitle = $localize`:@@featureShipments-detailsTitle:Shipment details`;
  readonly articlesLabel = $localize`:@@featureShipments-articles:Articles`;
  readonly statusLabel = getShipmentStatusLabel;
  readonly statusTone = getShipmentStatusBadgeTone;

  readonly shipments = toSignal(this.facade.shipments$, { initialValue: [] as Shipment[] });
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });

  /** `GET /shipments?limit&offset` (replace-page with total; the API has no search). */
  readonly paging = dbServerPaging(
    (query) =>
      this.facade.load({
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      }),
    { url: 'shp-' },
  );

  readonly columns: FpcTableColumn<Shipment>[] = [
    {
      id: 'status',
      label: $localize`:@@featureShipments-colStatus:Status`,
      type: 'state',
      state: (row) => shipmentState(row.status),
    },
    {
      id: 'number',
      label: $localize`:@@featureShipments-colNumber:Shipment`,
      value: (row) => row.shipmentNumber,
      required: true,
      mono: true,
    },
    {
      id: 'carrier',
      label: $localize`:@@featureShipments-colCarrier:Delivery service`,
      value: (row) => shipmentCarrierText(row),
      priority: 1,
    },
    {
      id: 'trackingNumber',
      label: $localize`:@@featureShipments-colTrackingNumber:Tracking number`,
      value: (row) => row.trackingNumber ?? '',
      priority: 1,
    },
    {
      id: 'shippedAt',
      label: $localize`:@@featureShipments-colShipped:Shipped`,
      value: (row) => (row.shippedAt ? formatBillingDateTime(row.shippedAt) : ''),
      priority: 2,
    },
    {
      id: 'deliveredAt',
      label: $localize`:@@featureShipments-colDelivered:Delivered`,
      value: (row) => (row.deliveredAt ? formatBillingDateTime(row.deliveredAt) : ''),
      priority: 3,
    },
    {
      id: 'items',
      label: $localize`:@@featureShipments-colItems:Articles`,
      value: (row) => row.items.length,
      align: 'end',
      priority: 2,
    },
  ];

  readonly itemColumns: FpcTableColumn<ShipmentItem>[] = [
    {
      id: 'article',
      label: $localize`:@@featureShipments-colArticle:Article`,
      value: (item) => item.name,
      required: true,
    },
    {
      id: 'articleNumber',
      label: $localize`:@@featureShipments-colArticleNumber:Article number`,
      value: (item) => item.articleNumber,
      mono: true,
      priority: 2,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureShipments-colQuantity:Quantity`,
      value: (item) => formatInventoryQuantity(item.quantity, item.unit),
      align: 'end',
    },
    {
      id: 'source',
      label: $localize`:@@featureShipments-colSource:Order`,
      value: (item) => item.sourceLabel,
      priority: 1,
    },
  ];

  readonly itemRowId = (item: ShipmentItem): string => item.requestId;

  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'details', label: $localize`:@@featureShipments-details:Details`, icon: 'info-circle' },
  ];

  readonly detailsOpen = signal(false);
  readonly selected = signal<Shipment | null>(null);

  readonly detailItems = computed((): FpcKeyValueItem[] => {
    const shipment = this.selected();

    if (!shipment) return [];

    return [
      {
        key: 'number',
        label: $localize`:@@featureShipments-colNumber:Shipment`,
        value: shipment.shipmentNumber,
        mono: true,
      },
      { key: 'status', label: $localize`:@@featureShipments-colStatus:Status`, value: '' },
      {
        key: 'carrier',
        label: $localize`:@@featureShipments-colCarrier:Delivery service`,
        value: shipmentCarrierText(shipment) || '—',
      },
      {
        key: 'trackingNumber',
        label: $localize`:@@featureShipments-colTrackingNumber:Tracking number`,
        value: '',
      },
      {
        key: 'trackingUrl',
        label: $localize`:@@featureShipments-tracking:Tracking`,
        value: '',
      },
      {
        key: 'shippedAt',
        label: $localize`:@@featureShipments-colShipped:Shipped`,
        value: shipment.shippedAt ? formatBillingDateTime(shipment.shippedAt) : '—',
      },
      {
        key: 'deliveredAt',
        label: $localize`:@@featureShipments-colDelivered:Delivered`,
        value: shipment.deliveredAt ? formatBillingDateTime(shipment.deliveredAt) : '—',
      },
      {
        key: 'deliveryAddress',
        label: $localize`:@@featureShipments-deliveryAddress:Delivery address`,
        value: '',
      },
    ];
  });

  /** Reloads the page and the summary card of the Orders page. */
  refresh(): void {
    this.paging.reload();
    this.facade.loadSummary();
  }

  onRowAction(shipment: Shipment, action: string): void {
    if (action === 'details') this.openDetails(shipment);
  }

  openDetails(shipment: Shipment): void {
    this.selected.set(shipment);
    showModal(this.detailsOpen);
  }
}
