import { FIREWALL_PRESET, OFFICE_RULE, SERVICE_PRESET, WEB_RULE } from '../testing/network-presets.testing';
import type { NetworkPreset } from '../types/network-presets.types';

import { presetIssueLabel, presetOverallState, presetRuleLabel, servicePresetState } from './network-presets.labels';

describe('network preset labels', () => {
  it('describes a rule in one line', () => {
    expect(presetRuleLabel(WEB_RULE)).toBe('Allow 443/tcp (Web)');
    expect(presetRuleLabel(OFFICE_RULE)).toBe('Allow 5432/tcp, 203.0.113.0/24');
    expect(presetRuleLabel({ ...WEB_RULE, protocol: 'icmp', port: null, comment: null })).toBe('Allow ICMP');
    expect(presetIssueLabel('service_missing')).toContain('not installed');
  });

  it('add the reason to a preset that could not be applied', () => {
    expect(servicePresetState(SERVICE_PRESET).label).toBe('In sync');
    expect(servicePresetState({ ...SERVICE_PRESET, state: 'failed', error: 'Not reachable' }).label).toMatch(
      /: Not reachable$/,
    );
  });

  it('show the worst state among the services of a preset', () => {
    const none = { pending: 0, sync: 0, update_available: 0, failed: 0 };
    const labelOf = (counts: Partial<typeof none>, rolloutState: NetworkPreset['rolloutState'] = 'idle'): string =>
      presetOverallState({ ...FIREWALL_PRESET, rolloutState, assignmentCounts: { ...none, ...counts } }).label;

    expect(labelOf({})).toBe('Not applied to a service');
    expect(labelOf({ sync: 1, failed: 1, pending: 1 }, 'halted')).toBe(
      servicePresetState({ ...SERVICE_PRESET, state: 'failed' }).label,
    );
    expect(labelOf({ sync: 1, pending: 1 }, 'halted')).toBe('Rollout stopped');
    expect(labelOf({ sync: 1, pending: 1 }, 'running')).toBe('Being applied');
    expect(labelOf({ sync: 1, update_available: 1 })).toBe(
      servicePresetState({ ...SERVICE_PRESET, state: 'update_available' }).label,
    );
    expect(labelOf({ sync: 1 })).toBe('In sync');
  });
});
