/** A delivery service. */
export interface ShipmentCarrierDefinition {
  /** Shipments store it, so it never changes. At most 24 letters, digits and underscores. */
  readonly code: string;
  readonly label: string;
  /** Public page for a parcel. `{number}` becomes the encoded tracking number. */
  readonly trackingUrl: string;
}
