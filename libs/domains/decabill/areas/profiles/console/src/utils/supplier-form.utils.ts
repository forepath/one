import type { AdminSupplierProfileDetail } from '@decabill/profiles-api';
import { withOptionalCountry } from '@forepath/decabill/frontend/ui-address-form';

import type { SupplierProfileForm } from '../types/profile-forms.types';
import type { SupplierProfileDto } from '../types/profile-requests.types';

export function emptySupplierForm(): SupplierProfileForm {
  return {
    firstName: '',
    lastName: '',
    company: '',
    customerType: 'business',
    vatId: '',
    email: '',
    addressLine1: '',
    addressLine2: '',
    postalCode: '',
    city: '',
    state: '',
    country: '',
    phone: '',
    defaultExpenseAccountNumber: '',
    ourCustomerNumber: '',
  };
}

export function toSupplierForm(full: AdminSupplierProfileDetail): SupplierProfileForm {
  return {
    id: full.id,
    supplierNumber: full.supplierNumber,
    datevCreditorNumber: full.datevCreditorNumber ?? null,
    firstName: full.firstName ?? '',
    lastName: full.lastName ?? '',
    company: full.company ?? '',
    customerType: full.customerType ?? 'business',
    vatId: full.vatId ?? '',
    vatIdValidationStatus: full.vatIdValidationStatus ?? 'none',
    vatIdValidatedAt: full.vatIdValidatedAt ?? null,
    email: full.email ?? '',
    addressLine1: full.addressLine1 ?? '',
    addressLine2: full.addressLine2 ?? '',
    postalCode: full.postalCode ?? '',
    city: full.city ?? '',
    state: full.state ?? '',
    country: full.country ?? '',
    phone: full.phone ?? '',
    defaultExpenseAccountNumber: full.defaultExpenseAccountNumber ?? '',
    ourCustomerNumber: full.ourCustomerNumber ?? '',
  };
}

/** What the form shows and the person can change. */
export function supplierValues({
  id: _id,
  supplierNumber: _supplierNumber,
  datevCreditorNumber: _datevCreditorNumber,
  vatIdValidationStatus: _status,
  vatIdValidatedAt: _validatedAt,
  ...fields
}: SupplierProfileForm): SupplierProfileDto {
  return fields;
}

export const toSupplierValues = (profile: AdminSupplierProfileDetail): SupplierProfileDto =>
  supplierValues(toSupplierForm(profile));

/** Empty numbers are cleared. Without accounting nobody sees the account for expenses, so it stays as it is. */
export function toSupplierRequest(form: SupplierProfileForm, hasAccounting: boolean): SupplierProfileDto {
  const { defaultExpenseAccountNumber, ourCustomerNumber, ...fields } = supplierValues(form);

  return withOptionalCountry({
    ...fields,
    ourCustomerNumber: ourCustomerNumber?.trim() || null,
    ...(hasAccounting ? { defaultExpenseAccountNumber: defaultExpenseAccountNumber?.trim() || null } : {}),
  });
}
