import type { WebhookEventText } from './webhook-event-text.types';

/**
 * Texts of the webhook events every product sends (users, application updates, action center silences, search).
 * Built lazily by the caller so `$localize` runs after translations load.
 */
export function sharedWebhookEventTexts(): Record<string, WebhookEventText> {
  return {
    'mcp.settings_updated': {
      label: $localize`:@@webhookEvent-mcp-settings_updated-label:MCP server settings changed`,
      description: $localize`:@@webhookEvent-mcp-settings_updated-description:An administrator changed what AI clients may use through the MCP server.`,
    },
    'user.created': {
      label: $localize`:@@webhookEvent-user-created-label:User created`,
      description: $localize`:@@webhookEvent-user-created-description:A user account was created, by registration or by an administrator.`,
    },
    'user.updated': {
      label: $localize`:@@webhookEvent-user-updated-label:User updated`,
      description: $localize`:@@webhookEvent-user-updated-description:A user account was changed, for example its email address, password or role, its email address was confirmed, or it was locked, unlocked or had its authenticator reset.`,
    },
    'user.deleted': {
      label: $localize`:@@webhookEvent-user-deleted-label:User deleted`,
      description: $localize`:@@webhookEvent-user-deleted-description:A user account was removed.`,
    },
    'application.update_available': {
      label: $localize`:@@webhookEvent-application-update_available-label:Update available`,
      description: $localize`:@@webhookEvent-application-update_available-description:The update check found a new release that is newer than the installed version.`,
    },
    'application.update_check_failed': {
      label: $localize`:@@webhookEvent-application-update_check_failed-label:Update check failed`,
      description: $localize`:@@webhookEvent-application-update_check_failed-description:The latest release could not be retrieved during an update check.`,
    },
    'application.instance_outdated': {
      label: $localize`:@@webhookEvent-application-instance_outdated-label:Service instance outdated`,
      description: $localize`:@@webhookEvent-application-instance_outdated-description:A running service instance is behind the latest release.`,
    },
    'application.dependency_health_changed': {
      label: $localize`:@@webhookEvent-application-dependency_health_changed-label:Dependency health changed`,
      description: $localize`:@@webhookEvent-application-dependency_health_changed-description:A service instance reported a status change of its database, Redis, queue or search connection.`,
    },
    'action_center.silence.created': {
      label: $localize`:@@webhookEvent-action_center-silence-created-label:To-do silenced`,
      description: $localize`:@@webhookEvent-action_center-silence-created-description:A to-do in the action center was silenced for everyone.`,
    },
    'action_center.silence.removed': {
      label: $localize`:@@webhookEvent-action_center-silence-removed-label:To-do silence removed`,
      description: $localize`:@@webhookEvent-action_center-silence-removed-description:A silence for everyone was removed, so the to-do shows in the action center again.`,
    },
    'search.reindex.started': {
      label: $localize`:@@webhookEvent-search-reindex-started-label:Search reindex started`,
      description: $localize`:@@webhookEvent-search-reindex-started-description:A full rebuild of the search index started.`,
    },
    'search.reindex.completed': {
      label: $localize`:@@webhookEvent-search-reindex-completed-label:Search reindex completed`,
      description: $localize`:@@webhookEvent-search-reindex-completed-description:A full rebuild of the search index finished.`,
    },
    'search.reindex.failed': {
      label: $localize`:@@webhookEvent-search-reindex-failed-label:Search reindex failed`,
      description: $localize`:@@webhookEvent-search-reindex-failed-description:A full rebuild of the search index stopped with an error.`,
    },
    'search.document.sync_failed': {
      label: $localize`:@@webhookEvent-search-document-sync_failed-label:Search sync failed`,
      description: $localize`:@@webhookEvent-search-document-sync_failed-description:A record could not be added to, updated in or removed from the search index.`,
    },
  };
}
