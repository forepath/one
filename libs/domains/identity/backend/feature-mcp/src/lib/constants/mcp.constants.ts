/** Injection token of the product options (see `McpModuleOptions`). */
export const MCP_MODULE_OPTIONS = Symbol('MCP_MODULE_OPTIONS');

/** Global prefix of the product APIs; catalog paths are relative to it. */
export const API_GLOBAL_PREFIX = '/api';

/** Largest accepted MCP request (base64 uploads included). Read only after the caller is authenticated. */
export const MCP_MAX_REQUEST_BYTES = 10 * 1024 * 1024;

/** Largest API response the server reads; downloads up to this size are returned as encoded content. */
export const MCP_MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

/** Largest JSON / text result handed to the client. */
export const MCP_MAX_TEXT_CHARS = 200_000;

/** Longest wait for a single operation (agent chat turns can take minutes). */
export const MCP_CALL_TIMEOUT_MS = 10 * 60 * 1000;

/** When an operation nobody waits for any more stops counting as running. */
export const MCP_CALL_MAX_MS = 30 * 60 * 1000;

/** Requests of one user whose body is still arriving (each may occupy memory up to the request limit). */
export const MCP_MAX_OPEN_UPLOADS = 10;

/** Time a client has to send the request body. */
export const MCP_BODY_TIMEOUT_MS = 60_000;

/** Longest search text. */
export const MCP_SEARCH_MAX_CHARS = 200;

/** Operations one user may run at the same time per API process, over all tokens. */
export const MCP_MAX_PARALLEL_CALLS = 5;

/** Requests to the endpoint per user and minute, over all tokens (the API's own limits apply to every operation on top). */
export const MCP_REQUESTS_PER_MINUTE = 240;

export const MCP_EVENT_WAIT_DEFAULT_SECONDS = 25;
export const MCP_EVENT_WAIT_MAX_SECONDS = 120;
export const MCP_EVENT_MAX_EVENTS = 50;
/** Event types one call may wait for (each is listed in the activity). */
export const MCP_EVENT_MAX_TYPES = 10;

/** Activity entries are removed after this many days. */
export const MCP_ACTIVITY_RETENTION_DAYS = 30;
export const MCP_ACTIVITY_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
