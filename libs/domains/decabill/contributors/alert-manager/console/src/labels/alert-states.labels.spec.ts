import { CHANNEL, INCIDENT, RULE } from '../testing/alert-manager.testing';

import { deliveryErrorText } from './alert-errors.labels';
import { channelState, incidentState, ruleState } from './alert-states.labels';

describe('alert states', () => {
  it('shows the state of an alert', () => {
    expect(ruleState({ ...RULE, enabled: false }).label).toBe('Switched off');
    expect(ruleState(RULE, true).label).toBe('Paused');
    expect(ruleState({ ...RULE, state: 'firing', severity: 'danger' }).tone).toBe('danger');
    expect(ruleState({ ...RULE, state: 'firing', mutedUntil: '2027-01-01' }).label).toBe('Active, muted');
    expect(ruleState({ ...RULE, mutedUntil: '2027-01-01' }).label).toBe('Muted');
    expect(ruleState({ ...RULE, state: 'pending' }).tone).toBe('info');
    expect(ruleState({ ...RULE, lastValue: null }).label).toBe('No values yet');
    expect(ruleState(RULE).tone).toBe('success');
    expect(incidentState(INCIDENT).tone).toBe('danger');
    expect(incidentState({ ...INCIDENT, status: 'resolved' }).tone).toBe('success');
  });

  it('shows the state of a channel, the latest failure included', () => {
    expect(channelState({ ...CHANNEL, confirmed: false }).tone).toBe('warning');
    expect(channelState({ ...CHANNEL, enabled: false }).tone).toBe('neutral');
    expect(channelState({ ...CHANNEL, lastStatus: 'failed', lastError: 'timeout' })).toMatchObject({
      tone: 'danger',
      label: deliveryErrorText('timeout'),
    });
    expect(channelState({ ...CHANNEL, lastStatus: 'skipped', lastError: 'rate_limited' }).tone).toBe('warning');
    expect(channelState(CHANNEL).tone).toBe('success');
    expect(channelState({ ...CHANNEL, lastStatus: 'failed', pausedUntil: '2026-12-31T10:00:00.000Z' })).toMatchObject({
      tone: 'warning',
      icon: 'pause-circle',
    });
  });
});
