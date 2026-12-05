/**
 * Per-route rate limits (default throttler, tracked per client IP) for routes that are expensive for the platform or
 * an upstream provider. They override the global `RATE_LIMIT_*` window for these routes only.
 */
const perMinute = (limit: number) => ({ default: { limit, ttl: 60_000 } });

/** Server provisioning creates paid cloud servers with the operator's provider token. */
export const PROVISIONING_THROTTLE = perMinute(5);
/** OpenAI-compatible completions / responses (each request runs a full agent turn). */
export const COMPLETIONS_THROTTLE = perMinute(60);
/** Atlassian connection tests and manual context-import runs (remote API crawl + embedding). */
export const CONTEXT_IMPORT_THROTTLE = perMinute(10);
/** Knowledge page uploads and attachment uploads (storage, parsing and embedding). */
export const UPLOAD_THROTTLE = perMinute(30);
/** CI/CD deployment triggers and workflow syncs (calls to the CI provider). */
export const DEPLOYMENT_TRIGGER_THROTTLE = perMinute(20);
/** Workspace search index rebuilds. */
export const SEARCH_REINDEX_THROTTLE = perMinute(5);
