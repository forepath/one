import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function ticketsEventTexts(): WebhookEventTexts {
  return {
    'ticket.created': {
      label: $localize`:@@webhookEvent-ticket-created-label:Ticket created`,
      description: $localize`:@@webhookEvent-ticket-created-description:A ticket was created in a workspace.`,
    },
    'ticket.updated': {
      label: $localize`:@@webhookEvent-ticket-updated-label:Ticket updated`,
      description: $localize`:@@webhookEvent-ticket-updated-description:A ticket was changed, for example its status, priority or content, or it moved to another workspace.`,
    },
    'ticket.deleted': {
      label: $localize`:@@webhookEvent-ticket-deleted-label:Ticket deleted`,
      description: $localize`:@@webhookEvent-ticket-deleted-description:A ticket was deleted from a workspace.`,
    },
    'ticket.comment.created': {
      label: $localize`:@@webhookEvent-ticket-comment-created-label:Ticket comment created`,
      description: $localize`:@@webhookEvent-ticket-comment-created-description:A comment was added to a ticket.`,
    },
    'ticket_automation_run.created': {
      label: $localize`:@@webhookEvent-ticket_automation_run-created-label:Ticket automation run started`,
      description: $localize`:@@webhookEvent-ticket_automation_run-created-description:An autonomous agent run on a ticket started.`,
    },
    'ticket_automation_run.completed': {
      label: $localize`:@@webhookEvent-ticket_automation_run-completed-label:Ticket automation run completed`,
      description: $localize`:@@webhookEvent-ticket_automation_run-completed-description:An autonomous agent run on a ticket ended; the outcome is in its status.`,
    },
    'agent.autonomy_updated': {
      label: $localize`:@@webhookEvent-agent-autonomy_updated-label:Agent autonomy updated`,
      description: $localize`:@@webhookEvent-agent-autonomy_updated-description:The autonomy settings of an agent were changed.`,
    },
  };
}
