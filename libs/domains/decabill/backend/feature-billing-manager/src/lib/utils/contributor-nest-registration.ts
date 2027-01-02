import type { Registration } from '@forepath/shared/backend/util-contributors';
import type { Type } from '@nestjs/common';

import {
  registerContributorNestModules,
  type RegisteredContributorNestModule,
  sanitizeContributorSourceKey,
} from './contributor-nest.types';

/**
 * Modules of packages in the old format. Everything built in is a registration, see `contributors.ts` of the app, and
 * no package may take the key of such an add-on.
 */
export function resolveContributorNestImports(
  extra: RegisteredContributorNestModule[] = [],
  registered: readonly Pick<Registration, 'key' | 'family'>[] = [],
): Type<unknown>[] {
  const taken = new Set(registered.filter(({ family }) => family === 'addon').map(({ key }) => key));

  if (extra.some(({ source, sourceKey }) => source === 'addon' && taken.has(sanitizeContributorSourceKey(sourceKey)))) {
    throw new Error('Duplicate contributor nestModule registration');
  }

  return registerContributorNestModules(extra);
}
