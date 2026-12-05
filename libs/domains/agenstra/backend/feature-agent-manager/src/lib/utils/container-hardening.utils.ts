import Docker = require('dockerode');

/** Default `PidsLimit` of agent worker containers (fork-bomb guard). */
export const DEFAULT_AGENT_CONTAINER_PIDS_LIMIT = 4096;
export const NO_NEW_PRIVILEGES_SECURITY_OPT = 'no-new-privileges';

function parsePositiveInteger(raw: string | undefined): number | undefined {
  const trimmed = raw?.trim();

  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return undefined;
  }

  const value = Number(trimmed);

  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/**
 * Hardening applied to agent worker containers:
 * - `SecurityOpt: no-new-privileges` (setuid binaries / file capabilities cannot raise privileges; the worker
 *   entrypoint starts as root and only drops privileges via `runuser`). Opt out with
 *   `AGENT_CONTAINER_NO_NEW_PRIVILEGES=false` for custom images whose agents rely on `sudo`.
 * - `PidsLimit` from `AGENT_CONTAINER_PIDS_LIMIT` (default {@link DEFAULT_AGENT_CONTAINER_PIDS_LIMIT}; `0` = unlimited).
 * - Optional `Memory` (`AGENT_CONTAINER_MEMORY_BYTES`) and `NanoCpus` (`AGENT_CONTAINER_NANO_CPUS`); unset = unlimited.
 *
 * Values already present on `existing` (e.g. a recreated container) are kept; only missing settings are added.
 */
export function buildWorkerHardeningHostConfig(
  env: NodeJS.ProcessEnv = process.env,
  existing: Docker.HostConfig = {},
): Docker.HostConfig {
  const hardening: Docker.HostConfig = {};
  const noNewPrivileges = env.AGENT_CONTAINER_NO_NEW_PRIVILEGES?.trim().toLowerCase() !== 'false';
  const existingSecurityOpt = existing.SecurityOpt ?? [];

  if (noNewPrivileges && !existingSecurityOpt.some((opt) => opt.startsWith(NO_NEW_PRIVILEGES_SECURITY_OPT))) {
    hardening.SecurityOpt = [...existingSecurityOpt, NO_NEW_PRIVILEGES_SECURITY_OPT];
  }

  if (!existing.PidsLimit) {
    const rawPidsLimit = env.AGENT_CONTAINER_PIDS_LIMIT?.trim();
    const pidsLimit =
      rawPidsLimit === '0' ? undefined : (parsePositiveInteger(rawPidsLimit) ?? DEFAULT_AGENT_CONTAINER_PIDS_LIMIT);

    if (pidsLimit) {
      hardening.PidsLimit = pidsLimit;
    }
  }

  const memory = parsePositiveInteger(env.AGENT_CONTAINER_MEMORY_BYTES);

  if (memory && !existing.Memory) {
    hardening.Memory = memory;
  }

  const nanoCpus = parsePositiveInteger(env.AGENT_CONTAINER_NANO_CPUS);

  if (nanoCpus && !existing.NanoCpus) {
    hardening.NanoCpus = nanoCpus;
  }

  return hardening;
}
