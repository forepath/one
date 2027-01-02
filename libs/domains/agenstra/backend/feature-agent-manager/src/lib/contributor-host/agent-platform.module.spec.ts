import { AGENT_LIFECYCLE_HOOK_SOURCE, AGENTS } from '@agenstra/agents-api';
import * as host from '@forepath/agenstra/backend/util-contributor-host';
import { MODULE_METADATA } from '@nestjs/common/constants';

import { AgentPlatformModule } from './agent-platform.module';

jest.mock('../modules/agents.module', () => ({ AgentsModule: class {} }));

describe('AgentPlatformModule', () => {
  const read = (key: string): unknown[] => Reflect.getMetadata(key, AgentPlatformModule);

  it('offers every token of the host API, each with an existing service or area behind it', () => {
    const offers = read(MODULE_METADATA.PROVIDERS) as { provide: unknown; useExisting: unknown }[];

    expect(read(MODULE_METADATA.EXPORTS)).toEqual([
      host.AGENT_RECORDS,
      host.AGENT_CONTAINERS,
      host.AGENT_CONFIGURATION_CHANGES,
      host.AGENT_TURNS,
      host.AGENT_TOOL_CALLS,
      host.PLATFORM_TOOL_SERVER,
      host.AGENT_EGRESS,
      host.AGENT_EVENTS,
      host.WAITING_LINES,
      host.MESSAGE_FILTER_RULES,
      AGENT_LIFECYCLE_HOOK_SOURCE,
    ]);
    expect(offers.map(({ provide }) => provide)).toEqual(read(MODULE_METADATA.EXPORTS));
    expect(offers.map(({ useExisting }) => useExisting).filter((service) => typeof service !== 'function')).toEqual([
      AGENTS,
      host.AGENT_CONFIGURATIONS,
    ]);
  });
});
