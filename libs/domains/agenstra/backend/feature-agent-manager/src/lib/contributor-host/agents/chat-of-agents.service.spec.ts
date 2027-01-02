import { ChatOfAgentsService } from './chat-of-agents.service';

describe('ChatOfAgentsService', () => {
  const agent = { id: 'agent-1' } as never;
  const primary = { id: 'chat-1', kind: 'primary' };
  const other = { id: 'chat-2', kind: 'secondary' };
  const sessions = { ensurePrimarySession: jest.fn(), getSummariesByAgentIds: jest.fn(), mapToSummaryDto: jest.fn() };
  const messageFilters = { store: jest.fn() };
  const gateway = { broadcastConfigurationApplied: jest.fn() };
  const service = new ChatOfAgentsService(sessions as never, messageFilters as never, gateway as never);

  beforeEach(() => {
    jest.resetAllMocks();
    sessions.mapToSummaryDto.mockImplementation(({ id }) => ({ id }));
    sessions.getSummariesByAgentIds.mockResolvedValue(new Map([['agent-1', [other, primary]]]));
  });

  it('creates the first chat of a new environment', async () => {
    await service.created(agent);

    expect(sessions.ensurePrimarySession).toHaveBeenCalledWith('agent-1');
  });

  it('describes the chats of one environment', async () => {
    await expect(service.describe(agent)).resolves.toEqual({
      chats: [{ id: 'chat-2' }, { id: 'chat-1' }],
      primaryChatId: 'chat-1',
    });
    expect(sessions.ensurePrimarySession).toHaveBeenCalledWith('agent-1');
  });

  it('loads the chats of a list at once', async () => {
    const describe = await service.describeAll(['agent-1', 'agent-2']);

    await expect(describe(agent)).resolves.toMatchObject({ primaryChatId: 'chat-1' });
    expect(sessions.getSummariesByAgentIds.mock.calls).toEqual([[['agent-1', 'agent-2']]]);
    expect(sessions.ensurePrimarySession).not.toHaveBeenCalled();
  });

  it('creates the first chat of environments that have none yet', async () => {
    const describe = await service.describeAll(['agent-2']);

    sessions.getSummariesByAgentIds.mockResolvedValue(new Map([['agent-2', [primary]]]));

    await expect(describe({ id: 'agent-2' } as never)).resolves.toMatchObject({ primaryChatId: 'chat-1' });
    expect(sessions.ensurePrimarySession).toHaveBeenCalledWith('agent-2');
  });

  it('stores the rules for messages, and keeps them when the controller sends none', async () => {
    const rules = [{ name: 'A', pattern: 'a', action: 'drop', source: 'global' }];

    await expect(service.applyPolicy({ agent, secrets: {}, messageFilters: rules })).resolves.toEqual({});
    expect(messageFilters.store).toHaveBeenCalledWith('agent-1', rules);

    messageFilters.store.mockClear();
    await service.applyPolicy({ agent, secrets: {} });
    expect(messageFilters.store).not.toHaveBeenCalled();
  });

  it('tells every console about an applied configuration', () => {
    service.configurationApplied('agent-1', {} as never);

    expect(gateway.broadcastConfigurationApplied).toHaveBeenCalledWith('agent-1');
  });
});
