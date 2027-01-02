import type { InputSignal, ModelSignal, Type } from '@angular/core';

/** The part of the console's field for customers that contributors may use. */
export interface CustomerSelect {
  /** Id of the field, for its label. */
  readonly inputId: InputSignal<string>;
  /** Empty while nobody is chosen. */
  readonly selectedUserId: ModelSignal<string>;
}

export type CustomerSelectComponent = Type<CustomerSelect>;
