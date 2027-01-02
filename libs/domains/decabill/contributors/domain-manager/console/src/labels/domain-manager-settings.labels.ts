import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Localized labels of the Domain settings (declared by the backend add-on module). */
export const DOMAIN_MANAGER_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_DOMAIN_RENEWAL_LEAD_DAYS: {
    title: $localize`:@@domain-manager-setting-title-BILLING_DOMAIN_RENEWAL_LEAD_DAYS:Renewal before expiry (days)`,
    description: $localize`:@@domain-manager-setting-description-BILLING_DOMAIN_RENEWAL_LEAD_DAYS:Domains are renewed at the registrar this many days before they expire. A cancellation after that takes effect one period later.`,
  },
  BILLING_DOMAIN_MIN_BALANCE: {
    title: $localize`:@@domain-manager-setting-title-BILLING_DOMAIN_MIN_BALANCE:Low registrar balance`,
    description: $localize`:@@domain-manager-setting-description-BILLING_DOMAIN_MIN_BALANCE:Staff get a to-do when the prepaid balance of a registrar falls below this amount (0: never).`,
  },
  BILLING_OUTBOUND_ADDRESSES: {
    title: $localize`:@@domain-manager-setting-title-BILLING_OUTBOUND_ADDRESSES:Our IP addresses`,
    description: $localize`:@@domain-manager-setting-description-BILLING_OUTBOUND_ADDRESSES:Addresses the requests of this installation come from, separated by commas. Shown to customers whose registrar only accepts allowed addresses.`,
  },
};
