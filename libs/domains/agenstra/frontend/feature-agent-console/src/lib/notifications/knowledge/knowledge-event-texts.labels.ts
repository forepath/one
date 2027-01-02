import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function knowledgeEventTexts(): WebhookEventTexts {
  return {
    'knowledge_node.created': {
      label: $localize`:@@webhookEvent-knowledge_node-created-label:Knowledge page created`,
      description: $localize`:@@webhookEvent-knowledge_node-created-description:A knowledge page or folder was created in a workspace.`,
    },
    'knowledge_node.updated': {
      label: $localize`:@@webhookEvent-knowledge_node-updated-label:Knowledge page updated`,
      description: $localize`:@@webhookEvent-knowledge_node-updated-description:A knowledge page or folder was changed or moved.`,
    },
    'knowledge_node.deleted': {
      label: $localize`:@@webhookEvent-knowledge_node-deleted-label:Knowledge page deleted`,
      description: $localize`:@@webhookEvent-knowledge_node-deleted-description:A knowledge page or folder was deleted.`,
    },
    'knowledge_relation.created': {
      label: $localize`:@@webhookEvent-knowledge_relation-created-label:Knowledge relation created`,
      description: $localize`:@@webhookEvent-knowledge_relation-created-description:A knowledge page or ticket was linked to a page, folder or ticket.`,
    },
    'knowledge_relation.deleted': {
      label: $localize`:@@webhookEvent-knowledge_relation-deleted-label:Knowledge relation deleted`,
      description: $localize`:@@webhookEvent-knowledge_relation-deleted-description:A link between a knowledge page or ticket and a page, folder or ticket was removed.`,
    },
  };
}
