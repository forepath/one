import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function deploymentsEventTexts(): WebhookEventTexts {
  return {
    'deployment_workflow.created': {
      label: $localize`:@@webhookEvent-deployment_workflow-created-label:Deployment workflow created`,
      description: $localize`:@@webhookEvent-deployment_workflow-created-description:A deployment workflow was added to a workspace.`,
    },
    'deployment_workflow.updated': {
      label: $localize`:@@webhookEvent-deployment_workflow-updated-label:Deployment workflow updated`,
      description: $localize`:@@webhookEvent-deployment_workflow-updated-description:A deployment workflow was changed, for example proposed by an agent or approved.`,
    },
    'deployment_workflow.deleted': {
      label: $localize`:@@webhookEvent-deployment_workflow-deleted-label:Deployment workflow deleted`,
      description: $localize`:@@webhookEvent-deployment_workflow-deleted-description:A deployment workflow was removed from a workspace.`,
    },
    'deployment_run.created': {
      label: $localize`:@@webhookEvent-deployment_run-created-label:Deployment run started`,
      description: $localize`:@@webhookEvent-deployment_run-created-description:A deployment run was triggered from the console or by an agent.`,
    },
    'deployment_run.completed': {
      label: $localize`:@@webhookEvent-deployment_run-completed-label:Deployment run completed`,
      description: $localize`:@@webhookEvent-deployment_run-completed-description:A recorded deployment run finished; the outcome is in its status.`,
    },
  };
}
