import { RequestMethod, type Type } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { MetadataScanner } from '@nestjs/core';

import {
  ACCESS_KEY,
  IS_PUBLIC_KEY,
  REQUIRE_PASSWORD_SESSION_KEY,
  REQUIRE_SCOPES_KEY,
  USERS_ROLES_KEY,
} from './access.constants';
import type { AccessKind, DeclaredAccess, LiveConnectionInfo, LiveConnectionAccess, RouteAccess } from './access.types';

const THROTTLE_LIMIT_KEY = 'THROTTLER:LIMITdefault';
const THROTTLE_TTL_KEY = 'THROTTLER:TTLdefault';
const GATEWAY_KEY = 'websockets:is_gateway';
const GATEWAY_OPTIONS_KEY = 'websockets:gateway_options';
const MESSAGE_MAPPING_KEY = 'websockets:message_mapping';
const MESSAGE_KEY = 'message';

const scanner = new MetadataScanner();

function joinPath(...parts: unknown[]): string {
  return `/${parts
    .map((part) => String(part ?? '').replace(/^\/|\/$/g, ''))
    .filter(Boolean)
    .join('/')}`;
}

function nameOf(value: unknown): string {
  return typeof value === 'function' ? value.name : (value?.constructor?.name ?? String(value));
}

/** The same order as in the guards: public first, then roles, then the kind of session. */
function findKind(
  isPublic: boolean,
  roles: readonly string[],
  interactive: boolean,
  declared?: DeclaredAccess,
): AccessKind | undefined {
  if (isPublic) return declared?.kind === 'service' ? 'service' : 'public';
  if (roles.length > 0) return 'admin';
  if (interactive) return 'interactive';

  return declared?.kind === 'public' ? undefined : declared?.kind;
}

/** Reads who may call the routes of a controller. */
export function describeController(controller: Type): RouteAccess[] {
  const prototype = controller.prototype as Record<string, object>;

  return scanner.getAllMethodNames(prototype).flatMap((name) => {
    const handler = prototype[name];
    const path = Reflect.getMetadata(PATH_METADATA, handler) as string | string[] | undefined;

    if (path === undefined) return [];

    const read = <T>(key: string): T | undefined =>
      (Reflect.getMetadata(key, handler) as T | undefined) ?? (Reflect.getMetadata(key, controller) as T | undefined);
    const roles = read<string[]>(USERS_ROLES_KEY) ?? [];
    const interactive = read<boolean>(REQUIRE_PASSWORD_SESSION_KEY) ?? false;
    const declared = read<DeclaredAccess>(ACCESS_KEY);
    const limit = read<number>(THROTTLE_LIMIT_KEY);
    const ttl = read<number>(THROTTLE_TTL_KEY);
    const access: Omit<RouteAccess, 'route'> = {
      handler: `${controller.name}.${name}`,
      access: findKind(read<boolean>(IS_PUBLIC_KEY) ?? false, roles, interactive, declared),
      roles: interactive ? [...roles, 'no tokens'] : roles,
      scopes: read<string[]>(REQUIRE_SCOPES_KEY) ?? [],
      guards: [controller, handler].flatMap((target) =>
        ((Reflect.getMetadata(GUARDS_METADATA, target) as unknown[] | undefined) ?? []).map(nameOf),
      ),
      limit: limit === undefined ? undefined : `${limit} per ${Number(ttl) / 1000} s`,
      open: declared?.protectedBy ? { reason: declared.reason, protectedBy: declared.protectedBy } : undefined,
    };
    const method = RequestMethod[(Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod) ?? RequestMethod.GET];
    const bases = [Reflect.getMetadata(PATH_METADATA, controller) as string | string[]].flat();

    return bases.flatMap((base) =>
      [path].flat().map((own) => ({ route: `${method} ${joinPath(base, own)}`, ...access })),
    );
  });
}

export function isGateway(value: unknown): value is Type {
  return typeof value === 'function' && Reflect.getMetadata(GATEWAY_KEY, value) === true;
}

/** Reads who may open a live connection, and the permissions of its messages. */
export function describeGateway(gateway: Type): LiveConnectionInfo {
  const prototype = gateway.prototype as Record<string, object>;
  const declared = Reflect.getMetadata(ACCESS_KEY, gateway) as LiveConnectionAccess | undefined;
  const options = Reflect.getMetadata(GATEWAY_OPTIONS_KEY, gateway) as { namespace?: unknown } | undefined;
  const messages = scanner
    .getAllMethodNames(prototype)
    .filter((name) => Reflect.getMetadata(MESSAGE_MAPPING_KEY, prototype[name]))
    .map((name) => Reflect.getMetadata(MESSAGE_KEY, prototype[name]) as string);

  return {
    namespace: String(options?.namespace ?? ''),
    gateway: gateway.name,
    access: declared?.access,
    inbound: {
      ...declared?.inbound,
      ...Object.fromEntries(messages.map((message) => [message, declared?.inbound?.[message]])),
    },
    outbound: { ...declared?.outbound },
  };
}

/** What is missing or contradicts itself. The application does not start with one of these. */
export function findAccessProblems(routes: readonly RouteAccess[], live: readonly LiveConnectionInfo[] = []): string[] {
  const ofRoutes = routes.flatMap(({ route, handler, access, open }) => {
    if (!access) {
      return [
        `${route} (${handler}) does not say who may call it. Add @SignedIn, @UsersRoles, @ServiceAccess or @Public`,
      ];
    }

    if (access === 'public' && !(open?.reason?.trim() && open.protectedBy?.trim())) {
      return [`${route} (${handler}) is public and does not say why, and what protects it`];
    }

    return [];
  });
  const ofLive = live.flatMap(({ namespace, gateway, access, inbound }) => {
    if (!access) return [`${namespace} (${gateway}) does not say who may connect. Add @LiveConnection`];
    if (access === 'service') return [];

    return Object.entries(inbound)
      .filter(([, scopes]) => scopes === undefined)
      .map(([message]) => `${namespace} (${gateway}) does not say which permission the message "${message}" needs`);
  });

  return [...ofRoutes, ...ofLive];
}

function describe(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(', ');
}

/** One line per route and message, sorted, so that every change of access shows up as a changed line. */
export function formatAccessList(routes: readonly RouteAccess[], live: readonly LiveConnectionInfo[] = []): string {
  const ofRoutes = routes.map(
    ({ route, access, roles, scopes, guards, limit, open }) =>
      `${route}: ${describe(
        `${access ?? 'MISSING'}${roles.length > 0 ? ` (${roles.join(', ')})` : ''}`,
        scopes.length > 0 && `scopes ${scopes.join(' + ')}`,
        guards.length > 0 && `guards ${guards.join(' + ')}`,
        limit && `limit ${limit}`,
        open && `protected by ${open.protectedBy}`,
      )}`,
  );
  const ofLive = live.flatMap(({ namespace, access, inbound, outbound }) => [
    `LIVE ${namespace}: ${access ?? 'MISSING'}`,
    ...Object.entries({ in: inbound, out: outbound }).flatMap(([direction, messages]) =>
      Object.entries(messages).map(
        ([message, scopes]) =>
          `LIVE ${namespace} ${direction} ${message}: ${scopes === undefined ? 'no tokens' : `scopes ${scopes.join(' + ') || 'none'}`}`,
      ),
    ),
  ]);

  return `${[...new Set([...ofRoutes, ...ofLive])].sort().join('\n')}\n`;
}
