import { instanceToPlain, plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import type { EventDefinition } from './contributor-event';

/** Takes out the fields that an event does not declare, and says which ones are wrong. */
export function checkEventData(
  { payload }: EventDefinition,
  data: Record<string, unknown>,
): { data: Record<string, unknown>; problems: string[] } {
  const instance = plainToInstance(payload, data);
  const errors = validateSync(instance, { whitelist: true, forbidUnknownValues: false });

  return {
    data: instanceToPlain(instance),
    problems: errors.flatMap(({ property, constraints }) => [property, ...Object.values(constraints ?? {})].join(': ')),
  };
}
