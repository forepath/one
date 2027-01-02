import type { AgentProvider } from '@forepath/agenstra/backend/util-contributor-host';

import { AgentProviderFactory } from '../providers/agent-provider.factory';
import type { AgentsRepository } from '../repositories/agents.repository';

import { AgentAssistantsService } from './agent-assistants.service';

const assistant = (type: string, parts: object = {}): AgentProvider =>
  ({ getType: () => type, ...parts }) as unknown as AgentProvider;

describe('AgentAssistantsService', () => {
  const server = {
    waitForHealthy: jest.fn().mockResolvedValue(undefined),
    getAuthorization: jest.fn().mockResolvedValue('Basic x'),
    invalidateConnections: jest.fn(),
    isToolServerConnected: jest.fn().mockResolvedValue(true),
  };
  const interactions = {
    replyPermission: jest.fn().mockResolvedValue(['p1']),
    replyQuestion: jest.fn().mockResolvedValue(['q1']),
  };
  const findById = jest.fn();
  let service: AgentAssistantsService;

  beforeEach(() => {
    const factory = new AgentProviderFactory();

    factory.registerProvider(assistant('opencode', { server, interactions }));
    factory.registerProvider(assistant('plain'));
    findById.mockResolvedValue({ agentType: 'opencode' });
    service = new AgentAssistantsService({ findById } as unknown as AgentsRepository, factory);
  });

  it('uses the assistant of the environment, or the default one when it is unknown', async () => {
    findById.mockResolvedValueOnce({ agentType: 'plain' }).mockResolvedValueOnce(null);
    expect((await service.getAssistant('a1')).getType()).toBe('plain');
    expect((await service.getAssistant('a1')).getType()).toBe('opencode');
  });

  it('passes calls on', async () => {
    await service.waitForHealthy('a1', 'c1', { password: 'pw' });
    expect(server.waitForHealthy).toHaveBeenCalledWith('a1', 'c1', { password: 'pw' });
    await expect(service.getAuthorization('a1', 'c1')).resolves.toBe('Basic x');
    await expect(service.isToolServerConnected('a1', 'c1', 'agenstra')).resolves.toBe(true);
    await expect(service.replyPermission('a1', 'c1', 'p1', 'once', 's1')).resolves.toEqual(['p1']);
    expect(interactions.replyPermission).toHaveBeenCalledWith('a1', 'c1', 'p1', 'once', 's1');
    await expect(service.replyQuestion('a1', 'c1', 'q1', ['a'], false, 's1')).resolves.toEqual(['q1']);
    expect(interactions.replyQuestion).toHaveBeenCalledWith('a1', 'c1', 'q1', ['a'], false, 's1');
  });

  it('reports when the server does not start', async () => {
    server.waitForHealthy.mockRejectedValueOnce(new Error('timeout'));
    await expect(service.waitForHealthy('a1', 'c1')).rejects.toThrow('timeout');
  });

  it('drops connections without asking the database', () => {
    findById.mockClear();
    service.invalidateConnections('a1');
    expect(server.invalidateConnections).toHaveBeenCalledWith('a1');
    expect(findById).not.toHaveBeenCalled();
  });

  it('works with assistants that have neither a server nor questions', async () => {
    findById.mockResolvedValue({ agentType: 'plain' });
    await expect(service.waitForHealthy('a1', 'c1')).resolves.toBeUndefined();
    await expect(service.isToolServerConnected('a1', 'c1', 'agenstra')).resolves.toBe(false);
    await expect(service.getAuthorization('a1', 'c1')).rejects.toThrow('has no server');
    await expect(service.replyPermission('a1', 'c1', 'p1', 'once')).rejects.toThrow('asks no questions');
  });
});
