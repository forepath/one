/** Default limit for the processes of a worker container. It stops programs that start themselves again and again. */
export const DEFAULT_AGENT_CONTAINER_PIDS_LIMIT = 4096;
/** Default for the collected output of a command (16 MiB). */
export const DEFAULT_AGENT_EXEC_MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
/** Default timeout of a command (15 minutes). Callers pass longer ones. */
export const DEFAULT_AGENT_EXEC_TIMEOUT_MS = 15 * 60 * 1000;
