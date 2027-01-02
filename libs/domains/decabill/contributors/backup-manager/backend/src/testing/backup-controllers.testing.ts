/// <reference types="jest" />
import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { REQUIRE_SCOPES_KEY, type UserRole } from '@forepath/shared/backend/util-access';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

export interface TestedRoute {
  route: string;
  scopes: string[];
  throttled: boolean;
}

/** The routes of a controller with what they need. */
export function routesOf(controller: { prototype: object }): TestedRoute[] {
  const prototype = controller.prototype as Record<string, object>;

  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => ({
      route: `${RequestMethod[Reflect.getMetadata(METHOD_METADATA, prototype[name]) as RequestMethod]} ${Reflect.getMetadata(PATH_METADATA, prototype[name]) as string}`,
      scopes: (Reflect.getMetadata(REQUIRE_SCOPES_KEY, prototype[name]) as string[] | undefined) ?? [],
      throttled: Reflect.getMetadataKeys(prototype[name]).some((key) => String(key).includes('THROTTLER')),
    }));
}

export function requestOf(userId: string, role: UserRole): RequestWithUser {
  return { user: { id: userId, roles: [role] } } as unknown as RequestWithUser;
}

export function serviceMock<T extends string>(methods: readonly T[]): Record<T, jest.Mock> {
  return Object.fromEntries(methods.map((method) => [method, jest.fn().mockResolvedValue({})])) as Record<T, jest.Mock>;
}
