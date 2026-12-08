import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ShipmentsFacade,
  type Shipment,
  type ShipmentItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcTableCellDirective,
  type FpcKeyValueItem,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { formatBillingDateTime } from '../billing-format';
import { showBillingModal } from '../billing-modal';
import { formatInventoryQuantity } from '../inventory/inventory-labels';
import { dbServerPaging } from '../shared/server-paging';
import { DeliveryAddressLinesComponent } from '../shop/delivery-address-lines.component';

import {
  getShipmentStatusBadgeTone,
  getShipmentStatusLabel,
  shipmentCarrierText,
  shipmentState,
} from './shipment-labels';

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
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcTableCellDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  template: `
    @if (error(); as message) {
      <fpc-alert [flush]="true" variant="danger" [message]="message" />
    }
    <fpc-data-table
      class="flex-grow-1 min-h-0"
      [ariaLabel]="shipmentsLabel"
      [columns]="columns"
      [rows]="shipments()"
      paging="server"
      [total]="total()"
      [(page)]="paging.page"
      [(pageSize)]="paging.pageSize"
      persistKey="decabill-shipments"
      [searchable]="false"
      [loading]="loading()"
      refreshable
      (refresh)="refresh()"
      [rowMenu]="rowMenu"
      (rowAction)="onRowAction($event.row, $event.item.id)"
      (rowActivate)="openDetails($event)"
      emptyIcon="truck"
      data-testid="shipments-list"
    >
      <ng-template fpcTableCell="trackingNumber" let-row>
        @if (row.trackingNumber && row.trackingUrl) {
          <a
            class="font-monospace"
            [href]="row.trackingUrl"
            target="_blank"
            rel="noopener noreferrer"
            (click)="$event.stopPropagation()"
            data-testid="shipment-tracking-link"
            >{{ row.trackingNumber }}</a
          >
        } @else if (row.trackingUrl) {
          <a
            [href]="row.trackingUrl"
            target="_blank"
            rel="noopener noreferrer"
            (click)="$event.stopPropagation()"
            i18n="@@featureShipments-trackParcel"
            >Track parcel</a
          >
        } @else {
          <span class="font-monospace">{{ row.trackingNumber ?? '' }}</span>
        }
      </ng-template>
      <span fpcDataTableEmpty>
        <fpc-empty-state
          size="sm"
          icon="truck"
          i18n-message="@@featureShipments-empty"
          message="No shipments yet. Shipped articles appear here with their tracking link."
        />
      </span>
    </fpc-data-table>

    <fpc-modal [(open)]="detailsOpen" size="lg" [title]="detailsTitle" data-testid="shipment-details-modal">
      @if (selected(); as shipment) {
        <div class="d-flex flex-column gap-3">
          <fpc-key-value-list [items]="detailItems()" [columns]="2">
            <ng-template fpcKeyValue="status">
              <fpc-badge [tone]="statusTone(shipment.status)" size="sm">{{ statusLabel(shipment.status) }}</fpc-badge>
            </ng-template>
            <ng-template fpcKeyValue="trackingNumber">
              @if (shipment.trackingNumber) {
                <span class="font-monospace">{{ shipment.trackingNumber }}</span>
              } @else {
                <span>—</span>
              }
            </ng-template>
            <ng-template fpcKeyValue="trackingUrl">
              @if (shipment.trackingUrl) {
                <a
                  [href]="shipment.trackingUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="shipment-details-tracking-link"
                  i18n="@@featureShipments-trackParcel"
                  >Track parcel</a
                >
              } @else {
                <span>—</span>
              }
            </ng-template>
            <ng-template fpcKeyValue="deliveryAddress">
              <framework-delivery-address-lines [address]="shipment.deliveryAddress" />
            </ng-template>
          </fpc-key-value-list>
          <fpc-data-table
            nested
            [ariaLabel]="articlesLabel"
            [columns]="itemColumns"
            [rows]="shipment.items"
            [rowId]="itemRowId"
            [searchable]="false"
            [showColumnChooser]="false"
            data-testid="shipment-details-items"
          />
        </div>
      }
    </fpc-modal>
  `,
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
    showBillingModal(this.detailsOpen);
  }
}
