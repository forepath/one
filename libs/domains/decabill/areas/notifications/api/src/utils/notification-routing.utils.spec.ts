import { NOTIFICATION_ROUTING_GROUPS, NotificationRoutingGroup } from '../constants/notification-routing.constants';

import {
  changedNotificationRoutingGroups,
  normalizeNotificationRoute,
  normalizeNotificationRouting,
} from './notification-routing.utils';

describe('routes of a customer', () => {
  it('normalizes a route: trims, drops blanks, the recipient and duplicates from the carbon copies', () => {
    expect(
      normalizeNotificationRoute({ email: ' AP@example.com ', cc: ['ap@example.com', ' b@x.de', 'B@x.de', '', 7] }),
    ).toEqual({ email: 'AP@example.com', cc: ['b@x.de'] });
    expect(normalizeNotificationRoute({ email: '', cc: ['b@x.de'] })).toBeNull();
    expect(normalizeNotificationRoute(null)).toBeNull();
    expect(normalizeNotificationRoute(['a@x.de'])).toBeNull();
  });

  it('normalizes a routing: known groups with a recipient only', () => {
    expect(
      normalizeNotificationRouting({
        invoicing: { email: 'ap@x.de' },
        payments: { email: '' },
        unknown: { email: 'evil@x.de' },
      }),
    ).toEqual({ invoicing: { email: 'ap@x.de', cc: [] } });
    expect(normalizeNotificationRouting(null)).toEqual({});
    expect(NOTIFICATION_ROUTING_GROUPS).toHaveLength(6);
  });

  it('detects changed groups regardless of case and carbon-copy order', () => {
    const before = { invoicing: { email: 'ap@x.de', cc: ['a@x.de', 'b@x.de'] } };

    expect(
      changedNotificationRoutingGroups(before, { invoicing: { email: 'AP@x.de', cc: ['b@x.de', 'a@x.de'] } }),
    ).toEqual([]);
    expect(
      changedNotificationRoutingGroups(before, {
        invoicing: { email: 'ap@x.de', cc: ['a@x.de'] },
        service: { email: 'ops@x.de', cc: [] },
      }),
    ).toEqual([NotificationRoutingGroup.INVOICING, NotificationRoutingGroup.SERVICE]);
    expect(changedNotificationRoutingGroups(before, null)).toEqual([NotificationRoutingGroup.INVOICING]);
  });
});
