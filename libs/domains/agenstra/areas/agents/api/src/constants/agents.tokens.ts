import { areaApi, areaToken, extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type {
  AgentDetailsApi,
  AgentLifecycleHookSource,
  AgentRuntimeApi,
  AgentsApi,
  EnvironmentProgressApi,
} from '../agents.api';
import type { AgentLifecycleHook } from '../types/agent-lifecycle.types';

/** The stored environments. */
export const AGENTS = areaApi<AgentsApi>('agents', 1, 'agents');
/** An environment as API clients get it. Asks other areas, so it must not be used in their hooks. */
export const AGENT_DETAILS = areaApi<AgentDetailsApi>('agents', 1, 'details');
export const ENVIRONMENT_PROGRESS = areaApi<EnvironmentProgressApi>('agents', 1, 'environment-progress');
export const AGENT_RUNTIME = areaApi<AgentRuntimeApi>('agents', 1, 'runtime');

/** For areas: `contributes: [AGENT_LIFECYCLE_HOOKS(ChatOfAgentsService)]`. Its key has to be in `AGENT_LIFECYCLE_ORDER`. */
export const AGENT_LIFECYCLE_HOOKS = extensionPoint<AgentLifecycleHook>('agents', 'lifecycle-hooks');
/** The same from the application, for everything that is not an area yet. */
export const AGENT_LIFECYCLE_HOOK_SOURCE = areaToken<AgentLifecycleHookSource>('agents', 'lifecycle-hook-source');
