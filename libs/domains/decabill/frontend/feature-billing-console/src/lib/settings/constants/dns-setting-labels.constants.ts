import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const DNS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  OPENSRS_USERNAME: {
    title: $localize`:@@featureBillingSettings-title-OPENSRS_USERNAME:OpenSRS user name`,
    description: $localize`:@@featureBillingSettings-description-OPENSRS_USERNAME:Reseller user name for domain orders.`,
  },
  OPENSRS_API_KEY: {
    title: $localize`:@@featureBillingSettings-title-OPENSRS_API_KEY:OpenSRS API key`,
    description: $localize`:@@featureBillingSettings-description-OPENSRS_API_KEY:API key of the reseller account. Our addresses must be allowed there.`,
  },
  OPENSRS_SANDBOX: {
    title: $localize`:@@featureBillingSettings-title-OPENSRS_SANDBOX:OpenSRS test system`,
    description: $localize`:@@featureBillingSettings-description-OPENSRS_SANDBOX:Uses the test system of the registrar: nothing is really registered or charged.`,
  },
  DYNADOT_API_KEY: {
    title: $localize`:@@featureBillingSettings-title-DYNADOT_API_KEY:Dynadot API key`,
    description: $localize`:@@featureBillingSettings-description-DYNADOT_API_KEY:API key for domain orders.`,
  },
  DYNADOT_API_SECRET: {
    title: $localize`:@@featureBillingSettings-title-DYNADOT_API_SECRET:Dynadot API secret`,
    description: $localize`:@@featureBillingSettings-description-DYNADOT_API_SECRET:Secret that belongs to the API key.`,
  },
  DYNADOT_SANDBOX: {
    title: $localize`:@@featureBillingSettings-title-DYNADOT_SANDBOX:Dynadot test system`,
    description: $localize`:@@featureBillingSettings-description-DYNADOT_SANDBOX:Uses the test system of the registrar: nothing is really registered or charged.`,
  },
  RESELLERINTERFACE_USERNAME: {
    title: $localize`:@@featureBillingSettings-title-RESELLERINTERFACE_USERNAME:ResellerInterface user name`,
    description: $localize`:@@featureBillingSettings-description-RESELLERINTERFACE_USERNAME:User name for domain orders and DNS zones.`,
  },
  RESELLERINTERFACE_PASSWORD: {
    title: $localize`:@@featureBillingSettings-title-RESELLERINTERFACE_PASSWORD:ResellerInterface password`,
    description: $localize`:@@featureBillingSettings-description-RESELLERINTERFACE_PASSWORD:Password of the API user.`,
  },
  RESELLERINTERFACE_SANDBOX: {
    title: $localize`:@@featureBillingSettings-title-RESELLERINTERFACE_SANDBOX:ResellerInterface test system`,
    description: $localize`:@@featureBillingSettings-description-RESELLERINTERFACE_SANDBOX:Uses the test system of the registrar: nothing is really registered or charged.`,
  },
  CLOUDFLARE_REGISTRAR_API_TOKEN: {
    title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_REGISTRAR_API_TOKEN:Cloudflare Registrar API token`,
    description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_REGISTRAR_API_TOKEN:Token with access to the registrar of the account. Separate from the DNS token.`,
  },
  CLOUDFLARE_REGISTRAR_ACCOUNT_ID: {
    title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_REGISTRAR_ACCOUNT_ID:Cloudflare Registrar account ID`,
    description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_REGISTRAR_ACCOUNT_ID:Account that holds the domains.`,
  },
  BILLING_DEFAULT_DNS_PROVIDER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DNS_PROVIDER:Default DNS provider`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DNS_PROVIDER:Provider of new zones and own domains of customers (e.g. cloudflare).`,
  },
  CLOUDFLARE_API_TOKEN: {
    title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_API_TOKEN:Cloudflare API token`,
    description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_API_TOKEN:Token with DNS edit access to the zones (and zone create access for own domains of customers).`,
  },
  CLOUDFLARE_ACCOUNT_ID: {
    title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_ACCOUNT_ID:Cloudflare account ID`,
    description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_ACCOUNT_ID:Account own domains of customers are created in.`,
  },
  CLOUDFLARE_ZONE_ID: {
    title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_ZONE_ID:Legacy host name zone`,
    description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_ZONE_ID:Cloudflare zone ID of service host names without a DNS zone (adopted as a zone at startup).`,
  },
  DNS_BASE_DOMAIN: {
    title: $localize`:@@featureBillingSettings-title-DNS_BASE_DOMAIN:Legacy base domain`,
    description: $localize`:@@featureBillingSettings-description-DNS_BASE_DOMAIN:Base domain of service host names without a DNS zone (adopted as a zone at startup).`,
  },
};
