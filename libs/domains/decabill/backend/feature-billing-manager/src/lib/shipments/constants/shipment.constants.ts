/** Lifecycle of a shipment: collected (open), handed to the carrier (shipped), confirmed delivered (delivered). */
export enum ShipmentStatus {
  OPEN = 'open',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
}

export const SHIPMENT_STATUSES: readonly ShipmentStatus[] = Object.values(ShipmentStatus);

/** Shipments customers see (open ones are still being packed). */
export const DISPATCHED_SHIPMENT_STATUSES: readonly ShipmentStatus[] = [
  ShipmentStatus.SHIPPED,
  ShipmentStatus.DELIVERED,
];

/** A delivery service without a contributor: it has a free name and, if wanted, an own tracking address. */
export const OTHER_CARRIER = 'other';

export const SHIPMENT_NUMBER_PREFIX = 'SHP';
/** Requests one create / add call may carry. */
export const SHIPMENT_MAX_REQUESTS_PER_CALL = 100;
export const SHIPMENT_CARRIER_NAME_MAX_LENGTH = 120;
export const SHIPMENT_TRACKING_NUMBER_MAX_LENGTH = 120;
export const SHIPMENT_TRACKING_URL_MAX_LENGTH = 500;
export const SHIPMENT_NOTE_MAX_LENGTH = 2000;
/** Letters, digits, spaces, dashes and underscores (what carriers print on labels). */
export const SHIPMENT_TRACKING_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]*$/;

export function isHttpsUrl(value: string | null | undefined): boolean {
  if (!value?.trim()) {
    return false;
  }

  try {
    return new URL(value.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}
