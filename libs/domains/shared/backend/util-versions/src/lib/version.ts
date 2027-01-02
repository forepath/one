import { createHmac } from 'node:crypto';

import { deriveKey } from '@shared/backend/util-crypto';
import { getMetadataArgsStorage, type ObjectLiteral } from 'typeorm';
import type { ColumnOptions } from 'typeorm';

const LENGTH = 22;
const NUMBER_TYPES = new Set<unknown>(['numeric', 'decimal', 'dec', 'money']);

type EntityClass<T> = new () => T;

/** Order of the keys does not matter: the database may store them in another one. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([key, entry]) => [key, sortKeys(entry)]),
  );
}

/** The same text for a value that was just saved and for the one the database returns for it. */
function toComparable(value: unknown, { type, scale }: ColumnOptions): unknown {
  if (value === null || value === undefined) return null;
  if (NUMBER_TYPES.has(type)) return scale === undefined ? String(Number(value)) : Number(value).toFixed(scale);
  if (value instanceof Date) return type === 'date' ? value.toISOString().slice(0, 10) : value.toISOString();
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);

  return sortKeys(value);
}

/** Version of something without a table of its own. Nobody can guess the values from it, because it needs a key. */
export function versionOf(name: string, values: readonly unknown[]): string {
  return createHmac('sha256', deriveKey('entry-version'))
    .update(JSON.stringify([name, values]))
    .digest('base64url')
    .slice(0, LENGTH);
}

/** Tells whether somebody has changed an entry. Create it with `version`. */
export class EntryVersion<T extends ObjectLiteral = ObjectLiteral> {
  private readonly columns: Map<string, ColumnOptions>;

  constructor(
    readonly entity: EntityClass<T>,
    readonly fields: readonly (keyof T & string)[],
  ) {
    const parents = new Set<unknown>();

    for (let type: unknown = entity; typeof type === 'function' && type.name; type = Object.getPrototypeOf(type)) {
      parents.add(type);
    }

    this.columns = new Map(
      getMetadataArgsStorage()
        .columns.filter(({ target }) => parents.has(target))
        .map(({ propertyName, options }) => [propertyName, options]),
    );

    const unknown = fields.filter((field) => !this.columns.has(field));

    if (fields.length === 0 || unknown.length > 0) {
      throw new Error(`Version of ${entity.name}: ${unknown.join(', ') || 'no field'} is not a column`);
    }
  }

  get name(): string {
    return this.entity.name;
  }

  /** For the DTO. The entry has to be loaded with all fields of the version. */
  of(entry: T): string {
    const values = this.fields.map((field) => {
      const options = this.columns.get(field) as ColumnOptions;

      if (entry[field] === undefined && options.select === false) {
        throw new Error(`Version of ${this.name}: load the hidden column ${field} as well`);
      }

      return toComparable(entry[field], options);
    });

    return versionOf(this.name, values);
  }
}

/**
 * Names the fields that a person can edit. Only these count, so a job that stores a measured value causes no conflict.
 * Nobody can guess a secret field from the version, because it is calculated with a key.
 */
export function version<T extends ObjectLiteral>(
  entity: EntityClass<T>,
  fields: readonly (keyof T & string)[],
): EntryVersion<T> {
  return new EntryVersion(entity, fields);
}
