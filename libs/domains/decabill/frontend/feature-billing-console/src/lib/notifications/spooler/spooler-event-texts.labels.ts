import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function spoolerEventTexts(): WebhookEventTexts {
  return {
    'spool_job.canceled': {
      label: $localize`:@@webhookEvent-spool_job-canceled-label:Spooler job canceled`,
      description: $localize`:@@webhookEvent-spool_job-canceled-description:Sent when a spooler job for sending or printing a document is canceled.`,
    },
    'spool_job.completed': {
      label: $localize`:@@webhookEvent-spool_job-completed-label:Spooler job completed`,
      description: $localize`:@@webhookEvent-spool_job-completed-description:Sent when a spooler job has sent or printed its document.`,
    },
    'spool_job.failed': {
      label: $localize`:@@webhookEvent-spool_job-failed-label:Spooler job failed`,
      description: $localize`:@@webhookEvent-spool_job-failed-description:Sent when a spooler job for sending or printing a document finally fails.`,
    },
  };
}
