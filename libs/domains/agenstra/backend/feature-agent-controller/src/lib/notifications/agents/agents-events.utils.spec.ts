import { toAgentEvent } from './agents-events.utils';

describe('toAgentEvent', () => {
  it('describes the environment without its password and repository', () => {
    const event = toAgentEvent('client-1', {
      id: 'agent-1',
      name: 'build-agent',
      description: 'Builds things',
      agentType: 'opencode',
      git: { repositoryUrl: 'https://user:never@git.example/repo.git' },
      isolation: { level: 'sandboxed', runtime: 'runsc-systrap' },
      password: 'never',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: '2026-12-02T10:00:00.000Z',
    } as never);

    expect(event).toEqual({
      clientId: 'client-1',
      data: {
        id: 'agent-1',
        clientId: 'client-1',
        name: 'build-agent',
        description: 'Builds things',
        agentType: 'opencode',
        isolationLevel: 'sandboxed',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      },
    });
  });

  it('only knows the id after a deletion', () => {
    expect(toAgentEvent('client-1', { id: 'agent-1' })).toEqual({
      clientId: 'client-1',
      data: {
        id: 'agent-1',
        clientId: 'client-1',
        name: null,
        description: null,
        agentType: null,
        isolationLevel: null,
        createdAt: null,
        updatedAt: null,
      },
    });
  });
});
