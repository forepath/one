import { addonSettingsCategory } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** Administrators find all settings under Administration → Settings → Add-ons → DNS. */
const PAGE = { category: addonSettingsCategory('dns-manager'), group: 'DNS', scope: 'tenant' } as const;
/** Values outside the limits become the nearest limit and not the default. */
const integerBetween =
  (fallback: number, min: number, max: number) =>
  (raw: string | undefined): number => {
    const parsed = Number.parseInt(raw?.trim() ?? '', 10);

    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };

/** The console translates the labels. The texts here are for the API and for other consoles. */
export const DNS_MANAGER_SETTINGS = defineSettings('dns-manager', {
  maxDomainsPerCustomer: {
    ...PAGE,
    env: 'BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER',
    type: 'integer',
    min: 0,
    max: 1000,
    default: '10',
    title: 'Own domains per customer',
    description: 'Maximum number of own domains a customer can add, with or without a service.',
    parse: integerBetween(10, 0, 1000),
  },
  /** 0: unused domains stay. */
  pendingDomainDays: {
    ...PAGE,
    env: 'BILLING_DNS_PENDING_DOMAIN_DAYS',
    type: 'integer',
    min: 0,
    max: 365,
    default: '30',
    title: 'Remove unused domains after (days)',
    description:
      'Domains customers added that were never delegated and belong to no service are removed after this time (0: never). The customer is told a week before.',
    parse: integerBetween(30, 0, 365),
  },
});
