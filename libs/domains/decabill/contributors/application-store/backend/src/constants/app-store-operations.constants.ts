import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';

/** Neither succeeded nor failed. */
export const OPEN_OPERATION_STATUSES: AppStoreOperationEntity['status'][] = ['queued', 'waiting', 'running'];

export const STATUS_WAIT_MS = 90_000;

/** Longest wait while containers still report `starting` (first starts migrate databases or build a project). */
export const STARTING_WAIT_MS = 5 * 60_000;

export const STATUS_POLL_MS = 5_000;

export const STALE_OPERATION_MS = 45 * 60_000;

export const HOST_SCRIPT_TIMEOUT_MS = 10 * 60_000;

/** Waiting operations that are looked at in one go. */
export const QUEUE_LIMIT = 200;

/** The job does not wait longer for the queue, which goes on by itself: other tenants and swarms come next. */
export const QUEUE_WAIT_MS = 5_000;
