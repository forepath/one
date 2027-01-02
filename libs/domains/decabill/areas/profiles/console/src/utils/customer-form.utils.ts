import {
  fromNotificationRoutingForm,
  type NotificationRoutingForm,
  toNotificationRoutingForm,
} from '@decabill/notifications-api';
import type { AdminCustomerProfileDetail } from '@decabill/profiles-api';
import { consoleOutputLanguage, withOptionalCountry } from '@forepath/decabill/frontend/ui-address-form';
import { DEFAULT_BILLING_CURRENCY } from '@forepath/decabill/frontend/ui-billing-format';

import type { CustomerProfileForm, CustomerValues } from '../types/profile-forms.types';
import type { CustomerProfileDto } from '../types/profile-requests.types';

import { einvoiceSettingsPayload } from './einvoice-settings.utils';

/** A new customer starts with the language of the console. */
export function emptyCustomerForm(): CustomerProfileForm & { userId: string } {
  return {
    userId: '',
    firstName: '',
    lastName: '',
    company: '',
    customerType: 'consumer',
    vatId: '',
    email: '',
    addressLine1: '',
    addressLine2: '',
    postalCode: '',
    city: '',
    state: '',
    country: '',
    phone: '',
    einvoiceFormat: null,
    buyerReference: '',
    einvoiceEndpoint: '',
    preferredDeliveryChannel: 'email',
    language: consoleOutputLanguage(),
  };
}

export function toCustomerForm(profile: AdminCustomerProfileDetail): CustomerProfileForm {
  return {
    id: profile.id,
    customerNumber: profile.customerNumber,
    datevDebtorNumber: profile.datevDebtorNumber ?? null,
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    company: profile.company ?? '',
    customerType: profile.customerType ?? 'consumer',
    vatId: profile.vatId ?? '',
    vatIdValidationStatus: profile.vatIdValidationStatus ?? 'none',
    vatIdValidatedAt: profile.vatIdValidatedAt ?? null,
    email: profile.email ?? '',
    addressLine1: profile.addressLine1 ?? '',
    addressLine2: profile.addressLine2 ?? '',
    postalCode: profile.postalCode ?? '',
    city: profile.city ?? '',
    state: profile.state ?? '',
    country: profile.country ?? '',
    phone: profile.phone ?? '',
    einvoiceFormat: profile.einvoiceFormat ?? null,
    buyerReference: profile.buyerReference ?? '',
    einvoiceEndpoint: profile.einvoiceEndpoint ?? '',
    standingOrderReference: profile.standingOrderReference ?? '',
    orderReferenceRequired: profile.orderReferenceRequired ?? false,
    preferredDeliveryChannel: profile.preferredDeliveryChannel ?? 'email',
    language: profile.language ?? null,
  };
}

/** Only what the server takes. Its own values, such as the number, stay out. */
export function toCustomerRequest(form: CustomerProfileForm, routing: NotificationRoutingForm): CustomerProfileDto {
  const {
    id: _id,
    userId: _userId,
    customerNumber: _customerNumber,
    datevDebtorNumber: _datevDebtorNumber,
    vatIdValidationStatus: _status,
    vatIdValidatedAt: _validatedAt,
    ...profile
  } = form;

  return withOptionalCountry({
    ...profile,
    ...einvoiceSettingsPayload(profile),
    standingOrderReference: profile.standingOrderReference?.trim() || null,
    orderReferenceRequired: profile.orderReferenceRequired === true,
    notificationRouting: fromNotificationRoutingForm(routing),
  });
}

/** What the form shows and the person can change. */
export function customerValues(
  form: CustomerProfileForm,
  routing: NotificationRoutingForm,
  billingCurrency: string,
): CustomerValues {
  const {
    id: _id,
    userId: _userId,
    customerNumber: _customerNumber,
    datevDebtorNumber: _datevDebtorNumber,
    vatIdValidationStatus: _status,
    vatIdValidatedAt: _validatedAt,
    notificationRouting: _routing,
    ...fields
  } = form;

  return { ...fields, routing, billingCurrency };
}

export const toCustomerValues = (profile: AdminCustomerProfileDetail): CustomerValues =>
  customerValues(
    toCustomerForm(profile),
    toNotificationRoutingForm(profile.notificationRouting),
    profile.effectiveCurrency || DEFAULT_BILLING_CURRENCY,
  );
