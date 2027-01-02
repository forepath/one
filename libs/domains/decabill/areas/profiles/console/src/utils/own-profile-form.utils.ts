import { toNotificationRoutingForm } from '@decabill/notifications-api';
import type { CustomerProfileResponse } from '@decabill/profiles-api';
import { consoleOutputLanguage } from '@forepath/decabill/frontend/ui-address-form';
import { DEFAULT_BILLING_CURRENCY } from '@forepath/decabill/frontend/ui-billing-format';

import type { CustomerValues } from '../types/profile-forms.types';
import type { CustomerProfileDto } from '../types/profile-requests.types';

/** A new profile starts with the language of the console. */
export function toOwnProfileForm(profile: CustomerProfileResponse | null): CustomerProfileDto {
  return {
    firstName: profile?.firstName ?? undefined,
    lastName: profile?.lastName ?? undefined,
    company: profile?.company ?? undefined,
    customerType: profile?.customerType ?? 'consumer',
    vatId: profile?.vatId ?? undefined,
    addressLine1: profile?.addressLine1 ?? undefined,
    addressLine2: profile?.addressLine2 ?? undefined,
    postalCode: profile?.postalCode ?? undefined,
    city: profile?.city ?? undefined,
    state: profile?.state ?? undefined,
    country: profile?.country?.trim() || '',
    email: profile?.email ?? undefined,
    phone: profile?.phone ?? undefined,
    buyerReference: profile?.buyerReference ?? '',
    einvoiceEndpoint: profile?.einvoiceEndpoint ?? '',
    standingOrderReference: profile?.standingOrderReference ?? '',
    orderReferenceRequired: profile?.orderReferenceRequired ?? false,
    preferredDeliveryChannel: profile?.preferredDeliveryChannel ?? 'email',
    language: profile ? (profile.language ?? null) : consoleOutputLanguage(),
  };
}

/** What is compared when somebody else has changed the profile in the meantime. */
export const toOwnProfileValues = (profile: CustomerProfileResponse): CustomerValues => {
  const { notificationRouting: _routing, ...fields } = toOwnProfileForm(profile);

  return {
    ...fields,
    routing: toNotificationRoutingForm(profile.notificationRouting),
    billingCurrency: profile.effectiveCurrency || DEFAULT_BILLING_CURRENCY,
  };
};
