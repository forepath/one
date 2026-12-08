/** Shipments: withdrawn articles grouped into parcels with carrier and tracking number (customer and admin). */

import type { InventoryWithdrawalRequestKind } from './inventory.types';
import type { DeliveryAddressSnapshot } from './shop.types';

export type ShipmentStatus = 'open' | 'shipped' | 'delivered';

export type ShipmentCarrier = 'dhl' | 'dpd' | 'gls' | 'ups' | 'hermes' | 'fedex' | 'deutsche_post' | 'other';

/** One withdrawal request in a shipment. */
export interface ShipmentItem {
  requestId: string;
  articleId: string;
  articleNumber: string;
  name: string;
  unit: string;
  quantity: number;
  kind: InventoryWithdrawalRequestKind;
  sourceLabel: string;
  articleOrderId: string | null;
  subscriptionId: string | null;
}

export interface Shipment {
  id: string;
  shipmentNumber: string;
  status: ShipmentStatus;
  userId: string;
  /** Admin responses only (null for customers). */
  customerEmail: string | null;
  deliveryAddress: DeliveryAddressSnapshot;
  carrier: ShipmentCarrier | null;
  /** Free carrier name (`other` only). */
  carrierName: string | null;
  /** Display name computed by the backend ('DHL', 'Deutsche Post', or the carrier name). */
  carrierLabel: string | null;
  trackingNumber: string | null;
  /** Computed for known carriers; stored for `other`. */
  trackingUrl: string | null;
  /** Internal note, admin only (null for customers). */
  note: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: ShipmentItem[];
}

export interface ShipmentsPage {
  items: Shipment[];
  total: number;
}

export interface ShipmentsSummary {
  open: number;
  shipped: number;
  delivered: number;
}

export interface ShipmentsListParams {
  limit?: number;
  offset?: number;
  /** Admin only. */
  status?: ShipmentStatus;
  /** Admin only. */
  search?: string;
}

export interface ShipmentCarrierDataDto {
  carrier?: ShipmentCarrier | null;
  carrierName?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  note?: string | null;
}

export interface CreateShipmentDto extends ShipmentCarrierDataDto {
  /** 1..100 accepted withdrawal requests of one customer and address. */
  requestIds: string[];
}

export interface AddShipmentRequestsDto {
  requestIds: string[];
}
