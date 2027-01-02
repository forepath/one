import {
  toClientEvent,
  toIsolationEvent,
  toIsolationOverrideEvent,
  toSandboxCreationFailedEvent,
} from './workspaces-events.utils';

describe('events of workspaces', () => {
  it('describe the workspace without its credentials', () => {
    const event = toClientEvent({
      id: 'client-1',
      name: 'Workspace A',
      endpoint: 'https://agent.example',
      authenticationType: 'api_key',
      apiKey: 'never',
      keycloakClientSecret: 'never',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: '2026-12-02T10:00:00.000Z',
    } as never);

    expect(event).toEqual({
      clientId: 'client-1',
      data: {
        id: 'client-1',
        name: 'Workspace A',
        description: null,
        endpoint: 'https://agent.example',
        authenticationType: 'api_key',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      },
    });
  });

  it('say what a host can run', () => {
    const change = {
      clientId: 'client-1',
      level: 'microvm',
      runtime: 'runc',
      state: 'ready',
      revision: 'r-1',
    } as const;

    expect(toIsolationEvent('client-1', change)).toEqual({ clientId: 'client-1', data: change });
  });

  it('say how a new environment is isolated', () => {
    const override = { agentId: 'agent-1', automaticSelection: 'sandboxed', effectiveSelection: 'standard' };
    const failure = {
      agentName: 'build',
      isolationLevel: 'sandboxed',
      runtime: 'runsc-systrap',
      error: 'boom',
      occurredAt: '2026-12-01T10:00:00.000Z',
    } as const;

    expect(toIsolationOverrideEvent('client-1', override)).toEqual({ clientId: 'client-1', data: override });
    expect(toSandboxCreationFailedEvent('client-1', failure)).toEqual({ clientId: 'client-1', data: failure });
  });
});
