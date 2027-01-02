import { NotificationRoutingGroup } from '@decabill/notifications-api';
import { BILLING_EMAIL_EVENTS, BILLING_EMAIL_ROUTING } from '@forepath/decabill/backend';

describe('routes of the emails to customers', () => {
  const fixed = [
    'withdrawal.confirmation_requested',
    'collection_case.submitted',
    'customer_profile.notification_routing_changed',
    'subscription.ssh_access_granted',
    'document.signing_code',
  ];

  it('has every email in exactly one group, or with a fixed recipient', () => {
    expect(Object.keys(BILLING_EMAIL_ROUTING).sort()).toEqual([...BILLING_EMAIL_EVENTS].sort());
  });

  it('keeps codes, case files and security notices on their fixed recipients', () => {
    expect(
      Object.keys(BILLING_EMAIL_ROUTING)
        .filter((type) => BILLING_EMAIL_ROUTING[type] === null)
        .sort(),
    ).toEqual([...fixed].sort());
  });

  it.each([
    [NotificationRoutingGroup.DOCUMENTS, ['document.signature_requested', 'document.signature_reminder']],
    [NotificationRoutingGroup.DOCUMENTS, ['document.completed', 'document.declined', 'document.voided']],
    [NotificationRoutingGroup.DOCUMENTS, ['document.expired']],
    [NotificationRoutingGroup.INVOICING, ['invoice.issued', 'invoice.voided']],
    [NotificationRoutingGroup.PAYMENTS, ['dunning_notice.issued', 'payment.failed']],
    [NotificationRoutingGroup.SALES, ['offer.accepted']],
    [NotificationRoutingGroup.SERVICE, ['addon.provision_failed']],
  ])('sends to the route for %s: %s', (group, events) => {
    expect(events.map((type) => BILLING_EMAIL_ROUTING[type])).toEqual(events.map(() => group));
  });
});
