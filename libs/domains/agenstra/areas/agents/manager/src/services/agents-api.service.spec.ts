import { createStoredAgent } from '../testing/agent-hooks.testing';

import { AgentsApiService } from './agents-api.service';

describe('AgentsApiService', () => {
  const agent = createStoredAgent();
  const agents = {
    findById: jest.fn(),
    getById: jest.fn(),
    findByName: jest.fn(),
    listByIds: jest.fn(),
    listWithContainers: jest.fn(),
    listWithEgressGuards: jest.fn(),
    update: jest.fn(),
    findAssistantSessionId: jest.fn(),
    saveAssistantSession: jest.fn(),
    clearAssistantSession: jest.fn(),
  };
  const passwords = { verifyPassword: jest.fn() };
  const service = new AgentsApiService(agents as never, passwords as never);

  beforeEach(() => jest.resetAllMocks());

  it.each([
    ['findById', ['agent-1']],
    ['getById', ['agent-1']],
    ['findByName', ['Test Agent']],
    ['listByIds', [['agent-1']]],
    ['listWithContainers', []],
    ['listWithEgressGuards', []],
    ['update', ['agent-1', { name: 'New' }]],
    ['findAssistantSessionId', ['agent-1', 'chat-1']],
    ['saveAssistantSession', ['agent-1', 'chat-1', 'session-1']],
    ['clearAssistantSession', ['agent-1', 'chat-1']],
  ] as const)('passes %s on', async (method, parameters) => {
    const result = method.includes('AssistantSession') && method !== 'findAssistantSessionId' ? undefined : [agent];

    agents[method].mockResolvedValue(result);

    await expect((service[method] as (...values: unknown[]) => Promise<unknown>)(...parameters)).resolves.toBe(result);
    expect(agents[method]).toHaveBeenCalledWith(...parameters);
  });

  describe('the password of an environment', () => {
    it.each([true, false])('is checked against the stored one (%p)', async (valid) => {
      agents.findById.mockResolvedValue(agent);
      passwords.verifyPassword.mockResolvedValue(valid);

      await expect(service.verifyCredentials('agent-1', 'password')).resolves.toBe(valid);
      expect(passwords.verifyPassword).toHaveBeenCalledWith('password', 'hashed-password');
    });

    it('is wrong for an unknown environment', async () => {
      agents.findById.mockResolvedValue(null);

      await expect(service.verifyCredentials('unknown', 'password')).resolves.toBe(false);
      expect(passwords.verifyPassword).not.toHaveBeenCalled();
    });
  });
});
