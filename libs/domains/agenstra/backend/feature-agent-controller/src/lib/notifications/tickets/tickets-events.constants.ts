export const TICKET_EVENTS = ['ticket.created', 'ticket.updated', 'ticket.deleted', 'ticket.comment.created'] as const;

export const TICKET_AUTOMATION_RUN_EVENTS = [
  'ticket_automation_run.created',
  'ticket_automation_run.completed',
] as const;

export const AUTONOMY_EVENTS = ['agent.autonomy_updated'] as const;
