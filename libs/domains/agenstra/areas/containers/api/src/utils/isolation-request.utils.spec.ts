import type {
  HostIsolationCapabilitiesDto,
  IsolationLevel,
  IsolationLevelCapabilityDto,
} from '../types/isolation.types';

import { availableIsolationLevels } from './isolation-levels.utils';
import { buildIsolationSelection, resolveIsolationRequest } from './isolation-request.utils';
import { IsolationResolutionError } from './isolation-resolution-error.utils';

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

function capabilitiesOf(
  standard: State,
  sandboxed: State,
  revision = 'sha256:rev',
  sandboxedKvm: State = 'unsupported',
  microvm: State = 'unsupported',
): Pick<HostIsolationCapabilitiesDto, 'revision' | 'levels'> {
  return { revision, levels: levelsOf(standard, sandboxed, sandboxedKvm, microvm) };
}

function resolutionError(fn: () => unknown): IsolationResolutionError {
  try {
    fn();
  } catch (error) {
    return error as IsolationResolutionError;
  }

  throw new Error('expected an IsolationResolutionError');
}

describe('isolation requests', () => {
  describe('resolveIsolationRequest', () => {
    it('resolves an omitted level to the recommendation', () => {
      expect(resolveIsolationRequest(capabilitiesOf('ready', 'ready'), {})).toEqual({
        level: 'sandboxed',
        automaticSelection: 'sandboxed',
        selectionSource: 'automatic',
      });
      expect(resolveIsolationRequest(capabilitiesOf('ready', 'unsupported'), {}).level).toBe('standard');
    });

    it('marks an explicit weaker level as a user override', () => {
      expect(resolveIsolationRequest(capabilitiesOf('ready', 'ready'), { isolationLevel: 'standard' })).toEqual({
        level: 'standard',
        automaticSelection: 'sandboxed',
        selectionSource: 'user-override',
      });
    });

    it('marks an explicit recommended level as user confirmed', () => {
      expect(
        resolveIsolationRequest(capabilitiesOf('ready', 'ready'), { isolationLevel: 'sandboxed' }).selectionSource,
      ).toBe('user-confirmed');
    });

    it('rejects unavailable levels instead of downgrading', () => {
      expect(
        resolutionError(() =>
          resolveIsolationRequest(capabilitiesOf('ready', 'probe-failed'), { isolationLevel: 'sandboxed' }),
        ).code,
      ).toBe('level-unavailable');
    });

    it('rejects hosts without the standard floor', () => {
      expect(resolutionError(() => resolveIsolationRequest(capabilitiesOf('probe-failed', 'ready'), {})).code).toBe(
        'host-not-runnable',
      );
    });

    it('rejects stale capability revisions', () => {
      expect(
        resolutionError(() =>
          resolveIsolationRequest(capabilitiesOf('ready', 'ready', 'sha256:new'), { capabilityRevision: 'sha256:old' }),
        ).code,
      ).toBe('stale-revision');
      expect(
        resolveIsolationRequest(capabilitiesOf('ready', 'ready', 'sha256:new'), { capabilityRevision: 'sha256:new' })
          .level,
      ).toBe('sandboxed');
    });

    it('recommends sandboxed-kvm when ready and treats weaker choices as overrides', () => {
      const kvm = capabilitiesOf('ready', 'ready', 'sha256:rev', 'ready');

      expect(resolveIsolationRequest(kvm, {})).toEqual({
        level: 'sandboxed-kvm',
        automaticSelection: 'sandboxed-kvm',
        selectionSource: 'automatic',
      });
      expect(resolveIsolationRequest(kvm, { isolationLevel: 'sandboxed' }).selectionSource).toBe('user-override');
      expect(resolveIsolationRequest(kvm, { isolationLevel: 'standard' }).selectionSource).toBe('user-override');
      expect(resolveIsolationRequest(kvm, { isolationLevel: 'sandboxed-kvm' }).selectionSource).toBe('user-confirmed');
      // Choosing a stronger level than recommended is a confirmation, not an override.
      expect(
        resolveIsolationRequest(capabilitiesOf('ready', 'ready', 'sha256:rev', 'ready'), {
          isolationLevel: 'sandboxed-kvm',
        }).automaticSelection,
      ).toBe('sandboxed-kvm');
    });

    it('rejects sandboxed-kvm when it is not ready (never downgrades to sandboxed)', () => {
      expect(
        resolutionError(() =>
          resolveIsolationRequest(capabilitiesOf('ready', 'ready', 'sha256:rev', 'probe-failed'), {
            isolationLevel: 'sandboxed-kvm',
          }),
        ).code,
      ).toBe('level-unavailable');
    });

    it('rejects unknown levels', () => {
      expect(
        resolutionError(() => resolveIsolationRequest(capabilitiesOf('ready', 'ready'), { isolationLevel: 'vm' })).code,
      ).toBe('invalid-level');
    });
  });

  it('is recommended when ready and treats every weaker choice as an override', () => {
    const ready = capabilitiesOf('ready', 'ready', 'sha256:rev', 'ready', 'ready');

    expect(availableIsolationLevels(ready.levels)).toEqual(['microvm', 'sandboxed-kvm', 'sandboxed', 'standard']);
    expect(resolveIsolationRequest(ready, {})).toEqual({
      level: 'microvm',
      automaticSelection: 'microvm',
      selectionSource: 'automatic',
    });
    expect(resolveIsolationRequest(ready, { isolationLevel: 'sandboxed-kvm' }).selectionSource).toBe('user-override');
    expect(resolveIsolationRequest(ready, { isolationLevel: 'microvm' }).selectionSource).toBe('user-confirmed');
  });

  it('rejects microvm when it is not ready (never downgrades)', () => {
    const error = resolutionError(() =>
      resolveIsolationRequest(capabilitiesOf('ready', 'ready', 'sha256:rev', 'ready'), { isolationLevel: 'microvm' }),
    );

    expect(error.code).toBe('level-unavailable');
  });

  it('builds a selection record that only takes the selecting user from the input', () => {
    const selection = buildIsolationSelection(
      { level: 'standard', automaticSelection: 'sandboxed', selectionSource: 'user-override' },
      'sha256:rev',
      { selectedBy: 'user-1', selectionSource: 'automatic', effectiveSelection: 'sandboxed' },
      new Date('2026-10-15T20:00:00.000Z'),
    );

    expect(selection).toEqual({
      automaticSelection: 'sandboxed',
      effectiveSelection: 'standard',
      selectionSource: 'user-override',
      selectedBy: 'user-1',
      selectedAt: '2026-10-15T20:00:00.000Z',
      capabilityRevision: 'sha256:rev',
    });
    expect(
      buildIsolationSelection(
        { level: 'standard', automaticSelection: 'standard', selectionSource: 'automatic' },
        'r',
        {
          selectedBy: 42,
        },
      ).selectedBy,
    ).toBeNull();
  });
});
