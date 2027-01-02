import { parseEnvFile } from '@forepath/decabill/backend/util-addon-scripts';
import { BadRequestException } from '@nestjs/common';

import { APP_STORE_ERROR_CODES } from '../constants/application-store.constants';

const MAX_VALUES = 200;

/** Customer values from a request: string values of known shape only. */
export function sanitizeValues(values: Record<string, unknown> | undefined): Record<string, string> {
  const result: Record<string, string> = {};

  if (!values) return result;

  const entries = Object.entries(values);

  if (entries.length > MAX_VALUES) throw new BadRequestException('Too many values');

  for (const [key, value] of entries) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(key)) throw new BadRequestException(`Invalid value key ${key}`);

    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      throw new BadRequestException(`${key} must be a text value`);
    }

    result[key] = String(value);
  }

  return result;
}

export function invalidValues(
  message: string,
  issues: Array<{ key: string; message: string }> = [],
): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    code: APP_STORE_ERROR_CODES.invalidValues,
    message,
    issues,
  });
}

/** On a server Docker Compose reads the `.env`, in a swarm Decabill does: a value it would read differently is refused. */
export function assertReadable(env: string, values: ReadonlyArray<readonly [string, string]>): void {
  const read = new Map(parseEnvFile(env));
  const wrong = [...values].filter(([key, value]) => read.get(key) !== value);

  if (wrong.length > 0) {
    throw invalidValues(
      `${wrong.map(([key]) => key).join(', ')}: a value must not end with a backslash`,
      wrong.map(([key]) => ({ key, message: 'must not end with a backslash' })),
    );
  }
}
