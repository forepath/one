import type { SocketEventScopes } from '@forepath/identity/backend';

import { deriveHttpBinding } from './derived-schema';
import {
  MCP_ACCESS_LEVELS,
  type McpAccess,
  type McpHttpBinding,
  type McpOperation,
  type McpParameter,
  type McpRequestBody,
  type McpRoute,
  type McpSocketDefinition,
  type McpSocketJoin,
} from './mcp-catalog.types';
import { routeKey } from './route-discovery';
import { inlineSchema, resolvePointer } from './schema-resolver';

/** Vendor extension of the OpenAPI specs: `read` for POST previews, `delete` for irreversible actions, `none` to leave it out. */
export const MCP_ACCESS_EXTENSION = 'x-mcp-access';
/** Vendor extension: names of body options that make a call irreversible. */
export const MCP_DELETE_WHEN_EXTENSION = 'x-mcp-delete-when';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
/** Set by the server itself; never taken from a caller. */
const RESERVED_HEADERS = new Set([
  'authorization',
  'cookie',
  'host',
  'content-type',
  'content-length',
  'accept',
  'x-tenant',
  'x-correlation-id',
  'x-request-id',
]);

type Json = Record<string, unknown>;

/** Lazily resolved spec entry: writing out 1,000 request bodies up front would only cost memory. */
interface SpecOperation {
  id: string;
  access?: McpAccess;
  isLeftOut: boolean;
  deleteWhen?: string[];
  summary: string;
  description?: string;
  binding: () => McpHttpBinding;
}

export interface BuildCatalogInput {
  routes: readonly McpRoute[];
  /** OpenAPI documents; the first one that describes a route wins. */
  openApiDocuments: readonly unknown[];
  asyncApiDocument?: unknown;
  sockets: readonly McpSocketDefinition[];
}

/**
 * The operations of the running application: registered routes (scopes and roles from the code) described by the API
 * specs, plus websocket-only actions and live events.
 */
export function buildCatalog(input: BuildCatalogInput): Map<string, McpOperation> {
  const catalog = new Map<string, McpOperation>();
  const spec = new Map<string, SpecOperation>();

  for (const document of input.openApiDocuments) {
    for (const [key, operation] of readOpenApi(document)) {
      if (!spec.has(key)) {
        spec.set(key, operation);
      }
    }
  }

  for (const route of input.routes) {
    const described = spec.get(routeKey(route.method, route.path));

    if (described?.isLeftOut) continue;

    add(
      catalog,
      {
        id: described?.id ?? route.fallbackId,
        type: 'request',
        access: described?.access ?? defaultAccess(route.method),
        ...(described?.deleteWhen ? { deleteWhen: described.deleteWhen } : {}),
        area: areaOf(route.scopes),
        summary: described?.summary ?? `${route.method} ${route.path}`,
        description: described?.description,
        path: route.path,
        scopes: route.scopes,
        roles: route.roles,
      },
      () => markWildcard(route, described ? described.binding() : deriveHttpBinding(route)),
    );
  }

  for (const socket of input.sockets) {
    addSocket(catalog, socket, input.asyncApiDocument);
  }

  return catalog;
}

function add(catalog: Map<string, McpOperation>, operation: McpOperation, http?: () => McpHttpBinding): void {
  let id = operation.id;

  for (let suffix = 2; catalog.has(id); suffix += 1) {
    id = `${operation.id}_${suffix}`;
  }

  const entry: McpOperation = { ...operation, id };

  if (http) {
    let binding: McpHttpBinding | undefined;

    Object.defineProperty(entry, 'http', { get: () => (binding ??= http()) });
  }

  catalog.set(id, entry);
}

function defaultAccess(method: string): McpAccess {
  if (method === 'GET') {
    return 'read';
  }

  return method === 'DELETE' ? 'delete' : 'write';
}

function markWildcard(route: McpRoute, binding: McpHttpBinding): McpHttpBinding {
  const last = route.wildcard ? /\{([^}]+)\}$/.exec(binding.path)?.[1] : undefined;

  return last
    ? {
        ...binding,
        parameters: binding.parameters.map((parameter) =>
          parameter.in === 'path' && parameter.name === last ? { ...parameter, multiSegment: true } : parameter,
        ),
      }
    : binding;
}

/** Scope resource of the first domain scope (`websocket:` scopes only open a socket). */
export function areaOf(scopes: readonly string[]): string {
  const scope = scopes.find((item) => !item.startsWith('websocket:')) ?? scopes[0] ?? 'other';

  return scope.replace(/:(read|write|admin)$/, '');
}

function readOpenApi(document: unknown): Map<string, SpecOperation> {
  const operations = new Map<string, SpecOperation>();
  const paths = ((document as Json | undefined)?.['paths'] ?? {}) as Record<string, Json>;

  for (const [path, item] of Object.entries(paths)) {
    for (const method of HTTP_METHODS) {
      const operation = item?.[method] as Json | undefined;

      if (!operation) {
        continue;
      }

      const access = operation[MCP_ACCESS_EXTENSION] as McpAccess;
      const deleteWhen = operation[MCP_DELETE_WHEN_EXTENSION];

      operations.set(routeKey(method, path), {
        id: String(operation['operationId'] ?? `${method}_${path.replace(/\W+/g, '_')}`),
        isLeftOut: operation[MCP_ACCESS_EXTENSION] === 'none',
        access: MCP_ACCESS_LEVELS.includes(access) ? access : undefined,
        deleteWhen: Array.isArray(deleteWhen) ? deleteWhen.map(String) : undefined,
        summary: String(operation['summary'] ?? `${method.toUpperCase()} ${path}`),
        description: typeof operation['description'] === 'string' ? operation['description'].trim() : undefined,
        binding: () => readHttpBinding(document, method, path, item, operation),
      });
    }
  }

  return operations;
}

function readHttpBinding(document: unknown, method: string, path: string, item: Json, operation: Json): McpHttpBinding {
  const parameters = new Map<string, McpParameter>();

  for (const raw of [...((item['parameters'] as unknown[]) ?? []), ...((operation['parameters'] as unknown[]) ?? [])]) {
    const parameter = deref(document, raw);
    const name = String(parameter['name'] ?? '');
    const location = parameter['in'] as McpParameter['in'];

    if (!name || !['path', 'query', 'header'].includes(location)) {
      continue;
    }

    if (location === 'header' && RESERVED_HEADERS.has(name.toLowerCase())) {
      continue;
    }

    parameters.set(`${location}:${name}`, {
      name,
      in: location,
      required: location === 'path' || parameter['required'] === true,
      description: typeof parameter['description'] === 'string' ? parameter['description'].trim() : undefined,
      schema: inlineSchema(document, parameter['schema']),
    });
  }

  const success = Object.entries((operation['responses'] ?? {}) as Record<string, unknown>)
    .filter(([status]) => status.startsWith('2'))
    .map(([, response]) => (deref(document, response)['content'] ?? {}) as Record<string, Json>);
  const json = success.map((content) => content['application/json']?.['schema']).find(Boolean);

  return {
    method: method.toUpperCase(),
    path,
    parameters: [...parameters.values()],
    body: readBody(document, operation['requestBody']),
    responseSchema: json ? inlineSchema(document, json) : undefined,
    responseContentTypes: [...new Set(success.flatMap((content) => Object.keys(content)))],
  };
}

function readBody(document: unknown, raw: unknown): McpRequestBody | undefined {
  if (!raw) {
    return undefined;
  }

  const body = deref(document, raw);
  const content = (body['content'] ?? {}) as Record<string, Json>;
  const contentType =
    ['application/json', 'multipart/form-data'].find((type) => content[type]) ?? Object.keys(content)[0];

  if (!contentType) {
    return undefined;
  }

  const schema = inlineSchema(document, content[contentType]['schema']);
  const properties = (schema?.['properties'] ?? {}) as Record<string, Json>;

  return {
    contentType,
    required: body['required'] === true,
    schema,
    fileFields:
      contentType === 'multipart/form-data'
        ? Object.keys(properties).filter((name) => isFileField(properties[name]))
        : [],
  };
}

function isFileField(schema: Json | undefined): boolean {
  const candidate = (schema?.['type'] === 'array' ? schema['items'] : schema) as Json | undefined;

  return candidate?.['format'] === 'binary' || typeof candidate?.['contentMediaType'] === 'string';
}

function deref(document: unknown, node: unknown): Json {
  const ref = (node as Json | undefined)?.['$ref'];

  return ((typeof ref === 'string' ? resolvePointer(document, ref) : node) ?? {}) as Json;
}

function addSocket(catalog: Map<string, McpOperation>, socket: McpSocketDefinition, document: unknown): void {
  const connectScope = `websocket:${socket.name}:read`;
  const scopesOf = (scopes: SocketEventScopes | undefined, event: string) => scopes?.[event] ?? [];
  const joinScopesOf = (joins: readonly McpSocketJoin[]) =>
    joins.flatMap((join) => scopesOf(join.forwarded ? socket.forward : socket.inbound, join.event));

  for (const action of socket.actions) {
    const eventScopes = scopesOf(action.forwarded ? socket.forward : socket.inbound, action.event);
    const joins = action.joins ?? [];
    const channel = readChannel(document, `${socket.name}/${action.event}`);

    add(catalog, {
      id: action.id ?? action.event,
      type: 'action',
      access: action.access,
      area: areaOf(eventScopes),
      summary: action.summary,
      description: channel.description,
      scopes: withoutImplied([connectScope, ...joinScopesOf(joins), ...eventScopes]),
      roles: [],
      action: {
        socket: socket.name,
        event: action.event,
        joins,
        forwarded: action.forwarded ?? false,
        repliedBy: action.repliedBy,
        payloadSchema: action.payloadSchema ?? channel.payload,
      },
    });
  }

  for (const [event, scopes] of Object.entries(socket.outbound)) {
    if (socket.internalEvents.includes(event)) {
      continue;
    }

    const joins = socket.joins?.[event] ?? socket.defaultJoins;
    const channel = readChannel(document, `${socket.name}/${event}`);

    add(catalog, {
      id: `${socket.name}/${event}`,
      type: 'event',
      access: 'read',
      area: areaOf(scopes),
      summary: `Live event ${event}${channel.title ? `: ${channel.title}` : ''}`,
      description: channel.description,
      scopes: withoutImplied([connectScope, ...joinScopesOf(joins), ...scopes]),
      roles: [],
      event: { socket: socket.name, event, joins, payloadSchema: channel.payload },
    });
  }
}

/** Drop duplicates and `read` scopes a listed `write` scope of the same resource already covers. */
function withoutImplied(scopes: readonly string[]): string[] {
  const all = new Set(scopes);

  return [...all].filter((scope) => !(scope.endsWith(':read') && all.has(scope.replace(/:read$/, ':write'))));
}

function readChannel(document: unknown, name: string): { title?: string; description?: string; payload?: Json } {
  const channel = ((document as Json | undefined)?.['channels'] as Record<string, Json> | undefined)?.[name];

  if (!channel) {
    return {};
  }

  const message = deref(document, Object.values((channel['messages'] ?? {}) as Json)[0]);
  const description = channel['description'] ?? message['description'] ?? message['summary'];

  return {
    title: typeof message['title'] === 'string' ? message['title'] : undefined,
    description: typeof description === 'string' ? description.trim() : undefined,
    payload: inlineSchema(document, message['payload']),
  };
}

/** Routes the API spec does not describe (`METHOD /path`); products test that this stays empty. */
export function findUndescribedRoutes(routes: readonly McpRoute[], openApiDocument: unknown): string[] {
  const described = readOpenApi(openApiDocument);

  return routes
    .map((route) => routeKey(route.method, route.path))
    .filter((key) => !described.has(key))
    .sort();
}
