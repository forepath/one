export const ATTACHMENT_EVENTS = ['attachment.created', 'attachment.deleted'] as const;

export const CHAT_MESSAGE_EVENTS = ['chat_message.created'] as const;

export const AGENT_CHAT_EVENTS = [
  'agent.session_failed',
  'agent.permission_denied',
  'agent.chat_failed',
  'message_filter.triggered',
] as const;

export const CHAT_SESSION_EVENTS = ['chat_session.created', 'chat_session.updated', 'chat_session.deleted'] as const;

export const CHAT_PLAN_EVENTS = [
  'chat_plan.created',
  'chat_plan.updated',
  'chat_plan.executed',
  'chat_plan.failed',
  'chat_plan.canceled',
] as const;
