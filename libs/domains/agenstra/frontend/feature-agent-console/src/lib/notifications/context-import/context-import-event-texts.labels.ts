import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function contextImportEventTexts(): WebhookEventTexts {
  return {
    'import_config.created': {
      label: $localize`:@@webhookEvent-import_config-created-label:Import configuration created`,
      description: $localize`:@@webhookEvent-import_config-created-description:An Atlassian import configuration was added to a workspace.`,
    },
    'import_config.updated': {
      label: $localize`:@@webhookEvent-import_config-updated-label:Import configuration updated`,
      description: $localize`:@@webhookEvent-import_config-updated-description:An Atlassian import configuration was changed.`,
    },
    'import_config.deleted': {
      label: $localize`:@@webhookEvent-import_config-deleted-label:Import configuration deleted`,
      description: $localize`:@@webhookEvent-import_config-deleted-description:An Atlassian import configuration was deleted.`,
    },
    'import_config.run_completed': {
      label: $localize`:@@webhookEvent-import_config-run_completed-label:Import run completed`,
      description: $localize`:@@webhookEvent-import_config-run_completed-description:An import run of an Atlassian import configuration finished successfully.`,
    },
    'import_config.run_failed': {
      label: $localize`:@@webhookEvent-import_config-run_failed-label:Import run failed`,
      description: $localize`:@@webhookEvent-import_config-run_failed-description:An import run of an Atlassian import configuration failed.`,
    },
  };
}
