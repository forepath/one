import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type {
  AgentConfigurationChangesApi,
  AgentContainersApi,
  AgentEgressApi,
  AgentEventsApi,
  AgentRecordsApi,
  AgentToolCallsApi,
  AgentTurnsApi,
  MessageFilterRulesApi,
  PlatformToolServerApi,
  WaitingLinesApi,
} from './agent-platform.types';

/** What contributors can inject from the agent manager: `@Inject(AGENT_RECORDS) private readonly agents: AgentRecordsApi`. */
export const AGENT_RECORDS = areaToken<AgentRecordsApi>('agenstra', 'agent-records');
export const AGENT_CONTAINERS = areaToken<AgentContainersApi>('agenstra', 'agent-containers');
export const AGENT_CONFIGURATION_CHANGES = areaToken<AgentConfigurationChangesApi>(
  'agenstra',
  'agent-configuration-changes',
);
export const AGENT_TURNS = areaToken<AgentTurnsApi>('agenstra', 'agent-turns');
export const AGENT_TOOL_CALLS = areaToken<AgentToolCallsApi>('agenstra', 'agent-tool-calls');
export const PLATFORM_TOOL_SERVER = areaToken<PlatformToolServerApi>('agenstra', 'platform-tool-server');
export const AGENT_EGRESS = areaToken<AgentEgressApi>('agenstra', 'agent-egress');
export const AGENT_EVENTS = areaToken<AgentEventsApi>('agenstra', 'agent-events');
export const WAITING_LINES = areaToken<WaitingLinesApi>('agenstra', 'waiting-lines');
export const MESSAGE_FILTER_RULES = areaToken<MessageFilterRulesApi>('agenstra', 'message-filter-rules');
