import type { NotificationRouteForm, NotificationRoutingForm } from '@decabill/notifications-api';
import type { VatIdValidationStatus } from '@decabill/tax-currency-api';
import type { CurrencyPriceRow } from '@forepath/decabill/frontend/util-contributor-host';

import type { CustomerProfileDto, EmployeeProfileDto, SupplierProfileDto } from './profile-requests.types';

interface StoredVatIdCheck {
  vatIdValidationStatus?: VatIdValidationStatus;
  vatIdValidatedAt?: string | null;
}

export interface CustomerProfileForm extends CustomerProfileDto, StoredVatIdCheck {
  id?: string;
  userId?: string;
  customerNumber?: string;
  datevDebtorNumber?: number | null;
}

export interface SupplierProfileForm extends SupplierProfileDto, StoredVatIdCheck {
  id?: string;
  supplierNumber?: string;
  datevCreditorNumber?: number | null;
}

export interface EmployeeProfileForm extends EmployeeProfileDto {
  id?: string;
  userId?: string;
  employeeNumber?: string;
}

/** Internal hourly rate as typed. */
export interface EmployeeRateForm {
  /** Empty without a rate. */
  amount: string | number | null;
  currency: string;
  prices: CurrencyPriceRow[];
  /** There was a rate when the form was opened, so an empty amount removes it. */
  hadRate: boolean;
}

/** What is compared when somebody else has changed the customer in the meantime. */
export interface CustomerValues extends Omit<CustomerProfileDto, 'notificationRouting'> {
  routing: NotificationRoutingForm;
  billingCurrency: string;
}

export interface EmployeeValues
  extends Omit<EmployeeProfileDto, 'hourlyCostRateNet' | 'hourlyCostRateCurrency' | 'hourlyCostRatePrices'> {
  rateAmount: string;
  rateCurrency: string;
  ratePrices: CurrencyPriceRow[];
}

/** The only part of a reference that is changed afterwards. */
export interface RouteValues {
  notificationRoute: NotificationRouteForm;
}
