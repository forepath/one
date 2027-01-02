import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function egressEventTexts(): WebhookEventTexts {
  return {
    'egress.blocked': {
      label: $localize`:@@webhookEvent-egress-blocked-label:Egress request blocked`,
      description: $localize`:@@webhookEvent-egress-blocked-description:The egress policy blocked an outbound request of an agent.`,
    },
    'egress.observed': {
      label: $localize`:@@webhookEvent-egress-observed-label:Egress request observed`,
      description: $localize`:@@webhookEvent-egress-observed-description:An observe-only egress policy let an outbound request pass that enforcement would block.`,
    },
    'egress.guard_failed': {
      label: $localize`:@@webhookEvent-egress-guard_failed-label:Egress guard failed`,
      description: $localize`:@@webhookEvent-egress-guard_failed-description:The egress guard of an agent reported an error.`,
    },
    'egress.policy_applied': {
      label: $localize`:@@webhookEvent-egress-policy_applied-label:Egress policy applied`,
      description: $localize`:@@webhookEvent-egress-policy_applied-description:An egress policy was applied to an agent.`,
    },
    'egress.policy_failed': {
      label: $localize`:@@webhookEvent-egress-policy_failed-label:Egress policy failed`,
      description: $localize`:@@webhookEvent-egress-policy_failed-description:An egress policy could not be applied to an agent.`,
    },
  };
}
