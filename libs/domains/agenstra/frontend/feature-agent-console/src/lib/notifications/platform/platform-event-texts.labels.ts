import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function platformEventTexts(): WebhookEventTexts {
  return {
    'agent_config.updated': {
      label: $localize`:@@webhookEvent-agent_config-updated-label:Agent configuration updated`,
      description: $localize`:@@webhookEvent-agent_config-updated-description:A layer of the agent configuration was saved, globally or for a workspace.`,
    },
    'agent_config.sync_failed': {
      label: $localize`:@@webhookEvent-agent_config-sync_failed-label:Agent configuration sync failed`,
      description: $localize`:@@webhookEvent-agent_config-sync_failed-description:The agent configuration could not be applied to an agent.`,
    },
    'setting.updated': {
      label: $localize`:@@webhookEvent-setting-updated-label:Setting updated`,
      description: $localize`:@@webhookEvent-setting-updated-description:An instance setting or a workspace override of a setting was saved.`,
    },
    'setting.deleted': {
      label: $localize`:@@webhookEvent-setting-deleted-label:Setting reset`,
      description: $localize`:@@webhookEvent-setting-deleted-description:An instance setting or a workspace override of a setting was reset to its default.`,
    },
  };
}
