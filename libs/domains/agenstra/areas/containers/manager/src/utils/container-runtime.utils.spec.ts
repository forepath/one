import { DEFAULT_ISOLATION_RUNTIMES } from '@agenstra/containers-api';
import { GVISOR_RUNTIMES } from '@forepath/shared/backend/util-container-runtime';
import type Docker = require('dockerode');

import { hasRuntimeMismatch, isolationRuntimesOf, needsKernelNetworkStack } from './container-runtime.utils';

const withRuntime = (Runtime?: string): Docker.ContainerInspectInfo =>
  ({ HostConfig: { Runtime } }) as Docker.ContainerInspectInfo;

describe('runtimes of containers', () => {
  it.each([
    [undefined, false],
    ['', false],
    ['default', false],
    ['bridge', false],
    ['host', false],
    ['none', false],
    ['container:guard', true],
    ['agents', true],
  ])('network %p needs the network of the kernel: %p', (mode, expected) => {
    expect(needsKernelNetworkStack(mode)).toBe(expected);
  });

  it('compares with the runtime of the container, which is runc when Docker names none', () => {
    expect(hasRuntimeMismatch(withRuntime('runsc-kvm'), 'runsc-kvm')).toBe(false);
    expect(hasRuntimeMismatch(withRuntime('runc'), 'runsc-kvm')).toBe(true);
    expect(hasRuntimeMismatch(withRuntime(), 'runc')).toBe(false);
    expect(hasRuntimeMismatch(withRuntime('runsc-kvm'))).toBe(false);
  });

  it('takes the configured names and otherwise those that the preparation of a host registers', () => {
    expect(isolationRuntimesOf({} as never)).toEqual(DEFAULT_ISOLATION_RUNTIMES);
    expect(isolationRuntimesOf({ sandboxKvmRuntime: 'mine' } as never)['sandboxed-kvm'].runtime).toBe('mine');

    const names = ({ runtime, sharedNetnsRuntime }: { runtime: string; sharedNetnsRuntime: string }): string[] => [
      runtime,
      sharedNetnsRuntime,
    ];

    expect(names(DEFAULT_ISOLATION_RUNTIMES.sandboxed)).toEqual(names(GVISOR_RUNTIMES.systrap));
    expect(names(DEFAULT_ISOLATION_RUNTIMES['sandboxed-kvm'])).toEqual(names(GVISOR_RUNTIMES.kvm));
  });
});
