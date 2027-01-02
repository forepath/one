import type { ProviderSettingDefinition } from '@forepath/decabill/backend/util-contributor-host';

const DEFAULT_RENEWAL_LEAD_DAYS = 14;
const MIN_RENEWAL_LEAD_DAYS = 2;
const MAX_RENEWAL_LEAD_DAYS = 60;

/** Console settings of the Domain add-on. Labels are localized by its console module. */
export const DOMAIN_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_DOMAIN_RENEWAL_LEAD_DAYS',
    type: 'integer',
    min: MIN_RENEWAL_LEAD_DAYS,
    max: MAX_RENEWAL_LEAD_DAYS,
    defaultValue: String(DEFAULT_RENEWAL_LEAD_DAYS),
    title: 'Renewal before expiry (days)',
    description:
      'Domains are renewed at the registrar this many days before they expire. A cancellation after that takes effect one period later.',
  },
  {
    key: 'BILLING_DOMAIN_MIN_BALANCE',
    type: 'integer',
    min: 0,
    max: 1_000_000,
    defaultValue: '0',
    title: 'Low registrar balance',
    description: 'Staff gets a to-do when the prepaid balance of a registrar falls below this amount. 0: never.',
  },
  {
    key: 'BILLING_OUTBOUND_ADDRESSES',
    type: 'string',
    maxLength: 500,
    title: 'Our IP addresses',
    description:
      'Addresses the requests of this installation come from, separated by commas. Shown to customers whose registrar only accepts allowed addresses.',
  },
];

export function domainRenewalLeadDays(): number {
  const value = Number(process.env.BILLING_DOMAIN_RENEWAL_LEAD_DAYS);

  return Number.isInteger(value) && value >= MIN_RENEWAL_LEAD_DAYS && value <= MAX_RENEWAL_LEAD_DAYS
    ? value
    : DEFAULT_RENEWAL_LEAD_DAYS;
}

export function domainMinBalance(): number {
  const value = Number(process.env.BILLING_DOMAIN_MIN_BALANCE);

  return Number.isFinite(value) && value > 0 ? value : 0;
}
