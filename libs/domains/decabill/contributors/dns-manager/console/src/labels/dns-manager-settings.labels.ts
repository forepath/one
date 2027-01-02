import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Localized labels of the DNS settings (declared by the backend add-on module, tab Add-ons → DNS). */
export const DNS_MANAGER_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER: {
    title: $localize`:@@dns-manager-setting-title-BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER:Own domains per customer`,
    description: $localize`:@@dns-manager-setting-description-BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER:Maximum number of own domains a customer can add, with or without a service.`,
  },
  BILLING_DNS_PENDING_DOMAIN_DAYS: {
    title: $localize`:@@dns-manager-setting-title-BILLING_DNS_PENDING_DOMAIN_DAYS:Remove unused domains after (days)`,
    description: $localize`:@@dns-manager-setting-description-BILLING_DNS_PENDING_DOMAIN_DAYS:Domains customers added that were never delegated and belong to no service are removed after this time (0: never). The customer is told a week before.`,
  },
};
