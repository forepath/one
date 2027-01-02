import {
  containerRuntimeForIsolationLevel,
  isolationRuntimeArgs,
  isolationRuntimeOptions,
  resolveGvisorLevelRuntimes,
  resolveMicrovmImage,
  runtimeForIsolationLevel,
} from './isolation-runtimes.utils';

describe('isolation runtimes of this agent manager', () => {
  const before = { ...process.env };

  afterEach(() => {
    process.env = { ...before };
  });

  it('follow the environment at the moment of the call', () => {
    const agent = { isolationLevel: 'sandboxed' };

    process.env['AGENT_SANDBOX_RUNTIME'] = 'mine';
    process.env['AGENT_SANDBOX_SHARED_NETNS_RUNTIME'] = 'mine-net';

    expect(resolveGvisorLevelRuntimes('sandboxed')).toEqual({ runtime: 'mine', sharedNetnsRuntime: 'mine-net' });
    expect(runtimeForIsolationLevel('sandboxed')).toBe('mine');
    expect(containerRuntimeForIsolationLevel('sandboxed')).toBe('mine');
    expect(isolationRuntimeOptions(agent)).toEqual({ runtime: 'mine' });
    expect(isolationRuntimeArgs(agent)).toEqual(['mine']);

    delete process.env['AGENT_SANDBOX_RUNTIME'];

    expect(isolationRuntimeArgs(agent)).toEqual(['runsc-systrap']);
  });

  it('leave standard environments to Docker', () => {
    expect(containerRuntimeForIsolationLevel('standard', {})).toBeUndefined();
    expect(isolationRuntimeOptions({ isolationLevel: 'standard' }, {})).toEqual({});
  });

  it('name the image of virtual machines', () => {
    expect(resolveMicrovmImage({})).toBe('ghcr.io/forepath/agenstra-manager-worker-microvm:latest');
    expect(resolveMicrovmImage({ AGENT_MICROVM_IMAGE: ' mine:1 ' })).toBe('mine:1');
  });
});
