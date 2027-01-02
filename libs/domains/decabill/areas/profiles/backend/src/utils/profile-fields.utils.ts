import { CustomerType } from '@decabill/profiles-api';
import { type VatIdValidationResult } from '@decabill/tax-currency-api';

import type { VatIdColumns, VatIdFields } from '../types/vat-id-fields.types';

interface ContactFields {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
}

const REQUIRED_FIELDS = ['firstName', 'lastName', 'email', 'addressLine1', 'postalCode', 'city', 'country'] as const;
const isFilled = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Name, email and postal address are there. The same for customers, suppliers and employees. */
export const isProfileComplete = (profile: ContactFields | null): boolean =>
  profile !== null && REQUIRED_FIELDS.every((field) => isFilled(profile[field]));

/** Without a choice, somebody with a company is a business. */
export function inferCustomerType(profile: {
  customerType?: CustomerType | null;
  company?: string | null;
}): CustomerType | null {
  const { customerType, company } = profile;

  if (customerType === CustomerType.BUSINESS || customerType === CustomerType.CONSUMER || customerType === null) {
    return customerType;
  }

  return isFilled(company) ? CustomerType.BUSINESS : CustomerType.CONSUMER;
}

export const toVatIdColumns = (result: VatIdValidationResult): VatIdColumns => ({
  vatId: result.vatId,
  vatIdValidationStatus: result.status,
  vatIdValidatedAt: result.validatedAt,
  vatIdValidationSource: result.source,
});

/** A new profile, or one of the fields changed on which the check depends. */
export const needsVatIdCheck = (profile: VatIdFields, previous: VatIdFields | null, patch: VatIdFields): boolean =>
  !previous ||
  (['vatId', 'country', 'customerType'] as const).some(
    (field) => field in patch && (previous[field] ?? null) !== (profile[field] ?? null),
  );
