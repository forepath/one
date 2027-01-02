import { NOW } from '../testing/alert-fixtures.testing';

import { alertDeliveryErrorOf, findAlertRefusal, toAlertMessage } from './alert-delivery.utils';

describe('messages to channels', () => {
  const channel = { confirmedAt: new Date(), enabled: true, pausedUntil: null };

  it.each([
    [{}, 'triggered', null],
    [{ confirmedAt: null }, 'test', 'channel_unconfirmed'],
    [{ enabled: false }, 'triggered', 'channel_disabled'],
    [{ enabled: false }, 'test', null],
    [{ pausedUntil: new Date(Date.now() + 60_000) }, 'reminder', 'channel_paused'],
    [{ pausedUntil: new Date(Date.now() - 60_000) }, 'reminder', null],
  ] as const)('are refused by %j for %s with %s', (change, kind, refusal) => {
    expect(findAlertRefusal({ ...channel, ...change } as never, kind)).toBe(refusal);
  });

  it.each([
    [500, 'stack', 'rejected'],
    [null, 'Webhook delivery timed out', 'timeout'],
    [null, 'Webhook URL is not allowed', 'address_refused'],
    [null, 'Webhook URL could not be resolved', 'unreachable'],
    [null, undefined, 'unreachable'],
  ])('fail with %s and "%s" as %s', (status, message, code) => {
    expect(alertDeliveryErrorOf(status, message)).toBe(code);
  });

  it('tell the end only when the alert is over', () => {
    const incident = { id: 'i', startedAt: NOW, resolvedAt: NOW, severity: 'danger' } as never;

    expect(toAlertMessage('reminder', incident)).toMatchObject({
      incidentId: 'i',
      severity: 'danger',
      resolvedAt: null,
    });
    expect(toAlertMessage('resolved', incident).resolvedAt).toBe(NOW);
    expect(toAlertMessage('test', null)).toMatchObject({ incidentId: null, ruleName: '', severity: 'info' });
  });
});
