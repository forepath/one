import { REQUIRE_SCOPES_KEY } from '@forepath/shared/backend/util-access';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

/** All routes of a controller with the access that they need. */
export function listRoutes(controller: {
  prototype: object;
}): Array<{ route: string; scopes: string[]; throttled: boolean }> {
  const prototype = controller.prototype as Record<string, object>;

  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor' && Reflect.hasMetadata(PATH_METADATA, prototype[name] as object))
    .map((name) => {
      const handler = prototype[name] as object;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];

      return {
        route: `${method} ${Reflect.getMetadata(PATH_METADATA, handler) as string}`,
        scopes: (Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler) as string[] | undefined) ?? [],
        throttled: Reflect.getMetadataKeys(handler).some((key) => String(key).includes('THROTTLER')),
      };
    });
}
