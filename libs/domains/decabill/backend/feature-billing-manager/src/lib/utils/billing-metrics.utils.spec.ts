const incrementCounter = jest.fn();

jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({ incrementCounter }));
jest.mock('@forepath/shared/backend/util-http-context', () => ({ getTenantIdOrDefault: () => 'tenant-a' }));

import {
  recordDatevExport,
  recordDocumentIssued,
  recordOfferTransition,
  recordPaymentEvent,
  recordPromotionRedeemed,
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

  it('records document, offer, promotion and DATEV events with enum labels only', () => {
    recordDocumentIssued('void_document');
    recordOfferTransition('accepted');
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
    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.promotions.redeemed', {
      tenant_id: 'tenant-a',
    });
    expect(incrementCounter).toHaveBeenCalledWith('forepath.decabill', 'decabill.datev_exports', {
      tenant_id: 'tenant-a',
      outcome: 'failed',
      scope: 'unified',
    });
  });
});
