import {
  type ComponentRef,
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type OnInit,
  twoWayBinding,
  ViewContainerRef,
} from '@angular/core';

import { SUPPLIER_SELECT } from '../constants/profile-fields.tokens';
import type { SupplierSelect } from '../types/supplier-select.types';

/**
 * Shows the console's field for choosing a supplier:
 * `<ng-container decabillSupplierSelect inputId="supplier" [(selectedSupplierId)]="supplierId" />`.
 */
@Directive({ selector: 'ng-container[decabillSupplierSelect]', exportAs: 'decabillSupplierSelect' })
export class SupplierSelectDirective implements OnInit {
  private readonly component = inject(SUPPLIER_SELECT);
  private readonly container = inject(ViewContainerRef);
  private field: ComponentRef<SupplierSelect> | null = null;

  readonly inputId = input.required<string>();
  readonly disabled = input(false);
  readonly required = input(false);
  /** Suppliers that are loaded already, to name the choice without a search. */
  readonly suppliers = input<readonly unknown[]>([]);
  readonly selectedSupplierId = model('');

  ngOnInit(): void {
    this.field = this.container.createComponent(this.component, {
      bindings: [
        inputBinding('inputId', this.inputId),
        inputBinding('disabled', this.disabled),
        inputBinding('required', this.required),
        inputBinding('suppliers', this.suppliers),
        twoWayBinding('selectedSupplierId', this.selectedSupplierId),
      ],
    });
  }

  /** Clears the search. The choice stays. */
  reset(): void {
    this.field?.instance.reset();
  }
}
