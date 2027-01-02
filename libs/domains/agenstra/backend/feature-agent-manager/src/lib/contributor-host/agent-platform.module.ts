import { AGENT_LIFECYCLE_HOOK_SOURCE, AGENTS } from '@agenstra/agents-api';
import {
  AGENT_CONFIGURATION_CHANGES,
  AGENT_CONFIGURATIONS,
  AGENT_CONTAINERS,
  AGENT_EGRESS,
  AGENT_EVENTS,
  AGENT_RECORDS,
  type AgentRecordsApi,
  AGENT_TOOL_CALLS,
  AGENT_TURNS,
  MESSAGE_FILTER_RULES,
  PLATFORM_TOOL_SERVER,
  WAITING_LINES,
} from '@forepath/agenstra/backend/util-contributor-host';
import type { ApiToken, AreaToken } from '@forepath/shared/shared/util-contributor-contract';
import { type Abstract, type ExistingProvider, Global, Module, type Type } from '@nestjs/common';

import { AgentsModule } from '../modules/agents.module';
import { OutboundAgentEventPublisher } from '../providers/outbound-agent-event-publisher';
import { AgentActiveTurnsService } from '../services/agent-active-turns.service';
import { AgentContextMcpService } from '../services/agent-context-mcp.service';
import { AgentEgressService } from '../services/agent-egress.service';
import { AgentMessageFiltersService } from '../services/agent-message-filters.service';
import { AgentToolCallsService } from '../services/agent-tool-calls.service';
import { DockerService } from '../services/docker.service';
import { WaitingLinesService } from '../services/waiting-lines.service';

import { AgentLifecycleHookSourceService } from './agents/agent-lifecycle-hook-source.service';

/** The compiler checks that the service offers everything that the host API promises. */
const offer = <T>(token: AreaToken<T>, service: Type<T> | Abstract<T>): ExistingProvider => ({
  provide: token,
  useExisting: service,
});
/** The same for what an area offers. */
const passOn = <T>(token: AreaToken<T>, api: ApiToken<T>): ExistingProvider => ({ provide: token, useExisting: api });
const PLATFORM = [
  passOn<AgentRecordsApi>(AGENT_RECORDS, AGENTS),
  offer(AGENT_CONTAINERS, DockerService),
  passOn(AGENT_CONFIGURATION_CHANGES, AGENT_CONFIGURATIONS),
  offer(AGENT_TURNS, AgentActiveTurnsService),
  offer(AGENT_TOOL_CALLS, AgentToolCallsService),
  offer(PLATFORM_TOOL_SERVER, AgentContextMcpService),
  offer(AGENT_EGRESS, AgentEgressService),
  offer(AGENT_EVENTS, OutboundAgentEventPublisher),
  offer(WAITING_LINES, WaitingLinesService),
  offer(MESSAGE_FILTER_RULES, AgentMessageFiltersService),
  offer(AGENT_LIFECYCLE_HOOK_SOURCE, AgentLifecycleHookSourceService),
];

/** What the agent manager offers to contributors: tokens of `@forepath/agenstra/backend/util-contributor-host` only. */
@Global()
@Module({
  imports: [AgentsModule],
  providers: PLATFORM,
  exports: PLATFORM.map(({ provide }) => provide),
})
export class AgentPlatformModule {}
