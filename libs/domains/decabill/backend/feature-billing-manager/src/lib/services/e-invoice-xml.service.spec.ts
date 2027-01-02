import { DeliveryTermsCode } from '@decabill/documents-api';
import type { CustomerRecord } from '@decabill/profiles-api';
import { TaxCategory } from '@decabill/tax-currency-api';

import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { DocumentTermsStub } from '../testing/document-terms.testing';

import {
  buildCreditNoteDocumentOptions,
  buildInvoiceDocumentOptions,
  buildOfferDocumentOptions,
  buildPartialCreditNoteDocumentOptions,
  buildZeroBalancePromotionalInvoiceDocumentOptions,
  withCustomerReferenceDocumentOptions,
} from './e-invoice-document-options';
import { EInvoiceXmlService } from './e-invoice-xml.service';

describe('EInvoiceXmlService', () => {
  const service = new EInvoiceXmlService(new DocumentTermsStub());
  const invoice = {
    id: 'inv-1',
    invoiceNumber: 'INV-2026-00001',
    currency: 'EUR',
    subtotalNet: 100,
    taxTotal: 19,
    totalGross: 119,
    balanceDue: 119,
    issuedAt: new Date('2026-06-01T12:00:00Z'),
    createdAt: new Date('2026-06-01T10:00:00Z'),
  } as InvoiceEntity;
  const lineItems = [
    {
      position: 0,
      description: 'Hosting June',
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
    name: 'Forepath GmbH',
    vatId: 'DE999',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  };
  const purchaseOrderReference = 'SUB-2026-00001';
  const invoicingPeriod = {
    periodStart: new Date('2026-05-01T00:00:00Z'),
    periodEnd: new Date('2026-06-01T00:00:00Z'),
  };
  const buyer = {
    firstName: 'Jane',
    lastName: 'Doe',
    company: null,
    addressLine1: 'Buyer St 2',
    postalCode: '20095',
    city: 'Hamburg',
    country: 'DE',
  } as CustomerRecord;

  it('builds EN 16931 XML with invoice and party data', () => {
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      buildInvoiceDocumentOptions(invoice),
    );

    expect(xml).toContain('urn:cen.eu:en16931:2017');
    expect(xml).toContain('INV-2026-00001');
    expect(xml).toContain('Forepath GmbH');
    expect(xml).toContain('Jane Doe');
    expect(xml).toContain('Hosting June');
    expect(xml).toContain('<ram:GrandTotalAmount');
    expect(xml).toContain('119');
    const buyerParty = xml.match(/<ram:BuyerTradeParty>[\s\S]*?<\/ram:BuyerTradeParty>/)?.[0];

    expect(buyerParty).toBeDefined();
    expect(buyerParty).toContain('<ram:PostalTradeAddress>');
    expect(buyerParty).toContain('<ram:LineOne>Buyer St 2</ram:LineOne>');
    expect(buyerParty).toContain('<ram:PostcodeCode>20095</ram:PostcodeCode>');
    expect(buyerParty).toContain('<ram:CityName>Hamburg</ram:CityName>');
    expect(buyerParty).toContain('<ram:CountryID>DE</ram:CountryID>');
    expect(buyerParty).not.toContain('ApplicableHeaderTradeSettlement');
    expect(xml).toMatch(
      /<\/ram:ApplicableHeaderTradeAgreement>\s*<ram:ApplicableHeaderTradeDelivery>[\s\S]*<\/ram:ApplicableHeaderTradeDelivery>\s*<ram:ApplicableHeaderTradeSettlement>/,
    );
    expect(xml).toContain('<ram:BuyerOrderReferencedDocument>');
    expect(xml).toContain(`<ram:IssuerAssignedID>${purchaseOrderReference}</ram:IssuerAssignedID>`);
    expect(xml).toContain('<ram:ApplicableHeaderTradeDelivery>');
    expect(xml).toContain('<ram:BillingSpecifiedPeriod>');
    expect(xml).toContain('<udt:DateTimeString format="102">20260501</udt:DateTimeString>');
    expect(xml).toContain('<udt:DateTimeString format="102">20260601</udt:DateTimeString>');
  });

  describe('seller contact (BG-6: BT-41 / BT-42 / BT-43)', () => {
    const build = (seller: Record<string, unknown>) =>
      service.buildEn16931Xml(
        invoice,
        lineItems,
        seller as never,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
        buildInvoiceDocumentOptions(invoice),
      );

    it('adds DefinedTradeContact between Name and PostalTradeAddress when a contact is configured', () => {
      const xml = build({
        ...issuer,
        contactName: 'Billing team',
        contactPhone: '+49 30 123456',
        email: 'billing@forepath.example',
      });
      const seller = xml.match(/<ram:SellerTradeParty>[\s\S]*?<\/ram:SellerTradeParty>/)?.[0] ?? '';

      expect(seller).toMatch(
        /<ram:Name>Forepath GmbH<\/ram:Name>\s*<ram:DefinedTradeContact>\s*<ram:PersonName>Billing team<\/ram:PersonName>\s*<ram:TelephoneUniversalCommunication>\s*<ram:CompleteNumber>\+49 30 123456<\/ram:CompleteNumber>\s*<\/ram:TelephoneUniversalCommunication>\s*<ram:EmailURIUniversalCommunication>\s*<ram:URIID>billing@forepath.example<\/ram:URIID>\s*<\/ram:EmailURIUniversalCommunication>\s*<\/ram:DefinedTradeContact>\s*<ram:PostalTradeAddress>/,
      );
    });

    it('leaves documents unchanged without a contact (email alone does not add one)', () => {
      expect(build({ ...issuer, email: 'billing@forepath.example' })).toBe(build(issuer));
      expect(build(issuer)).not.toContain('DefinedTradeContact');
    });
  });

  describe('VAT accounting currency (BT-6 / BT-111)', () => {
    const usdInvoice = { ...invoice, currency: 'USD' } as InvoiceEntity;
    const build = (options = buildInvoiceDocumentOptions(usdInvoice)) =>
      service.buildEn16931Xml(usdInvoice, lineItems, issuer, buyer, purchaseOrderReference, invoicingPeriod, options);

    it('adds TaxCurrencyCode before InvoiceCurrencyCode and a second TaxTotalAmount after BT-110', () => {
      const xml = build({ ...buildInvoiceDocumentOptions(usdInvoice), taxCurrency: { code: 'EUR', taxTotal: 17.27 } });
      const settlement =
        xml.match(/<ram:ApplicableHeaderTradeSettlement>[\s\S]*<\/ram:ApplicableHeaderTradeSettlement>/)?.[0] ?? '';

      expect(settlement).toMatch(
        /<ram:TaxCurrencyCode>EUR<\/ram:TaxCurrencyCode>\s*<ram:InvoiceCurrencyCode>USD<\/ram:InvoiceCurrencyCode>/,
      );
      expect(settlement).toMatch(
        /<ram:TaxTotalAmount currencyID="USD">19.00<\/ram:TaxTotalAmount>\s*<ram:TaxTotalAmount currencyID="EUR">17.27<\/ram:TaxTotalAmount>\s*<ram:GrandTotalAmount>/,
      );
    });

    it('leaves documents without a tax currency unchanged', () => {
      const plain = build();

      expect(plain).not.toContain('TaxCurrencyCode');
      expect(plain.match(/<ram:TaxTotalAmount/g)).toHaveLength(1);
      expect(build({ ...buildInvoiceDocumentOptions(usdInvoice), taxCurrency: undefined })).toBe(plain);
    });
  });

  it('writes contract, supporting documents and project references in the CII agreement sequence', () => {
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      buyer,
      'PO-4711',
      invoicingPeriod,
      withCustomerReferenceDocumentOptions(
        buildInvoiceDocumentOptions(invoice),
        { customerContractReference: 'FRAME-2026', customerProjectReference: 'PRJ <7>' },
        [{ id: 'doc-1', description: 'Signed purchase order' }],
      ),
    );
    const order = xml.indexOf('<ram:BuyerOrderReferencedDocument>');
    const contract = xml.indexOf('<ram:ContractReferencedDocument>');
    const supporting = xml.indexOf('<ram:AdditionalReferencedDocument>');
    const project = xml.indexOf('<ram:SpecifiedProcuringProject>');
    const delivery = xml.indexOf('<ram:ApplicableHeaderTradeDelivery>');

    expect(xml).toContain('<ram:IssuerAssignedID>PO-4711</ram:IssuerAssignedID>');
    expect(xml).toContain('<ram:IssuerAssignedID>FRAME-2026</ram:IssuerAssignedID>');
    expect(xml).toContain('<ram:TypeCode>916</ram:TypeCode>');
    expect(xml).toContain('<ram:Name>Signed purchase order</ram:Name>');
    expect(xml).toContain('<ram:ID>PRJ &lt;7&gt;</ram:ID>');
    expect(order).toBeGreaterThan(0);
    expect(order < contract && contract < supporting && supporting < project && project < delivery).toBe(true);
  });

  it('writes generated texts in the invoice language (codes unchanged)', () => {
    const germanInvoice = {
      ...invoice,
      language: 'de',
      paymentDueDays: 14,
      dueDate: new Date('2026-06-15T00:00:00Z'),
      deliveryTermsCode: DeliveryTermsCode.DAP,
      deliveryTermsPlace: 'Berlin',
      deliveryTermsText: null,
      taxNote:
        'Reverse charge: VAT to be accounted for by the recipient pursuant to Article 196 of Directive 2006/112/EC.',
    } as InvoiceEntity;
    const xml = service.buildEn16931Xml(
      germanInvoice,
      lineItems,
      issuer,
      buyer,
      'PO-4711',
      invoicingPeriod,
      withCustomerReferenceDocumentOptions(
        { ...buildInvoiceDocumentOptions(germanInvoice), includeDocumentTerms: true, includeDueDate: true },
        { customerProjectReference: 'PRJ-7' },
      ),
    );

    expect(xml).toContain('<ram:Name>Projektreferenz</ram:Name>');
    expect(xml).toContain(
      '<ram:Description>Zahlbar innerhalb von 14 Tagen ab Rechnungsdatum ohne Abzug.</ram:Description>',
    );
    expect(xml).toContain('<ram:Content>DAP – Geliefert benannter Ort, Berlin (Incoterms® 2020)</ram:Content>');
    expect(xml).toContain('<ram:SubjectCode>AAR</ram:SubjectCode>');
    expect(xml).toContain('<ram:ExemptionReason>Steuerschuldnerschaft des Leistungsempfängers');
    expect(xml).toContain('<ram:TypeCode>380</ram:TypeCode>');
  });

  it('writes no reference elements without customer references', () => {
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      withCustomerReferenceDocumentOptions(buildInvoiceDocumentOptions(invoice), {}),
    );

    expect(xml).not.toContain('ContractReferencedDocument');
    expect(xml).not.toContain('SpecifiedProcuringProject');
    expect(xml).not.toContain('AdditionalReferencedDocument');
  });

  it('uses company name as buyer when set', () => {
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      {
        ...buyer,
        company: 'Buyer AG',
      } as CustomerRecord,
      purchaseOrderReference,
      invoicingPeriod,
      buildInvoiceDocumentOptions(invoice),
    );

    expect(xml).toContain('Buyer AG');
    expect(xml).not.toContain('Jane Doe');
  });

  it('includes SEPA payment means with normalized IBAN and BIC when configured', () => {
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      {
        ...issuer,
        bank: 'Example Bank',
        iban: 'DE00 0000 0000 0000 00',
        bic: 'cobadeffxxx',
      },
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      buildInvoiceDocumentOptions(invoice),
    );

    expect(xml).toContain('<ram:SpecifiedTradeSettlementPaymentMeans>');
    expect(xml).toContain('<ram:TypeCode>58</ram:TypeCode>');
    expect(xml).toContain('<ram:IBANID>DE0000000000000000</ram:IBANID>');
    expect(xml).toContain('<ram:AccountName>Example Bank</ram:AccountName>');
    expect(xml).toContain('<ram:BICID>COBADEFFXXX</ram:BICID>');
  });

  it('includes address line two when provided', () => {
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      {
        ...buyer,
        addressLine2: 'Floor 3',
      } as CustomerRecord,
      purchaseOrderReference,
      invoicingPeriod,
      buildInvoiceDocumentOptions(invoice),
    );

    expect(xml).toContain('<ram:LineTwo>Floor 3</ram:LineTwo>');
  });

  it('throws when buyer address is incomplete', () => {
    expect(() =>
      service.buildEn16931Xml(
        invoice,
        lineItems,
        issuer,
        {
          ...buyer,
          postalCode: undefined,
        } as CustomerRecord,
        purchaseOrderReference,
        invoicingPeriod,
        buildInvoiceDocumentOptions(invoice),
      ),
    ).toThrow('Buyer address is incomplete for e-invoice');
  });

  it('builds credit note XML with type 381 and referenced invoice', () => {
    const voidedAt = new Date('2026-06-10T12:00:00Z');
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      buildCreditNoteDocumentOptions('INV-2026-00001-CN', voidedAt, 'INV-2026-00001'),
    );

    expect(xml).toContain('<ram:TypeCode>381</ram:TypeCode>');
    expect(xml).toContain('INV-2026-00001-CN');
    expect(xml).toContain('<ram:InvoiceReferencedDocument>');
    expect(xml).toContain('<ram:IssuerAssignedID>INV-2026-00001</ram:IssuerAssignedID>');
    expect(xml).not.toContain('SpecifiedTradeSettlementPaymentMeans');
    expect(xml).toContain('<ram:DuePayableAmount');
    expect(xml).toContain('<ram:DuePayableAmount>0.00</ram:DuePayableAmount>');
  });

  it('omits payment means when IBAN is not configured', () => {
    const xml = service.buildEn16931Xml(
      invoice,
      lineItems,
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      buildInvoiceDocumentOptions(invoice),
    );

    expect(xml).not.toContain('SpecifiedTradeSettlementPaymentMeans');
    expect(xml).not.toContain('PayeePartyCreditorFinancialAccount');
  });

  describe('payment and delivery terms', () => {
    const termsInvoice = {
      ...invoice,
      dueDate: new Date('2026-06-15T00:00:00Z'),
      paymentDueDays: 14,
      deliveryTermsCode: DeliveryTermsCode.DAP,
      deliveryTermsPlace: 'Berlin',
      deliveryTermsText: null,
    } as InvoiceEntity;
    const build = (doc: InvoiceEntity, options = buildInvoiceDocumentOptions(doc)) =>
      service.buildEn16931Xml(doc, lineItems, issuer, buyer, purchaseOrderReference, invoicingPeriod, options);

    it('embeds delivery terms as an AAR note after the issue date', () => {
      const xml = build(termsInvoice);
      const exchanged = xml.match(/<rsm:ExchangedDocument>[\s\S]*?<\/rsm:ExchangedDocument>/)?.[0] ?? '';

      expect(exchanged).toMatch(
        /<ram:IssueDateTime>[\s\S]*<\/ram:IssueDateTime>\s*<ram:IncludedNote>\s*<ram:Content>DAP – Delivered at Place, Berlin \(Incoterms® 2020\)<\/ram:Content>\s*<ram:SubjectCode>AAR<\/ram:SubjectCode>\s*<\/ram:IncludedNote>/,
      );
    });

    it('embeds payment terms (BT-20) and the due date (BT-9)', () => {
      const xml = build(termsInvoice);
      const terms = xml.match(/<ram:SpecifiedTradePaymentTerms>[\s\S]*?<\/ram:SpecifiedTradePaymentTerms>/)?.[0] ?? '';

      expect(terms).toContain(
        '<ram:Description>Payable within 14 days of the invoice date without deduction.</ram:Description>',
      );
      expect(terms).toContain('<udt:DateTimeString format="102">20260615</udt:DateTimeString>');
    });

    it('orders settlement children per the CII schema', () => {
      const xml = build({ ...termsInvoice, taxNote: 'Reverse charge' } as InvoiceEntity, {
        ...buildInvoiceDocumentOptions(termsInvoice),
        referencedInvoiceNumber: 'INV-2026-00000',
      });
      const settlement =
        xml.match(/<ram:ApplicableHeaderTradeSettlement>[\s\S]*<\/ram:ApplicableHeaderTradeSettlement>/)?.[0] ?? '';
      const order = [
        '<ram:InvoiceCurrencyCode>',
        '<ram:ApplicableTradeTax>',
        '<ram:BillingSpecifiedPeriod>',
        '<ram:SpecifiedTradePaymentTerms>',
        '<ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
        '<ram:InvoiceReferencedDocument>',
      ].map((tag) => settlement.indexOf(tag));

      expect(order.every((position) => position >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);

      const tax = settlement.match(/<ram:ApplicableTradeTax>[\s\S]*?<\/ram:ApplicableTradeTax>/)?.[0] ?? '';

      expect(tax.indexOf('<ram:ExemptionReason>')).toBeGreaterThan(tax.indexOf('<ram:TypeCode>'));
      expect(tax.indexOf('<ram:ExemptionReason>')).toBeLessThan(tax.indexOf('<ram:BasisAmount'));
    });

    it('escapes custom delivery terms text', () => {
      const xml = build({
        ...termsInvoice,
        deliveryTermsCode: DeliveryTermsCode.CUSTOM,
        deliveryTermsPlace: null,
        deliveryTermsText: '<script>alert(1)</script> & access',
      } as InvoiceEntity);

      expect(xml).not.toContain('<script>');
      expect(xml).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; access');
    });

    it('drops XML-invalid code units from stored delivery terms', () => {
      const xml = build({
        ...termsInvoice,
        deliveryTermsCode: DeliveryTermsCode.CUSTOM,
        deliveryTermsPlace: null,
        deliveryTermsText: 'Online\uD800 access\uFFFF 😀',
      } as InvoiceEntity);

      expect(xml).toContain('<ram:Content>Online access 😀</ram:Content>');
      expect(xml).not.toMatch(/[\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    });

    it('omits terms on credit notes', () => {
      const xml = build(
        termsInvoice,
        buildCreditNoteDocumentOptions('INV-2026-00001-CN', new Date(), 'INV-2026-00001'),
      );

      expect(xml).not.toContain('<ram:IncludedNote>');
      expect(xml).not.toContain('<ram:SpecifiedTradePaymentTerms>');
    });

    it('omits terms when the document has none (legacy invoices)', () => {
      const xml = build(invoice);

      expect(xml).not.toContain('<ram:IncludedNote>');
      expect(xml).not.toContain('<ram:SpecifiedTradePaymentTerms>');
    });

    it('keeps delivery terms but no due date on promotional zero-balance invoices', () => {
      const promo = { ...termsInvoice, paymentDueDays: null, dueDate: undefined } as InvoiceEntity;
      const xml = build(promo, buildZeroBalancePromotionalInvoiceDocumentOptions(promo));

      expect(xml).toContain('<ram:SubjectCode>AAR</ram:SubjectCode>');
      expect(xml).not.toContain('<ram:SpecifiedTradePaymentTerms>');
    });

    it('embeds settlement terms (BT-20) on partial credit notes with an amount due (BR-CO-25)', () => {
      const xml = build(
        termsInvoice,
        buildPartialCreditNoteDocumentOptions('INV-2026-00001-CN-x', new Date(), 'INV-2026-00001', 11.9),
      );
      const terms = xml.match(/<ram:SpecifiedTradePaymentTerms>[\s\S]*?<\/ram:SpecifiedTradePaymentTerms>/)?.[0] ?? '';

      expect(xml).toContain('<ram:TypeCode>381</ram:TypeCode>');
      expect(terms).toContain('Offset against the open balance of invoice INV-2026-00001');
      expect(terms).not.toContain('Payable within');
      expect(terms).not.toContain('<ram:DueDateDateTime>');
      expect(xml).not.toContain('<ram:IncludedNote>');
    });

    it('uses an EN 16931 type code (325) for offers', () => {
      const xml = build(
        termsInvoice,
        buildOfferDocumentOptions({ id: 'off-1', offerNumber: 'OFF-1', createdAt: new Date(), totalGross: 119 }),
      );

      expect(xml).toContain('<ram:TypeCode>325</ram:TypeCode>');
    });

    it('embeds offer payment terms without a due date', () => {
      const offerDoc = { ...termsInvoice, dueDate: undefined, paymentDueDays: 0 } as InvoiceEntity;
      const xml = build(
        offerDoc,
        buildOfferDocumentOptions({ id: 'off-1', offerNumber: 'OFF-1', createdAt: new Date(), totalGross: 119 }),
      );

      expect(xml).toContain('<ram:Description>Payable immediately without deduction.</ram:Description>');
      expect(xml).not.toContain('<ram:DueDateDateTime>');
    });
  });

  describe('document note (BT-22)', () => {
    const build = (doc: InvoiceEntity, options = buildInvoiceDocumentOptions(doc)) =>
      service.buildEn16931Xml(doc, lineItems, issuer, buyer, purchaseOrderReference, invoicingPeriod, options);
    const exchangedDocument = (xml: string) =>
      xml.match(/<rsm:ExchangedDocument>[\s\S]*?<\/rsm:ExchangedDocument>/)?.[0] ?? '';

    it('embeds the invoice note without a subject code after the issue date', () => {
      const xml = build({ ...invoice, note: 'Thank you for your order.\nProject phase 1.' } as InvoiceEntity);

      expect(exchangedDocument(xml)).toMatch(
        /<ram:IssueDateTime>[\s\S]*<\/ram:IssueDateTime>\s*<ram:IncludedNote>\s*<ram:Content>Thank you for your order.\nProject phase 1.<\/ram:Content>\s*<\/ram:IncludedNote>\s*<\/rsm:ExchangedDocument>/,
      );
    });

    it('keeps the note next to the AAR delivery terms note', () => {
      const xml = build({
        ...invoice,
        note: 'General remark',
        deliveryTermsCode: DeliveryTermsCode.EXW,
        deliveryTermsPlace: null,
      } as InvoiceEntity);
      const notes = exchangedDocument(xml).match(/<ram:IncludedNote>[\s\S]*?<\/ram:IncludedNote>/g) ?? [];

      expect(notes).toHaveLength(2);
      expect(notes[0]).toContain('<ram:Content>General remark</ram:Content>');
      expect(notes[0]).not.toContain('<ram:SubjectCode>');
      expect(notes[1]).toContain('<ram:SubjectCode>AAR</ram:SubjectCode>');
    });

    it('escapes markup and strips control characters that are invalid in XML 1.0', () => {
      const xml = build({ ...invoice, note: '<b>bold</b> & co\u0000\u0007 ]]>' } as InvoiceEntity);

      expect(xml).not.toContain('<b>');
      expect(xml).toContain('<ram:Content>&lt;b&gt;bold&lt;/b&gt; &amp; co ]]&gt;</ram:Content>');
      // eslint-disable-next-line no-control-regex
      expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    });

    it('omits blank notes', () => {
      expect(build({ ...invoice, note: '  \n\t ' } as InvoiceEntity)).not.toContain('<ram:IncludedNote>');
      expect(build({ ...invoice, note: null } as InvoiceEntity)).not.toContain('<ram:IncludedNote>');
    });

    it('embeds the note on promotional zero-balance invoices', () => {
      const promo = { ...invoice, note: 'Promo note' } as InvoiceEntity;

      expect(build(promo, buildZeroBalancePromotionalInvoiceDocumentOptions(promo))).toContain(
        '<ram:Content>Promo note</ram:Content>',
      );
    });

    it('embeds only the credit note note on void credit notes, not the invoice note', () => {
      const noted = { ...invoice, note: 'Invoice note' } as InvoiceEntity;
      const withNote = build(
        noted,
        buildCreditNoteDocumentOptions('INV-2026-00001-CN', new Date(), 'INV-2026-00001', 'Cancelled on request'),
      );
      const withoutNote = build(
        noted,
        buildCreditNoteDocumentOptions('INV-2026-00001-CN', new Date(), 'INV-2026-00001'),
      );

      expect(withNote).toContain('<ram:Content>Cancelled on request</ram:Content>');
      expect(withNote).not.toContain('Invoice note');
      expect(withoutNote).not.toContain('<ram:IncludedNote>');
    });

    it('never embeds the invoice note on partial credit notes', () => {
      const xml = build(
        { ...invoice, note: 'Invoice note' } as InvoiceEntity,
        buildPartialCreditNoteDocumentOptions('INV-2026-00001-CN-x', new Date(), 'INV-2026-00001', 11.9),
      );

      expect(xml).not.toContain('<ram:IncludedNote>');
    });

    it('embeds the offer note', () => {
      const xml = build(
        invoice,
        buildOfferDocumentOptions({
          id: 'off-1',
          offerNumber: 'OFF-1',
          createdAt: new Date(),
          totalGross: 119,
          note: 'Valid while stock lasts',
        }),
      );

      expect(xml).toContain('<ram:Content>Valid while stock lasts</ram:Content>');
    });
  });

  describe('EN 16931 conformance details', () => {
    const build = (doc: InvoiceEntity, options = buildInvoiceDocumentOptions(doc)) =>
      service.buildEn16931Xml(doc, lineItems, issuer, buyer, purchaseOrderReference, invoicingPeriod, options);

    it('writes postcode before the street (CII TradeAddress sequence)', () => {
      const xml = build(invoice);

      for (const party of ['SellerTradeParty', 'BuyerTradeParty']) {
        const address = xml.match(new RegExp(`<ram:${party}>[\\s\\S]*?</ram:PostalTradeAddress>`))?.[0] ?? '';

        expect(address.indexOf('<ram:PostcodeCode>')).toBeLessThan(address.indexOf('<ram:LineOne>'));
      }
    });

    it('formats amounts with two decimals and puts currencyID only on the tax total', () => {
      const xml = build({
        ...invoice,
        subtotalNet: '100.0000',
        taxTotal: '19.0000',
        totalGross: '119.0000',
        balanceDue: '119.0000',
      } as unknown as InvoiceEntity);

      expect(xml).toContain('<ram:GrandTotalAmount>119.00</ram:GrandTotalAmount>');
      expect(xml).toContain('<ram:TaxTotalAmount currencyID="EUR">19.00</ram:TaxTotalAmount>');
      expect(xml.match(/currencyID=/g)).toHaveLength(1);
      expect(xml).not.toMatch(/Amount[^>]*>\d+\.\d{3,}</);
    });

    it('issues promotional zero-balance invoices as commercial invoices (380) with the total prepaid', () => {
      const xml = build(invoice, buildZeroBalancePromotionalInvoiceDocumentOptions(invoice));

      expect(xml).toContain('<ram:TypeCode>380</ram:TypeCode>');
      expect(xml).toContain('<ram:TotalPrepaidAmount>119.00</ram:TotalPrepaidAmount>');
      expect(xml).toContain('<ram:DuePayableAmount>0.00</ram:DuePayableAmount>');
    });

    it('states the prepaid amount when less than the total is due (BR-CO-16)', () => {
      const xml = build(invoice, buildCreditNoteDocumentOptions('INV-2026-00001-CN', new Date(), 'INV-2026-00001'));

      expect(xml).toContain('<ram:TotalPrepaidAmount>119.00</ram:TotalPrepaidAmount>');
      expect(xml).toContain('<ram:DuePayableAmount>0.00</ram:DuePayableAmount>');
      expect(build(invoice)).not.toContain('<ram:TotalPrepaidAmount>');
    });
  });
});
