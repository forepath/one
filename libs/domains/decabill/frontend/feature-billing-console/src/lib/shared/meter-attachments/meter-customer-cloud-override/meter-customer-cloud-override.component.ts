import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type {
  AttachedMeterResponse,
  CatalogPriceTargetType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import {
  CatalogCurrencyPricesComponent,
  type CatalogPriceRow,
  type MeterOverridePriceRows,
} from '../../catalog-currency-prices/catalog-currency-prices.component';
import {
  applyMeterCustomerCloudIncludedUsageOverride,
  applyMeterCustomerCloudPrices,
  applyMeterCustomerCloudUnitPriceOverride,
  customerCloudOverrideInput,
  customerCloudPriceRows,
} from '../meter-attachments';

/**
 * Customer cloud price set of a meter row (inside the row's expanded override fields): unit price, included usage and
 * prices in other currencies on subscriptions whose service runs in the customer's own cloud account. Empty fields
 * keep the standard values; provider-sourced meters are not charged without an own price. Edits the working copy.
 */
@Component({
  selector: 'framework-meter-customer-cloud-override',
  standalone: true,
  imports: [CatalogCurrencyPricesComponent, FpcFormControlComponent, FpcFormFieldComponent, FpcInputGroupComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meter-customer-cloud-override.component.html',
})
export class MeterCustomerCloudOverrideComponent {
  /** Working-copy row (mutated in place, like the standard override fields). */
  readonly meter = input.required<AttachedMeterResponse>();
  readonly mode = input.required<string>();
  /** Editor rows of the customer cloud currency prices (per modal and meter). */
  readonly priceRows = input.required<MeterOverridePriceRows>();
  readonly targetType = input.required<CatalogPriceTargetType>();
  readonly idPrefix = input('meterCustomerCloud');
  readonly disabled = input(false);
  /** Emits after every change of the working copy. */
  readonly changed = output<void>();

  private readonly edits = signal<{ ccPrice?: string; ccIncluded?: string }>({});

  readonly providerMeter = computed(() => this.meter().source === 'provider');

  value(field: 'ccPrice' | 'ccIncluded'): string {
    return this.edits()[field] ?? customerCloudOverrideInput(this.meter(), field);
  }

  set(field: 'ccPrice' | 'ccIncluded', value: string): void {
    this.edits.update((edits) => ({ ...edits, [field]: value }));

    if (field === 'ccPrice') applyMeterCustomerCloudUnitPriceOverride(this.meter(), value);
    else applyMeterCustomerCloudIncludedUsageOverride(this.meter(), value);

    this.changed.emit();
  }

  rows(): CatalogPriceRow[] {
    return customerCloudPriceRows(this.priceRows(), this.mode(), this.meter());
  }

  setRows(rows: CatalogPriceRow[]): void {
    this.priceRows().set(this.mode(), this.meter().meterId, rows);
    applyMeterCustomerCloudPrices(this.meter(), rows);
    this.changed.emit();
  }
}
