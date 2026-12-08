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

/** Delivery services with a known tracking page; `other` carries a free name (and optionally its own tracking URL). */
export enum ShipmentCarrier {
  DHL = 'dhl',
  DPD = 'dpd',
  GLS = 'gls',
  UPS = 'ups',
  HERMES = 'hermes',
  FEDEX = 'fedex',
  DEUTSCHE_POST = 'deutsche_post',
  OTHER = 'other',
}

export const SHIPMENT_CARRIERS: readonly ShipmentCarrier[] = Object.values(ShipmentCarrier);

const CARRIER_LABELS: Record<Exclude<ShipmentCarrier, ShipmentCarrier.OTHER>, string> = {
  [ShipmentCarrier.DHL]: 'DHL',
  [ShipmentCarrier.DPD]: 'DPD',
  [ShipmentCarrier.GLS]: 'GLS',
  [ShipmentCarrier.UPS]: 'UPS',
  [ShipmentCarrier.HERMES]: 'Hermes',
  [ShipmentCarrier.FEDEX]: 'FedEx',
  [ShipmentCarrier.DEUTSCHE_POST]: 'Deutsche Post',
};
/** Public tracking pages; `{number}` is replaced by the URL-encoded tracking number. */
const CARRIER_TRACKING_URLS: Record<Exclude<ShipmentCarrier, ShipmentCarrier.OTHER>, string> = {
  [ShipmentCarrier.DHL]: 'https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode={number}',
  [ShipmentCarrier.DPD]: 'https://tracking.dpd.de/status/de_DE/parcel/{number}',
  [ShipmentCarrier.GLS]: 'https://gls-group.com/DE/de/paketverfolgung?match={number}',
  [ShipmentCarrier.UPS]: 'https://www.ups.com/track?tracknum={number}',
  [ShipmentCarrier.HERMES]: 'https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#{number}',
  [ShipmentCarrier.FEDEX]: 'https://www.fedex.com/fedextrack/?trknbr={number}',
  [ShipmentCarrier.DEUTSCHE_POST]: 'https://www.deutschepost.de/de/s/sendungsverfolgung.html?piececode={number}',
};

export const SHIPMENT_NUMBER_PREFIX = 'SHP';
/** Requests one create / add call may carry. */
export const SHIPMENT_MAX_REQUESTS_PER_CALL = 100;
export const SHIPMENT_CARRIER_NAME_MAX_LENGTH = 120;
export const SHIPMENT_TRACKING_NUMBER_MAX_LENGTH = 120;
export const SHIPMENT_TRACKING_URL_MAX_LENGTH = 500;
export const SHIPMENT_NOTE_MAX_LENGTH = 2000;
/** Letters, digits, spaces, dashes and underscores (what carriers print on labels). */
export const SHIPMENT_TRACKING_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]*$/;

/** Display name of the delivery service ("Other" shows the entered name). */
export function shipmentCarrierLabel(
  carrier: ShipmentCarrier | string | null | undefined,
  carrierName?: string | null,
): string | null {
  if (!carrier) {
    return null;
  }

  if (carrier === ShipmentCarrier.OTHER) {
    return carrierName?.trim() || 'Other';
  }

  return CARRIER_LABELS[carrier as Exclude<ShipmentCarrier, ShipmentCarrier.OTHER>] ?? null;
}

/**
 * Tracking link for the customer: the carrier's public page for known carriers, the stored URL for `other` (only
 * `https:` links; anything else is dropped).
 */
export function shipmentTrackingUrl(
  carrier: ShipmentCarrier | string | null | undefined,
  trackingNumber: string | null | undefined,
  storedUrl?: string | null,
): string | null {
  if (carrier === ShipmentCarrier.OTHER) {
    return isHttpsUrl(storedUrl) ? storedUrl!.trim() : null;
  }

  const template = carrier ? CARRIER_TRACKING_URLS[carrier as Exclude<ShipmentCarrier, ShipmentCarrier.OTHER>] : null;
  const number = trackingNumber?.trim();

  return template && number ? template.replace('{number}', encodeURIComponent(number)) : null;
}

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
