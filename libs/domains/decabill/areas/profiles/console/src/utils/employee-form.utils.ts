import type { AdminEmployeeProfileDetail } from '@decabill/profiles-api';

import type { EmployeeProfileForm, EmployeeRateForm, EmployeeValues } from '../types/profile-forms.types';
import type { EmployeeProfileDto } from '../types/profile-requests.types';

import { toRateForm } from './employee-rate.utils';

export function emptyEmployeeForm(): EmployeeProfileDto & { userId: string } {
  return {
    userId: '',
    firstName: '',
    lastName: '',
    email: '',
    addressLine1: '',
    addressLine2: '',
    postalCode: '',
    city: '',
    state: '',
    country: '',
    phone: '',
    language: null,
  };
}

export function toEmployeeForm(full: AdminEmployeeProfileDetail): EmployeeProfileForm {
  return {
    id: full.id,
    employeeNumber: full.employeeNumber,
    firstName: full.firstName ?? '',
    lastName: full.lastName ?? '',
    email: full.email ?? '',
    addressLine1: full.addressLine1 ?? '',
    addressLine2: full.addressLine2 ?? '',
    postalCode: full.postalCode ?? '',
    city: full.city ?? '',
    state: full.state ?? '',
    country: full.country ?? '',
    phone: full.phone ?? '',
    language: full.language ?? null,
  };
}

/** What the form shows and the person can change. */
export function employeeValues(
  { id: _id, userId: _userId, employeeNumber: _employeeNumber, ...fields }: EmployeeProfileForm,
  { amount, currency, prices }: EmployeeRateForm,
): EmployeeValues {
  return { ...fields, rateAmount: String(amount ?? ''), rateCurrency: currency, ratePrices: prices };
}

export const toEmployeeValues = (profile: AdminEmployeeProfileDetail): EmployeeValues =>
  employeeValues(toEmployeeForm(profile), toRateForm(profile));
