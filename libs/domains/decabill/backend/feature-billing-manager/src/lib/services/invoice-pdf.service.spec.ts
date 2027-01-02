import type { CustomerRecord } from '@decabill/profiles-api';
import { TaxCategory } from '@decabill/tax-currency-api';
import { HtmlPdfRendererService } from '@forepath/shared/backend/util-html-pdf';

import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { DocumentTermsStub } from '../testing/document-terms.testing';

import { EInvoiceEmbedService } from './e-invoice-embed.service';
import { EInvoiceXmlService } from './e-invoice-xml.service';
import { InvoicePdfTemplateService } from './invoice-pdf-template.service';
import { InvoicePdfService } from './invoice-pdf.service';

describe('InvoicePdfService', () => {
  const eInvoiceXmlService = new EInvoiceXmlService(new DocumentTermsStub());
  const eInvoiceEmbedService = new EInvoiceEmbedService();
  const invoicePdfTemplateService = new InvoicePdfTemplateService(new DocumentTermsStub());
  const invoicePdfHtmlRendererService = {
    renderHtmlToPdf: jest.fn(),
  } as unknown as HtmlPdfRendererService;
  const invoicePromotionApplicationsRepository = {
    hasApplicationsForInvoice: jest.fn().mockResolvedValue(false),
  };
  const fileStorage = {
    writeCustomerInvoiceFile: jest.fn().mockResolvedValue(undefined),
    readCustomerInvoiceFile: jest.fn(),
  };
  const storedFileRegistry = {
    isSigningEnabled: jest.fn().mockReturnValue(false),
    reserve: jest.fn(),
    registerFromBuffer: jest.fn().mockResolvedValue({}),
  };
  const service = new InvoicePdfService(
    eInvoiceXmlService,
    eInvoiceEmbedService,
    invoicePdfTemplateService,
    invoicePdfHtmlRendererService,
    invoicePromotionApplicationsRepository as never,
    fileStorage as never,
    storedFileRegistry as never,
  );
  const purchaseOrderReference = 'SUB-2026-00001';
  const invoicingPeriod = {
    periodStart: new Date('2026-05-01T00:00:00Z'),
    periodEnd: new Date('2026-06-01T00:00:00Z'),
  };
  const invoice = {
    id: 'inv-1',
    subscriptionId: 'sub-1',
    invoiceNumber: 'INV-2026-00001',
    currency: 'EUR',
    subtotalNet: 100,
    taxTotal: 19,
    totalGross: 119,
    balanceDue: 119,
    issuedAt: new Date('2026-06-01'),
    createdAt: new Date('2026-06-01'),
  } as InvoiceEntity;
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
      taxCategory: TaxCategory.STANDARD,
    },
  ] as InvoiceLineItemEntity[];
  const issuer = {
    name: 'Issuer',
    vatId: 'DE1',
    addressLine1: 'Street',
    postalCode: '1',
    city: 'City',
    country: 'DE',
  };
  const buyer = {
    firstName: 'A',
    lastName: 'B',
    email: 'a@b.com',
    addressLine1: 'Buyer St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  } as CustomerRecord;

  beforeEach(() => {
    jest.clearAllMocks();
    (invoicePdfHtmlRendererService.renderHtmlToPdf as jest.Mock).mockResolvedValue(new Uint8Array([1, 2, 3]));
    jest.spyOn(eInvoiceEmbedService, 'embedXmlInPdf').mockImplementation(async (pdfBytes) => pdfBytes);
  });

  describe('generatePartialCreditDocumentAndStore', () => {
    it('uses the credited amounts (not the original invoice totals) in the XML and PDF', async () => {
      const embedSpy = jest.spyOn(eInvoiceEmbedService, 'embedXmlInPdf');
      const htmlSpy = jest.spyOn(invoicePdfTemplateService, 'buildHtml');

      await service.generatePartialCreditDocumentAndStore(
        invoice,
        new Date('2026-06-10'),
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
        10,
        11.9,
        'Withdrawal refund',
        'abc',
      );

      const xml = embedSpy.mock.calls[0][1] as string;

      expect(xml).toContain('<ram:TypeCode>381</ram:TypeCode>');
      expect(xml).toContain('<ram:GrandTotalAmount>11.90</ram:GrandTotalAmount>');
      expect(xml).toContain('<ram:TaxBasisTotalAmount>10.00</ram:TaxBasisTotalAmount>');
      expect(xml).toContain('<ram:DuePayableAmount>11.90</ram:DuePayableAmount>');
      expect(xml).not.toContain('<ram:TotalPrepaidAmount>');
      expect(xml).toContain('Offset against the open balance of invoice INV-2026-00001');
      expect(htmlSpy.mock.calls[0][0]).toEqual(expect.objectContaining({ totalGross: 11.9, subtotalNet: 10 }));
    });
  });

  describe('generateAndStore', () => {
    it('handles decimal columns returned as strings from the database', async () => {
      const stringLineItems = [
        {
          position: 0,
          description: 'Service',
          quantity: '1',
          unitPriceNet: '100.0000',
          taxRate: '19.0000',
          lineNet: '100.0000',
          lineTax: '19.0000',
          lineGross: '119.0000',
          taxCategory: TaxCategory.STANDARD,
        },
      ] as unknown as InvoiceLineItemEntity[];
      const stringInvoice = {
        ...invoice,
        subtotalNet: '100.0000',
        taxTotal: '19.0000',
        totalGross: '119.0000',
        balanceDue: '119.0000',
      } as unknown as InvoiceEntity;
      const storageKey = await service.generateAndStore(
        stringInvoice,
        stringLineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );

      expect(storageKey).toBe('sub-1/inv-1.pdf');
      expect(invoicePdfHtmlRendererService.renderHtmlToPdf).toHaveBeenCalled();
      expect(fileStorage.writeCustomerInvoiceFile).toHaveBeenCalledWith('sub-1/inv-1.pdf', expect.any(Buffer));
    });

    it('writes PDF with embedded XML via file storage', async () => {
      const storageKey = await service.generateAndStore(
        invoice,
        lineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );

      expect(storageKey).toBe('sub-1/inv-1.pdf');
      expect(invoicePdfHtmlRendererService.renderHtmlToPdf).toHaveBeenCalledWith(
        expect.stringContaining('INV-2026-00001'),
      );
      expect(fileStorage.writeCustomerInvoiceFile).toHaveBeenCalledWith('sub-1/inv-1.pdf', expect.any(Buffer));
    });

    it('writes manual invoice PDF under manual user folder when subscription is missing', async () => {
      const manualInvoice = {
        ...invoice,
        subscriptionId: undefined,
        userId: 'user-1',
      } as InvoiceEntity;
      const storageKey = await service.generateAndStore(manualInvoice, lineItems, issuer, buyer, '', invoicingPeriod);

      expect(storageKey).toBe('manual/user-1/inv-1.pdf');
      expect(fileStorage.writeCustomerInvoiceFile).toHaveBeenCalledWith('manual/user-1/inv-1.pdf', expect.any(Buffer));
    });
  });

  describe('generateVoidDocumentAndStore', () => {
    it('writes credit note PDF with embedded XML to separate storage key', async () => {
      const voidedAt = new Date('2026-06-10T12:00:00Z');
      const result = await service.generateVoidDocumentAndStore(
        invoice,
        voidedAt,
        lineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );

      expect(result).toEqual({
        storageKey: 'sub-1/inv-1-void.pdf',
        documentNumber: 'INV-2026-00001-CN',
      });
      expect(invoicePdfHtmlRendererService.renderHtmlToPdf).toHaveBeenCalledWith(
        expect.stringMatching(/Credit note[\s\S]*INV-2026-00001-CN/),
      );
      expect(invoicePdfHtmlRendererService.renderHtmlToPdf).toHaveBeenCalledWith(
        expect.not.stringContaining('Payment details'),
      );
      expect(fileStorage.writeCustomerInvoiceFile).toHaveBeenCalledWith('sub-1/inv-1-void.pdf', expect.any(Buffer));
    });
  });

  describe('output language', () => {
    const germanInvoice = { ...invoice, language: 'de', paymentDueDays: 14 } as InvoiceEntity;

    it('regenerates an issued invoice in its frozen language (PDF, Factur-X metadata, XML texts)', async () => {
      const embedSpy = jest.spyOn(eInvoiceEmbedService, 'embedXmlInPdf');

      await service.generateAndStore(germanInvoice, lineItems, issuer, buyer, purchaseOrderReference, invoicingPeriod);

      expect(invoicePdfHtmlRendererService.renderHtmlToPdf).toHaveBeenCalledWith(
        expect.stringContaining('<html lang="de">'),
      );
      expect(embedSpy.mock.calls[0][2]).toEqual(
        expect.objectContaining({ title: 'Rechnung INV-2026-00001', language: 'de' }),
      );
      expect(embedSpy.mock.calls[0][1]).toContain('Zahlbar innerhalb von 14 Tagen ab Rechnungsdatum ohne Abzug.');
    });

    it('renders legacy invoices without a language in English', async () => {
      const embedSpy = jest.spyOn(eInvoiceEmbedService, 'embedXmlInPdf');

      await service.generateAndStore(invoice, lineItems, issuer, buyer, purchaseOrderReference, invoicingPeriod);

      expect(embedSpy.mock.calls[0][2]).toEqual(expect.objectContaining({ title: 'Invoice INV-2026-00001' }));
    });

    it('writes the credit note of a voided invoice in the invoice language', async () => {
      const embedSpy = jest.spyOn(eInvoiceEmbedService, 'embedXmlInPdf');

      await service.generateVoidDocumentAndStore(
        germanInvoice,
        new Date('2026-06-10T12:00:00Z'),
        lineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );

      expect(invoicePdfHtmlRendererService.renderHtmlToPdf).toHaveBeenCalledWith(
        expect.stringMatching(/Rechnungskorrektur[\s\S]*INV-2026-00001-CN/),
      );
      expect(embedSpy.mock.calls[0][2]).toEqual(
        expect.objectContaining({ title: 'Rechnungskorrektur INV-2026-00001-CN', language: 'de' }),
      );
    });

    it('writes partial credit notes and their settlement terms in the invoice language', async () => {
      const embedSpy = jest.spyOn(eInvoiceEmbedService, 'embedXmlInPdf');

      await service.generatePartialCreditDocumentAndStore(
        germanInvoice,
        new Date('2026-06-10'),
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
        10,
        11.9,
        'Erstattung',
        'abc',
      );

      expect(embedSpy.mock.calls[0][1]).toContain('Verrechnung mit dem offenen Betrag der Rechnung INV-2026-00001');
      expect(embedSpy.mock.calls[0][2]).toEqual(expect.objectContaining({ language: 'de' }));
    });
  });

  describe('readPdf', () => {
    it('reads file via file storage', async () => {
      const buffer = Buffer.from('pdf');

      fileStorage.readCustomerInvoiceFile.mockResolvedValue(buffer);

      const result = await service.readPdf('sub-1/inv-1.pdf');

      expect(result).toBe(buffer);
      expect(fileStorage.readCustomerInvoiceFile).toHaveBeenCalledWith('sub-1/inv-1.pdf');
    });
  });

  describe('VAT accounting currency (BT-6 / BT-111)', () => {
    const fx = { findRate: jest.fn() };
    const withFx = new InvoicePdfService(
      eInvoiceXmlService,
      eInvoiceEmbedService,
      invoicePdfTemplateService,
      invoicePdfHtmlRendererService,
      invoicePromotionApplicationsRepository as never,
      fileStorage as never,
      storedFileRegistry as never,
      undefined,
      undefined,
      fx as never,
    );
    const usdInvoice = { ...invoice, currency: 'USD', issuedAt: new Date('2026-06-01T09:00:00Z') } as InvoiceEntity;

    beforeEach(() => fx.findRate.mockReset());

    it('converts the VAT total into EUR at the invoice date for a DE issuer', async () => {
      fx.findRate.mockResolvedValue({ rate: 1.1, rateDate: '2026-05-29', source: 'ecb' });

      await expect(withFx.resolveTaxCurrency(usdInvoice, issuer, 19)).resolves.toEqual({
        code: 'EUR',
        taxTotal: 17.27,
      });
      expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-06-01', 'EUR');

      const { xml } = await withFx.buildStructuredXml(
        usdInvoice,
        lineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );

      expect(xml).toContain('<ram:TaxCurrencyCode>EUR</ram:TaxCurrencyCode>');
      expect(xml).toContain('<ram:TaxTotalAmount currencyID="EUR">17.27</ram:TaxTotalAmount>');
    });

    it('adds nothing (and looks up nothing) for invoices in the VAT currency or unknown issuer countries', async () => {
      await expect(withFx.resolveTaxCurrency(invoice, issuer, 19)).resolves.toBeUndefined();
      await expect(
        withFx.resolveTaxCurrency({ ...invoice, currency: null } as never, issuer, 19),
      ).resolves.toBeUndefined();
      await expect(withFx.resolveTaxCurrency(usdInvoice, { country: 'US' }, 19)).resolves.toBeUndefined();
      expect(fx.findRate).not.toHaveBeenCalled();

      const eur = await withFx.buildStructuredXml(
        invoice,
        lineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );
      const plain = await service.buildStructuredXml(
        invoice,
        lineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );

      expect(eur.xml).toBe(plain.xml);
      expect(eur.xml).not.toContain('TaxCurrencyCode');
    });

    it('omits BT-6 / BT-111 without a rate instead of blocking the document', async () => {
      fx.findRate.mockResolvedValue(null);

      await expect(withFx.resolveTaxCurrency(usdInvoice, issuer, 19)).resolves.toBeUndefined();

      const { xml } = await withFx.buildStructuredXml(
        usdInvoice,
        lineItems,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
      );

      expect(xml).not.toContain('TaxCurrencyCode');
      expect(xml).toContain('<ram:InvoiceCurrencyCode>USD</ram:InvoiceCurrencyCode>');
    });

    it('uses the national VAT currency of non-euro issuer countries', async () => {
      fx.findRate.mockResolvedValue({ rate: 0.95, rateDate: '2026-06-01', source: 'ecb' });

      await expect(withFx.resolveTaxCurrency(invoice, { country: 'ch' }, -9.5)).resolves.toEqual({
        code: 'CHF',
        taxTotal: -10,
      });
      expect(fx.findRate).toHaveBeenCalledWith('EUR', '2026-06-01', 'CHF');
    });
  });
});
