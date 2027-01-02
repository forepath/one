import { ADMIN, NOW } from '../testing/alert-fixtures.testing';

import { AlertEventsService } from './alert-events.service';

describe('AlertEventsService', () => {
  const publish = jest.fn();
  const log = jest.fn();
  const service = new AlertEventsService({ publish } as never, { log } as never);
  const incident = { id: 'a', userId: 'alice', ruleName: 'CPU', subscriptionItemId: 'item', startedAt: NOW };

  beforeEach(() => jest.clearAllMocks());

  it('tells the customer about start and end', () => {
    service.triggered(incident as never, 'example.down');
    service.resolved({ ...incident, endReason: 'recovered', resolvedAt: NOW } as never, null);
    expect(publish.mock.calls).toEqual([
      ['alert.triggered', expect.objectContaining({ alertId: 'a', noticeCode: 'example.down' }), 'alice'],
      ['alert.resolved', expect.objectContaining({ reason: 'recovered', resolvedAt: NOW.toISOString() }), 'alice'],
    ]);
  });

  it('never fails a check', () => {
    publish.mockImplementationOnce(() => {
      throw new Error('down');
    });
    expect(() => service.triggered(incident as never, null)).not.toThrow();
  });

  it('records who changed what', async () => {
    await service.record('alice', ADMIN, { resourceType: 'rule', action: 'mute', resourceId: 'r', itemId: 'item' });
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'alerts.rule.mute',
        userId: 'alice',
        correlationId: 'alerts:item',
        context: expect.objectContaining({ actorUserId: 'staff', asAdmin: true }),
      }),
    );
    expect(publish).toHaveBeenCalledWith(
      'addon.action_performed',
      {
        itemId: 'item',
        addonKey: 'alert-manager',
        moduleKey: 'alert-manager',
        action: 'mute',
        resourceType: 'rule',
        resourceId: 'r',
      },
      'alice',
    );
  });
});
