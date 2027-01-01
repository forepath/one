import {
  createSpecFileLoader,
  type McpModuleOptions,
  type McpSocketJoin,
} from '@forepath/identity/backend/feature-mcp';

import {
  BILLING_SOCKET_INBOUND_SCOPES,
  BILLING_SOCKET_OUTBOUND_SCOPES,
  BILLING_WEBSOCKETS,
  INVENTORY_SOCKET_INBOUND_SCOPES,
  INVENTORY_SOCKET_OUTBOUND_SCOPES,
  PROJECTS_SOCKET_INBOUND_SCOPES,
  projectsSocketOutboundScopes,
} from '../auth/billing-websocket.scopes';

const SPEC_DIRECTORY = 'libs/domains/decabill/backend/feature-billing-manager/spec';
const NO_PARAMETERS = {};
const JOIN_DASHBOARD: McpSocketJoin = { event: 'subscribeDashboardStatus', parameters: NO_PARAMETERS };
const JOIN_METERS: McpSocketJoin = {
  event: 'subscribeSubscriptionMeters',
  parameters: { subscriptionId: 'Id of the subscription.' },
};
const JOIN_CART: McpSocketJoin = { event: 'subscribeCart', parameters: NO_PARAMETERS };
const JOIN_PROJECT: McpSocketJoin = {
  event: 'setProject',
  parameters: { projectId: 'Id of the project.' },
  confirmedBy: 'setProjectSuccess',
};
const JOIN_INVENTORY: McpSocketJoin = {
  event: 'subscribeInventory',
  parameters: NO_PARAMETERS,
  confirmedBy: 'subscribeInventorySuccess',
};

/** Decabill's part of the MCP server. Its sockets only deliver live events; every action has a REST endpoint. */
export const BILLING_MCP_OPTIONS: McpModuleOptions = {
  serverName: 'decabill',
  productName: 'Decabill',
  productDescription:
    'Decabill manages customers, offers, subscriptions, invoices, accounting, inventory, projects, domains and provisioned servers with their add-ons.',
  workflows: [
    'Find a record by name or number: use the quick search ("search records"), with area "admin" for records of the tenant, then read the hit with its detail operation. Kinds the token has no scope for are left out.',
    'Find an invoice: search "list invoices", filter the list, then read the invoice by id. The PDF is a separate download operation.',
    'Order a service: list service plans, check the availability, preview the price, then create the subscription.',
    'Order a domain: list the domain plans, check the availability, create or choose a domain contact, preview the price and tell the user the setup fee, the first and the renewal price, then create the subscription with confirmDomainOrder. Registrations and transfers cannot be undone. While the domain is "ordered" or "pending" read it again later and never order it a second time.',
    'Work for customers as staff: operations of "admin" paths act on all customers and need scopes ending in ":admin"; the others act on your own account.',
    'Create an offer: create the offer, add its positions, check the totals, then send it. Sending notifies the customer, so confirm it first.',
    'Look after a server: list the items of a subscription, then use the add-on operations (containers, updates, network, backups) with the subscription and item id. Long jobs return at once; read their status again until they finish.',
    'Watch a server: list the metrics an alert can use, add an alert to the service, and choose the channels its messages go to. A new email address has to be confirmed with the code sent to it, so ask the user for that code.',
    'Protect several servers alike: create a firewall or IDS / IPS preset, then apply it to services. A later change of the preset reaches those services by itself, one after the other, except where single rules were overridden.',
    'Run a Docker Swarm: read the swarm options (networks and servers that can take part), create the swarm with its servers, read it until it is ready, then add stacks. Removing a server or dissolving the swarm stops what runs there, so confirm it first.',
  ],
  tenantPath: true,
  loadOpenApi: createSpecFileLoader(__dirname, SPEC_DIRECTORY, 'openapi.yaml'),
  loadAsyncApi: createSpecFileLoader(__dirname, SPEC_DIRECTORY, 'asyncapi.yaml'),
  sockets: [
    {
      name: BILLING_WEBSOCKETS.billing,
      namespace: () => process.env.WEBSOCKET_NAMESPACE || 'socket/billing',
      inbound: BILLING_SOCKET_INBOUND_SCOPES,
      outbound: BILLING_SOCKET_OUTBOUND_SCOPES,
      defaultJoins: [JOIN_DASHBOARD],
      joins: { meterSummaryUpdate: [JOIN_METERS], cartUpdated: [JOIN_CART] },
      internalEvents: ['error'],
      actions: [],
    },
    {
      name: BILLING_WEBSOCKETS.projects,
      namespace: () => process.env.PROJECTS_WEBSOCKET_NAMESPACE || 'socket/projects',
      inbound: PROJECTS_SOCKET_INBOUND_SCOPES,
      // Projects of other users additionally need the admin scopes; the gateway decides that per project.
      outbound: projectsSocketOutboundScopes(false),
      defaultJoins: [JOIN_PROJECT],
      internalEvents: ['error', 'setProjectSuccess'],
      actions: [],
    },
    {
      name: BILLING_WEBSOCKETS.inventory,
      namespace: () => process.env.INVENTORY_WEBSOCKET_NAMESPACE || 'socket/inventory',
      inbound: INVENTORY_SOCKET_INBOUND_SCOPES,
      outbound: INVENTORY_SOCKET_OUTBOUND_SCOPES,
      defaultJoins: [JOIN_INVENTORY],
      internalEvents: ['error', 'subscribeInventorySuccess'],
      actions: [],
    },
  ],
};
