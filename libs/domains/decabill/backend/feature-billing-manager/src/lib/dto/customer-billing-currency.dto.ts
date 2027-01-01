import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { IsOptional, ValidateIf } from 'class-validator';

import type { CustomerCurrencyBlocker } from '../services/customer-currency.service';

/** Body of `PUT …/currency`: the customer's billing currency; `null` (or omitted) stores the current tenant default. */
export class UpdateCustomerBillingCurrencyDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsKnownCurrency()
  currency?: string | null;
}

/** Open business that keeps the billing currency fixed (kind and count). */
export class CustomerCurrencyBlockerDto {
  reason!: CustomerCurrencyBlocker;
  count!: number;
}

/** Billing currency fields of customer profile responses. */
export class CustomerCurrencyInfoDto {
  /** Stored billing currency of the profile; `null` = tenant default (`BILLING_DEFAULT_CURRENCY`, default EUR). */
  billingCurrency!: string | null;
  /** Currency the customer is billed in (stored value ?? tenant default ?? EUR). */
  effectiveCurrency!: string;
  /** Whether the billing currency can be changed now (nothing open). */
  currencyChangeable!: boolean;
  /** What is still open (empty when changeable). */
  currencyBlockers!: CustomerCurrencyBlockerDto[];
}
