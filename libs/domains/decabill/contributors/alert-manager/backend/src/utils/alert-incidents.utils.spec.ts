import { condition, later, NOW } from '../testing/alert-fixtures.testing';

import { isAlertMuted, noticeCodeOf, toAlertIncidentDto } from './alert-incidents.utils';

describe('alerts of the history', () => {
  it('are quiet while the rule is muted', () => {
    expect(isAlertMuted({ mutedUntil: later(1) }, NOW)).toBe(true);
    expect(isAlertMuted({ mutedUntil: NOW }, NOW)).toBe(false);
    expect(isAlertMuted({ mutedUntil: null }, NOW)).toBe(false);
  });

  it('know the notice they follow', () => {
    expect(noticeCodeOf({ condition: { type: 'notice', code: 'example.down' } } as never)).toBe('example.down');
    expect(noticeCodeOf({ condition } as never)).toBeNull();
  });

  it('are shown with empty values as null', () => {
    expect(
      toAlertIncidentDto({ id: 'i', subscriptionItemId: 'item', ruleName: 'CPU', startedAt: NOW } as never),
    ).toMatchObject({
      id: 'i',
      itemId: 'item',
      value: null,
      endReason: null,
      startedAt: NOW.toISOString(),
      resolvedAt: null,
    });
  });
});
