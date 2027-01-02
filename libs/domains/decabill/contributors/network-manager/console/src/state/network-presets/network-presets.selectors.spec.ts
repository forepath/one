import { NETWORK_PRESETS_FEATURE_KEY } from '../../constants/network-manager.constants';
import { FIREWALL_PRESET } from '../../testing/network-presets.testing';
import type { NetworkPreset } from '../../types/network-presets.types';

import { initialNetworkPresetsState } from './network-presets.reducer';
import { selectNetworkRolloutRunning } from './network-presets.selectors';

describe('selectNetworkRolloutRunning', () => {
  const isRunning = (preset: Partial<NetworkPreset>, adminMode = false): boolean =>
    selectNetworkRolloutRunning({
      [NETWORK_PRESETS_FEATURE_KEY]: {
        ...initialNetworkPresetsState,
        adminMode,
        presets: [{ ...FIREWALL_PRESET, ...preset }],
      },
    });
  const assignmentCounts = { pending: 1, sync: 0, update_available: 0, failed: 1 };

  it('is true while a rollout runs', () => {
    expect(isRunning({ rolloutState: 'running' })).toBe(true);
    expect(isRunning({ rolloutState: 'idle' })).toBe(false);
  });

  it('follows a stopped rollout for admins while services of others wait', () => {
    expect(isRunning({ rolloutState: 'halted', assignmentCounts })).toBe(false);
    expect(isRunning({ rolloutState: 'halted', assignmentCounts }, true)).toBe(true);
    expect(isRunning({ rolloutState: 'halted', assignmentCounts: { ...assignmentCounts, pending: 0 } }, true)).toBe(
      false,
    );
  });
});
