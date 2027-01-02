import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function agentsEventTexts(): WebhookEventTexts {
  return {
    'agent.created': {
      label: $localize`:@@webhookEvent-agent-created-label:Agent created`,
      description: $localize`:@@webhookEvent-agent-created-description:An agent was created in a workspace.`,
    },
    'agent.updated': {
      label: $localize`:@@webhookEvent-agent-updated-label:Agent updated`,
      description: $localize`:@@webhookEvent-agent-updated-description:The settings of an agent were changed.`,
    },
    'agent.deleted': {
      label: $localize`:@@webhookEvent-agent-deleted-label:Agent deleted`,
      description: $localize`:@@webhookEvent-agent-deleted-description:An agent was deleted from a workspace.`,
    },
    'agent.started': {
      label: $localize`:@@webhookEvent-agent-started-label:Agent started`,
      description: $localize`:@@webhookEvent-agent-started-description:The environment of an agent was started.`,
    },
    'agent.stopped': {
      label: $localize`:@@webhookEvent-agent-stopped-label:Agent stopped`,
      description: $localize`:@@webhookEvent-agent-stopped-description:The environment of an agent was stopped.`,
    },
    'agent.restarted': {
      label: $localize`:@@webhookEvent-agent-restarted-label:Agent restarted`,
      description: $localize`:@@webhookEvent-agent-restarted-description:The environment of an agent was restarted.`,
    },
  };
}
