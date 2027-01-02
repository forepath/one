/** Shipments: withdrawn articles grouped into parcels with carrier and tracking number (customer and admin). */

import type { InventoryWithdrawalRequestKind } from './inventory.types';
import type { DeliveryAddressSnapshot } from './shop.types';

export type ShipmentStatus = 'open' | 'shipped' | 'delivered';

/** Delivery service that can be chosen. `other` is always possible and never listed. */
export interface ShipmentCarrier {
  /** Stored with the shipment. */
  code: string;
  /** Name of the brand, the same in every language. */
  label: string;
}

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
  /** Code of the delivery service, or `other`. */
  carrier: string | null;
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
  /** Admin only: what the carrier charged (net, controlling), its currency and explicit cost center. */
  carrierCostNet?: number | null;
  carrierCostCurrency?: string | null;
  carrierCostCenterId?: string | null;
  createdAt: string;
  updatedAt: string;
  items: ShipmentItem[];
}

/** Actual carrier cost of a shipment (any status); an empty amount clears it. */
export interface ShipmentCarrierCostDto {
  carrierCostNet: number | null;
  carrierCostCurrency?: string | null;
  carrierCostCenterId?: string | null;
}

export interface ShipmentsPage {
  items: Shipment[];
  total: number;
}

export interface ShipmentsSummary {
  open: number;
  shipped: number;
  delivered: number;
  /** Goods orders not dispatched yet (awaiting confirmation, backordered or confirmed). */
  toShip?: number;
  /** Deliveries still to arrive: `toShip` plus dispatched shipments not delivered yet. */
  awaitingDelivery?: number;
}

export interface ShipmentsListParams {
  limit?: number;
  offset?: number;
  /** Admin only. */
  status?: ShipmentStatus;
  /** Admin only. */
  search?: string;
  /** Admin only: one customer's shipments (user id, UUID v4). */
  userId?: string;
}

export interface ShipmentCarrierDataDto {
  carrier?: string | null;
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
