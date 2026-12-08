import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import {
  getShipmentCarrierLabel,
  SHIPMENT_CARRIERS,
  SHIPMENT_CARRIER_NAME_MAX,
  SHIPMENT_NOTE_MAX,
  SHIPMENT_TRACKING_NUMBER_MAX,
  SHIPMENT_TRACKING_URL_MAX,
  validateShipmentCarrierForm,
  type ShipmentCarrierForm,
  type ShipmentCarrierFormErrors,
} from './shipment-labels';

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
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column gap-3' },
  template: `
    <fpc-form-field
      [forId]="idPrefix() + 'Carrier'"
      i18n-label="@@featureShipmentsAdmin-carrier"
      label="Delivery service"
      [required]="forShipping()"
      [error]="errors().carrier"
    >
      <fpc-form-control
        controlType="select"
        [controlId]="idPrefix() + 'Carrier'"
        [name]="idPrefix() + 'Carrier'"
        [ngModel]="form().carrier"
        (ngModelChange)="patch({ carrier: $event })"
        [invalid]="errors().carrier !== null"
        data-testid="shipment-carrier"
      >
        <option value="" i18n="@@featureShipmentsAdmin-carrierNone">Not set</option>
        @for (carrier of carriers; track carrier) {
          <option [value]="carrier">{{ carrierLabel(carrier) }}</option>
        }
      </fpc-form-control>
    </fpc-form-field>
    @if (form().carrier === 'other') {
      <fpc-form-field
        [forId]="idPrefix() + 'CarrierName'"
        i18n-label="@@featureShipmentsAdmin-carrierName"
        label="Name of the delivery service"
        required
        [error]="errors().carrierName"
      >
        <fpc-form-control
          [controlId]="idPrefix() + 'CarrierName'"
          [name]="idPrefix() + 'CarrierName'"
          [ngModel]="form().carrierName"
          (ngModelChange)="patch({ carrierName: $event })"
          [maxLength]="carrierNameMax"
          [invalid]="errors().carrierName !== null"
          data-testid="shipment-carrier-name"
        />
      </fpc-form-field>
    }
    <fpc-form-field
      [forId]="idPrefix() + 'TrackingNumber'"
      i18n-label="@@featureShipmentsAdmin-trackingNumber"
      label="Tracking number"
      [required]="trackingNumberRequired()"
      [hint]="form().carrier === 'other' ? trackingNumberOptionalHint : null"
      [error]="errors().trackingNumber"
    >
      <fpc-form-control
        [controlId]="idPrefix() + 'TrackingNumber'"
        [name]="idPrefix() + 'TrackingNumber'"
        [ngModel]="form().trackingNumber"
        (ngModelChange)="patch({ trackingNumber: $event })"
        [maxLength]="trackingNumberMax"
        [invalid]="errors().trackingNumber !== null"
        controlClass="font-monospace"
        data-testid="shipment-tracking-number"
      />
    </fpc-form-field>
    @if (form().carrier === 'other') {
      <fpc-form-field
        [forId]="idPrefix() + 'TrackingUrl'"
        i18n-label="@@featureShipmentsAdmin-trackingUrl"
        label="Tracking link"
        i18n-hint="@@featureShipmentsAdmin-trackingUrlHint"
        hint="Optional. An https link where the customer follows the parcel."
        [error]="errors().trackingUrl"
      >
        <fpc-form-control
          inputType="url"
          [controlId]="idPrefix() + 'TrackingUrl'"
          [name]="idPrefix() + 'TrackingUrl'"
          [ngModel]="form().trackingUrl"
          (ngModelChange)="patch({ trackingUrl: $event })"
          [maxLength]="trackingUrlMax"
          [invalid]="errors().trackingUrl !== null"
          data-testid="shipment-tracking-url"
        />
      </fpc-form-field>
    }
    <fpc-form-field
      [forId]="idPrefix() + 'Note'"
      i18n-label="@@featureShipmentsAdmin-note"
      label="Internal note"
      i18n-hint="@@featureShipmentsAdmin-noteHint"
      hint="Only visible to administrators."
      [error]="errors().note"
    >
      <fpc-form-control
        controlType="textarea"
        [controlId]="idPrefix() + 'Note'"
        [name]="idPrefix() + 'Note'"
        [ngModel]="form().note"
        (ngModelChange)="patch({ note: $event })"
        [maxLength]="noteMax"
        data-testid="shipment-note"
      />
    </fpc-form-field>
  `,
})
export class ShipmentCarrierFieldsComponent {
  readonly form = model.required<ShipmentCarrierForm>();
  /** Ship rules: carrier required, tracking number required unless the carrier is "other". */
  readonly forShipping = input(false, { transform: booleanAttribute });
  readonly idPrefix = input('shipment');

  readonly carriers = SHIPMENT_CARRIERS;
  readonly carrierLabel = getShipmentCarrierLabel;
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
