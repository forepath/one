export const DEFAULT_JOBS_PER_PAGE = 50;
export const MAX_JOBS_PER_PAGE = 100;

/** BullMQ cannot search by name. A filter looks at this many jobs, newest first. */
export const MAX_SEARCHED_JOBS = 2_000;
export const SEARCH_PAGE_SIZE = 200;

/** A busy queue changes many times per second, and the page needs at most one notice. */
export const QUEUE_NOTICE_INTERVAL_MS = 1_000;
/** A service that stops does not say so. Its state is compared this often. */
export const SERVICE_STATE_INTERVAL_MS = 15_000;

export const MAX_ERROR_LENGTH = 500;
