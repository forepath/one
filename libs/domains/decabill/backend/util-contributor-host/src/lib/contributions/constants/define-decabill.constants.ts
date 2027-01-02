/** Kinds of contributors. They are stored with job runs and are part of routes, so they never change. */
export const DECABILL_CONTRIBUTOR_FAMILIES = ['provider', 'addon', 'integrated', 'script'] as const;

/** Versions of this host API, the newest first. */
export const DECABILL_HOST_API_VERSIONS: readonly number[] = [1];
