import { DEFAULT_ISOLATION_RUNTIMES } from '@agenstra/containers-api';

import { findMisconfiguredRuntime } from './gvisor-runtime-check.utils';

const ARGS = {
  'runsc-systrap': ['--platform=systrap'],
  'runsc-systrap-hostnet': ['--platform=systrap', '--network=host'],
  'runsc-kvm': ['--platform=kvm'],
  'runsc-kvm-hostnet': ['--platform=kvm', '--network=host'],
};
const check = (
  level: 'sandboxed' | 'sandboxed-kvm',
  runtimeArgs: Record<string, string[] | null>,
  guarded = true,
  runtimes = DEFAULT_ISOLATION_RUNTIMES,
): string | null => findMisconfiguredRuntime(level, runtimes[level], { runtimeArgs } as never, guarded, runtimes);

describe('findMisconfiguredRuntime', () => {
  it('accepts what the preparation of a host registers', () => {
    expect(check('sandboxed', ARGS)).toBeNull();
    expect(check('sandboxed-kvm', ARGS)).toBeNull();
  });

  it('refuses the network of gVisor behind a guard, because it would go around it', () => {
    expect(check('sandboxed', { ...ARGS, 'runsc-systrap-hostnet': ['--platform=systrap'] })).toBe(
      'runsc-systrap-hostnet',
    );
    expect(check('sandboxed', { ...ARGS, 'runsc-systrap-hostnet': ['--platform=systrap'] }, false)).toBeNull();
  });

  it('refuses another platform for the level with KVM', () => {
    expect(check('sandboxed-kvm', { ...ARGS, 'runsc-kvm': ['--platform=systrap'] })).toBe('runsc-kvm');
    expect(check('sandboxed-kvm', { ...ARGS, 'runsc-kvm-hostnet': ['--network=host'] })).toBe('runsc-kvm-hostnet');
  });

  it('refuses one name for two levels', () => {
    const same = { ...DEFAULT_ISOLATION_RUNTIMES, 'sandboxed-kvm': DEFAULT_ISOLATION_RUNTIMES.sandboxed };

    expect(check('sandboxed-kvm', {}, true, same)).toBe('runsc-systrap');
  });

  it('only has the names when Docker reports no arguments', () => {
    expect(check('sandboxed-kvm', {})).toBeNull();
    expect(check('sandboxed-kvm', { 'runsc-kvm': null, 'runsc-kvm-hostnet': null })).toBeNull();
  });
});
