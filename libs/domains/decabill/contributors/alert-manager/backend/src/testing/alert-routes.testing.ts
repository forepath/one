import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { IS_PUBLIC_KEY, REQUIRE_SCOPES_KEY } from '@forepath/shared/backend/util-access';
import type { Type } from '@nestjs/common';

export const STAFF_REQUEST = { user: { id: 'staff', roles: ['admin'] } } as unknown as RequestWithUser;
export const CUSTOMER_REQUEST = { user: { id: 'alice', roles: ['user'] } } as unknown as RequestWithUser;

/** Permission and limit per minute of every route of a controller. */
export function routesOf(controller: Type<unknown>): Array<{ name: string; scopes: unknown; limit?: number }> {
  const prototype = controller.prototype as Record<string, object>;

  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => {
      const handler = prototype[name] as object;

      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler) ?? Reflect.getMetadata(IS_PUBLIC_KEY, controller)).toBeFalsy();

      return {
        name,
        scopes: Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler),
        limit: Reflect.getMetadata('THROTTLER:LIMITdefault', handler) as number | undefined,
      };
    });
}
