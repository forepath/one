import {
  containerRuntimeForIsolationLevel,
  isolationRuntimeArgs,
  isolationRuntimeOptions,
  mapGvisorRuntimeForNetwork,
  resolveIsolationRuntimes,
  runtimeForIsolationLevel,
} from './isolation-runtimes.utils';

describe('runtimes of isolation levels', () => {
  it('maps levels to runtimes (configurable sandbox runtime, sanitized)', () => {
    expect(runtimeForIsolationLevel('standard')).toBe('runc');
    expect(runtimeForIsolationLevel('sandboxed')).toBe('runsc-systrap');
    expect(
      runtimeForIsolationLevel('sandboxed', resolveIsolationRuntimes({ AGENT_SANDBOX_RUNTIME: 'runsc-custom' })),
    ).toBe('runsc-custom');
    expect(
      runtimeForIsolationLevel('sandboxed', resolveIsolationRuntimes({ AGENT_SANDBOX_RUNTIME: 'runsc --privileged' })),
    ).toBe('runsc-systrap');
  });

  it('maps the sandboxed-kvm level to its own runtime (configurable, sanitized)', () => {
    expect(runtimeForIsolationLevel('sandboxed-kvm')).toBe('runsc-kvm');
    expect(
      runtimeForIsolationLevel(
        'sandboxed-kvm',
        resolveIsolationRuntimes({ AGENT_SANDBOX_KVM_RUNTIME: 'runsc-kvm-custom' }),
      ),
    ).toBe('runsc-kvm-custom');
    expect(
      runtimeForIsolationLevel(
        'sandboxed-kvm',
        resolveIsolationRuntimes({ AGENT_SANDBOX_KVM_RUNTIME: 'runsc;reboot' }),
      ),
    ).toBe('runsc-kvm');
    // The sandboxed runtime override never leaks into the KVM level and vice versa.
    expect(
      runtimeForIsolationLevel('sandboxed-kvm', resolveIsolationRuntimes({ AGENT_SANDBOX_RUNTIME: 'runsc-custom' })),
    ).toBe('runsc-kvm');
    expect(
      runtimeForIsolationLevel(
        'sandboxed',
        resolveIsolationRuntimes({ AGENT_SANDBOX_KVM_RUNTIME: 'runsc-kvm-custom' }),
      ),
    ).toBe('runsc-systrap');
  });

  describe('mapGvisorRuntimeForNetwork (runtime per level x network topology)', () => {
    const cases: [string, boolean, string][] = [
      // sandboxed: Netstack on the default bridge, kernel stack in a guard namespace / on the agent network
      ['runsc-systrap', false, 'runsc-systrap'],
      ['runsc-systrap', true, 'runsc-systrap-hostnet'],
      ['runsc-systrap-hostnet', false, 'runsc-systrap'],
      ['runsc-systrap-hostnet', true, 'runsc-systrap-hostnet'],
      // sandboxed-kvm: same rules with its own pair (never crosses to the systrap pair)
      ['runsc-kvm', false, 'runsc-kvm'],
      ['runsc-kvm', true, 'runsc-kvm-hostnet'],
      ['runsc-kvm-hostnet', false, 'runsc-kvm'],
      ['runsc-kvm-hostnet', true, 'runsc-kvm-hostnet'],
      // other runtimes are untouched
      ['runc', true, 'runc'],
      ['runc', false, 'runc'],
      ['nvidia', true, 'nvidia'],
    ];

    it.each(cases)('%s (shares namespace: %s) -> %s', (runtime, sharesNamespace, expected) => {
      expect(mapGvisorRuntimeForNetwork(runtime, sharesNamespace)).toBe(expected);
    });

    it('uses configured runtime names', () => {
      const runtimes = resolveIsolationRuntimes({
        AGENT_SANDBOX_KVM_RUNTIME: 'kvm-a',
        AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME: 'kvm-b',
      });

      expect(mapGvisorRuntimeForNetwork('kvm-a', true, runtimes)).toBe('kvm-b');
      expect(mapGvisorRuntimeForNetwork('kvm-b', false, runtimes)).toBe('kvm-a');
      // The defaults are no gVisor runtimes of this manager anymore.
      expect(mapGvisorRuntimeForNetwork('runsc-kvm', true, runtimes)).toBe('runsc-kvm');
    });
  });

  it('pins the persisted runtime for recreate paths', () => {
    expect(isolationRuntimeOptions({ isolationLevel: 'sandboxed' })).toEqual({ runtime: 'runsc-systrap' });
    expect(isolationRuntimeOptions({})).toEqual({});
    expect(isolationRuntimeOptions({ isolationLevel: 'standard' })).toEqual({});
    expect(isolationRuntimeOptions(null)).toEqual({});
    expect(isolationRuntimeArgs({ isolationLevel: 'sandboxed' })).toEqual(['runsc-systrap']);
    expect(isolationRuntimeArgs({ isolationLevel: 'standard' })).toEqual([]);
    expect(isolationRuntimeOptions({ isolationLevel: 'sandboxed-kvm' })).toEqual({ runtime: 'runsc-kvm' });
    expect(isolationRuntimeArgs({ isolationLevel: 'sandboxed-kvm' })).toEqual(['runsc-kvm']);
  });

  it("requests a runtime only for the sandboxed level (standard keeps Docker's default runtime)", () => {
    expect(containerRuntimeForIsolationLevel('sandboxed')).toBe('runsc-systrap');
    expect(containerRuntimeForIsolationLevel('sandboxed-kvm')).toBe('runsc-kvm');
    expect(containerRuntimeForIsolationLevel('standard')).toBeUndefined();
  });

  it('always pins runc for microVM launchers (create and every recreate path)', () => {
    expect(runtimeForIsolationLevel('microvm')).toBe('runc');
    expect(containerRuntimeForIsolationLevel('microvm')).toBe('runc');
    expect(isolationRuntimeOptions({ isolationLevel: 'microvm' })).toEqual({ runtime: 'runc' });
    expect(isolationRuntimeArgs({ isolationLevel: 'microvm' })).toEqual(['runc']);
    // A runc runtime never gets mapped onto a gVisor variant.
    expect(mapGvisorRuntimeForNetwork('runc', true)).toBe('runc');
  });
});
