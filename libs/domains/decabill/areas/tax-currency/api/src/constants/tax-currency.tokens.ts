import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { BooksApi } from '../types/books.types';
import type { BuyerProfilesApi } from '../types/buyer-profiles.types';
import type { CurrencyUsageApi, CustomerCurrenciesInUseApi } from '../types/currency-usage.types';
import type { PaymentLimitsApi } from '../types/payment-limits.types';
import type { VatIdJobsApi } from '../types/vat-ids.types';

/** What the application answers for the area. */
export const BUYER_PROFILES = areaToken<BuyerProfilesApi>('tax-currency', 'buyer-profiles');
export const BOOKS = areaToken<BooksApi>('tax-currency', 'books');
export const CURRENCY_USAGE = areaToken<CurrencyUsageApi>('tax-currency', 'currency-usage');
export const VAT_ID_JOBS = areaToken<VatIdJobsApi>('tax-currency', 'vat-id-jobs');
export const CURRENCIES_IN_USE = areaToken<CustomerCurrenciesInUseApi>('tax-currency', 'currencies-in-use');
export const PAYMENT_LIMITS = areaToken<PaymentLimitsApi>('tax-currency', 'payment-limits');
