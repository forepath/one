import type { AdminSupplierProfileDetail, AdminSupplierProfileListItem } from '@decabill/profiles-api';

import { SUPPLIER_DATA_VERSION, SUPPLIER_PROFILE_VERSION } from '../constants/profile-versions.constants';
import type { SupplierProfileEntity } from '../entities/supplier-profile.entity';

import { normalizeCustomData } from './custom-data.utils';
import { isProfileComplete } from './profile-fields.utils';

export const toSupplierListItem = (profile: SupplierProfileEntity): AdminSupplierProfileListItem<Date> => ({
  id: profile.id,
  supplierNumber: profile.supplierNumber,
  firstName: profile.firstName,
  lastName: profile.lastName,
  company: profile.company,
  email: profile.email,
  country: profile.country,
  isComplete: isProfileComplete(profile),
  trustScore: profile.trustScore ?? null,
  trustLevel: profile.trustLevel ?? null,
  trustScoreUpdatedAt: profile.trustScoreUpdatedAt ?? null,
  createdAt: profile.createdAt,
  updatedAt: profile.updatedAt,
});

export const toSupplierDetail = (
  profile: SupplierProfileEntity,
  datevCreditorNumber: number | null,
): AdminSupplierProfileDetail<Date> => ({
  ...toSupplierListItem(profile),
  numberScope: profile.numberScope,
  datevCreditorNumber,
  customerType: profile.customerType ?? undefined,
  vatId: profile.vatId,
  vatIdValidationStatus: profile.vatIdValidationStatus,
  vatIdValidatedAt: profile.vatIdValidatedAt,
  vatIdValidationSource: profile.vatIdValidationSource,
  addressLine1: profile.addressLine1,
  addressLine2: profile.addressLine2,
  postalCode: profile.postalCode,
  city: profile.city,
  state: profile.state,
  phone: profile.phone,
  defaultExpenseAccountNumber: profile.defaultExpenseAccountNumber ?? null,
  ourCustomerNumber: profile.ourCustomerNumber ?? null,
  version: SUPPLIER_PROFILE_VERSION.of(profile),
  customData: normalizeCustomData(profile.customData),
  customDataVersion: SUPPLIER_DATA_VERSION.of(profile),
});
