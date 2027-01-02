import { isolationRuntimesOf } from './isolation-runtimes.utils';

describe('isolationRuntimesOf', () => {
  it('uses the names that the host got by default', () => {
    expect(isolationRuntimesOf({} as never)).toMatchObject({
      sandboxed: { runtime: 'runsc-systrap', sharedNetnsRuntime: 'runsc-systrap-hostnet' },
      'sandboxed-kvm': { runtime: 'runsc-kvm', sharedNetnsRuntime: 'runsc-kvm-hostnet' },
    });
  });

  it('can be set for each level', () => {
    expect(
      isolationRuntimesOf({
        sandboxRuntime: 'a',
        sandboxSharedNetnsRuntime: 'b',
        sandboxKvmRuntime: 'c',
        sandboxKvmSharedNetnsRuntime: 'd',
      }),
    ).toMatchObject({
      sandboxed: { runtime: 'a', sharedNetnsRuntime: 'b' },
      'sandboxed-kvm': { runtime: 'c', sharedNetnsRuntime: 'd' },
    });
  });
});
