import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { describeController } from '@forepath/shared/backend/util-access';
import type { Type } from '@nestjs/common';

import { PROTECTED_KEY, UNPROTECTED_KEY } from './versions.constants';

const ALWAYS_CHANGES = /^(PUT|PATCH|DELETE) /;
/** Actions on an entry that exists, such as `POST /offers/:id/accept`. Others only create something. */
const ACTION = /^POST .*\/:/;

/** Routes that change something and neither check the version nor say why that is not needed. */
export function findUnprotectedRoutes(controllers: readonly Type[]): string[] {
  const routes = controllers.flatMap((controller) => {
    const prototype = controller.prototype as Record<string, object>;

    return describeController(controller)
      .filter(({ handler }) => {
        const method = prototype[handler.slice(handler.lastIndexOf('.') + 1)];

        return !Reflect.hasMetadata(PROTECTED_KEY, method) && !Reflect.getMetadata(UNPROTECTED_KEY, method)?.trim();
      })
      .map(({ route }) => route);
  });

  return [...new Set(routes)].filter((route) => ALWAYS_CHANGES.test(route) || ACTION.test(route)).sort();
}

/**
 * For the test of an application. The file names the routes from before the protection existed. It can only become
 * shorter: `UPDATE_UNPROTECTED_ROUTES=true` takes out what is done, and never adds a route.
 */
export function compareUnprotectedRoutes(
  file: string,
  controllers: readonly Type[],
  { CI, UPDATE_UNPROTECTED_ROUTES }: NodeJS.ProcessEnv,
): { added: string[]; done: string[] } {
  const stored = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
  const current = findUnprotectedRoutes(controllers);
  const remaining = stored.filter((route) => current.includes(route));
  const added = current.filter((route) => !stored.includes(route));

  if (UPDATE_UNPROTECTED_ROUTES === 'true' && !CI) {
    writeFileSync(file, `${remaining.join('\n')}\n`);

    return { added, done: [] };
  }

  return { added, done: stored.filter((route) => !current.includes(route)) };
}
