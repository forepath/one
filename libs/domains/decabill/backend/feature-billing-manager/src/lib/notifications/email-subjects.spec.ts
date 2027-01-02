import { resolveEmailSubject } from '@forepath/shared/backend/util-email';

import { BILLING_EMAIL_EVENTS } from './billing-email.events';
import { BILLING_EMAIL_SUBJECTS } from './notification-catalogs.constants';

describe('BILLING_EMAIL_SUBJECTS', () => {
  it('builds invoice issued subject', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'invoice-issued', { invoiceNumber: 'INV-9' })).toBe(
      'Your invoice INV-9 is ready',
    );
  });

  it('builds void and partial credit subjects', () => {
    expect(
      resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'invoice-voided', {
        creditNoteNumber: 'CN-1',
        invoiceNumber: 'INV-1',
      }),
    ).toBe('Credit note CN-1 for invoice INV-1');
    expect(
      resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'invoice-partial-credit', {
        creditNoteNumber: 'CN-2',
        invoiceNumber: 'INV-2',
      }),
    ).toBe('Credit note CN-2 for invoice INV-2');
  });

  it('builds payment subjects', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'payment-succeeded', { invoiceNumber: 'INV-3' })).toBe(
      'Payment received for invoice INV-3',
    );
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'payment-failed', { invoiceNumber: 'INV-2' })).toBe(
      'Payment failed for invoice INV-2',
    );
  });

  it('builds subscription subjects', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'subscription-renewal-reminder', { planName: 'Pro' })).toBe(
      'Upcoming subscription renewal: Pro',
    );
    expect(
      resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'subscription-renewal-reminder', {
        planName: 'Pro',
        billInAdvance: true,
      }),
    ).toBe('Upcoming subscription charge: Pro');
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'subscription-canceled', { planName: 'Pro' })).toBe(
      'Subscription ended: Pro',
    );
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'subscription-cancel-scheduled', { planName: 'Pro' })).toBe(
      'Cancellation scheduled: Pro',
    );
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'subscription-resumed', { planName: 'Pro' })).toBe(
      'Subscription resumed: Pro',
    );
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'subscription-created', { planName: 'Pro' })).toBe(
      'Order confirmation: Pro',
    );
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'subscription-withdrawn', { planName: 'Pro' })).toBe(
      'Withdrawal completed: Pro',
    );
  });

  it('uses static withdrawal subject', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'withdrawal-confirmation', {})).toBe(
      'Confirm your statutory withdrawal',
    );
  });

  it('stringifies non-string context values', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'invoice-issued', { invoiceNumber: 42 })).toBe(
      'Your invoice 42 is ready',
    );
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'invoice-issued', {})).toBe('Your invoice  is ready');
  });

  it('lists billing email events', () => {
    expect(BILLING_EMAIL_EVENTS).toEqual(
      expect.arrayContaining([
        'invoice.issued',
        'payment.failed',
        'subscription.canceled',
        'subscription.cancel_scheduled',
        'subscription.created',
        'subscription.withdrawn',
        'subscription.price_changed',
        'subscription.ssh_access_granted',
      ]),
    );
  });

  it('builds the offer declined subject and allowlists its event', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'offer-declined-confirmation', { offerNumber: 'OFF-1' })).toBe(
      'Offer OFF-1 declined',
    );
    expect(BILLING_EMAIL_EVENTS).toEqual(expect.arrayContaining(['offer.accepted', 'offer.declined']));
  });

  it('builds offer revoked / expired subjects and allowlists their events', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'offer-revoked', { offerNumber: 'OFF-1' })).toBe(
      'Offer OFF-1 withdrawn',
    );
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'offer-expired', { offerNumber: 'OFF-1' })).toBe(
      'Offer OFF-1 expired',
    );
    expect(BILLING_EMAIL_EVENTS).toEqual(expect.arrayContaining(['offer.revoked', 'offer.expired']));
  });

  it('builds ssh access granted subject', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'ssh-access-granted', { planName: 'Pro' })).toBe(
      'SSH access key revealed: Pro',
    );
  });

  it('uses static price-change subject', () => {
    expect(resolveEmailSubject(BILLING_EMAIL_SUBJECTS, 'price-change', {})).toBe(
      'Your subscription prices have been updated',
    );
  });
});
