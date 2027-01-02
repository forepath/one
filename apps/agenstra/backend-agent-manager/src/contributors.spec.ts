import {
  AGENSTRA_MANAGER_APPLICATION,
  ChatFilterFactory,
  checkManagerRegistrations,
  DEFAULT_ASSISTANT_TYPE,
} from '@forepath/agenstra/backend/feature-agent-manager';
import * as host from '@forepath/agenstra/backend/util-contributor-host';
import { RegistrationsModule } from '@forepath/shared/backend/util-contributors';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { CONTRIBUTORS } from './contributors';

const TOKENS = [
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
];
const assistants: host.AgentProvider[] = [];

@Global()
@Module({
  providers: [
    {
      provide: host.ASSISTANTS,
      useValue: { registerProvider: (assistant: host.AgentProvider) => assistants.push(assistant) },
    },
    ChatFilterFactory,
    ...TOKENS.map((provide) => ({ provide, useValue: { register: jest.fn() } })),
  ],
  exports: [host.ASSISTANTS, ChatFilterFactory, ...TOKENS],
})
class HostModule {}

describe('CONTRIBUTORS', () => {
  const set = checkManagerRegistrations(CONTRIBUTORS);

  it('fit together', () => {
    expect(set.leftOut).toEqual([]);
    expect(set.contributors.map(({ key }) => key)).toEqual(['opencode', 'message-filters']);
  });

  it('have no settings for a page, because the agent manager has none', () => {
    expect(set.settings).toEqual([]);
  });

  it('add the assistant that environments use by default, and the message filters of both directions', async () => {
    const module = await Test.createTestingModule({
      imports: [RegistrationsModule.forRoot(AGENSTRA_MANAGER_APPLICATION, set, [HostModule])],
    }).compile();

    await module.init();

    const filters = module.get(ChatFilterFactory);

    expect(assistants.map((assistant) => assistant.getType())).toEqual([DEFAULT_ASSISTANT_TYPE]);
    expect(assistants[0].getDisplayName()).toBe('OpenCode');
    expect(filters.hasFilter('message-filters-incoming')).toBe(true);
    expect(filters.hasFilter('message-filters-outgoing')).toBe(true);
    expect(filters.hasFilter('database-regex-incoming')).toBe(false);
    await module.close();
  });
});
