import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function domainsEventTexts(): WebhookEventTexts {
  return {
    'domain.activated': {
      label: $localize`:@@webhookEvent-domain-activated-label:Domain active`,
      description: $localize`:@@webhookEvent-domain-activated-description:A domain was registered, transferred or connected.`,
    },
    'domain.failed': {
      label: $localize`:@@webhookEvent-domain-failed-label:Domain order failed`,
      description: $localize`:@@webhookEvent-domain-failed-description:A registration, transfer or connection was refused for good.`,
    },
    'domain.renewed': {
      label: $localize`:@@webhookEvent-domain-renewed-label:Domain renewed`,
      description: $localize`:@@webhookEvent-domain-renewed-description:A domain was renewed at the registrar for another year.`,
    },
    'domain.renewal_failed': {
      label: $localize`:@@webhookEvent-domain-renewal_failed-label:Domain renewal failed`,
      description: $localize`:@@webhookEvent-domain-renewal_failed-description:The renewal of a domain failed; without a renewal it expires.`,
    },
    'domain.expiring': {
      label: $localize`:@@webhookEvent-domain-expiring-label:Domain about to expire`,
      description: $localize`:@@webhookEvent-domain-expiring-description:A domain that is not renewed any more expires soon.`,
    },
    'domain.expired': {
      label: $localize`:@@webhookEvent-domain-expired-label:Domain expired`,
      description: $localize`:@@webhookEvent-domain-expired-description:A domain passed its expiry date without a renewal.`,
    },
    'domain.verification_required': {
      label: $localize`:@@webhookEvent-domain-verification_required-label:Domain owner must confirm`,
      description: $localize`:@@webhookEvent-domain-verification_required-description:The owner has to confirm the email address of the domain.`,
    },
    'domain.transfer_out': {
      label: $localize`:@@webhookEvent-domain-transfer_out-label:Domain leaves`,
      description: $localize`:@@webhookEvent-domain-transfer_out-description:A transfer to another registrar was started or completed.`,
    },
    'domain.ended': {
      label: $localize`:@@webhookEvent-domain-ended-label:Domain service ended`,
      description: $localize`:@@webhookEvent-domain-ended-description:The contract of a domain ended.`,
    },
  };
}
