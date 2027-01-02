import type { IssuerProfile } from '@decabill/platform-api';
import type { CustomerRecord } from '@decabill/profiles-api';

import { DocumentTermsStub } from '../../testing/document-terms.testing';
import { OfferInvoicingMode } from '../constants/offer-invoicing.constants';
import { OfferStatus } from '../constants/offer-status.constants';
import type { OfferLineItemEntity } from '../entities/offer-line-item.entity';
import type { OfferEntity } from '../entities/offer.entity';

import { buildOrderConfirmationPresentation } from './offer-pdf-presentation.util';
import { OfferPdfTemplateService } from './offer-pdf-template.service';

describe('OfferPdfTemplateService', () => {
  const service = new OfferPdfTemplateService(new DocumentTermsStub());
  const offer = {
    id: 'off-1',
    offerNumber: 'OFF-2026-00001',
    status: 'sent',
    currency: 'EUR',
    subtotalNet: 100,
    taxTotal: 19,
    totalGross: 119,
    createdAt: new Date('2026-06-01'),
    sentAt: new Date('2026-06-01'),
    expiresAt: new Date('2026-06-30'),
  } as unknown as OfferEntity;
  const lineItems = [
    {
      position: 0,
      description: 'Service',
      quantity: 1,
      unitPriceNet: 100,
      taxRate: 19,
      lineNet: 100,
      lineTax: 19,
      lineGross: 119,
    },
  ] as OfferLineItemEntity[];
  const issuer: IssuerProfile = {
    name: 'Acme GmbH',
    vatId: 'DE123',
    addressLine1: 'Street 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  };
  const buyer = {
    company: 'Analytical Engines Ltd',
    addressLine1: '42 Computing Lane',
    postalCode: 'SW1A',
    city: 'London',
    country: 'GB',
  } as CustomerRecord;

  it('prints the buyer address without a second line', () => {
    const viewModel = service.buildViewModel(offer, lineItems, issuer, buyer);

    expect(viewModel.issuer.lines).toEqual(['Street 1', '10115 Berlin', 'Germany']);
    expect(viewModel.buyer.lines).toEqual(['42 Computing Lane', 'SW1A London', 'United Kingdom']);
  });

  it('prints the second address line of buyer and issuer between street and city', () => {
    const viewModel = service.buildViewModel(offer, lineItems, { ...issuer, addressLine2: 'Building B' }, {
      ...buyer,
      addressLine2: 'Floor 3',
    } as CustomerRecord);

    expect(viewModel.issuer.lines).toEqual(['Street 1', 'Building B', '10115 Berlin', 'Germany']);
    expect(viewModel.buyer.lines).toEqual(['42 Computing Lane', 'Floor 3', 'SW1A London', 'United Kingdom']);
  });

  it('skips a null or blank second address line', () => {
    const nullLine = service.buildViewModel(offer, lineItems, issuer, {
      ...buyer,
      addressLine2: null,
    } as unknown as CustomerRecord);
    const blankLine = service.buildViewModel(offer, lineItems, issuer, {
      ...buyer,
      addressLine2: '   ',
    } as CustomerRecord);

    expect(nullLine.buyer.lines).toEqual(['42 Computing Lane', 'SW1A London', 'United Kingdom']);
    expect(blankLine.buyer.lines).toEqual(['42 Computing Lane', 'SW1A London', 'United Kingdom']);
  });

  it('prints the second address line escaped in the HTML', () => {
    const html = service.buildHtml(offer, lineItems, issuer, {
      ...buyer,
      addressLine2: '<script>alert(1)</script>',
    } as CustomerRecord);

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('renders the order confirmation cards and sections (escaped) and no validity date', () => {
    const html = service.buildHtml(offer, lineItems, issuer, buyer, {
      documentTitle: 'Order confirmation',
      documentNumber: 'OFF-2026-00001-OC',
      documentNumberLabel: 'Confirmation number',
      issueDate: new Date('2026-06-10'),
      showExpiresAt: false,
      metaCards: [{ label: 'Offer', value: 'OFF-2026-00001 of 01.06.2026' }],
      sections: [{ heading: 'Order', lines: ['Invoiced on acceptance.', '<b>x</b>'] }],
    });

    expect(html).toContain('Order confirmation');
    expect(html).toContain('Confirmation number');
    expect(html).toContain('OFF-2026-00001-OC');
    expect(html).toContain('OFF-2026-00001 of 01.06.2026');
    expect(html).toContain('Invoiced on acceptance.');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('Valid until');
  });

  it('renders offers without extra cards or sections (unchanged)', () => {
    const viewModel = service.buildViewModel(offer, lineItems, issuer, buyer);

    expect(viewModel.metaCards).toEqual([]);
    expect(viewModel.sections).toEqual([]);
  });
  describe('German documents', () => {
    const germanOffer = {
      ...offer,
      status: OfferStatus.ACCEPTED,
      language: 'de',
      subtotalNet: 1234.5,
      taxTotal: 234.56,
      totalGross: 1469.06,
      paymentDueDays: 0,
      archivedAt: new Date('2026-12-01T10:00:00Z'),
      acceptedAt: new Date('2026-12-03T10:00:00Z'),
      expiresAt: new Date('2026-12-31T10:00:00Z'),
      taxNote: 'Supply of services to a non-EU business customer; outside EU VAT scope (no domestic VAT).',
    } as unknown as OfferEntity;

    it('renders the offer in its frozen language', () => {
      const html = service.buildHtml(germanOffer, lineItems, issuer, buyer);

      expect(html).toContain('<html lang="de">');
      expect(html).toContain('Angebot');
      expect(html).toContain('Angebotsnummer');
      expect(html).toContain('01.12.2026');
      expect(html).toContain('Gültig bis');
      expect(html).toContain('31.12.2026');
      expect(html).toContain('1.234,50 EUR');
      expect(html).toContain('Zahlbar sofort ohne Abzug.');
      expect(html).toContain('Dienstleistung an einen Unternehmer außerhalb der EU');
      expect(html).not.toContain('Valid until');
    });

    it('renders the order confirmation in the offer language', () => {
      const presentation = buildOrderConfirmationPresentation(germanOffer, {
        recordedByAdmin: false,
        invoicing: { mode: OfferInvoicingMode.DELAYED, delayDays: 1 },
        billedToOpenPositions: false,
        hasSubscriptions: true,
        hasProjects: false,
      });
      const html = service.buildHtml(germanOffer, lineItems, issuer, buyer, presentation);

      expect(html).toContain('Auftragsbestätigung');
      expect(html).toContain('Bestätigungsnummer');
      expect(html).toContain('OFF-2026-00001 vom 01.12.2026');
      expect(html).toContain('Angenommen am');
      expect(html).toContain('Sie haben das Angebot OFF-2026-00001 am 03.12.2026 angenommen.');
      expect(html).toContain('Die Rechnungsstellung erfolgt 1 Tag nach Erbringung der Leistungen.');
      expect(html).toContain('Abonnements werden je Abrechnungszeitraum abgerechnet.');
      expect(service.buildViewModel(germanOffer, lineItems, issuer, buyer, presentation).statusLabel).toBe(
        'Angenommen',
      );
    });
  });
});
