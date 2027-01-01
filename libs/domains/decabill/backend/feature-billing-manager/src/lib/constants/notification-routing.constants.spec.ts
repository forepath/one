import { BILLING_EMAIL_EVENTS } from '../email/billing-email-subject.constants';

import {
  changedNotificationRoutingGroups,
  NON_ROUTABLE_EMAIL_EVENTS,
  normalizeNotificationRoute,
  normalizeNotificationRouting,
  NOTIFICATION_ROUTING_GROUP_BY_EVENT,
  NOTIFICATION_ROUTING_GROUPS,
  NotificationRoutingGroup,
  REFERENCE_ROUTED_EMAIL_EVENTS,
} from './notification-routing.constants';

describe('notification routing constants', () => {
  it('classifies every billing email: routed to exactly one group or explicitly never routed', () => {
    const routed = Object.keys(NOTIFICATION_ROUTING_GROUP_BY_EVENT);
    const fixed: readonly string[] = NON_ROUTABLE_EMAIL_EVENTS;

    for (const event of BILLING_EMAIL_EVENTS) {
      expect([routed.includes(event), fixed.includes(event)]).toEqual(
        fixed.includes(event) ? [false, true] : [true, false],
      );
    }

    expect(routed.length + fixed.length).toBe(BILLING_EMAIL_EVENTS.length);
  });

  it('keeps withdrawal codes, collection case files, security notices and alert channels on their fixed recipients', () => {
    expect(NON_ROUTABLE_EMAIL_EVENTS).toEqual([
      'withdrawal.confirmation_requested',
      'collection_case.submitted',
      'customer_profile.notification_routing_changed',
      'subscription.ssh_access_granted',
      'document.signing_code',
      'alert.channel_message',
      'alert.channel_code_requested',
    ]);
  });

  it('routes the document and signature emails to the documents group', () => {
    for (const event of [
      'document.signature_requested',
      'document.signature_reminder',
      'document.completed',
      'document.declined',
      'document.voided',
      'document.expired',
    ] as const) {
      expect(NOTIFICATION_ROUTING_GROUP_BY_EVENT[event]).toBe(NotificationRoutingGroup.DOCUMENTS);
      expect(REFERENCE_ROUTED_EMAIL_EVENTS.has(event)).toBe(false);
    }
  });

  it('routes invoices, credit notes, payments and dunning notices to the finance groups', () => {
    expect(NOTIFICATION_ROUTING_GROUP_BY_EVENT['invoice.issued']).toBe(NotificationRoutingGroup.INVOICING);
    expect(NOTIFICATION_ROUTING_GROUP_BY_EVENT['invoice.voided']).toBe(NotificationRoutingGroup.INVOICING);
    expect(NOTIFICATION_ROUTING_GROUP_BY_EVENT['dunning_notice.issued']).toBe(NotificationRoutingGroup.PAYMENTS);
    expect(NOTIFICATION_ROUTING_GROUP_BY_EVENT['payment.failed']).toBe(NotificationRoutingGroup.PAYMENTS);
    expect(NOTIFICATION_ROUTING_GROUP_BY_EVENT['offer.accepted']).toBe(NotificationRoutingGroup.SALES);
    expect(NOTIFICATION_ROUTING_GROUP_BY_EVENT['addon.provision_failed']).toBe(NotificationRoutingGroup.SERVICE);

    for (const event of REFERENCE_ROUTED_EMAIL_EVENTS) {
      expect([NotificationRoutingGroup.INVOICING, NotificationRoutingGroup.PAYMENTS]).toContain(
        NOTIFICATION_ROUTING_GROUP_BY_EVENT[event],
      );
    }
  });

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
