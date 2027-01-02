import type { ArchivedExport, SpooledJob } from '../types/spool-kinds.types';

import { permanentSpoolError } from './spool-errors.utils';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INVALID_DOWNLOAD = 'Invalid download job input';

/** Reads an id from the input of a job. Ends the job when it is none. */
export function readSpoolId({ payload }: Pick<SpooledJob, 'payload'>, key: string, message = INVALID_DOWNLOAD): string {
  const value = payload[key];

  if (typeof value !== 'string' || !UUID_V4.test(value)) throw permanentSpoolError(message);

  return value;
}

/** Reads an optional text from the input of a job. Ends the job when the value is not allowed. */
export function readSpoolText<T extends string = string>(
  { payload }: Pick<SpooledJob, 'payload'>,
  key: string,
  allowed?: readonly T[],
): T | undefined {
  const value = payload[key];

  if (value === undefined || value === null || value === '') return undefined;

  if (typeof value !== 'string' || value.length > 64 || (allowed && !(allowed as readonly string[]).includes(value))) {
    throw permanentSpoolError(INVALID_DOWNLOAD);
  }

  return value as T;
}

/** Name for a file to download, without anything that a header or a folder could misunderstand. */
export function toSpoolFileName(name: string, fallback = 'document'): string {
  return name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200) || fallback;
}

/** Remembers in the job where the signed copy of its file is. */
export function toArchivePayload({ storedFileId, storageKey }: ArchivedExport): Record<string, string> {
  return { archivedStoredFileId: storedFileId, archivedStorageKey: storageKey };
}
