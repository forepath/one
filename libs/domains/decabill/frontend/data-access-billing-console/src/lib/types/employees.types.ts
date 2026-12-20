import type { CustomerTrustLevel } from './billing.types';
import type { CatalogPrice } from './catalog-prices.types';

/** Editable fields of an employee profile ('' clears a field). */
export interface EmployeeProfileDto {
  firstName?: string;
  lastName?: string;
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  country?: string;
  email?: string;
  phone?: string;
  /** Preferred output language (`en`, `de`); null / '' = tenant default language. */
  language?: string | null;
  /** Internal hourly cost rate (net); `null` removes it. Admin-only HR data. */
  hourlyCostRateNet?: number | null;
  /** Currency of the rate (default: the tenant's functional currency). */
  hourlyCostRateCurrency?: string;
  /** Explicit rates in other currencies (`undefined` keeps the stored ones). */
  hourlyCostRatePrices?: CatalogPrice[];
}

export interface CreateAdminEmployeeProfileDto extends EmployeeProfileDto {
  /** Admin or manager account without an employee profile. */
  userId: string;
}

/** Own employee profile (admins and managers; read-only, shown as the employee number in admin mode). */
export interface EmployeeProfileResponse {
  id: string;
  userId: string;
  /** `EMP-000001` */
  employeeNumber: string;
  firstName?: string | null;
  lastName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  /** Preferred output language; null = tenant default language. */
  language?: string | null;
  isComplete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminEmployeeProfileListItem extends EmployeeProfileResponse {
  /** Login email of the account (null when it was deleted). */
  userEmail?: string | null;
  /** Current role of the account (null when it was deleted). */
  userRole?: string | null;
  /** The account is no longer an admin or manager, or was deleted. */
  isFormer: boolean;
  /** Internal hourly cost rate (net); null = none. */
  hourlyCostRateNet?: number | null;
  hourlyCostRateCurrency?: string | null;
  /** Stored trust snapshot (same scale and traffic light as customer profiles). */
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: string | null;
}

export interface AdminEmployeeProfileDetail extends AdminEmployeeProfileListItem {
  numberScope: string;
  customData: Record<string, string>;
  hourlyCostRatePrices?: CatalogPrice[];
}

export interface RevalueEmployeeCostsDto {
  /** YYYY-MM-DD, inclusive; omitted = from the beginning. */
  from?: string;
  /** YYYY-MM-DD, inclusive; omitted = up to today. */
  to?: string;
}

export interface RevalueEmployeeCostsResponse {
  cleared: number;
  valued: number;
}

export interface PaginatedAdminEmployeeProfilesResponse {
  items: AdminEmployeeProfileListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface AddEmployeeProfileCustomDataDto {
  key: string;
  value: string;
}

export interface UpdateEmployeeProfileCustomDataDto {
  value: string;
}
