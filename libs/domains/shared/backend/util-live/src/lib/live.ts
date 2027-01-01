import type { ObjectLiteral } from 'typeorm';

import type { LiveDefinition, LiveEntity, LiveOptions } from './live.types';

/** Declares what of an area is live, and who may watch it. */
export function live(area: string, options: LiveOptions): LiveDefinition {
  return { area, ...options };
}

/** A table whose changes send a notice by themselves. */
export function liveEntity<T extends ObjectLiteral>(
  entity: LiveEntity<T>['entity'],
  options: Omit<LiveEntity<T>, 'entity'> = {},
): LiveEntity {
  return { entity, ...options };
}
