import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function chatEventTexts(): WebhookEventTexts {
  return {
    'attachment.created': {
      label: $localize`:@@webhookEvent-attachment-created-label:Attachment added`,
      description: $localize`:@@webhookEvent-attachment-created-description:A file was attached to a ticket or chat.`,
    },
    'attachment.deleted': {
      label: $localize`:@@webhookEvent-attachment-deleted-label:Attachment removed`,
      description: $localize`:@@webhookEvent-attachment-deleted-description:An attachment was removed from a ticket or chat.`,
    },
    'chat_message.created': {
      label: $localize`:@@webhookEvent-chat_message-created-label:Chat message sent`,
      description: $localize`:@@webhookEvent-chat_message-created-description:A message was sent to an agent or an agent replied in a chat.`,
    },
    'agent.session_failed': {
      label: $localize`:@@webhookEvent-agent-session_failed-label:Agent session failed`,
      description: $localize`:@@webhookEvent-agent-session_failed-description:An agent session could not be started or broke off with an error.`,
    },
    'agent.permission_denied': {
      label: $localize`:@@webhookEvent-agent-permission_denied-label:Agent permission denied`,
      description: $localize`:@@webhookEvent-agent-permission_denied-description:An agent was denied an action it tried to perform.`,
    },
    'agent.chat_failed': {
      label: $localize`:@@webhookEvent-agent-chat_failed-label:Agent chat failed`,
      description: $localize`:@@webhookEvent-agent-chat_failed-description:An agent could not process a chat message because of an error.`,
    },
    'message_filter.triggered': {
      label: $localize`:@@webhookEvent-message_filter-triggered-label:Message filter triggered`,
      description: $localize`:@@webhookEvent-message_filter-triggered-description:A message filter rule flagged or blocked a message to or from an agent.`,
    },
    'chat_session.created': {
      label: $localize`:@@webhookEvent-chat_session-created-label:Chat created`,
      description: $localize`:@@webhookEvent-chat_session-created-description:A new chat with an agent was started.`,
    },
    'chat_session.updated': {
      label: $localize`:@@webhookEvent-chat_session-updated-label:Chat updated`,
      description: $localize`:@@webhookEvent-chat_session-updated-description:A chat with an agent was changed, for example renamed.`,
    },
    'chat_session.deleted': {
      label: $localize`:@@webhookEvent-chat_session-deleted-label:Chat deleted`,
      description: $localize`:@@webhookEvent-chat_session-deleted-description:A chat with an agent was deleted.`,
    },
    'chat_plan.created': {
      label: $localize`:@@webhookEvent-chat_plan-created-label:Chat plan created`,
      description: $localize`:@@webhookEvent-chat_plan-created-description:A plan was created in a chat with an agent.`,
    },
    'chat_plan.updated': {
      label: $localize`:@@webhookEvent-chat_plan-updated-label:Chat plan updated`,
      description: $localize`:@@webhookEvent-chat_plan-updated-description:A plan in a chat was changed, for example refined or its phase advanced.`,
    },
    'chat_plan.executed': {
      label: $localize`:@@webhookEvent-chat_plan-executed-label:Chat plan executed`,
      description: $localize`:@@webhookEvent-chat_plan-executed-description:An agent finished executing a plan from a chat.`,
    },
    'chat_plan.failed': {
      label: $localize`:@@webhookEvent-chat_plan-failed-label:Chat plan failed`,
      description: $localize`:@@webhookEvent-chat_plan-failed-description:Creating or executing a plan in a chat failed.`,
    },
    'chat_plan.canceled': {
      label: $localize`:@@webhookEvent-chat_plan-canceled-label:Chat plan canceled`,
      description: $localize`:@@webhookEvent-chat_plan-canceled-description:A plan in a chat was stopped before it finished.`,
    },
  };
}
