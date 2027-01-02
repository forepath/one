import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function dnsEventTexts(): WebhookEventTexts {
  return {
    'dns_zone.created': {
      label: $localize`:@@webhookEvent-dns_zone-created-label:DNS zone created`,
      description: $localize`:@@webhookEvent-dns_zone-created-description:A DNS zone (platform or customer domain) was added.`,
    },
    'dns_zone.deleted': {
      label: $localize`:@@webhookEvent-dns_zone-deleted-label:DNS zone deleted`,
      description: $localize`:@@webhookEvent-dns_zone-deleted-description:A DNS zone was removed.`,
    },
    'dns_zone.grant.created': {
      label: $localize`:@@webhookEvent-dns_zone-grant-created-label:DNS zone granted`,
      description: $localize`:@@webhookEvent-dns_zone-grant-created-description:A zone or subdomain was granted to a service (DNS add-on).`,
    },
    'dns_zone.grant.deleted': {
      label: $localize`:@@webhookEvent-dns_zone-grant-deleted-label:DNS zone grant removed`,
      description: $localize`:@@webhookEvent-dns_zone-grant-deleted-description:A zone or subdomain was removed from a service; subdomain records were deleted.`,
    },
    'dns_zone.grant.updated': {
      label: $localize`:@@webhookEvent-dns_zone-grant-updated-label:DNS zone grant changed`,
      description: $localize`:@@webhookEvent-dns_zone-grant-updated-description:The customer access (read-only or writable) of a zone grant was changed.`,
    },
    'dns_zone.record.created': {
      label: $localize`:@@webhookEvent-dns_zone-record-created-label:DNS record created`,
      description: $localize`:@@webhookEvent-dns_zone-record-created-description:A DNS record was created through the DNS add-on.`,
    },
    'dns_zone.record.deleted': {
      label: $localize`:@@webhookEvent-dns_zone-record-deleted-label:DNS record deleted`,
      description: $localize`:@@webhookEvent-dns_zone-record-deleted-description:A DNS record was deleted through the DNS add-on.`,
    },
    'dns_zone.record.updated': {
      label: $localize`:@@webhookEvent-dns_zone-record-updated-label:DNS record updated`,
      description: $localize`:@@webhookEvent-dns_zone-record-updated-description:A DNS record was changed through the DNS add-on.`,
    },
    'dns_zone.updated': {
      label: $localize`:@@webhookEvent-dns_zone-updated-label:DNS zone updated`,
      description: $localize`:@@webhookEvent-dns_zone-updated-description:The settings or plan offers of a DNS zone were changed.`,
    },
    'dns_zone.verified': {
      label: $localize`:@@webhookEvent-dns_zone-verified-label:DNS zone checked`,
      description: $localize`:@@webhookEvent-dns_zone-verified-description:The status and nameservers of a DNS zone were refreshed from the provider.`,
    },
    'dns_zone.activated': {
      label: $localize`:@@webhookEvent-dns_zone-activated-label:DNS zone activated`,
      description: $localize`:@@webhookEvent-dns_zone-activated-description:The nameservers of a domain were delegated and its records are live.`,
    },
    'dns_zone.expiring': {
      label: $localize`:@@webhookEvent-dns_zone-expiring-label:Unused DNS zone expiring`,
      description: $localize`:@@webhookEvent-dns_zone-expiring-description:A domain that was never delegated and belongs to no service is removed soon.`,
    },
    'dns_zone.expired': {
      label: $localize`:@@webhookEvent-dns_zone-expired-label:Unused DNS zone removed`,
      description: $localize`:@@webhookEvent-dns_zone-expired-description:A domain that was never delegated and belonged to no service was removed.`,
    },
    'dns_zone.records_left': {
      label: $localize`:@@webhookEvent-dns_zone-records_left-label:DNS records left`,
      description: $localize`:@@webhookEvent-dns_zone-records_left-description:Records of an ended service could not be deleted in a domain of the customer's own DNS account.`,
    },
    'customer_dns_account.created': {
      label: $localize`:@@webhookEvent-customer_dns_account-created-label:Customer DNS account added`,
      description: $localize`:@@webhookEvent-customer_dns_account-created-description:A customer added their own account at a DNS provider.`,
    },
    'customer_dns_account.updated': {
      label: $localize`:@@webhookEvent-customer_dns_account-updated-label:Customer DNS account updated`,
      description: $localize`:@@webhookEvent-customer_dns_account-updated-description:The name, credentials or availability of a customer DNS account were changed.`,
    },
    'customer_dns_account.deleted': {
      label: $localize`:@@webhookEvent-customer_dns_account-deleted-label:Customer DNS account deleted`,
      description: $localize`:@@webhookEvent-customer_dns_account-deleted-description:A customer DNS account was removed.`,
    },
    'customer_dns_account.locked': {
      label: $localize`:@@webhookEvent-customer_dns_account-locked-label:Customer DNS account locked`,
      description: $localize`:@@webhookEvent-customer_dns_account-locked-description:Staff locked a customer DNS account.`,
    },
    'customer_dns_account.unlocked': {
      label: $localize`:@@webhookEvent-customer_dns_account-unlocked-label:Customer DNS account unlocked`,
      description: $localize`:@@webhookEvent-customer_dns_account-unlocked-description:Staff unlocked a customer DNS account.`,
    },
    'customer_dns_account.verified': {
      label: $localize`:@@webhookEvent-customer_dns_account-verified-label:Customer DNS account verified`,
      description: $localize`:@@webhookEvent-customer_dns_account-verified-description:The credentials of a customer DNS account work.`,
    },
    'customer_dns_account.verification_failed': {
      label: $localize`:@@webhookEvent-customer_dns_account-verification_failed-label:Customer DNS account rejected`,
      description: $localize`:@@webhookEvent-customer_dns_account-verification_failed-description:The provider rejected the credentials of a customer DNS account.`,
    },
  };
}
