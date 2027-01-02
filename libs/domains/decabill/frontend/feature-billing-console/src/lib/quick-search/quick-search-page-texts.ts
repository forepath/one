export interface QuickSearchPageText {
  /** Name of a page whose route title is the one of its area (tabs). */
  label?: string;
  /** Other words people look for, separated by commas. */
  keywords?: string;
}

/**
 * Extra words per page. Optional: pages come from the navigation and the routes, so a page without an entry is found by
 * its name, its description and its area. Call after the locale is loaded.
 */
export function quickSearchPageTexts(): Record<string, QuickSearchPageText> {
  return {
    '/dashboard': {
      keywords: $localize`:@@featureQuickSearch-kwDashboard:home, start, overview, services, status, tasks`,
    },
    '/orders': { keywords: $localize`:@@featureQuickSearch-kwOrders:order, buy, book, new service, plan, contract` },
    '/orders/articles': { label: $localize`:@@featureShop-tabArticleOrders:Goods` },
    '/orders/backorders': { label: $localize`:@@featureSubscriptions-mobilePanelBackorders:Backorders` },
    '/orders/shipments': {
      label: $localize`:@@featureShipments-tabShipments:Shipments`,
      keywords: $localize`:@@featureQuickSearch-kwShipments:parcel, tracking, delivery, shipping`,
    },
    '/orders/checkout': { keywords: $localize`:@@featureQuickSearch-kwCheckout:cart, basket, place order` },
    '/promotions': { keywords: $localize`:@@featureQuickSearch-kwPromotions:voucher, coupon, discount, code` },
    '/offers': { keywords: $localize`:@@featureQuickSearch-kwOffers:quote, proposal, estimate` },
    '/invoices': {
      keywords: $localize`:@@featureQuickSearch-kwInvoices:invoice, bill, pay, payment, credit note, direct debit`,
    },
    '/documents': { keywords: $localize`:@@featureQuickSearch-kwDocuments:sign, signature, contract, PDF` },
    '/projects': { keywords: $localize`:@@featureQuickSearch-kwProjects:ticket, board, milestone, time` },
    '/settings/security': {
      keywords: $localize`:@@featureQuickSearch-kwSecurity:password, two-factor, 2FA, passkey, security key, sessions, email`,
    },
    '/settings/tokens': { keywords: $localize`:@@featureQuickSearch-kwTokens:API key, personal access token, PAT` },
    '/settings/apps': { keywords: $localize`:@@featureQuickSearch-kwAuthorizedApps:connected apps, OAuth, access` },
    '/cloud-accounts': {
      keywords: $localize`:@@featureQuickSearch-kwCloudAccounts:own provider, credentials, API token, bring your own cloud`,
    },
    '/administration/overview': {
      keywords: $localize`:@@featureQuickSearch-kwAdminOverview:home, start, overview, revenue, key figures`,
    },
    '/administration/customer-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwCustomers:client, account, billing profile, address`,
    },
    '/administration/subscriptions': {
      keywords: $localize`:@@featureQuickSearch-kwSubscriptions:service, server, contract, cancel`,
    },
    '/administration/article-orders': { keywords: $localize`:@@featureQuickSearch-kwGoods:order, article, shop` },
    '/administration/offers': { keywords: $localize`:@@featureQuickSearch-kwOffers:quote, proposal, estimate` },
    '/administration/promotions': {
      keywords: $localize`:@@featureQuickSearch-kwPromotions:voucher, coupon, discount, code`,
    },
    '/administration/billing': {
      keywords: $localize`:@@featureQuickSearch-kwAdminBilling:invoice, credit note, supplier invoice, payment, revenue`,
    },
    '/administration/dunning': {
      keywords: $localize`:@@featureQuickSearch-kwDunning:reminder, overdue, debt collection, late payment`,
    },
    '/administration/dunning/cases': { label: $localize`:@@featureQuickSearch-dunningCases:Dunning cases` },
    '/administration/dunning/collection': { label: $localize`:@@featureAdminDunning-tabCollection:Collection` },
    '/administration/dunning/levels': { label: $localize`:@@featureQuickSearch-dunningLevels:Dunning levels` },
    '/administration/accounting': {
      keywords: $localize`:@@featureQuickSearch-kwAccounting:bookkeeping, ledger, balance sheet, profit and loss`,
    },
    '/administration/accounting/banking': {
      keywords: $localize`:@@featureQuickSearch-kwBanking:bank account, transactions, statement import, reconciliation`,
    },
    '/administration/cost-centers': {
      keywords: $localize`:@@featureQuickSearch-kwCostCenters:controlling, budget, allocation`,
    },
    '/administration/exchange-rates': { keywords: $localize`:@@featureQuickSearch-kwExchangeRates:currency, ECB, FX` },
    '/administration/datev-exports': {
      keywords: $localize`:@@featureQuickSearch-kwDatev:tax advisor, bookkeeping export`,
    },
    '/administration/projects': {
      keywords: $localize`:@@featureQuickSearch-kwProjects:ticket, board, milestone, time`,
    },
    '/administration/supplier-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwSuppliers:vendor, creditor, purchase`,
    },
    '/administration/inventory': {
      keywords: $localize`:@@featureQuickSearch-kwInventory:warehouse, stock, article, compartment`,
    },
    '/administration/shipments': {
      keywords: $localize`:@@featureQuickSearch-kwShipments:parcel, tracking, delivery, shipping`,
    },
    '/administration/vehicles': {
      keywords: $localize`:@@featureQuickSearch-kwVehicles:car, fleet, logbook, trip, fuel`,
    },
    '/administration/documents': {
      keywords: $localize`:@@featureQuickSearch-kwDocuments:sign, signature, contract, PDF`,
    },
    '/administration/file-explorer': { keywords: $localize`:@@featureQuickSearch-kwFiles:storage, PDF, archive` },
    '/administration/spooler': { keywords: $localize`:@@featureQuickSearch-kwSpooler:print, printer, letter, queue` },
    '/administration/service-plans': {
      keywords: $localize`:@@featureQuickSearch-kwPlans:product, price, tariff, package`,
    },
    '/administration/service-types': {
      keywords: $localize`:@@featureQuickSearch-kwProviders:cloud, Hetzner, credentials, server type, registrar`,
    },
    '/administration/scripts': { keywords: $localize`:@@featureQuickSearch-kwScripts:cloud-init, setup, automation` },
    '/administration/addons': { keywords: $localize`:@@featureQuickSearch-kwAddons:module, extension, option` },
    '/administration/meters': { keywords: $localize`:@@featureQuickSearch-kwMeters:usage, traffic, consumption` },
    '/administration/employee-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwEmployees:staff, team, HR, hourly rate`,
    },
    '/users': { keywords: $localize`:@@featureQuickSearch-kwUsers:account, login, role, lock, manager, admin` },
    '/apps': { keywords: $localize`:@@featureQuickSearch-kwApps:OAuth, OpenID Connect, client, single sign-on` },
    '/mcp': { keywords: $localize`:@@featureQuickSearch-kwMcp:AI, Claude, assistant, tools` },
    '/webhooks': { keywords: $localize`:@@featureQuickSearch-kwWebhooks:events, notification, integration, API` },
    '/queues': { keywords: $localize`:@@featureQuickSearch-kwQueues:jobs, background, worker, scheduler, schedule` },
    '/packages': { keywords: $localize`:@@featureQuickSearch-kwPackages:plugin, extension, module, signature` },
    '/updates': { keywords: $localize`:@@featureQuickSearch-kwUpdates:version, release, upgrade` },
    '/administration/settings': {
      keywords: $localize`:@@featureQuickSearch-kwSettings:configuration, issuer, tax, email, numbering, branding, terms`,
    },
  };
}

/** Tabs behind a route parameter: the routes do not list them. */
export const QUICK_SEARCH_PARAMETER_PAGES: readonly string[] = [
  '/administration/dunning/cases',
  '/administration/dunning/collection',
  '/administration/dunning/levels',
];
