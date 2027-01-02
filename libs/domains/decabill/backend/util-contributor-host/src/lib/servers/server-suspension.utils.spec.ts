import { createPowerStateSuspensionHooks, isServerPoweredOn } from './server-suspension.utils';

describe('server suspension hooks', () => {
  const build = (status: string) => {
    const hooks = {
      getServerInfo: jest.fn().mockResolvedValue({ serverId: '1', name: 'n', publicIp: '', status }),
      stopServer: jest.fn().mockResolvedValue(undefined),
      startServer: jest.fn().mockResolvedValue(undefined),
    };

    return { hooks, suspension: createPowerStateSuspensionHooks(hooks) };
  };

  it('recognizes powered-on statuses of both providers', () => {
    expect(isServerPoweredOn('running')).toBe(true);
    expect(isServerPoweredOn('active')).toBe(true);
    expect(isServerPoweredOn('off')).toBe(false);
    expect(isServerPoweredOn(undefined)).toBe(false);
  });

  it('stops a running server and restores it on unsuspend', async () => {
    const { hooks, suspension } = build('running');
    const state = await suspension.suspendServer('1');

    expect(state).toEqual({ wasRunning: true, previousStatus: 'running' });
    expect(hooks.stopServer).toHaveBeenCalledWith('1', undefined);

    hooks.getServerInfo.mockResolvedValue({ serverId: '1', name: 'n', publicIp: '', status: 'off' });
    await suspension.unsuspendServer('1', state, { apiToken: 't' } as never);

    expect(hooks.startServer).toHaveBeenCalledWith('1', { apiToken: 't' });
  });

  it('leaves a stopped server off on both sides', async () => {
    const { hooks, suspension } = build('off');
    const state = await suspension.suspendServer('1');

    expect(state.wasRunning).toBe(false);
    expect(hooks.stopServer).not.toHaveBeenCalled();

    await suspension.unsuspendServer('1', state);

    expect(hooks.startServer).not.toHaveBeenCalled();
  });

  it('does not start a server an admin already started during the suspension', async () => {
    const { hooks, suspension } = build('running');

    await suspension.unsuspendServer('1', { wasRunning: true });

    expect(hooks.startServer).not.toHaveBeenCalled();
  });
});
