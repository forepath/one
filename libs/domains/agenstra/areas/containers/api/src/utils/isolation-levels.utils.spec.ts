import type { IsolationLevel, IsolationLevelCapabilityDto } from '../types/isolation.types';

import {
  availableIsolationLevels,
  effectiveIsolationLevel,
  isEnhancedIsolationLevel,
  isGvisorIsolationLevel,
  isIsolationLevel,
  isMicrovmIsolationLevel,
  strongestAvailableIsolationLevel,
} from './isolation-levels.utils';

type State = IsolationLevelCapabilityDto['state'];

/** What a host can do, by the states of its levels. */
function levelsOf(
  standard: State,
  sandboxed: State,
  sandboxedKvm: State = 'unsupported',
  microvm: State = 'unsupported',
): Record<IsolationLevel, IsolationLevelCapabilityDto> {
  return {
    standard: { rank: 1, runtime: 'runc', state: standard },
    sandboxed: { rank: 2, runtime: 'runsc-systrap', state: sandboxed },
    'sandboxed-kvm': { rank: 3, runtime: 'runsc-kvm', state: sandboxedKvm },
    microvm: { rank: 4, runtime: 'runc', state: microvm },
  };
}

describe('isolation levels', () => {
  it('recognizes isolation levels', () => {
    expect(isIsolationLevel('standard')).toBe(true);
    expect(isIsolationLevel('sandboxed')).toBe(true);
    expect(isIsolationLevel('sandboxed-kvm')).toBe(true);
    expect(isIsolationLevel('vm')).toBe(false);
    expect(isGvisorIsolationLevel('standard')).toBe(false);
    expect(isGvisorIsolationLevel('sandboxed')).toBe(true);
    expect(isGvisorIsolationLevel('sandboxed-kvm')).toBe(true);
    expect(isIsolationLevel(undefined)).toBe(false);
  });

  it('treats environments without a stored level as standard', () => {
    expect(effectiveIsolationLevel(undefined)).toBe('standard');
    expect(effectiveIsolationLevel(null)).toBe('standard');
    expect(effectiveIsolationLevel('sandboxed')).toBe('sandboxed');
    expect(effectiveIsolationLevel('sandboxed-kvm')).toBe('sandboxed-kvm');
    expect(effectiveIsolationLevel('kata')).toBe('standard');
  });

  it('lists ready levels strongest first and requires the standard floor for a recommendation', () => {
    expect(availableIsolationLevels(levelsOf('ready', 'ready'))).toEqual(['sandboxed', 'standard']);
    expect(strongestAvailableIsolationLevel(levelsOf('ready', 'ready'))).toBe('sandboxed');
    expect(strongestAvailableIsolationLevel(levelsOf('ready', 'unsupported'))).toBe('standard');
    expect(strongestAvailableIsolationLevel(levelsOf('probe-failed', 'ready'))).toBeNull();
    expect(availableIsolationLevels(levelsOf('ready', 'ready', 'ready'))).toEqual([
      'sandboxed-kvm',
      'sandboxed',
      'standard',
    ]);
    expect(strongestAvailableIsolationLevel(levelsOf('ready', 'ready', 'ready'))).toBe('sandboxed-kvm');
    // The KVM level is independent of the systrap level.
    expect(strongestAvailableIsolationLevel(levelsOf('ready', 'probe-failed', 'ready'))).toBe('sandboxed-kvm');
    expect(availableIsolationLevels(levelsOf('ready', 'probe-failed', 'ready'))).toEqual(['sandboxed-kvm', 'standard']);
    expect(strongestAvailableIsolationLevel(levelsOf('probe-failed', 'ready', 'ready'))).toBeNull();
  });

  it('is a recognised level that is neither gVisor nor standard', () => {
    expect(isIsolationLevel('microvm')).toBe(true);
    expect(isGvisorIsolationLevel('microvm')).toBe(false);
    expect(isMicrovmIsolationLevel('microvm')).toBe(true);
    expect(isEnhancedIsolationLevel('microvm')).toBe(true);
    expect(isEnhancedIsolationLevel('standard')).toBe(false);
    expect(effectiveIsolationLevel('microvm')).toBe('microvm');
  });
});
