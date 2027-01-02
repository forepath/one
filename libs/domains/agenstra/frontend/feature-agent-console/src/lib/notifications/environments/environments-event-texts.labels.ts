import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function environmentsEventTexts(): WebhookEventTexts {
  return {
    'environment_variable.created': {
      label: $localize`:@@webhookEvent-environment_variable-created-label:Environment variable created`,
      description: $localize`:@@webhookEvent-environment_variable-created-description:An environment variable was added to an agent.`,
    },
    'environment_variable.updated': {
      label: $localize`:@@webhookEvent-environment_variable-updated-label:Environment variable updated`,
      description: $localize`:@@webhookEvent-environment_variable-updated-description:An environment variable of an agent was changed.`,
    },
    'environment_variable.deleted': {
      label: $localize`:@@webhookEvent-environment_variable-deleted-label:Environment variable deleted`,
      description: $localize`:@@webhookEvent-environment_variable-deleted-description:An environment variable was removed from an agent.`,
    },
  };
}
