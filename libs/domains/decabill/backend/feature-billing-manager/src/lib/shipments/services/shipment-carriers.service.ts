import { shipmentCarrier, type ShipmentCarrierDefinition } from '@forepath/decabill/backend/util-contributor-host';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { Injectable, Optional } from '@nestjs/common';

import { isHttpsUrl, OTHER_CARRIER } from '../constants/shipment.constants';

interface TrackedShipment {
  carrier?: string | null;
  carrierName?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
}

/** The delivery services that contributors bring. */
@Injectable()
export class ShipmentCarriersService {
  private readonly carriers: readonly ShipmentCarrierDefinition[];

  constructor(@Optional() registrations?: RegistrationSet) {
    this.carriers = (registrations?.contributions(shipmentCarrier) ?? []).map(({ value }) => value);
  }

  list(): readonly ShipmentCarrierDefinition[] {
    return this.carriers;
  }

  isKnown(code: string): boolean {
    return code === OTHER_CARRIER || this.find(code) !== undefined;
  }

  /** Name of the delivery service. Shipments of a removed one show its code. */
  labelOf({ carrier, carrierName }: TrackedShipment): string | null {
    if (!carrier) return null;

    return carrier === OTHER_CARRIER ? carrierName?.trim() || 'Other' : (this.find(carrier)?.label ?? carrier);
  }

  /** Link for the customer. Addresses that someone entered only count with https. */
  trackingUrlOf({ carrier, trackingNumber, trackingUrl }: TrackedShipment): string | null {
    if (carrier === OTHER_CARRIER) return isHttpsUrl(trackingUrl) ? (trackingUrl?.trim() ?? null) : null;

    const number = trackingNumber?.trim();

    return (number && this.find(carrier)?.trackingUrl.replace('{number}', encodeURIComponent(number))) || null;
  }

  private find(code: string | null | undefined): ShipmentCarrierDefinition | undefined {
    return this.carriers.find((carrier) => carrier.code === code);
  }
}
