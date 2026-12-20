import type { CustomerType } from '../constants/customer-type.constants';
import type { CustomerDeliveryPreference } from '../constants/document-delivery.constants';
import type { NotificationRouting } from '../constants/notification-routing.constants';
import type { VatIdValidationSource, VatIdValidationStatus } from '../constants/vat-id-validation.constants';

import type { CustomerCurrencyBlockerDto } from './customer-billing-currency.dto';

export class CustomerProfileResponseDto {
  id!: string;
  userId!: string;
  customerNumber!: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  customerType?: CustomerType | null;
  vatId?: string | null;
  vatIdValidationStatus?: VatIdValidationStatus;
  vatIdValidatedAt?: Date | null;
  vatIdValidationSource?: VatIdValidationSource | null;
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  country?: string;
  email?: string;
  phone?: string;
  /** Custom notification routing by group (empty object = everything goes to `email`). */
  notificationRouting?: NotificationRouting;
  /** Preferred output language (`en`, `de`); null = tenant default language. */
  language?: string | null;
  /** `email` or `letter` (documents are also posted, in addition to the email). */
  preferredDeliveryChannel?: CustomerDeliveryPreference;
  /** Letters can be chosen: the tenant has a configured postal provider. */
  postalDeliveryAvailable?: boolean;
  einvoiceFormat?: string | null;
  buyerReference?: string | null;
  einvoiceEndpoint?: string | null;
  /** Standing order reference used on documents without an order reference of their own. */
  standingOrderReference?: string | null;
  /** Every order needs an order reference. */
  orderReferenceRequired?: boolean;
  stripeCustomerId?: string;
  autoBillingEnabled?: boolean;
  hasPaymentMethodOnFile?: boolean;
  supportsAutoPayment?: boolean;
  /** Stored billing currency; `null` = tenant default. Change it only via `PUT /customer-profile/currency`. */
  billingCurrency?: string | null;
  /** Currency the customer is billed in (stored value ?? tenant `BILLING_DEFAULT_CURRENCY` ?? EUR). */
  effectiveCurrency?: string;
  /** The billing currency can be changed now (nothing open). */
  currencyChangeable?: boolean;
  /** Open business that blocks a currency change (empty when changeable). */
  currencyBlockers?: CustomerCurrencyBlockerDto[];
  pendingOffersCount?: number;
  actionRequiredOffersCount?: number;
  createdAt!: Date;
  updatedAt!: Date;
}
