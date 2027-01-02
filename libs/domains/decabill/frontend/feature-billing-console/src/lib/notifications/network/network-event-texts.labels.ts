import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function networkEventTexts(): WebhookEventTexts {
  return {
    'firewall_rule.created': {
      label: $localize`:@@webhookEvent-firewall_rule-created-label:Firewall rule created`,
      description: $localize`:@@webhookEvent-firewall_rule-created-description:A firewall rule was added through the Network add-on.`,
    },
    'firewall_rule.deleted': {
      label: $localize`:@@webhookEvent-firewall_rule-deleted-label:Firewall rule deleted`,
      description: $localize`:@@webhookEvent-firewall_rule-deleted-description:A firewall rule was removed through the Network add-on.`,
    },
    'network_change.applied': {
      label: $localize`:@@webhookEvent-network_change-applied-label:Network change applied`,
      description: $localize`:@@webhookEvent-network_change-applied-description:A network or firewall change was applied and confirmed on a service.`,
    },
    'network_change.rolled_back': {
      label: $localize`:@@webhookEvent-network_change-rolled_back-label:Network change rolled back`,
      description: $localize`:@@webhookEvent-network_change-rolled_back-description:A network or firewall change was rolled back automatically because the service could not be reached afterwards.`,
    },
  };
}
