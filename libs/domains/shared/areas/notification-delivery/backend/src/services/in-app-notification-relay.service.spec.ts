import type { InAppNotificationBusService } from './in-app-notification-bus.service';
import { InAppNotificationRelayService } from './in-app-notification-relay.service';

describe('InAppNotificationRelayService', () => {
  const bus = { publish: jest.fn() } as unknown as InAppNotificationBusService & { publish: jest.Mock };
  let relay: InAppNotificationRelayService;

  beforeEach(() => {
    jest.clearAllMocks();
    relay = new InAppNotificationRelayService(bus);
  });

  it('publishes sanitized events to distinct rooms', () => {
    const event = relay.publish(
      { scopeKey: 't1', rooms: ['user:u1', 'user:u1', '', 'staff:customer-events'] },
      { type: 'antivirus_threat.detected', severity: 'danger', params: { infected: 2 } },
    );

    expect(event).not.toBeNull();
    expect(bus.publish).toHaveBeenCalledWith({
      kind: 'event',
      scopeKey: 't1',
      rooms: ['user:u1', 'staff:customer-events'],
      event,
    });
  });

  it('drops events without recipients or with invalid types', () => {
    expect(relay.publish({ scopeKey: 't1', rooms: [] }, { type: 'a.b', severity: 'info' })).toBeNull();
    expect(relay.publish({ scopeKey: '', rooms: ['x'] }, { type: 'a.b', severity: 'info' })).toBeNull();
    expect(relay.publish({ scopeKey: 't1', rooms: ['x'] }, { type: 'x', severity: 'info' })).toBeNull();
    expect(bus.publish).not.toHaveBeenCalled();
  });

  it('rate-limits per key', () => {
    const limit = { events: 2, windowMs: 60_000 };
    const send = () =>
      relay.publishLimited(
        'mod:item',
        { scopeKey: 't1', rooms: ['user:u1'] },
        { type: 'a.b', severity: 'info' },
        limit,
      );

    expect(send()).not.toBeNull();
    expect(send()).not.toBeNull();
    expect(send()).toBeNull();
    expect(bus.publish).toHaveBeenCalledTimes(2);
  });

  it('broadcasts room refreshes', () => {
    relay.refreshUser('t1', 'u1');

    expect(bus.publish).toHaveBeenCalledWith({ kind: 'refresh', scopeKey: 't1', userId: 'u1' });
  });
});
