import type { InputSignal, OutputEmitterRef, Type } from '@angular/core';

import type { CustomerSelect } from './customer-select.types';

/** An account as the field for accounts shows it. */
export interface AccountChoice {
  readonly id: string;
  readonly email: string;
}

/** The part of the console's field for accounts that areas may use. */
export interface AccountSelect extends CustomerSelect {
  readonly required: InputSignal<boolean>;
  /** Accounts that are loaded already, to name the choice without a search. */
  readonly users: InputSignal<readonly AccountChoice[]>;
  /** Only accounts with one of these roles. */
  readonly roles: InputSignal<readonly string[] | null>;
  /** `null` when the choice was removed. */
  readonly selectedUserChange: OutputEmitterRef<AccountChoice | null>;
  reset(): void;
}

export type AccountSelectComponent = Type<AccountSelect>;
