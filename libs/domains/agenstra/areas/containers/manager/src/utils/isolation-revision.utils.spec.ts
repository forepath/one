import type { IsolationLevel, IsolationLevelCapabilityDto } from '@agenstra/containers-api';

import { computeIsolationCapabilityRevision } from './isolation-revision.utils';

type State = IsolationLevelCapabilityDto['state'];

const levelsOf = (
  standard: State,
  sandboxed: State,
  sandboxedKvm: State = 'unsupported',
  microvm: State = 'unsupported',
): Record<IsolationLevel, IsolationLevelCapabilityDto> => ({
  standard: { rank: 1, runtime: 'runc', state: standard },
  sandboxed: { rank: 2, runtime: 'runsc-systrap', state: sandboxed },
  'sandboxed-kvm': { rank: 3, runtime: 'runsc-kvm', state: sandboxedKvm },
  microvm: { rank: 4, runtime: 'runc', state: microvm },
});

describe('computeIsolationCapabilityRevision', () => {
  it('changes the revision with the microVM image and its state', () => {
    const base = {
      runtimes: { runc: 'runc' },
      probeImageId: 'sha256:image',
      microvmImageId: 'sha256:vm-1',
      levels: levelsOf('ready', 'unsupported', 'unsupported', 'ready'),
    };
    const revision = computeIsolationCapabilityRevision(base);

    expect(computeIsolationCapabilityRevision({ ...base, microvmImageId: 'sha256:vm-2' })).not.toBe(revision);
    expect(
      computeIsolationCapabilityRevision({
        ...base,
        levels: levelsOf('ready', 'unsupported', 'unsupported', 'probe-failed'),
      }),
    ).not.toBe(revision);
  });

  it('computes a deterministic revision that changes with the host state', () => {
    const base = {
      dockerVersion: '29.0.0',
      kernelVersion: '6.8.0',
      runtimes: { runc: 'runc', 'runsc-systrap': '/usr/local/bin/runsc' },
      probeImageId: 'sha256:image',
      levels: levelsOf('ready', 'ready'),
    };
    const revision = computeIsolationCapabilityRevision(base);

    expect(revision).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(
      computeIsolationCapabilityRevision({
        ...base,
        runtimes: { 'runsc-systrap': '/usr/local/bin/runsc', runc: 'runc' },
      }),
    ).toBe(revision);
    expect(computeIsolationCapabilityRevision({ ...base, levels: levelsOf('ready', 'probe-failed') })).not.toBe(
      revision,
    );
    expect(computeIsolationCapabilityRevision({ ...base, levels: levelsOf('ready', 'ready', 'ready') })).not.toBe(
      revision,
    );
  });
});
