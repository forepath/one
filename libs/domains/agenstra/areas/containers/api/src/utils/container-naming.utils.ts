import { AGENT_WORKER_NAME_PREFIX } from '../constants/container-naming.constants';

/**
 * The id exists before any container is created, so the name never changes. A container that replaces another one takes
 * over its name.
 */
export function agentWorkerContainerName(agentId: string): string {
  return `${AGENT_WORKER_NAME_PREFIX}${agentId}`;
}
