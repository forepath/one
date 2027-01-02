import {
  containerRuntimeForIsolationLevel as containerRuntime,
  type GvisorIsolationLevel,
  type GvisorLevelRuntimes,
  type IsolationLevel,
  isolationRuntimeArgs as runtimeArgs,
  isolationRuntimeOptions as runtimeOptions,
  MICROVM_IMAGE_DEFAULT,
  resolveIsolationRuntimes,
  runtimeForIsolationLevel as runtimeForLevel,
  type StoredIsolation,
} from '@agenstra/containers-api';

/**
 * The rules of `@agenstra/containers-api` with the names that this agent manager is configured with, for the areas that
 * are still part of this library.
 */
type Environment = NodeJS.ProcessEnv;

export function resolveGvisorLevelRuntimes(
  level: GvisorIsolationLevel,
  env: Environment = process.env,
): GvisorLevelRuntimes {
  return resolveIsolationRuntimes(env)[level];
}

export function runtimeForIsolationLevel(level: IsolationLevel, env: Environment = process.env): string {
  return runtimeForLevel(level, resolveIsolationRuntimes(env));
}

export function containerRuntimeForIsolationLevel(
  level: IsolationLevel,
  env: Environment = process.env,
): string | undefined {
  return containerRuntime(level, resolveIsolationRuntimes(env));
}

export function isolationRuntimeOptions(
  agent: StoredIsolation | null | undefined,
  env: Environment = process.env,
): { runtime?: string } {
  return runtimeOptions(agent, resolveIsolationRuntimes(env));
}

export function isolationRuntimeArgs(
  agent: StoredIsolation | null | undefined,
  env: Environment = process.env,
): [] | [string] {
  return runtimeArgs(agent, resolveIsolationRuntimes(env));
}

/** Image of all virtual machines (`AGENT_MICROVM_IMAGE`), whatever assistant runs in them. */
export function resolveMicrovmImage(env: Environment = process.env): string {
  return env['AGENT_MICROVM_IMAGE']?.trim() || MICROVM_IMAGE_DEFAULT;
}
