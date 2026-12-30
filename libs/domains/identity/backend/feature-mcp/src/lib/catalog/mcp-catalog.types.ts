import type { SocketEventScopes } from '@forepath/identity/backend';

/** What running an operation does; clients can allow `read` automatically and still ask before the others. */
export type McpAccess = 'read' | 'write' | 'delete';

export const MCP_ACCESS_LEVELS: readonly McpAccess[] = ['read', 'write', 'delete'];

/** `request`: REST route, `action`: websocket-only command, `event`: live event (`wait_for_events`). */
export type McpOperationType = 'request' | 'action' | 'event';

export type JsonSchema = Record<string, unknown>;

export interface McpParameter {
  name: string;
  in: 'path' | 'query' | 'header';
  required: boolean;
  /** Path parameter that takes several segments (`docs/readme.md`). */
  multiSegment?: boolean;
  description?: string;
  schema?: JsonSchema;
}

export interface McpRequestBody {
  contentType: string;
  required: boolean;
  schema?: JsonSchema;
  /** Multipart fields that carry files. */
  fileFields: string[];
}

export interface McpHttpBinding {
  method: string;
  /** OpenAPI style path without the global prefix, e.g. `/invoices/{id}`. */
  path: string;
  parameters: McpParameter[];
  body?: McpRequestBody;
  responseSchema?: JsonSchema;
  responseContentTypes: string[];
}

/** Step a socket must take before it can send an action or receive events (select a workspace, join a room, ...). */
export interface McpSocketJoin {
  event: string;
  /** Relayed through the gateway's `forward` event. */
  forwarded?: boolean;
  /** Payload fields the caller provides (all required), with their description. */
  parameters: Record<string, string>;
  /** Event confirming the join; omitted when the server does not confirm. */
  confirmedBy?: string;
}

export interface McpSocketBinding {
  /** Socket name as used in `websocket:<name>:…` scopes. */
  socket: string;
  event: string;
  joins: readonly McpSocketJoin[];
  payloadSchema?: JsonSchema;
}

export interface McpActionBinding extends McpSocketBinding {
  /** Relayed through the gateway's `forward` event to the agent. */
  forwarded: boolean;
  /** Event that answers the action; omitted for actions that only report errors. */
  repliedBy?: string;
}

export interface McpOperation {
  id: string;
  type: McpOperationType;
  access: McpAccess;
  /** Body options that turn the call into access type `delete` (e.g. a forced push). */
  deleteWhen?: string[];
  /** Scope resource the operation belongs to, e.g. `invoices`. */
  area: string;
  summary: string;
  description?: string;
  /** Route path (requests only), known without resolving the binding. */
  path?: string;
  /** Scopes the token needs (all of them), read from the code. */
  scopes: string[];
  /** Roles the route is limited to; empty = every role. */
  roles: string[];
  http?: McpHttpBinding;
  action?: McpActionBinding;
  event?: McpSocketBinding;
}

/** A registered controller route, as found in the running application. */
export interface McpRoute {
  method: string;
  path: string;
  /** The last path parameter takes several segments (wildcard route). */
  wildcard: boolean;
  scopes: string[];
  roles: string[];
  /** Name for routes without a spec entry. */
  fallbackId: string;
  controller: abstract new (...args: never[]) => unknown;
  handler: string;
}

export interface McpSocketActionDefinition {
  event: string;
  access: McpAccess;
  summary: string;
  /** Operation id; defaults to the event name. */
  id?: string;
  joins?: readonly McpSocketJoin[];
  forwarded?: boolean;
  repliedBy?: string;
  /** Overrides the AsyncAPI payload (relayed events have no message of their own). */
  payloadSchema?: JsonSchema;
}

/** One Socket.IO namespace of the product. */
export interface McpSocketDefinition {
  /** Name in `websocket:<name>:…` scopes and AsyncAPI channels (`<name>/<event>`). */
  name: string;
  /** Socket.IO namespace without leading slash (read from the environment). */
  namespace: () => string;
  /** Client → server events and their scopes. */
  inbound: SocketEventScopes;
  /** Relayed events and their scopes. */
  forward?: SocketEventScopes;
  /** Server → client events and their scopes. */
  outbound: SocketEventScopes;
  /** Steps that deliver an event, in order; events without an entry use `defaultJoins`. */
  joins?: Readonly<Record<string, readonly McpSocketJoin[]>>;
  defaultJoins: readonly McpSocketJoin[];
  /** Outbound events that are answers or connection state, not live events. */
  internalEvents: readonly string[];
  actions: readonly McpSocketActionDefinition[];
}
