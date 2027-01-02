import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** Stands for a part of the area `profiles` in specs. */
@Component({
  selector: 'framework-supplier-select-stub',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierSelectStubComponent {
  readonly inputId = input<unknown>();
  readonly disabled = input<unknown>();
  readonly required = input<unknown>();
  readonly suppliers = input<unknown>();
  readonly selectedSupplierId = model<unknown>();

  reset(): void {
    this.selectedSupplierId.set(null);
  }
}
