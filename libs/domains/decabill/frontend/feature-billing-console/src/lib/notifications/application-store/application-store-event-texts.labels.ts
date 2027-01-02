import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function applicationStoreEventTexts(): WebhookEventTexts {
  return {
    'app_installation.installed': {
      label: $localize`:@@webhookEvent-app_installation-installed-label:Application installed`,
      description: $localize`:@@webhookEvent-app_installation-installed-description:Sent when an application of the Application Store was installed on a service.`,
    },
    'app_installation.updated': {
      label: $localize`:@@webhookEvent-app_installation-updated-label:Application updated`,
      description: $localize`:@@webhookEvent-app_installation-updated-description:Sent when an application was updated, reconfigured or redeployed.`,
    },
    'app_installation.uninstalled': {
      label: $localize`:@@webhookEvent-app_installation-uninstalled-label:Application removed`,
      description: $localize`:@@webhookEvent-app_installation-uninstalled-description:Sent when an application was removed from a service.`,
    },
    'app_installation.failed': {
      label: $localize`:@@webhookEvent-app_installation-failed-label:Application failed`,
      description: $localize`:@@webhookEvent-app_installation-failed-description:Sent when an install, update or change of an application failed or it stopped running.`,
    },
    'app_installation.taken_down': {
      label: $localize`:@@webhookEvent-app_installation-taken_down-label:Application version withdrawn`,
      description: $localize`:@@webhookEvent-app_installation-taken_down-description:Sent when the publisher withdrew the installed version of an application.`,
    },
    'app_repository.synced': {
      label: $localize`:@@webhookEvent-app_repository-synced-label:Template repository fetched`,
      description: $localize`:@@webhookEvent-app_repository-synced-description:Sent when a template repository of the Application Store was fetched and verified.`,
    },
    'app_repository.sync_failed': {
      label: $localize`:@@webhookEvent-app_repository-sync_failed-label:Template repository fetch failed`,
      description: $localize`:@@webhookEvent-app_repository-sync_failed-description:Sent when a template repository could not be fetched or its signature did not verify.`,
    },
  };
}
