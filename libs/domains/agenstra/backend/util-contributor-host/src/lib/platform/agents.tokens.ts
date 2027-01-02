import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { AgentConfigurationChangesApi } from './agent-platform.types';
import type { AgentAssistantsApi, AssistantsApi } from './agents.types';

/**
 * What the area `agents` offers to other areas of the agent manager and what has to do with assistants. The rest is in
 * `@agenstra/agents-api`. Contributors get `AGENT_RECORDS` and `AGENT_CONFIGURATION_CHANGES`.
 */
export const ASSISTANTS = areaApi<AssistantsApi>('agents', 1, 'assistants');
export const AGENT_ASSISTANTS = areaApi<AgentAssistantsApi>('agents', 1, 'agent-assistants');
export const AGENT_CONFIGURATIONS = areaApi<AgentConfigurationChangesApi>('agents', 1, 'configurations');
