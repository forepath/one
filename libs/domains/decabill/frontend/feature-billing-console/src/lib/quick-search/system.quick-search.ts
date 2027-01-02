import type { QuickSearchPart } from './quick-search-part.types';

export const systemQuickSearch: QuickSearchPart = {
  pageTexts: () => ({
    '/dashboard': {
      keywords: $localize`:@@featureQuickSearch-kwDashboard:home, start, overview, services, status, tasks`,
    },
    '/administration/overview': {
      keywords: $localize`:@@featureQuickSearch-kwAdminOverview:home, start, overview, revenue, key figures`,
    },
    '/administration/file-explorer': { keywords: $localize`:@@featureQuickSearch-kwFiles:storage, PDF, archive` },
    '/administration/spooler': { keywords: $localize`:@@featureQuickSearch-kwSpooler:print, printer, letter, queue` },
    '/mcp': { keywords: $localize`:@@featureQuickSearch-kwMcp:AI, Claude, assistant, tools` },
    '/webhooks': { keywords: $localize`:@@featureQuickSearch-kwWebhooks:events, notification, integration, API` },
    '/queues': { keywords: $localize`:@@featureQuickSearch-kwQueues:jobs, background, worker, scheduler, schedule` },
    '/packages': { keywords: $localize`:@@featureQuickSearch-kwPackages:plugin, extension, module, signature` },
    '/updates': { keywords: $localize`:@@featureQuickSearch-kwUpdates:version, release, upgrade` },
    '/administration/settings': {
      keywords: $localize`:@@featureQuickSearch-kwSettings:configuration, issuer, tax, email, numbering, branding, terms`,
    },
  }),
};
