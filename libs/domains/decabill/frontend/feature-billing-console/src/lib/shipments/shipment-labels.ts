import type {
  Shipment,
  ShipmentCarrier,
  ShipmentCarrierDataDto,
  ShipmentStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

/** Labels, badge tones and carrier form rules of shipments (admin and customer). */

export const SHIPMENT_STATUSES: readonly ShipmentStatus[] = ['open', 'shipped', 'delivered'];

/** Name of a delivery service. Codes of services that are not offered any more stay as they are. */
export function getShipmentCarrierLabel(
  carrier: string | null | undefined,
  carriers: readonly ShipmentCarrier[] = [],
): string {
  if (carrier === 'other') return $localize`:@@featureShipments-carrierOther:Other`;

  return carriers.find(({ code }) => code === carrier)?.label ?? carrier ?? '';
}

/** What can be chosen: the offered services, the current one even if it is not offered any more, and "Other". */
export function shipmentCarrierOptions(
  carriers: readonly ShipmentCarrier[],
  current: string,
): readonly ShipmentCarrier[] {
  const codes = carriers.map(({ code }) => code);
  const former = current && current !== 'other' && !codes.includes(current) ? [current] : [];

  return [...codes, ...former, 'other'].map((code) => ({ code, label: getShipmentCarrierLabel(code, carriers) }));
}

/** Display name of a shipment's carrier (the label of the server, else the code), empty when unset. */
export function shipmentCarrierText(shipment: Pick<Shipment, 'carrier' | 'carrierLabel' | 'carrierName'>): string {
  return shipment.carrierLabel?.trim() || shipment.carrierName?.trim() || getShipmentCarrierLabel(shipment.carrier);
}

export function getShipmentStatusLabel(status: ShipmentStatus | string | null | undefined): string {
  switch (status) {
    case 'open':
      return $localize`:@@featureShipments-statusOpen:Open`;
    case 'shipped':
      return $localize`:@@featureShipments-statusShipped:Shipped`;
    case 'delivered':
      return $localize`:@@featureShipments-statusDelivered:Delivered`;
    default:
      return status ?? '';
  }
}

export function getShipmentStatusBadgeTone(status: ShipmentStatus | string | null | undefined): FpcBadgeTone {
  switch (status) {
    case 'open':
      return 'warning';
    case 'shipped':
      return 'info';
    case 'delivered':
      return 'success';
    default:
      return 'neutral';
  }
}

const SHIPMENT_STATUS_ICONS: Record<ShipmentStatus, string> = {
  open: 'box-seam',
  shipped: 'truck',
  delivered: 'house-check',
};

export function shipmentState(status: ShipmentStatus): FpcTableState {
  return {
    label: getShipmentStatusLabel(status),
    tone: getShipmentStatusBadgeTone(status),
    icon: SHIPMENT_STATUS_ICONS[status] ?? 'box-seam',
  };
}

// ---- Carrier and tracking form ----

/** Draft of the carrier / tracking dialogs (empty strings for unset fields). */
export interface ShipmentCarrierForm {
  /** Code of the delivery service, `other`, or empty. */
  carrier: string;
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string;
  note: string;
}

export interface ShipmentCarrierFormErrors {
  carrier: string | null;
  carrierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  note: string | null;
}

export const SHIPMENT_CARRIER_NAME_MAX = 120;
export const SHIPMENT_TRACKING_NUMBER_MAX = 120;
export const SHIPMENT_TRACKING_URL_MAX = 500;
export const SHIPMENT_NOTE_MAX = 2000;
/** Same as the backend: starts with a letter or digit. */
const TRACKING_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]*$/;

export function emptyShipmentCarrierForm(): ShipmentCarrierForm {
  return { carrier: '', carrierName: '', trackingNumber: '', trackingUrl: '', note: '' };
}

export function shipmentCarrierFormFrom(shipment: Shipment | null | undefined): ShipmentCarrierForm {
  if (!shipment) return emptyShipmentCarrierForm();

  return {
    carrier: shipment.carrier ?? '',
    carrierName: shipment.carrierName ?? '',
    trackingNumber: shipment.trackingNumber ?? '',
    // Known carriers compute their link; only "other" stores one.
    trackingUrl: shipment.carrier === 'other' ? (shipment.trackingUrl ?? '') : '',
    note: shipment.note ?? '',
  };
}

/** An https link to a host with a top-level domain (the API rejects hosts like `localhost`). */
function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname;

    return url.protocol === 'https:' && host.includes('.') && !host.startsWith('.') && !host.endsWith('.');
  } catch {
    return false;
  }
}

/**
 * Field errors of the carrier form. `forShipping` adds the ship rules: a carrier is required and a tracking number
 * unless the carrier is "other". A carrier name is always required for "other".
 */
export function validateShipmentCarrierForm(
  form: ShipmentCarrierForm,
  forShipping: boolean,
): ShipmentCarrierFormErrors {
  const carrierName = form.carrierName.trim();
  const trackingNumber = form.trackingNumber.trim();
  const trackingUrl = form.trackingUrl.trim();
  const isOther = form.carrier === 'other';
  let trackingNumberError: string | null = null;

  if (trackingNumber.length > SHIPMENT_TRACKING_NUMBER_MAX) {
    trackingNumberError = $localize`:@@featureShipmentsAdmin-trackingNumberTooLong:The tracking number is too long (at most 120 characters).`;
  } else if (trackingNumber !== '' && !TRACKING_NUMBER_PATTERN.test(trackingNumber)) {
    trackingNumberError = $localize`:@@featureShipmentsAdmin-trackingNumberInvalid:Use letters, digits, spaces, hyphens and underscores only.`;
  } else if (forShipping && trackingNumber === '' && form.carrier !== '' && !isOther) {
    trackingNumberError = $localize`:@@featureShipmentsAdmin-trackingNumberRequired:Enter the tracking number.`;
  }

  return {
    carrier:
      forShipping && form.carrier === ''
        ? $localize`:@@featureShipmentsAdmin-carrierRequired:Select the delivery service.`
        : null,
    carrierName:
      isOther && carrierName === ''
        ? $localize`:@@featureShipmentsAdmin-carrierNameRequired:Enter the name of the delivery service.`
        : isOther && carrierName.length > SHIPMENT_CARRIER_NAME_MAX
          ? $localize`:@@featureShipmentsAdmin-carrierNameTooLong:The name is too long (at most 120 characters).`
          : null,
    trackingNumber: trackingNumberError,
    trackingUrl:
      isOther && trackingUrl !== '' && (trackingUrl.length > SHIPMENT_TRACKING_URL_MAX || !isHttpsUrl(trackingUrl))
        ? $localize`:@@featureShipmentsAdmin-trackingUrlInvalid:Enter an https link of at most 500 characters.`
        : null,
    note:
      form.note.length > SHIPMENT_NOTE_MAX
        ? $localize`:@@featureShipmentsAdmin-noteTooLong:The note is too long (at most 2000 characters).`
        : null,
  };
}

export function isShipmentCarrierFormValid(form: ShipmentCarrierForm, forShipping: boolean): boolean {
  return Object.values(validateShipmentCarrierForm(form, forShipping)).every((error) => error === null);
}

/** Request body of the carrier form: carrier name and tracking link only for "other", empty fields as null. */
export function shipmentCarrierDto(form: ShipmentCarrierForm): ShipmentCarrierDataDto {
  const isOther = form.carrier === 'other';

  return {
    carrier: form.carrier === '' ? null : form.carrier,
    carrierName: isOther ? form.carrierName.trim() || null : null,
    trackingNumber: form.trackingNumber.trim() || null,
    trackingUrl: isOther ? form.trackingUrl.trim() || null : null,
    note: form.note.trim() || null,
  };
}
