import { OfferInvoicingMode } from '../constants/offer-invoicing.constants';
import type { OfferEntity } from '../entities/offer.entity';

import {
  buildOrderConfirmationNumber,
  buildOrderConfirmationPresentation,
  describeOfferInvoicing,
  describeOrderBilling,
} from './offer-pdf-presentation.util';

describe('order confirmation presentation', () => {
  const offer = {
    id: 'offer-1',
    offerNumber: 'OFF-2026-00007',
    archivedAt: new Date('2026-12-01T00:00:00.000Z'),
    createdAt: new Date('2026-11-30T00:00:00.000Z'),
    acceptedAt: new Date('2026-12-16T00:00:00.000Z'),
    expiresAt: new Date('2027-01-01T00:00:00.000Z'),
  } as unknown as OfferEntity;
  const base = { billedToOpenPositions: false, hasSubscriptions: false, hasProjects: false };

  it('derives the number from the offer, like credit notes from invoices', () => {
    expect(buildOrderConfirmationNumber(offer)).toBe('OFF-2026-00007-OC');
    expect(buildOrderConfirmationNumber({ id: 'offer-1', offerNumber: null })).toBe('offer-1-OC');
  });

  it('is dated at acceptance, refers to the offer and has no validity date', () => {
    const presentation = buildOrderConfirmationPresentation(offer, {
      ...base,
      recordedByAdmin: false,
      invoicing: { mode: OfferInvoicingMode.IMMEDIATE, delayDays: 14 },
    });

    expect(presentation).toEqual(
      expect.objectContaining({
        documentTitle: 'Order confirmation',
        documentNumber: 'OFF-2026-00007-OC',
        documentNumberLabel: 'Confirmation number',
        issueDate: offer.acceptedAt,
        showExpiresAt: false,
      }),
    );
    expect(presentation.metaCards?.[0]).toEqual({ label: 'Offer', value: expect.stringContaining('OFF-2026-00007') });
    expect(presentation.sections?.[0]?.lines).toEqual([
      expect.stringMatching(/^You accepted offer OFF-2026-00007 on /),
      'We confirm your order with the positions and terms listed in this document.',
      'Invoiced on acceptance.',
    ]);
  });

  it('says when an admin recorded the acceptance', () => {
    const presentation = buildOrderConfirmationPresentation(offer, { ...base, recordedByAdmin: true, invoicing: null });

    expect(presentation.sections?.[0]?.lines[0]).toMatch(/^Your acceptance of offer OFF-2026-00007 was recorded on /);
  });

  it('describes each invoicing mode and kind of position', () => {
    expect(describeOfferInvoicing({ mode: OfferInvoicingMode.DELAYED, delayDays: 1 })).toBe(
      'Invoiced 1 day after the services are provided.',
    );
    expect(describeOfferInvoicing({ mode: OfferInvoicingMode.DELAYED, delayDays: 30 })).toBe(
      'Invoiced 30 days after the services are provided.',
    );
    expect(describeOfferInvoicing({ mode: OfferInvoicingMode.MANUAL, delayDays: 30 })).toBe(
      'Invoiced separately once the services have been provided.',
    );
    expect(
      describeOrderBilling({
        recordedByAdmin: false,
        invoicing: null,
        billedToOpenPositions: true,
        hasSubscriptions: true,
        hasProjects: true,
      }),
    ).toEqual([
      'One-off positions are billed with the next invoice of your subscription.',
      'Subscriptions are billed per their billing period.',
      'Projects are billed according to their agreed pricing.',
    ]);
  });
});
