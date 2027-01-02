import type {
  AdminEmployeeProfileDetail,
  AdminEmployeeProfileListItem,
  CurrencyPrice,
  EmployeeProfileResponse,
} from '@decabill/profiles-api';
import type { UserRecord } from '@forepath/decabill/backend/util-contributor-host';
import { isAdministrativeRole } from '@forepath/shared/backend/util-access';

import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';

import { normalizeCustomData } from './custom-data.utils';
import { isProfileComplete } from './profile-fields.utils';

export const toEmployeeProfile = (profile: EmployeeProfileEntity): EmployeeProfileResponse<Date> => ({
  id: profile.id,
  userId: profile.userId,
  employeeNumber: profile.employeeNumber,
  firstName: profile.firstName ?? null,
  lastName: profile.lastName ?? null,
  addressLine1: profile.addressLine1 ?? null,
  addressLine2: profile.addressLine2 ?? null,
  postalCode: profile.postalCode ?? null,
  city: profile.city ?? null,
  state: profile.state ?? null,
  country: profile.country ?? null,
  email: profile.email ?? null,
  phone: profile.phone ?? null,
  language: profile.language ?? null,
  isComplete: isProfileComplete(profile),
  createdAt: profile.createdAt,
  updatedAt: profile.updatedAt,
});

/** Without a user the account was deleted. */
export const toEmployeeListItem = (
  profile: EmployeeProfileEntity,
  user: UserRecord | null | undefined,
): AdminEmployeeProfileListItem<Date> => ({
  ...toEmployeeProfile(profile),
  userEmail: user?.email ?? null,
  userRole: user?.role ?? null,
  isFormer: !user || !isAdministrativeRole(user.role),
  hourlyCostRateNet: profile.hourlyCostRateNet != null ? Number(profile.hourlyCostRateNet) : null,
  hourlyCostRateCurrency: profile.hourlyCostRateCurrency ?? null,
  trustScore: profile.trustScore ?? null,
  trustLevel: profile.trustLevel ?? null,
  trustScoreUpdatedAt: profile.trustScoreUpdatedAt ?? null,
});

export const toEmployeeDetail = (
  profile: EmployeeProfileEntity,
  user: UserRecord | null,
  hourlyCostRatePrices: CurrencyPrice[],
): AdminEmployeeProfileDetail<Date> => ({
  ...toEmployeeListItem(profile, user),
  numberScope: profile.numberScope,
  customData: normalizeCustomData(profile.customData, { skipReserved: true }),
  hourlyCostRatePrices,
});
