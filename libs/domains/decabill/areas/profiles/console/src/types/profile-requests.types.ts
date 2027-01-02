import type { NotificationRoute, NotificationRouting } from '@decabill/notifications-api';
import type {
  CurrencyPrice,
  CustomerDeliveryPreference,
  CustomerReferenceKind,
  CustomerType,
  ProfileListQuery,
} from '@decabill/profiles-api';

interface ProfileAddressDto {
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  country?: string;
}

interface ProfileContactDto extends ProfileAddressDto {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
}

export interface CustomerProfileDto extends ProfileContactDto {
  company?: string;
  customerType?: CustomerType;
  vatId?: string | null;
  /** Replaces the stored one as a whole. */
  notificationRouting?: NotificationRouting | null;
  /** `null` is the default language of the tenant. */
  language?: string | null;
  preferredDeliveryChannel?: CustomerDeliveryPreference;
  /** `null` is the format of the issuer. */
  einvoiceFormat?: string | null;
  buyerReference?: string | null;
  einvoiceEndpoint?: string | null;
  standingOrderReference?: string | null;
  orderReferenceRequired?: boolean;
}

export interface CreateAdminCustomerProfileDto extends CustomerProfileDto {
  userId: string;
}

export interface SupplierProfileDto extends ProfileContactDto {
  company?: string;
  customerType?: CustomerType;
  vatId?: string | null;
  defaultExpenseAccountNumber?: string | null;
  ourCustomerNumber?: string | null;
}

/** An empty text clears a field. */
export interface EmployeeProfileDto extends ProfileContactDto {
  language?: string | null;
  /** `null` removes the rate. */
  hourlyCostRateNet?: number | null;
  hourlyCostRateCurrency?: string;
  /** Without them the stored ones stay. */
  hourlyCostRatePrices?: CurrencyPrice[];
}

export interface CreateAdminEmployeeProfileDto extends EmployeeProfileDto {
  /** Account of staff without an employee profile. */
  userId: string;
}

/** Days as `YYYY-MM-DD`, both included. Without them everything is calculated again. */
export interface RevalueEmployeeCostsDto {
  from?: string;
  to?: string;
}

export interface CustomDataEntry {
  key: string;
  value: string;
}

export interface CustomerReferenceListParams extends ProfileListQuery {
  kind?: CustomerReferenceKind;
}

export interface UpdateCustomerReferenceDto {
  issuedOn?: string | null;
  validUntil?: string | null;
  label?: string | null;
  /** `null` removes it. */
  notificationRoute?: NotificationRoute | null;
}

export interface CreateCustomerReferenceDto extends UpdateCustomerReferenceDto {
  kind: CustomerReferenceKind;
  value: string;
}

export interface AutoBillingSetupResponse {
  setupUrl: string;
}
