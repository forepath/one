import type { ProviderSettingDefinition } from '@forepath/decabill/backend/util-contributor-host';

/** Console settings of the DNS add-on (Administration → Settings → Add-ons → DNS). */
export const DNS_MANAGER_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER',
    type: 'integer',
    min: 0,
    max: 1000,
    defaultValue: '10',
    title: 'Own domains per customer',
    description: 'Maximum number of own domains a customer can add, with or without a service.',
  },
  {
    key: 'BILLING_DNS_PENDING_DOMAIN_DAYS',
    type: 'integer',
    min: 0,
    max: 365,
    defaultValue: '30',
    title: 'Remove unused domains after (days)',
    description:
      'Domains customers added that were never delegated and belong to no service are removed after this time (0: never). The customer is told a week before.',
  },
];

function integer(key: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(process.env[key]?.trim() ?? '', 10);

  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export const dnsMaxDomainsPerCustomer = () => integer('BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER', 10, 0, 1000);
/** 0: unused domains stay. */
export const dnsPendingDomainDays = () => integer('BILLING_DNS_PENDING_DOMAIN_DAYS', 30, 0, 365);
