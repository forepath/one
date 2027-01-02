import type { HostIsolationCapabilitiesDto, IsolationLevelCapabilityDto } from '@agenstra/containers-api';

import { buildHostCapabilities, capabilityAfterProbe, failedCapability } from './isolation-capability.utils';

const LEVEL: IsolationLevelCapabilityDto = { rank: 2, runtime: 'runsc', state: 'unsupported', reasonCode: 'E_OLD' };
const levelsWith = (standard: IsolationLevelCapabilityDto['state']): HostIsolationCapabilitiesDto['levels'] => ({
  standard: { rank: 1, runtime: 'runc', state: standard },
  sandboxed: { rank: 2, runtime: 'runsc', state: 'ready' },
  'sandboxed-kvm': { rank: 3, runtime: 'runsc-kvm', state: 'unsupported' },
  microvm: { rank: 4, runtime: 'runc', state: 'unsupported' },
});

describe('state of isolation levels', () => {
  it('has no old reason after a check that passed', () => {
    expect(capabilityAfterProbe(LEVEL, { ok: true }, 'E_X')).toEqual({ rank: 2, runtime: 'runsc', state: 'ready' });
  });

  it('has the reason of a check that failed', () => {
    const failed = { rank: 2, runtime: 'runsc', state: 'probe-failed', reason: 'no' };

    expect(capabilityAfterProbe(LEVEL, { ok: false, reasonCode: 'E_PROBE_TIMEOUT', reason: 'no' }, 'E_X')).toEqual({
      ...failed,
      reasonCode: 'E_PROBE_TIMEOUT',
    });
    expect(capabilityAfterProbe(LEVEL, { ok: false, reason: 'no' } as never, 'E_X')).toEqual({
      ...failed,
      reasonCode: 'E_X',
    });
    expect(failedCapability(LEVEL, 'E_Y', 'no')).toEqual({ ...failed, reasonCode: 'E_Y' });
  });

  it('offers nothing when the standard level does not work', () => {
    const at = new Date('2026-10-15T20:00:00.000Z');

    expect(buildHostCapabilities(levelsWith('ready'), at, { runtimes: {} })).toMatchObject({
      probedAt: at.toISOString(),
      probing: false,
      recommendedLevel: 'sandboxed',
      availableLevels: ['sandboxed', 'standard'],
    });
    expect(buildHostCapabilities(levelsWith('probe-failed'), null, { runtimes: {} })).toMatchObject({
      probedAt: null,
      recommendedLevel: null,
      availableLevels: [],
    });
  });
});
