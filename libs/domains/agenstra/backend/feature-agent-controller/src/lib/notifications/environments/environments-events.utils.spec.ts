import { toEnvironmentVariableEvent } from './environments-events.utils';

describe('toEnvironmentVariableEvent', () => {
  it('names the variable without its value', () => {
    const record = { id: 'variable-1', agentId: 'agent-1', variable: 'API_KEY', content: 'never' };

    expect(toEnvironmentVariableEvent('client-1', record as never)).toEqual({
      clientId: 'client-1',
      data: { id: 'variable-1', agentId: 'agent-1', variable: 'API_KEY', createdAt: null, updatedAt: null },
    });
  });

  it('only knows the ids after a deletion', () => {
    expect(toEnvironmentVariableEvent('client-1', { id: 'variable-1', agentId: 'agent-1' }).data).toMatchObject({
      id: 'variable-1',
      variable: null,
    });
  });
});
