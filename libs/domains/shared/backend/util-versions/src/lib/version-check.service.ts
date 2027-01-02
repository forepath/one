import { ConflictException, Injectable } from '@nestjs/common';
import { DataSource, type FindOneOptions, type ObjectLiteral, QueryFailedError } from 'typeorm';

import { EntryLockService } from './entry-lock.service';
import { ENTRY_CHANGED } from './versions.constants';
import type { VersionedEntry, VersionedValue } from './versions.types';

const INVALID_ID = '22P02';

@Injectable()
export class VersionCheckService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly locks: EntryLockService,
  ) {}

  /**
   * Runs `change` only if the entry is still as the person has seen it, and lets nobody else save it meanwhile. Bulk
   * actions and live connections call this for every entry, routes use `@Protected`.
   *
   * @param readCurrent Returns the entry for the answer. It has to check the access and throw the usual error.
   */
  async run<T>(
    { version, id, expected }: VersionedEntry,
    change: () => Promise<T>,
    readCurrent: () => unknown,
  ): Promise<T> {
    return await this.runValue(
      { key: `${version.name}:${id}`, expected },
      async () => {
        const entry = await this.load(version.entity, version.fields, id);

        // Without the entry, the change itself gives the usual answer
        return entry ? version.of(entry) : expected;
      },
      change,
      readCurrent,
    );
  }

  /** The same for something without a row of its own, whose version the caller reads. */
  async runValue<T>(
    { key, expected }: VersionedValue,
    readVersion: () => Promise<string>,
    change: () => Promise<T>,
    readCurrent: () => unknown,
  ): Promise<T> {
    return await this.locks.run(key, async () => {
      if ((await readVersion()) !== expected) {
        throw new ConflictException({
          statusCode: 409,
          code: ENTRY_CHANGED,
          message: 'Somebody else has changed this entry in the meantime',
          current: await readCurrent(),
        });
      }

      return await change();
    });
  }

  private async load(
    entity: new () => ObjectLiteral,
    fields: readonly string[],
    id: string,
  ): Promise<ObjectLiteral | null> {
    const select = Object.fromEntries(['id', ...fields].map((field) => [field, true]));

    try {
      return await this.dataSource.getRepository(entity).findOne({ where: { id }, select } as FindOneOptions);
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === INVALID_ID)
        return null;

      throw error;
    }
  }
}
