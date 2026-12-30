import {
  IS_PUBLIC_KEY,
  REQUIRE_PASSWORD_SESSION_KEY,
  REQUIRE_SCOPES_KEY,
  USERS_ROLES_KEY,
} from '@forepath/identity/backend';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import type { McpRoute } from './mcp-catalog.types';

type ControllerClass = McpRoute['controller'];

/** `METHOD /path` with every parameter name removed: spec and code may name path parameters differently. */
export function routeKey(method: string, path: string): string {
  const normalized = `/${path}`
    .replace(/\/{2,}/g, '/')
    .replace(/[:*][A-Za-z0-9_]+|\{[^}]+\}/g, '{}')
    .replace(/\/+$/, '');

  return `${method.toUpperCase()} ${normalized || '/'}`;
}

function toArray(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string');
}

function joinPath(base: string, sub: string): string {
  const path = `/${base}/${sub}`.replace(/\/{2,}/g, '/').replace(/\/+$/, '');

  return (path || '/').replace(/[:*]([A-Za-z0-9_]+)/g, '{$1}');
}

/**
 * Every route of the given controllers a personal access token can reach. Public routes, routes for interactive
 * sessions only and routes without scopes are left out, exactly as `PatScopesGuard` refuses them.
 */
export function discoverPatRoutes(controllers: Iterable<ControllerClass>): McpRoute[] {
  const routes: McpRoute[] = [];

  for (const controller of new Set(controllers)) {
    const bases = toArray(Reflect.getMetadata(PATH_METADATA, controller) ?? '');
    const prototype = controller.prototype as Record<string, unknown>;
    const names = new Set<string>();

    for (let proto = prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
      Object.getOwnPropertyNames(proto).forEach((name) => names.add(name));
    }

    for (const name of names) {
      const handler =
        name === 'constructor' ? undefined : Object.getOwnPropertyDescriptor(findOwner(prototype, name), name)?.value;

      if (typeof handler !== 'function') {
        continue;
      }

      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;

      if (method === undefined || !['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(RequestMethod[method])) {
        continue;
      }

      const read = <T>(key: string): T | undefined =>
        (Reflect.getMetadata(key, handler) as T | undefined) ?? (Reflect.getMetadata(key, controller) as T | undefined);
      const scopes = read<string[]>(REQUIRE_SCOPES_KEY) ?? [];

      if (read(IS_PUBLIC_KEY) || read(REQUIRE_PASSWORD_SESSION_KEY) || scopes.length === 0) {
        continue;
      }

      for (const base of bases) {
        for (const sub of toArray(Reflect.getMetadata(PATH_METADATA, handler) ?? '')) {
          routes.push({
            method: RequestMethod[method],
            path: joinPath(base, sub),
            wildcard: /\/\*[A-Za-z0-9_]+$/.test(`/${sub}`),
            scopes: [...scopes],
            roles: [...(read<string[]>(USERS_ROLES_KEY) ?? [])],
            fallbackId: fallbackId(controller.name, name),
            controller,
            handler: name,
          });
        }
      }
    }
  }

  return routes;
}

function findOwner(prototype: object, name: string): object {
  let owner = prototype;

  while (!Object.prototype.hasOwnProperty.call(owner, name)) {
    owner = Object.getPrototypeOf(owner) as object;
  }

  return owner;
}

function fallbackId(controllerName: string, handler: string): string {
  const base = controllerName.replace(/Controller$/, '') || controllerName;

  return `${base.charAt(0).toLowerCase()}${base.slice(1)}_${handler}`.replace(/[^A-Za-z0-9_]/g, '_');
}
