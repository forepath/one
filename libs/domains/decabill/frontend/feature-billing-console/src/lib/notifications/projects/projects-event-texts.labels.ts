import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function projectsEventTexts(): WebhookEventTexts {
  return {
    'milestone.created': {
      label: $localize`:@@webhookEvent-milestone-created-label:Milestone created`,
      description: $localize`:@@webhookEvent-milestone-created-description:A milestone was added to a project.`,
    },
    'milestone.deleted': {
      label: $localize`:@@webhookEvent-milestone-deleted-label:Milestone deleted`,
      description: $localize`:@@webhookEvent-milestone-deleted-description:A milestone was removed from a project.`,
    },
    'milestone.updated': {
      label: $localize`:@@webhookEvent-milestone-updated-label:Milestone updated`,
      description: $localize`:@@webhookEvent-milestone-updated-description:A milestone of a project was changed.`,
    },
    'project.created': {
      label: $localize`:@@webhookEvent-project-created-label:Project created`,
      description: $localize`:@@webhookEvent-project-created-description:Sent when a project is created.`,
    },
    'project.deleted': {
      label: $localize`:@@webhookEvent-project-deleted-label:Project deleted`,
      description: $localize`:@@webhookEvent-project-deleted-description:Sent when a project is deleted.`,
    },
    'project.effort_billed': {
      label: $localize`:@@webhookEvent-project-effort_billed-label:Project effort billed`,
      description: $localize`:@@webhookEvent-project-effort_billed-description:Sent when the recorded effort of a project is billed to the customer.`,
    },
    'project.updated': {
      label: $localize`:@@webhookEvent-project-updated-label:Project updated`,
      description: $localize`:@@webhookEvent-project-updated-description:Sent when the details of a project are changed.`,
    },
    'time_entry.created': {
      label: $localize`:@@webhookEvent-time_entry-created-label:Time entry created`,
      description: $localize`:@@webhookEvent-time_entry-created-description:Sent when a time entry is recorded on a project.`,
    },
    'time_entry.deleted': {
      label: $localize`:@@webhookEvent-time_entry-deleted-label:Time entry deleted`,
      description: $localize`:@@webhookEvent-time_entry-deleted-description:Sent when a time entry of a project is deleted.`,
    },
    'time_entry.updated': {
      label: $localize`:@@webhookEvent-time_entry-updated-label:Time entry updated`,
      description: $localize`:@@webhookEvent-time_entry-updated-description:Sent when a time entry of a project is changed.`,
    },
  };
}
