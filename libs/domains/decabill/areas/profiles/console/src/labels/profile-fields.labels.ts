import type { NotificationRouteForm } from '@decabill/notifications-api';
import type { CurrencyPriceRow } from '@forepath/decabill/frontend/util-contributor-host';
import type { FpcConflictRow } from '@forepath/shared/frontend/ui-components';

import { getCustomerTypeLabel } from './profile-states.labels';

const FIELDS: Readonly<Record<string, string>> = {
  firstName: $localize`:@@featureAdminProfiles-firstName:First name`,
  lastName: $localize`:@@featureAdminProfiles-lastName:Last name`,
  company: $localize`:@@featureAdminProfiles-company:Company`,
  customerType: $localize`:@@featureAdminProfiles-customerType:Customer type`,
  vatId: $localize`:@@featureAdminProfiles-vatId:VAT ID`,
  email: $localize`:@@featureAdminProfiles-email:Email`,
  phone: $localize`:@@featureAdminProfiles-phone:Phone`,
  addressLine1: $localize`:@@featureAdminProfiles-addressLine1:Address line 1`,
  addressLine2: $localize`:@@featureAdminProfiles-addressLine2:Address line 2`,
  postalCode: $localize`:@@featureAdminProfiles-postalCode:Postal code`,
  city: $localize`:@@featureAdminProfiles-city:City`,
  state: $localize`:@@featureAdminProfiles-state:State / region`,
  country: $localize`:@@featureAdminProfiles-country:Country`,
  language: $localize`:@@profiles-fieldLanguage:Language`,
  preferredDeliveryChannel: $localize`:@@featureDeliveryPreference-label:Preferred delivery`,
  einvoiceFormat: $localize`:@@featureEinvoice-formatLabel:E-invoice format`,
  buyerReference: $localize`:@@featureEinvoice-buyerReferenceLabel:Buyer reference / Leitweg-ID`,
  einvoiceEndpoint: $localize`:@@featureEinvoice-endpointLabel:E-invoice address (scheme:id)`,
  standingOrderReference: $localize`:@@featureCustomerReferences-standingLabel:Standing order reference (optional)`,
  orderReferenceRequired: $localize`:@@featureCustomerReferences-requiredLabel:Every order needs an order reference`,
  routing: $localize`:@@profiles-fieldNotificationRouting:Notification recipients`,
  billingCurrency: $localize`:@@featureBillingCurrency-label:Billing currency`,
  ourCustomerNumber: $localize`:@@featureAdminSupplierProfiles-ourCustomerNumber:Our customer number (optional)`,
  defaultExpenseAccountNumber: $localize`:@@featureAdminSupplierProfiles-defaultExpenseAccount:Default expense account (optional)`,
  rateAmount: $localize`:@@featureAdminEmployeeProfiles-rateAmount:Hourly cost (net)`,
  rateCurrency: $localize`:@@featureAdminEmployeeProfiles-rateCurrency:Currency`,
  ratePrices: $localize`:@@profiles-fieldRatePrices:Hourly cost in other currencies`,
  notificationRoute: $localize`:@@featureCustomerReferences-colRecipient:Invoice recipient`,
};
const EMPTY = '-';
const isBlank = (value: unknown): boolean => value === null || value === undefined || value === '';
const routeText = ({ email, cc }: NotificationRouteForm): string => [email, ...cc].filter(Boolean).join(', ');

function toText(field: string, value: unknown): string {
  if (field === 'routing') {
    return (
      Object.values(value as Record<string, NotificationRouteForm>)
        .map(routeText)
        .filter(Boolean)
        .join(' / ') || EMPTY
    );
  }

  if (field === 'notificationRoute') return routeText(value as NotificationRouteForm) || EMPTY;

  if (field === 'ratePrices') {
    return (
      (value as readonly CurrencyPriceRow[]).map(({ currency, amount }) => `${amount} ${currency}`).join(', ') || EMPTY
    );
  }

  if ((field === 'language' || field === 'einvoiceFormat') && isBlank(value))
    return $localize`:@@profiles-default:Default`;

  if (field === 'customerType') return getCustomerTypeLabel(value as Parameters<typeof getCustomerTypeLabel>[0]);

  if (field === 'preferredDeliveryChannel') {
    return value === 'letter'
      ? $localize`:@@featureDeliveryPreference-letter: Email and letter by post `.trim()
      : $localize`:@@featureDeliveryPreference-email:Email`;
  }

  if (typeof value === 'boolean') return value ? $localize`:@@profiles-yes:Yes` : $localize`:@@profiles-no:No`;

  return isBlank(value) ? EMPTY : String(value);
}

/** One line of the dialog about changes of somebody else. */
export const toProfileConflictRow = ({
  field,
  mine,
  current,
  isMine,
}: {
  field: string;
  mine: unknown;
  current: unknown;
  isMine: boolean;
}): FpcConflictRow => ({
  field,
  label: FIELDS[field] ?? field,
  mine: toText(field, mine),
  current: toText(field, current),
  isMine,
});
