import type { COMPOSE_JOBS } from './compose-jobs.constants';

export const MIB = 1024 * 1024;

export const MIN_MEMORY_LIMIT_BYTES = 6 * MIB;

export const MAX_SERVICE_NAME_LENGTH = 128;

/** Enough to see what is wrong; the response stays small whatever the file repeats. */
export const MAX_HINTS = 200;

/** Files after the references are written out, and as Docker resolves them. */
export const RESOLVED_FILE_MAX_BYTES = 1024 * 1024;

/** Largest first argument of jobs that do not read a file of a customer. */
export const COMPOSE_JOB_MAX_BYTES: Partial<Record<keyof typeof COMPOSE_JOBS, number>> = {
  unprotected: RESOLVED_FILE_MAX_BYTES,
  ownedFile: RESOLVED_FILE_MAX_BYTES,
};

/** Largest compose file, as written by the customer or read from a server. */
export const COMPOSE_FILE_MAX_BYTES = 128 * 1024;
