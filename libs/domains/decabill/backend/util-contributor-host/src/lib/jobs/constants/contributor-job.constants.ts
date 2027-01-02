export const CONTRIBUTOR_JOB_MIN_INTERVAL_MS = 15_000;

export const CONTRIBUTOR_JOB_MAX_INTERVAL_MS = 86_400_000;

export const CONTRIBUTOR_JOB_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

export const RESERVED_CONTRIBUTOR_JOB_KEYS = new Set(['coordinator', 'unit']);
