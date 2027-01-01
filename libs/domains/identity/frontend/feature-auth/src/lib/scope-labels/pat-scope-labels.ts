import type { FpcCheckPickerItem } from '@forepath/shared/frontend/ui-components';

export type PatScopeLevel = 'read' | 'write' | 'admin';

/** A PAT scope with its human-readable resource label (the raw scope stays visible for integrators). */
export interface PatScopeView {
  scope: string;
  /** Resource part of the scope (`invoices`, `websocket:billing`); the whole string for unknown grammar. */
  resource: string;
  level: PatScopeLevel | null;
  /** Localized resource label; falls back to the resource with separators as spaces. */
  label: string;
  /** Localized short description of the resource; `null` for resources this console does not know. */
  description: string | null;
}

interface PatScopeResourceText {
  label: string;
  description: string;
}

let resourceTexts: Readonly<Record<string, PatScopeResourceText>> | undefined;

/**
 * Labels of every PAT resource of both consoles (Agenstra, Decabill) and the shared identity resources. Built lazily
 * so `$localize` runs after the translations are loaded.
 */
function patScopeResourceTexts(): Readonly<Record<string, PatScopeResourceText>> {
  resourceTexts ??= {
    clients: {
      label: $localize`:@@identityPatScope-clients-label:Workspaces`,
      description: $localize`:@@identityPatScope-clients-description:Workspaces, members, provisioning and their OpenCode configuration`,
    },
    agents: {
      label: $localize`:@@identityPatScope-agents-label:Agents`,
      description: $localize`:@@identityPatScope-agents-description:Agents, models, replies to questions, autonomy and lifecycle`,
    },
    agent_files: {
      label: $localize`:@@identityPatScope-agent_files-label:Agent files`,
      description: $localize`:@@identityPatScope-agent_files-description:Workspace files of agents and workspace search`,
    },
    agent_environment: {
      label: $localize`:@@identityPatScope-agent_environment-label:Agent environment`,
      description: $localize`:@@identityPatScope-agent_environment-description:Environment variables (secrets) of agents`,
    },
    agent_chats: {
      label: $localize`:@@identityPatScope-agent_chats-label:Agent chats`,
      description: $localize`:@@identityPatScope-agent_chats-description:Chat sessions, messages, plans and scheduled tasks`,
    },
    agent_vcs: {
      label: $localize`:@@identityPatScope-agent_vcs-label:Agent version control`,
      description: $localize`:@@identityPatScope-agent_vcs-description:Version control of agents and automation command checks`,
    },
    agent_vnc: {
      label: $localize`:@@identityPatScope-agent_vnc-label:Agent remote desktop`,
      description: $localize`:@@identityPatScope-agent_vnc-description:Remote desktop sessions of agents`,
    },
    knowledge: {
      label: $localize`:@@identityPatScope-knowledge-label:Knowledge`,
      description: $localize`:@@identityPatScope-knowledge-description:Knowledge pages and their structure`,
    },
    graph: {
      label: $localize`:@@identityPatScope-graph-label:Graphs`,
      description: $localize`:@@identityPatScope-graph-description:Environment, workspace and global graphs (write: rebuild)`,
    },
    connections: {
      label: $localize`:@@identityPatScope-connections-label:Connections`,
      description: $localize`:@@identityPatScope-connections-description:Instance-wide context import and deployment connections`,
    },
    deployments: {
      label: $localize`:@@identityPatScope-deployments-label:Deployments`,
      description: $localize`:@@identityPatScope-deployments-description:Deployment workflows, runs and logs`,
    },
    statistics: {
      label: $localize`:@@identityPatScope-statistics-label:Statistics`,
      description: $localize`:@@identityPatScope-statistics-description:Usage statistics and the admin overview`,
    },
    'websocket:clients': {
      label: $localize`:@@identityPatScope-websocket-clients-label:Live updates: workspaces`,
      description: $localize`:@@identityPatScope-websocket-clients-description:Workspace socket (events stay limited by the other scopes)`,
    },
    'websocket:status': {
      label: $localize`:@@identityPatScope-websocket-status-label:Live updates: status`,
      description: $localize`:@@identityPatScope-websocket-status-description:Status socket (events stay limited by the other scopes)`,
    },
    'websocket:tickets': {
      label: $localize`:@@identityPatScope-websocket-tickets-label:Live updates: tickets`,
      description: $localize`:@@identityPatScope-websocket-tickets-description:Ticket socket (events stay limited by the other scopes)`,
    },
    'websocket:live': {
      label: $localize`:@@identityPatScope-websocket-live-label:Live updates: changes`,
      description: $localize`:@@identityPatScope-websocket-live-description:Notices about changed entries (stay limited by the other scopes)`,
    },
    'websocket:pages': {
      label: $localize`:@@identityPatScope-websocket-pages-label:Live updates: pages`,
      description: $localize`:@@identityPatScope-websocket-pages-description:Page socket (events stay limited by the other scopes)`,
    },
    'websocket:vnc': {
      label: $localize`:@@identityPatScope-websocket-vnc-label:Live updates: remote desktop`,
      description: $localize`:@@identityPatScope-websocket-vnc-description:Remote desktop socket`,
    },
    tickets: {
      label: $localize`:@@identityPatScope-tickets-label:Tickets`,
      description: $localize`:@@identityPatScope-tickets-description:Tickets, comments and activity`,
    },
    attachments: {
      label: $localize`:@@identityPatScope-attachments-label:Attachments`,
      description: $localize`:@@identityPatScope-attachments-description:Files attached to tickets and other records`,
    },
    action_center: {
      label: $localize`:@@identityPatScope-action_center-label:Action center`,
      description: $localize`:@@identityPatScope-action_center-description:To-dos of admins and managers: view, silence and lift silences`,
    },
    notifications: {
      label: $localize`:@@identityPatScope-notifications-label:Notifications`,
      description: $localize`:@@identityPatScope-notifications-description:Your own notification history: read, mark as read and remove`,
    },
    search: {
      label: $localize`:@@identityPatScope-search-label:Quick search`,
      description: $localize`:@@identityPatScope-search-description:Search across all kinds of records; finds only what the other scopes of the token cover`,
    },
    catalog: {
      label: $localize`:@@identityPatScope-catalog-label:Catalog`,
      description: $localize`:@@identityPatScope-catalog-description:Service plans, types, options and prices`,
    },
    subscriptions: {
      label: $localize`:@@identityPatScope-subscriptions-label:Subscriptions`,
      description: $localize`:@@identityPatScope-subscriptions-description:Subscriptions, items, servers and containers`,
    },
    invoices: {
      label: $localize`:@@identityPatScope-invoices-label:Invoices`,
      description: $localize`:@@identityPatScope-invoices-description:Invoices and credit notes, their documents and sending`,
    },
    customer_profile: {
      label: $localize`:@@identityPatScope-customer_profile-label:Customer profiles`,
      description: $localize`:@@identityPatScope-customer_profile-description:Customer profiles and auto-billing`,
    },
    supplier_profile: {
      label: $localize`:@@identityPatScope-supplier_profile-label:Supplier profiles`,
      description: $localize`:@@identityPatScope-supplier_profile-description:Supplier profiles and contracts`,
    },
    employee_profile: {
      label: $localize`:@@identityPatScope-employee_profile-label:Employee profiles`,
      description: $localize`:@@identityPatScope-employee_profile-description:Own employee number and, for admins, the employee profiles of admins and managers`,
    },
    supplier_invoices: {
      label: $localize`:@@identityPatScope-supplier_invoices-label:Supplier invoices`,
      description: $localize`:@@identityPatScope-supplier_invoices-description:Supplier (expense) invoices`,
    },
    usage: {
      label: $localize`:@@identityPatScope-usage-label:Usage`,
      description: $localize`:@@identityPatScope-usage-description:Usage summaries, meters and meter entries`,
    },
    promotions: {
      label: $localize`:@@identityPatScope-promotions-label:Promotions`,
      description: $localize`:@@identityPatScope-promotions-description:Promotions and their redemption`,
    },
    orders: {
      label: $localize`:@@identityPatScope-orders-label:Article orders`,
      description: $localize`:@@identityPatScope-orders-description:Shop article orders; admin: confirm and decline`,
    },
    cart: {
      label: $localize`:@@identityPatScope-cart-label:Shopping cart`,
      description: $localize`:@@identityPatScope-cart-description:Own shopping cart; write: change it and check out`,
    },
    offers: {
      label: $localize`:@@identityPatScope-offers-label:Offers`,
      description: $localize`:@@identityPatScope-offers-description:Offers, their documents, sending and answers`,
    },
    references: {
      label: $localize`:@@identityPatScope-references-label:Customer references`,
      description: $localize`:@@identityPatScope-references-description:Purchase order and other references of customers and their documents`,
    },
    letters: {
      label: $localize`:@@identityPatScope-letters-label:Letters`,
      description: $localize`:@@identityPatScope-letters-description:Physical letters through the postal provider (costs money)`,
    },
    dunning: {
      label: $localize`:@@identityPatScope-dunning-label:Dunning`,
      description: $localize`:@@identityPatScope-dunning-description:Dunning levels, cases and notices`,
    },
    collection: {
      label: $localize`:@@identityPatScope-collection-label:Collection`,
      description: $localize`:@@identityPatScope-collection-description:Collection handover to an agency, payouts and case files`,
    },
    spooler: {
      label: $localize`:@@identityPatScope-spooler-label:Spooler`,
      description: $localize`:@@identityPatScope-spooler-description:Background printouts and sends: jobs, files, retry and cancel`,
    },
    projects: {
      label: $localize`:@@identityPatScope-projects-label:Projects`,
      description: $localize`:@@identityPatScope-projects-description:Projects, effort reports and billing of effort`,
    },
    milestones: {
      label: $localize`:@@identityPatScope-milestones-label:Milestones`,
      description: $localize`:@@identityPatScope-milestones-description:Project milestones`,
    },
    time_entries: {
      label: $localize`:@@identityPatScope-time_entries-label:Time entries`,
      description: $localize`:@@identityPatScope-time_entries-description:Project time entries`,
    },
    billing: {
      label: $localize`:@@identityPatScope-billing-label:Billing`,
      description: $localize`:@@identityPatScope-billing-description:Billing summary, overview, statistics, bill-now and exchange rates (read)`,
    },
    settings: {
      label: $localize`:@@identityPatScope-settings-label:Settings`,
      description: $localize`:@@identityPatScope-settings-description:Tenant and global settings (admins only)`,
    },
    exchange_rates: {
      label: $localize`:@@identityPatScope-exchange_rates-label:Exchange rates`,
      description: $localize`:@@identityPatScope-exchange_rates-description:Change exchange rates of all tenants: manual rates and fetching`,
    },
    files: {
      label: $localize`:@@identityPatScope-files-label:Stored files`,
      description: $localize`:@@identityPatScope-files-description:Stored documents of all areas (file explorer)`,
    },
    datev: {
      label: $localize`:@@identityPatScope-datev-label:DATEV`,
      description: $localize`:@@identityPatScope-datev-description:DATEV exports`,
    },
    inventory: {
      label: $localize`:@@identityPatScope-inventory-label:Inventory`,
      description: $localize`:@@identityPatScope-inventory-description:Warehouses, articles, stock movements and withdrawal requests`,
    },
    accounting_audit: {
      label: $localize`:@@identityPatScope-accounting_audit-label:Accounting (read)`,
      description: $localize`:@@identityPatScope-accounting_audit-description:Journal, ledgers, reports, statements, VAT returns and exports`,
    },
    accounting: {
      label: $localize`:@@identityPatScope-accounting-label:Accounting`,
      description: $localize`:@@identityPatScope-accounting-description:Bookings, imports, reconciliation, closing and charts of accounts`,
    },
    dns: {
      label: $localize`:@@identityPatScope-dns-label:DNS`,
      description: $localize`:@@identityPatScope-dns-description:Domains, DNS zones and records of all services, also domains without a service (DNS add-on, zone administration)`,
    },
    nodes: {
      label: $localize`:@@identityPatScope-nodes-label:Node agents`,
      description: $localize`:@@identityPatScope-nodes-description:Node agent status and operations of services (admin: install, update, revoke)`,
    },
    antivirus: {
      label: $localize`:@@identityPatScope-antivirus-label:Antivirus`,
      description: $localize`:@@identityPatScope-antivirus-description:Antivirus status, signature updates, scans and quarantine of services (Antivirus add-on)`,
    },
    system_updates: {
      label: $localize`:@@identityPatScope-system_updates-label:System updates`,
      description: $localize`:@@identityPatScope-system_updates-description:Pending updates, package upgrades, holds and automatic updates of services (Updates add-on)`,
    },
    network: {
      label: $localize`:@@identityPatScope-network-label:Network`,
      description: $localize`:@@identityPatScope-network-description:Firewall rules, interfaces, addresses and routes of services (Network add-on)`,
    },
    interconnect: {
      label: $localize`:@@identityPatScope-interconnect-label:Interconnect`,
      description: $localize`:@@identityPatScope-interconnect-description:Private networks across services: members, links, routing and peerings (Interconnect add-on)`,
    },
    applications: {
      label: $localize`:@@identityPatScope-applications-label:Applications`,
      description: $localize`:@@identityPatScope-applications-description:Applications of services installed from the Application Store, the catalog and template repositories (Application Store add-on)`,
    },
    backups: {
      label: $localize`:@@identityPatScope-backups-label:Backups`,
      description: $localize`:@@identityPatScope-backups-description:Backup targets, plans, backups and restores of services (Backups add-on)`,
    },
    alerts: {
      label: $localize`:@@identityPatScope-alerts-label:Alerts`,
      description: $localize`:@@identityPatScope-alerts-description:Alerts, channels, presets and history of services (Alerts add-on)`,
    },
    cost_centers: {
      label: $localize`:@@identityPatScope-cost_centers-label:Cost centers`,
      description: $localize`:@@identityPatScope-cost_centers-description:Cost centers, budgets, journal and allocations`,
    },
    vehicles: {
      label: $localize`:@@identityPatScope-vehicles-label:Vehicles`,
      description: $localize`:@@identityPatScope-vehicles-description:Fleet: vehicles, fuel, maintenance, drivers and accidents`,
    },
    vehicle_trips: {
      label: $localize`:@@identityPatScope-vehicle_trips-label:Logbook`,
      description: $localize`:@@identityPatScope-vehicle_trips-description:Logbook trips, tracks and logbook PDF`,
    },
    vehicle_telematics: {
      label: $localize`:@@identityPatScope-vehicle_telematics-label:Telematics`,
      description: $localize`:@@identityPatScope-vehicle_telematics-description:Telematics ingest only (positions and odometer readings)`,
    },
    'websocket:billing': {
      label: $localize`:@@identityPatScope-websocket-billing-label:Live updates: billing`,
      description: $localize`:@@identityPatScope-websocket-billing-description:Billing socket (events stay limited by the other scopes)`,
    },
    'websocket:projects': {
      label: $localize`:@@identityPatScope-websocket-projects-label:Live updates: projects`,
      description: $localize`:@@identityPatScope-websocket-projects-description:Project socket (events stay limited by the other scopes)`,
    },
    'websocket:inventory': {
      label: $localize`:@@identityPatScope-websocket-inventory-label:Live updates: inventory`,
      description: $localize`:@@identityPatScope-websocket-inventory-description:Inventory socket (events stay limited by the other scopes)`,
    },
    users: {
      label: $localize`:@@identityPatScope-users-label:Users`,
      description: $localize`:@@identityPatScope-users-description:User management`,
    },
    mcp: {
      label: $localize`:@@identityPatScope-mcp-label:AI access (MCP)`,
      description: $localize`:@@identityPatScope-mcp-description:Lets an AI client use this token through the MCP server. What it can do is decided by the other scopes`,
    },
    webhooks: {
      label: $localize`:@@identityPatScope-webhooks-label:Webhooks`,
      description: $localize`:@@identityPatScope-webhooks-description:Webhook endpoints`,
    },
    queues: {
      label: $localize`:@@identityPatScope-queues-label:Queues`,
      description: $localize`:@@identityPatScope-queues-description:Background jobs, schedules and the state of the services`,
    },
    updates: {
      label: $localize`:@@identityPatScope-updates-label:Updates`,
      description: $localize`:@@identityPatScope-updates-description:Application update checks`,
    },
  };

  return resourceTexts;
}

/** Same grammar as the backend: `<resource>:<level>`, resource optionally namespaced (`websocket:clients`). */
const PAT_SCOPE_PATTERN = /^([a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)?):(read|write|admin)$/;

export function describePatScope(scope: string): PatScopeView {
  const match = PAT_SCOPE_PATTERN.exec(scope);
  const resource = match ? match[1] : scope;
  const level = match ? (match[2] as PatScopeLevel) : null;
  const known = Object.prototype.hasOwnProperty.call(patScopeResourceTexts(), resource)
    ? patScopeResourceTexts()[resource]
    : undefined;

  return {
    scope,
    resource,
    level,
    label: known?.label ?? (match ? resource.replace(/[_:]/g, ' ') : scope),
    description: known?.description ?? null,
  };
}

export function patScopeLevelLabel(level: PatScopeLevel | null): string {
  switch (level) {
    case 'read':
      return $localize`:@@featureAppAuthorize-levelRead:Read`;
    case 'write':
      return $localize`:@@featureAppAuthorize-levelWrite:Read and write`;
    case 'admin':
      return $localize`:@@featureAppAuthorize-levelAdmin:Administer`;
    default:
      return '';
  }
}

/**
 * Scopes only for personal access tokens (mirrors the backend's `PAT_ONLY_SCOPES`): never part of "All scopes" and not
 * available to apps.
 */
export const PAT_ONLY_SCOPES: readonly string[] = ['mcp:write'];

/** `Invoices: Administer` (resource label and level; just the label for scopes without a level). */
export function patScopeTitle(view: PatScopeView): string {
  // The level carries no meaning for the MCP scope: it only opens the server.
  const level = PAT_ONLY_SCOPES.includes(view.scope) ? '' : patScopeLevelLabel(view.level);

  return level ? `${view.label}: ${level}` : view.label;
}

/** Entry of the token / app scope pickers. */
export interface PatScopeOption extends PatScopeView {
  /** `Invoices: Administer` */
  title: string;
}

export function toPatScopeOptions(items: readonly { scope: string }[]): PatScopeOption[] {
  return items.map((item) => {
    const view = describePatScope(item.scope);

    return { ...view, title: patScopeTitle(view) };
  });
}

/**
 * Entries of the shared scope picker (`fpc-check-picker`): localized title, description and raw scope. The search
 * matches the raw scope and the localized label only (descriptions are not searched).
 */
export function toPatScopePickerItems(options: readonly PatScopeOption[]): FpcCheckPickerItem[] {
  return options.map((option) => ({
    id: option.scope,
    label: option.title,
    hint: option.description,
    code: option.scope,
    searchText: `${option.scope} ${option.label}`,
    ...(PAT_ONLY_SCOPES.includes(option.scope) ? { excludeFromSelectAll: true } : {}),
  }));
}
