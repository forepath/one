/** Agents store it as their type, so it never changes. */
export const OPENCODE_KEY = 'opencode';
export const OPENCODE_NAME = 'OpenCode';

/** Lists the models when the server does not answer. */
export const OPENCODE_MODELS_COMMAND = 'opencode models';

export const OPENCODE_SERVER_PORT = 4096;

/** Worker workspace mount; OpenCode PTY routes scope sessions by directory query. */
export const OPENCODE_PTY_DIRECTORY_DEFAULT = '/app';

/** Required on POST /pty/{id}/connect-token (browser CORS gate; server clients must send it too). */
export const OPENCODE_PTY_CONNECT_TOKEN_HEADER = 'x-opencode-ticket';
export const OPENCODE_PTY_CONNECT_TOKEN_HEADER_VALUE = '1';

/** Timeout of single (non-streaming) HTTP requests from the manager to an OpenCode server. */
export const OPENCODE_HTTP_REQUEST_TIMEOUT_MS = 30_000;

/**
 * Status OpenCode answers directory-instance routes with once the request that started the instance bootstrap was
 * cancelled mid-way: the interrupted bootstrap stays cached, so every route of the directory fails and every prompt
 * ends at once in `MessageAbortedError` until the instance is disposed. `/global/*` routes keep working, so the
 * health check does not notice. Cold microVM workers bootstrap slower than short-timeout calls (status probes) wait.
 */
export const OPENCODE_INTERRUPTED_INSTANCE_STATUS = 499;

/** The warm-up request owns the bootstrap and must not be cut short itself (cold microVM boots take tens of seconds). */
export const OPENCODE_INSTANCE_READY_TIMEOUT_MS = 300_000;

/** A verified instance is not checked again for this long. */
export const OPENCODE_INSTANCE_READY_TTL_MS = 60_000;

export const OPENCODE_INSTANCE_DISPOSE_TIMEOUT_MS = 30_000;

/** OpenCode emits this on the global event stream once a config change disposed every directory instance. */
export const OPENCODE_GLOBAL_DISPOSED_EVENT = 'global.disposed';

/** First event of every global event stream subscription. */
export const OPENCODE_SERVER_CONNECTED_EVENT = 'server.connected';

/** How long to wait for the global event stream to answer before giving up on watching it. */
export const OPENCODE_GLOBAL_EVENT_CONNECT_TIMEOUT_MS = 5_000;

/** A config sync waits this long for earlier operations of the same agent (container recreates take minutes). */
export const OPENCODE_SYNC_QUEUE_WAIT_MS = 30 * 60_000;

/** The prompt's user message may be stored shortly after the prompt was accepted. */
export const PROMPT_ROOT_LOOKUP_ATTEMPTS = 10;
export const PROMPT_ROOT_LOOKUP_DELAY_MS = 300;

export const OPENCODE_GLOBAL_CONFIG_PATH = '/global/config';
