import { RULE } from '../testing/alert-manager.testing';

import {
  channelName,
  conditionText,
  datasetLabel,
  durationText,
  endReasonText,
  originText,
} from './alert-manager.labels';

describe('alert labels', () => {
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
    expect(channelName({ kind: 'login_email', name: '' })).toBe('Login email');
  });

  it('has a text for every end reason', () => {
    const reasons = ['recovered', 'rule_disabled', 'rule_changed', 'rule_deleted', 'unavailable', 'service_ended'];

    expect(new Set(reasons.map(endReasonText)).size).toBe(reasons.length);
    expect(endReasonText(null)).toBe('');
  });
});
