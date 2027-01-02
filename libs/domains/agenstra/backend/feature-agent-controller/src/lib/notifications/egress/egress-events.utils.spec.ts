import { toEgressDecisionEvent, toEgressGuardFailedEvent, toEgressPolicyEvent } from './egress-events.utils';

describe('events of outgoing connections', () => {
  const at = '2026-12-01T10:00:00.000Z';

  it('belong to the workspace of the environment', () => {
    const decision = {
      agentId: 'agent-1',
      kind: 'http',
      decision: 'blocked',
      host: 'example.org',
      count: 2,
      firstSeenAt: at,
      lastSeenAt: at,
    };
    const failure = { agentId: 'agent-1', message: 'guard_missing', occurredAt: at };
    const policy = { agentId: 'agent-1', mode: 'enforce' };

    expect(toEgressDecisionEvent('client-1', decision)).toEqual({ clientId: 'client-1', data: decision });
    expect(toEgressGuardFailedEvent('client-1', failure)).toEqual({ clientId: 'client-1', data: failure });
    expect(toEgressPolicyEvent('client-1', policy)).toEqual({ clientId: 'client-1', data: policy });
  });
});
