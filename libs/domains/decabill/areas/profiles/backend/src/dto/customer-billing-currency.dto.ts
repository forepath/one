import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { IsOptional, ValidateIf } from 'class-validator';

/** Body of `PUT …/currency`: the customer's billing currency; `null` (or omitted) stores the current tenant default. */
export class UpdateCustomerBillingCurrencyDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsKnownCurrency()
  currency?: string | null;
}
