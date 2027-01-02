import type { InputSignal, ModelSignal, Type } from '@angular/core';

/** The part of the console's field for suppliers that others may use. */
export interface SupplierSelect {
  /** Id of the field, for its label. */
  readonly inputId: InputSignal<string>;
  /** Empty while nobody is chosen. */
  readonly selectedSupplierId: ModelSignal<string>;
  readonly disabled: InputSignal<boolean>;
  readonly required: InputSignal<boolean>;
  /** Clears the search. The choice stays. */
  reset(): void;
}

export type SupplierSelectComponent = Type<SupplierSelect>;
