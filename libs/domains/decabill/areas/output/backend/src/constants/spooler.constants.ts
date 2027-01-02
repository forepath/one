import { SpoolJobStatus } from '@decabill/output-api';

/** These will not change any more, so they are deleted after a while. */
export const FINISHED_SPOOL_JOB_STATUSES: readonly SpoolJobStatus[] = [
  SpoolJobStatus.COMPLETED,
  SpoolJobStatus.FAILED,
  SpoolJobStatus.CANCELLED,
];

/** The first run and the ones after an error. */
export const SPOOL_JOB_MAX_ATTEMPTS = 3;
export const SPOOL_JOB_BACKOFF_MS = 10_000;
export const SPOOL_OUTPUT_MAX_BYTES = 50 * 1024 * 1024;
export const SPOOL_ERROR_MAX_LENGTH = 500;
export const SPOOL_TITLE_MAX_LENGTH = 255;
export const DEFAULT_SPOOL_RETENTION_DAYS = 7;

/** Jobs that wait longer have lost their place in the queue and are added again. */
export const SPOOL_STALE_QUEUED_MS = 2 * 60 * 1000;
/** Jobs that run longer were probably interrupted by a restart. */
export const SPOOL_STALE_PROCESSING_MS = 15 * 60 * 1000;
export const SPOOL_COORDINATOR_BATCH = 200;

/** Permissions that no token can have. For jobs of a kind that nobody knows (any more). */
export const NOT_FOR_TOKENS: readonly string[] = ['billing:admin', 'spooler:admin', '__unknown_spool_kind__:admin'];
/** Sends of an unknown document count as sends of an invoice. */
export const DEFAULT_SEND_SCOPE = 'invoices:admin';
