import type { AdminNavGroup, NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

/** The pages of the application itself. */
export const systemNavigation = (): NavigationPart => ({
  admin: [
    {
      group: 'system',
      position: 10,
      item: {
        routerLink: ['/users'],
        activePaths: ['/users'],
        icon: 'bi-people',
        title: $localize`:@@platform-userManagementTitle:User Management`,
        label: $localize`:@@platform-users:Users`,
      },
    },
    {
      group: 'system',
      position: 20,
      isVisible: (viewer) => viewer.isFullAdmin,
      item: {
        routerLink: ['/apps'],
        activePaths: ['/apps'],
        icon: 'bi-app-indicator',
        title: $localize`:@@platform-appsTitle:App management`,
        label: $localize`:@@platform-apps:Apps`,
      },
    },
    {
      group: 'system',
      position: 30,
      isVisible: (viewer) => viewer.isFullAdmin,
      item: {
        routerLink: ['/mcp'],
        activePaths: ['/mcp'],
        icon: 'bi-stars',
        title: $localize`:@@platform-mcpTitle:MCP server for AI clients`,
        label: $localize`:@@platform-mcp:MCP server`,
      },
    },
    {
      group: 'system',
      position: 40,
      item: {
        routerLink: ['/webhooks'],
        activePaths: ['/webhooks'],
        icon: 'bi-broadcast',
        title: $localize`:@@platform-webhooksTitle:Webhooks`,
        label: $localize`:@@platform-webhooks:Webhooks`,
      },
    },
    {
      group: 'system',
      position: 50,
      isVisible: (viewer) => viewer.isFullAdmin && viewer.areGlobalViewsAllowed,
      item: {
        routerLink: ['/queues'],
        activePaths: ['/queues'],
        icon: 'bi-stack',
        title: $localize`:@@platform-queuesTitle:Queues: background jobs, schedules and services`,
        label: $localize`:@@platform-queues:Queues`,
      },
    },
    {
      group: 'system',
      position: 60,
      isVisible: (viewer) => viewer.isFullAdmin && viewer.areGlobalViewsAllowed,
      item: {
        routerLink: ['/packages'],
        activePaths: ['/packages'],
        icon: 'bi-box-seam',
        title: $localize`:@@platform-packagesTitle:Packages: additional software inside the application`,
        label: $localize`:@@platform-packages:Packages`,
      },
    },
    {
      group: 'system',
      position: 70,
      item: {
        routerLink: ['/updates'],
        activePaths: ['/updates'],
        icon: 'bi-arrow-repeat',
        navKey: 'updates',
        title: $localize`:@@platform-updatesTitle:Updates`,
        label: $localize`:@@platform-updates:Updates`,
      },
    },
    {
      group: 'system',
      position: 80,
      isVisible: (viewer) => viewer.isFullAdmin,
      item: {
        routerLink: ['/administration/settings'],
        activePaths: ['/administration/settings'],
        icon: 'bi-sliders',
        title: $localize`:@@platform-adminSettingsTitle:Settings`,
        label: $localize`:@@platform-adminSettings:Settings`,
      },
    },
  ],
  account: [
    {
      position: 10,
      isVisible: (viewer) => viewer.hasPassword,
      item: {
        routerLink: ['/settings/security'],
        activePaths: ['/settings/security'],
        icon: 'bi-shield-lock',
        navKey: 'security',
        title: $localize`:@@platform-securityTitle:Security`,
        label: $localize`:@@platform-security:Security`,
      },
    },
    {
      position: 20,
      isVisible: (viewer) => viewer.isPerson,
      item: {
        routerLink: ['/settings/tokens'],
        activePaths: ['/settings/tokens'],
        icon: 'bi-key',
        navKey: 'tokens',
        title: $localize`:@@platform-tokensTitle:Access Tokens`,
        label: $localize`:@@platform-tokens:Tokens`,
      },
    },
    {
      position: 30,
      isVisible: (viewer) => viewer.isPerson,
      item: {
        routerLink: ['/settings/apps'],
        activePaths: ['/settings/apps'],
        icon: 'bi-plug',
        navKey: 'apps',
        title: $localize`:@@platform-authorizedAppsTitle:Authorized apps`,
        label: $localize`:@@platform-authorizedApps:Apps`,
      },
    },
  ],
});

/** Groups of the administration, in their order. A group with one page shows that page, except with `keepGroup`. */
export const listAdminNavGroups = (): readonly AdminNavGroup[] => [
  { key: 'overview', icon: 'bi-speedometer2', label: '', title: '' },
  {
    key: 'sales',
    icon: 'bi-briefcase',
    title: $localize`:@@platform-navGroupSalesTitle:Sales: customers, subscriptions, article orders, offers and promotions`,
    label: $localize`:@@platform-navGroupSales:Sales`,
  },
  {
    key: 'finance',
    icon: 'bi-bank',
    title: $localize`:@@platform-navGroupFinanceTitle:Finance: billing, dunning, accounting, cost centers and DATEV`,
    label: $localize`:@@platform-navGroupFinance:Finance`,
  },
  {
    key: 'operations',
    icon: 'bi-clipboard-data',
    title: $localize`:@@platform-navGroupOperationsTitle2:Operations: projects, suppliers, inventory, shipments and vehicles`,
    label: $localize`:@@platform-navGroupOperations:Operations`,
  },
  {
    key: 'documents',
    icon: 'bi-file-earmark-text',
    title: $localize`:@@platform-navGroupDocumentsTitle2:Documents: documents, templates, building blocks, files, spooler and signing keys`,
    label: $localize`:@@platform-navGroupDocuments:Documents`,
  },
  {
    key: 'catalog',
    icon: 'bi-boxes',
    title: $localize`:@@platform-navGroupCatalogTitle:Catalog: plans, providers, configs, add-ons and meters`,
    label: $localize`:@@platform-navGroupCatalog:Catalog`,
  },
  {
    key: 'hr',
    icon: 'bi-person-vcard',
    title: $localize`:@@platform-navGroupHrTitle:HR: employees`,
    label: $localize`:@@platform-navGroupHr:HR`,
    keepGroup: true,
  },
  {
    key: 'extensions',
    icon: 'bi-plugin',
    title: $localize`:@@platform-navGroupExtensionsTitle:Extensions`,
    label: $localize`:@@platform-navGroupExtensions:Extensions`,
  },
  {
    key: 'system',
    icon: 'bi-gear',
    title: $localize`:@@platform-navGroupSystemTitle:System: users, apps, webhooks, queues, updates and settings`,
    label: $localize`:@@platform-navGroupSystem:System`,
  },
];
