/**
 * How long OpenCode may take to dispose its instances after a config change before the operation goes on anyway
 * (`OPENCODE_CONFIG_RELOAD_TIMEOUT_MS`, at least 5 s). Disposal closes MCP connections and usually takes moments.
 */
export const OPENCODE_CONFIG_RELOAD_TIMEOUT_MS_DEFAULT = 60_000;

/**
 * How long an MCP authorization call (start, complete, remove) waits for a running config sync or another
 * authorization call of the same agent before it is refused with 409 (`OPENCODE_AGENT_OPERATION_WAIT_MS`).
 */
export const OPENCODE_AGENT_OPERATION_WAIT_MS_DEFAULT = 60_000;

/** A config sync waits this long for earlier operations of the same agent (container recreates take minutes). */
export const OPENCODE_SYNC_QUEUE_WAIT_MS = 30 * 60_000;

function positiveMsFromEnv(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number): number {
  const value = Number.parseInt(env[name] ?? '', 10);

  return Number.isFinite(value) && value > 0 ? Math.max(min, value) : fallback;
}

export function readOpencodeConfigReloadTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  return positiveMsFromEnv(env, 'OPENCODE_CONFIG_RELOAD_TIMEOUT_MS', OPENCODE_CONFIG_RELOAD_TIMEOUT_MS_DEFAULT, 5_000);
}

export function readOpencodeAgentOperationWaitMs(env: NodeJS.ProcessEnv = process.env): number {
  return positiveMsFromEnv(env, 'OPENCODE_AGENT_OPERATION_WAIT_MS', OPENCODE_AGENT_OPERATION_WAIT_MS_DEFAULT, 1_000);
}

/** Raised when an operation waited too long for earlier operations of the same agent. */
export class OpencodeAgentBusyError extends Error {
  constructor() {
    super('The environment configuration is being applied. Try again in a moment.');
    this.name = 'OpencodeAgentBusyError';
  }
}
