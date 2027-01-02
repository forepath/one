import { GitRepositorySetupMode } from '@agenstra/agents-api';

import { CHAT, createStoredAgent } from '../testing/agent-hooks.testing';
import { type AgentServices, createAgentServices } from '../testing/agent-services.testing';

describe('AgentDetailsService', () => {
  let services: AgentServices;

  beforeEach(() => {
    services = createAgentServices();
  });

  it('describes one environment without its passwords', async () => {
    services.agents.getById.mockResolvedValue(
      createStoredAgent({ handoffProfile: 'Tests', assistantServerPassword: 'secret' }),
    );
    services.hooks.egress.describe.mockResolvedValue({ egress: { status: 'active', mode: 'enforce' } });

    const details = await services.details.getDetails('agent-1');

    expect(details).toEqual({
      id: 'agent-1',
      name: 'Test Agent',
      description: 'Test Description',
      handoffProfile: 'Tests',
      agentType: 'opencode',
      capabilities: { supportsChat: true },
      chats: [CHAT],
      primaryChatId: CHAT.id,
      egress: { status: 'active', mode: 'enforce' },
      isolation: { level: 'standard', runtime: 'runc', selection: null },
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
    });
    expect(services.agents.getById).toHaveBeenCalledWith('agent-1');
  });

  it('describes a list with one request for the chats', async () => {
    const agents = [createStoredAgent(), createStoredAgent({ id: 'agent-2' })];

    services.agents.list.mockResolvedValue(agents);

    await expect(services.details.list(10, 5)).resolves.toMatchObject([
      { id: 'agent-1', chats: [CHAT] },
      { id: 'agent-2', chats: [CHAT] },
    ]);
    expect(services.agents.list).toHaveBeenCalledWith(10, 5);
    expect(services.hooks.chat.describeAll).toHaveBeenCalledWith(['agent-1', 'agent-2']);
  });

  it('fails for an environment without a chat', async () => {
    services.hooks.chat.describe.mockResolvedValue({ chats: [] });

    await expect(services.details.getDetails('agent-1')).rejects.toThrow('Primary chat session missing');
  });

  it('has no capabilities when the assistant is not installed any more', async () => {
    services.assistants.getProvider.mockImplementation(() => {
      throw new Error('not found');
    });

    expect((await services.details.getDetails('agent-1')).capabilities).toBeUndefined();
  });

  it.each([
    [{}, undefined],
    [{ gitRepositoryUrl: 'https://a/b' }, { repositoryUrl: 'https://a/b', setupMode: 'clone' }],
    [{ gitRepositorySetupMode: GitRepositorySetupMode.EMPTY }, { setupMode: 'empty' }],
  ])('names the repository of %p', async (columns, git) => {
    expect((await services.details.describe(createStoredAgent(columns))).git).toEqual(git);
  });
});
