import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function agentTasksEventTexts(): WebhookEventTexts {
  return {
    'agent_task.created': {
      label: $localize`:@@webhookEvent-agent_task-created-label:Agent task created`,
      description: $localize`:@@webhookEvent-agent_task-created-description:A scheduled agent task was created.`,
    },
    'agent_task.updated': {
      label: $localize`:@@webhookEvent-agent_task-updated-label:Agent task updated`,
      description: $localize`:@@webhookEvent-agent_task-updated-description:A scheduled agent task was changed or approved.`,
    },
    'agent_task.deleted': {
      label: $localize`:@@webhookEvent-agent_task-deleted-label:Agent task deleted`,
      description: $localize`:@@webhookEvent-agent_task-deleted-description:A scheduled agent task was deleted.`,
    },
    'agent_task_run.created': {
      label: $localize`:@@webhookEvent-agent_task_run-created-label:Agent task run started`,
      description: $localize`:@@webhookEvent-agent_task_run-created-description:A run of a scheduled agent task started.`,
    },
    'agent_task_run.completed': {
      label: $localize`:@@webhookEvent-agent_task_run-completed-label:Agent task run completed`,
      description: $localize`:@@webhookEvent-agent_task_run-completed-description:A run of a scheduled agent task ended; the outcome is in its status.`,
    },
    'agent_handoff.created': {
      label: $localize`:@@webhookEvent-agent_handoff-created-label:Agent handoff created`,
      description: $localize`:@@webhookEvent-agent_handoff-created-description:An agent handed work over to another agent.`,
    },
    'agent_handoff.completed': {
      label: $localize`:@@webhookEvent-agent_handoff-completed-label:Agent handoff completed`,
      description: $localize`:@@webhookEvent-agent_handoff-completed-description:The target agent of a handoff answered or the handoff failed; the outcome is in its status.`,
    },
    'agent_handoff.delivery_failed': {
      label: $localize`:@@webhookEvent-agent_handoff-delivery_failed-label:Agent handoff delivery failed`,
      description: $localize`:@@webhookEvent-agent_handoff-delivery_failed-description:The response of a handoff could not be delivered back to the requesting agent.`,
    },
  };
}
