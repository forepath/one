import {
  alertErrorMessage,
  alertValueText,
  channelName,
  channelState,
  conditionText,
  datasetKey,
  datasetLabel,
  deliveryErrorText,
  durationText,
  endReasonText,
  incidentState,
  localizedRuleName,
  originText,
  ruleState,
} from './alert-manager.labels';
import { CHANNEL, INCIDENT, RULE } from './alert-manager.spec-data';

describe('alert labels', () => {
  it('formats values in their unit', () => {
    expect(alertValueText(97, 'percent')).toBe('97%');
    expect(alertValueText(1024 ** 3, 'bytes')).toBe('1.0 GB');
    expect(alertValueText(12, 'requests')).toBe('12 requests');
    expect(alertValueText(12, null)).toBe('12');
    expect(alertValueText(null, 'percent')).toBe('');
  });

  it('writes durations in the largest whole unit', () => {
    expect([5, 60, 90, 180, 1440, 10_080].map(durationText)).toEqual([
      '5 minutes',
      '1 hour',
      '90 minutes',
      '3 hours',
      '1 day',
      '7 days',
    ]);
  });

  it('names datasets from the catalog, else from their keys', () => {
    const ref = { kind: 'chart', sourceKey: 'hetzner', chartKey: 'iops', seriesKey: 'read' } as const;

    expect(datasetKey(ref)).toBe('chart:hetzner:iops:read');
    expect(datasetLabel(ref)).toBe('iops: read');
    expect(datasetLabel(ref, [{ ref, label: 'Disk: read', group: null, unit: null, current: null }])).toBe(
      'Disk: read',
    );
    expect(datasetLabel({ kind: 'meter', meterKey: 'traffic', measure: 'included_percent' })).toContain(
      'traffic (share of the included usage)',
    );
  });

  it('describes conditions and origins', () => {
    expect(conditionText(RULE.condition, 'percent')).toBe('CPU usage above 90%');
    expect(conditionText({ type: 'notice', code: 'x' }, null)).toBe('Reported by the add-on');
    expect(originText({ origin: 'predefined', originName: 'Antivirus' })).toBe('Predefined (Antivirus)');
    expect(originText({ origin: 'preset', originName: null })).toBe('Preset');
    expect(originText({ origin: 'own', originName: null })).toBe('Own');
    expect(localizedRuleName('Full', 'Voll', 'de-DE')).toBe('Voll');
    expect(localizedRuleName('Full', null, 'de')).toBe('Full');
  });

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
    expect(channelName({ kind: 'login_email', name: '' })).toBe('Login email');
  });

  it('has a text for every end reason and delivery error', () => {
    const reasons = ['recovered', 'rule_disabled', 'rule_changed', 'rule_deleted', 'unavailable', 'service_ended'];
    const errors = [
      'rate_limited',
      'channel_disabled',
      'channel_unconfirmed',
      'no_address',
      'address_refused',
      'rejected',
      'timeout',
      'unreachable',
      'internal',
    ];

    expect(new Set(reasons.map(endReasonText)).size).toBe(reasons.length);
    expect(endReasonText(null)).toBe('');
    expect(new Set(errors.map(deliveryErrorText)).size).toBe(errors.length);
  });

  it('translates known API errors and passes others on', () => {
    expect(alertErrorMessage({ error: { code: 'code_invalid' } })).toBe('The code is not correct.');
    expect(alertErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a\nb');
    expect(alertErrorMessage({ error: { message: 'Nope' } })).toBe('Nope');
    expect(alertErrorMessage(new Error('x'))).toContain('request failed');
  });
});
