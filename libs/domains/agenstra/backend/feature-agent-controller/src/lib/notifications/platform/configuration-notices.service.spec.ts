import { ConfigurationNoticesService } from './configuration-notices.service';

describe('ConfigurationNoticesService', () => {
  const events = { publish: jest.fn(), addListener: jest.fn() };
  const service = new ConfigurationNoticesService(events);

  beforeEach(() => events.publish.mockReset());

  it('announces changes of the configuration', () => {
    service.publishAgentConfigUpdated({
      layer: 'global',
      changedRoots: ['model'],
      securityRootsChanged: [],
      locksChanged: false,
      secretKeysChanged: [],
    });
    service.publishAgentConfigSyncFailed({ clientId: 'c-1', agentId: 'a-1', target: 'config', code: 'timeout' });
    expect(events.publish.mock.calls.map(([type, event]) => [type, event.clientId])).toEqual([
      ['agent_config.updated', undefined],
      ['agent_config.sync_failed', 'c-1'],
    ]);
  });

  it('announces the rules for outgoing connections', () => {
    service.publishEgressPolicy('egress.policy_failed', 'c-1', { agentId: 'a-1', mode: 'enforce' });
    expect(events.publish).toHaveBeenCalledWith('egress.policy_failed', {
      clientId: 'c-1',
      data: { agentId: 'a-1', mode: 'enforce' },
    });
  });
});
