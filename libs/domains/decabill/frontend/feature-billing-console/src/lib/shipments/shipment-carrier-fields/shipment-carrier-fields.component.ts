import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ShipmentCarrier } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import {
  SHIPMENT_CARRIER_NAME_MAX,
  SHIPMENT_NOTE_MAX,
  SHIPMENT_TRACKING_NUMBER_MAX,
  SHIPMENT_TRACKING_URL_MAX,
  shipmentCarrierOptions,
  validateShipmentCarrierForm,
  type ShipmentCarrierForm,
  type ShipmentCarrierFormErrors,
} from '../shipment-labels';

const NO_ERRORS: ShipmentCarrierFormErrors = {
  carrier: null,
  carrierName: null,
  trackingNumber: null,
  trackingUrl: null,
  note: null,
};

/**
 * Carrier, tracking number and internal note of a shipment (edit and ship dialogs). "Other" asks for the name of the
 * delivery service and an optional tracking link; known carriers build their link from the tracking number.
 */
@Component({
  selector: 'framework-shipment-carrier-fields',
  standalone: true,
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent, FpcItemCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column gap-3' },
  templateUrl: './shipment-carrier-fields.component.html',
})
export class ShipmentCarrierFieldsComponent {
  readonly form = model.required<ShipmentCarrierForm>();
  /** Ship rules: carrier required, tracking number required unless the carrier is "other". */
  readonly forShipping = input(false, { transform: booleanAttribute });
  /** Delivery services that the server offers. */
  readonly carriers = input.required<readonly ShipmentCarrier[]>();
  readonly idPrefix = input('shipment');

  readonly options = computed(() => shipmentCarrierOptions(this.carriers(), this.form().carrier));
  readonly carrierNameMax = SHIPMENT_CARRIER_NAME_MAX;
  readonly trackingNumberMax = SHIPMENT_TRACKING_NUMBER_MAX;
  readonly trackingUrlMax = SHIPMENT_TRACKING_URL_MAX;
  readonly noteMax = SHIPMENT_NOTE_MAX;
  readonly trackingNumberOptionalHint = $localize`:@@featureShipmentsAdmin-trackingNumberOptional:Optional for other delivery services (for example own delivery).`;

  /** Errors show once the administrator changed a field (the submit button is disabled meanwhile anyway). */
  readonly touched = signal(false);
  private readonly validation = computed(() => validateShipmentCarrierForm(this.form(), this.forShipping()));
  readonly errors = computed(() => (this.touched() ? this.validation() : NO_ERRORS));
  readonly trackingNumberRequired = computed(() => {
    const carrier = this.form().carrier;

    return this.forShipping() && carrier !== '' && carrier !== 'other';
  });

  patch(change: Partial<ShipmentCarrierForm>): void {
    this.touched.set(true);
    this.form.update((form) => ({ ...form, ...change }));
  }
}
