const incrementCounter = jest.fn();

jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({ incrementCounter }));
jest.mock('@forepath/shared/backend/util-http-context', () => ({ getTenantIdOrDefault: () => 'tenant-a' }));

import {
  recordDatevExport,
  recordDocumentIssued,
  recordOfferTransition,
  recordPaymentEvent,
  recordPostalLetterSubmitted,
  recordPromotionRedeemed,
  recordSpoolJobFinished,
} from './billing-metrics.utils';

describe('billing metrics utils', () => {
  beforeEach(() => jest.clearAllMocks());

  it('records payments with outcome, processor and a normalised mode', () => {
    recordPaymentEvent('succeeded', 'stripe', 'auto');
    recordPaymentEvent('failed', 'stripe', 'something-else');
    recordPaymentEvent('initiated', 'stripe', undefined);

    expect(incrementCounter.mock.calls).toEqual([
      [
        'forepath.decabill',
        'decabill.payments',
        { tenant_id: 'tenant-a', outcome: 'succeeded', processor: 'stripe', mode: 'auto' },
      ],
      [
        'forepath.decabill',
        'decabill.payments',
        { tenant_id: 'tenant-a', outcome: 'failed', processor: 'stripe', mode: 'checkout' },
      ],
      [
        'forepath.decabill',
        'decabill.payments',
        { tenant_id: 'tenant-a', outcome: 'initiated', processor: 'stripe', mode: 'checkout' },
      ],
    ]);
  });

  it('records document, offer, postal, promotion and DATEV events with enum labels only', () => {
    recordDocumentIssued('void_document');
    recordOfferTransition('accepted');
    recordPostalLetterSubmitted('pingen');
    recordPromotionRedeemed();
    recordDatevExport('failed', 'unified');

    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.invoices.issued', {
      tenant_id: 'tenant-a',
      document_type: 'void_document',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.offers.transitions', {
      tenant_id: 'tenant-a',
      to_status: 'accepted',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.postal.letters_submitted', {
      tenant_id: 'tenant-a',
      provider_type: 'pingen',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.promotions.redeemed', {
      tenant_id: 'tenant-a',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.datev_exports', {
      tenant_id: 'tenant-a',
      outcome: 'failed',
      scope: 'unified',
    });
  });

  it('uses the job tenant for spooler events', () => {
    recordSpoolJobFinished('completed', 'tenant-b');

    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.spooler.jobs_finished', {
      tenant_id: 'tenant-b',
      outcome: 'completed',
    });
  });
});
