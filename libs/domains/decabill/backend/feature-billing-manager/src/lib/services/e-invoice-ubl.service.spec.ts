import { EINVOICE_FORMATS, EInvoiceFormat } from '../constants/e-invoice-format.constants';
import { DocumentTermsStub } from '../testing/document-terms.testing';

import { EInvoiceUblService } from './e-invoice-ubl.service';

describe('EInvoiceUblService', () => {
  const service = new EInvoiceUblService(new DocumentTermsStub());
  const issuer = {
    name: 'Forepath GmbH',
    vatId: 'DE123456789',
    addressLine1: 'Str. 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
    iban: 'DE89370400440532013000',
    bic: 'COBADEFFXXX',
  };
  const buyer = {
    company: 'Acme BV',
    addressLine1: 'Weg 2',
    postalCode: '1011',
    city: 'Amsterdam',
    country: 'NL',
    vatId: 'NL123456789B01',
    email: 'ap@acme.example',
  };
  const invoice = {
    id: 'inv-1',
    invoiceNumber: 'INV-2026-00001',
    currency: 'EUR',
    subtotalNet: 100,
    taxTotal: 0,
    totalGross: 100,
    einvoiceTaxCategoryCode: 'AE',
    taxNote: 'Reverse charge',
    paymentReference: 'RF18539007547034',
    paymentDueDays: 14,
    dueDate: new Date('2026-03-24T00:00:00Z'),
  };
  const lines = [
    { position: 0, description: 'Cloud server', quantity: 1, unitPriceNet: 100, taxRate: 0, lineNet: 100, lineTax: 0 },
  ];
  const period = { periodStart: new Date('2026-03-01T00:00:00Z'), periodEnd: new Date('2026-03-31T00:00:00Z') };
  const options = {
    typeCode: '380' as const,
    documentId: 'INV-2026-00001',
    issueDate: new Date('2026-03-10T00:00:00Z'),
    duePayableAmount: 100,
    includePaymentMeans: true,
    includeDueDate: true,
  };

  it('builds a Peppol BIS 3.0 invoice with endpoints, RF payment id and totals', () => {
    const xml = service.build(
      EINVOICE_FORMATS[EInvoiceFormat.PEPPOL_BIS_3],
      invoice as never,
      lines as never,
      issuer as never,
      buyer as never,
      'PO-1',
      period,
      options,
    );

    expect(xml).toContain(
      '<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>',
    );
    expect(xml).toContain('<cbc:EndpointID schemeID="9930">DE123456789</cbc:EndpointID>');
    expect(xml).toContain('<cbc:EndpointID schemeID="9944">NL123456789B01</cbc:EndpointID>');
    expect(xml).toContain('<cbc:PaymentID>RF18539007547034</cbc:PaymentID>');
    expect(xml).toContain('<cbc:PayableAmount currencyID="EUR">100.00</cbc:PayableAmount>');
    expect(xml).toContain('<cbc:ID>AE</cbc:ID>');
    expect(xml).not.toContain('<!DOCTYPE');
  });

  it('writes payment terms and the tax exemption reason in the invoice language', () => {
    const xml = service.build(
      EINVOICE_FORMATS[EInvoiceFormat.PEPPOL_BIS_3],
      {
        ...invoice,
        language: 'de',
        taxNote:
          'Reverse charge: VAT to be accounted for by the recipient pursuant to Article 196 of Directive 2006/112/EC.',
      } as never,
      lines as never,
      issuer as never,
      buyer as never,
      'PO-1',
      period,
      { ...options, includeDocumentTerms: true },
    );

    expect(xml).toContain('<cbc:Note>Zahlbar innerhalb von 14 Tagen ab Rechnungsdatum ohne Abzug.</cbc:Note>');
    expect(xml).toContain('<cbc:TaxExemptionReason>Steuerschuldnerschaft des Leistungsempfängers');
    expect(xml).toContain('<cbc:ID>AE</cbc:ID>');
  });

  it('writes contract, supporting document and project references after the order reference', () => {
    const xml = service.build(
      EINVOICE_FORMATS[EInvoiceFormat.PEPPOL_BIS_3],
      invoice as never,
      lines as never,
      issuer as never,
      buyer as never,
      'PO-4711',
      period,
      {
        ...options,
        contractReference: 'FRAME-2026',
        projectReference: 'PRJ-7',
        supportingDocuments: [{ id: 'doc-1', description: 'Signed purchase order' }],
      },
    );
    const order = xml.indexOf('<cac:OrderReference>');
    const contract = xml.indexOf('<cac:ContractDocumentReference>');
    const supporting = xml.indexOf('<cac:AdditionalDocumentReference>');
    const project = xml.indexOf('<cac:ProjectReference>');
    const supplier = xml.indexOf('<cac:AccountingSupplierParty>');

    expect(xml).toContain('<cbc:ID>PO-4711</cbc:ID>');
    expect(xml).toContain('<cbc:DocumentDescription>Signed purchase order</cbc:DocumentDescription>');
    expect(order < contract && contract < supporting && supporting < project && project < supplier).toBe(true);
  });

  it('leaves the project reference out of credit notes (not part of the UBL credit note)', () => {
    const xml = service.build(
      EINVOICE_FORMATS[EInvoiceFormat.PEPPOL_BIS_3],
      invoice as never,
      lines as never,
      issuer as never,
      buyer as never,
      'PO-4711',
      period,
      { ...options, typeCode: '381', referencedInvoiceNumber: 'INV-1', projectReference: 'PRJ-7' },
    );

    expect(xml).not.toContain('ProjectReference');
  });

  it('writes the seller contact as Name, Telephone, ElectronicMail (UBL order) when configured', () => {
    const build = (seller: Record<string, unknown>) =>
      service.build(
        EINVOICE_FORMATS[EInvoiceFormat.UBL_EN16931],
        invoice as never,
        lines as never,
        seller as never,
        buyer as never,
        'PO-1',
        period,
        options,
      );
    const supplier = (xml: string) =>
      xml.match(/<cac:AccountingSupplierParty>[\s\S]*?<\/cac:AccountingSupplierParty>/)?.[0] ?? '';
    const withContact = supplier(
      build({
        ...issuer,
        email: 'billing@forepath.example',
        contactName: 'Billing team',
        contactPhone: '+49 30 123456',
      }),
    );

    expect(withContact).toMatch(
      /<cac:Contact>\s*<cbc:Name>Billing team<\/cbc:Name>\s*<cbc:Telephone>\+49 30 123456<\/cbc:Telephone>\s*<cbc:ElectronicMail>billing@forepath.example<\/cbc:ElectronicMail>\s*<\/cac:Contact>/,
    );
    // Email only: as before (contact with the email alone); no contact data at all: no Contact element.
    expect(supplier(build({ ...issuer, email: 'billing@forepath.example' }))).toMatch(
      /<cac:Contact>\s*<cbc:ElectronicMail>billing@forepath.example<\/cbc:ElectronicMail>\s*<\/cac:Contact>/,
    );
    expect(supplier(build(issuer))).not.toContain('<cac:Contact>');
  });

  it('adds TaxCurrencyCode after DocumentCurrencyCode and a VAT-only TaxTotal in that currency', () => {
    const build = (extra: Record<string, unknown>) =>
      service.build(
        EINVOICE_FORMATS[EInvoiceFormat.PEPPOL_BIS_3],
        {
          ...invoice,
          currency: 'USD',
          taxTotal: 19,
          totalGross: 119,
          einvoiceTaxCategoryCode: 'S',
          taxNote: null,
        } as never,
        [{ ...lines[0], taxRate: 19, lineTax: 19 }] as never,
        issuer as never,
        buyer as never,
        'PO-1',
        period,
        { ...options, duePayableAmount: 119, ...extra },
      );
    const xml = build({ taxCurrency: { code: 'EUR', taxTotal: 17.27 } });

    expect(xml).toMatch(
      /<cbc:DocumentCurrencyCode>USD<\/cbc:DocumentCurrencyCode>\s*<cbc:TaxCurrencyCode>EUR<\/cbc:TaxCurrencyCode>/,
    );
    expect(xml).toMatch(
      /<\/cac:TaxSubtotal>\s*<\/cac:TaxTotal>\s*<cac:TaxTotal>\s*<cbc:TaxAmount currencyID="EUR">17.27<\/cbc:TaxAmount>\s*<\/cac:TaxTotal>\s*<cac:LegalMonetaryTotal>/,
    );

    const plain = build({});

    expect(plain).not.toContain('TaxCurrencyCode');
    expect(plain.match(/<cac:TaxTotal>/g)).toHaveLength(1);
  });

  it('uses the CreditNote document for credit notes and references the invoice', () => {
    const xml = service.build(
      EINVOICE_FORMATS[EInvoiceFormat.UBL_EN16931],
      invoice as never,
      lines as never,
      issuer as never,
      buyer as never,
      'PO-1',
      period,
      {
        ...options,
        typeCode: '381',
        documentId: 'INV-2026-00001-CN',
        referencedInvoiceNumber: 'INV-2026-00001',
        includePaymentMeans: false,
      },
    );

    expect(xml).toContain('<CreditNote');
    expect(xml).toContain('<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>');
    expect(xml).toContain('<cac:CreditNoteLine>');
    expect(xml).toMatch(/<cac:InvoiceDocumentReference>\s*<cbc:ID>INV-2026-00001<\/cbc:ID>/);
  });

  it('requires an electronic address for Peppol when none can be derived', () => {
    expect(() =>
      service.build(
        EINVOICE_FORMATS[EInvoiceFormat.PEPPOL_BIS_3],
        invoice as never,
        lines as never,
        issuer as never,
        { ...buyer, vatId: null, email: null, country: 'US' } as never,
        'PO-1',
        period,
        options,
      ),
    ).toThrow(/EndpointID/);
  });

  it('escapes markup in free text', () => {
    const xml = service.build(
      EINVOICE_FORMATS[EInvoiceFormat.UBL_EN16931],
      invoice as never,
      [{ ...lines[0], description: '<script>x</script> & co' }] as never,
      issuer as never,
      buyer as never,
      'PO-1',
      period,
      options,
    );

    expect(xml).toContain('&lt;script&gt;x&lt;/script&gt; &amp; co');
  });
});
