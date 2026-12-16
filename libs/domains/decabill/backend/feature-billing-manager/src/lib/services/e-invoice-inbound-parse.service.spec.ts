import { deflateSync } from 'zlib';

import { BadRequestException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';

import {
  E_INVOICE_PARSE_MAX_EMBEDDED_STREAMS,
  E_INVOICE_PARSE_MAX_INFLATED_BYTES,
  E_INVOICE_PARSE_MAX_INPUT_BYTES,
  EInvoiceInboundParseService,
} from './e-invoice-inbound-parse.service';

describe('EInvoiceInboundParseService', () => {
  const service = new EInvoiceInboundParseService();
  const sampleXml = `<?xml version="1.0"?>
<rsm:CrossIndustryInvoice xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">
  <rsm:ExchangedDocument>
  <ram:IssueDateTime><udt:DateTimeString format="102">20260115</udt:DateTimeString></ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
  <ram:IncludedSupplyChainTradeLineItem>
    <ram:SpecifiedTradeProduct><ram:Name>Hosting</ram:Name></ram:SpecifiedTradeProduct>
    <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>100.00</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
    <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity>1</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
    <ram:SpecifiedLineTradeSettlement>
      <ram:ApplicableTradeTax><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
      <ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>100.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
    </ram:SpecifiedLineTradeSettlement>
  </ram:IncludedSupplyChainTradeLineItem>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;

  it('parses minimal EN16931 XML', async () => {
    const xml = sampleXml;
    const result = await service.parseDocument(Buffer.from(xml, 'utf8'), 'application/xml');

    expect(result.issueDate).toBe('2026-01-15');
    expect(result.lineItems).toHaveLength(1);
    expect(result.lineItems[0]?.description).toBe('Hosting');
  });

  it('extracts the invoice number and the document references (BT-1, BT-10, BT-12, BT-13)', async () => {
    const xml = sampleXml
      .replace(
        '<rsm:CrossIndustryInvoice xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">',
        `<rsm:CrossIndustryInvoice xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">
  <rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>`,
      )
      .replace('<rsm:ExchangedDocument>', '<rsm:ExchangedDocument>\n  <ram:ID>RE-2026-0042</ram:ID>')
      .replace(
        '</rsm:SupplyChainTradeTransaction>',
        `<ram:ApplicableHeaderTradeAgreement>
    <ram:BuyerReference>04011000-12345-67</ram:BuyerReference>
    <ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>PO &amp; 4711</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>
    <ram:ContractReferencedDocument><ram:IssuerAssignedID>CTR-9</ram:IssuerAssignedID></ram:ContractReferencedDocument>
  </ram:ApplicableHeaderTradeAgreement>
  </rsm:SupplyChainTradeTransaction>`,
      );
    const result = await service.parseDocument(Buffer.from(xml, 'utf8'), 'application/xml');

    expect(result.invoiceNumber).toBe('RE-2026-0042');
    expect(result.buyerReference).toBe('04011000-12345-67');
    expect(result.orderReference).toBe('PO & 4711');
    expect(result.contractReference).toBe('CTR-9');
  });

  it('leaves absent document references empty', async () => {
    const result = await service.parseDocument(Buffer.from(sampleXml, 'utf8'), 'application/xml');

    expect(result.invoiceNumber).toBeNull();
    expect(result.orderReference).toBeNull();
    expect(result.contractReference).toBeNull();
    expect(result.buyerReference).toBeNull();
  });

  it('defaults to EUR without currencyID and normalizes known codes', async () => {
    const plain = await service.parseDocument(Buffer.from(sampleXml, 'utf8'), 'application/xml');
    const usd = await service.parseDocument(
      Buffer.from(sampleXml.replace('<ram:LineTotalAmount>', '<ram:LineTotalAmount currencyID=" usd ">'), 'utf8'),
      'application/xml',
    );

    expect(plain.currency).toBe('EUR');
    expect(usd.currency).toBe('USD');
  });

  it('rejects an unknown currencyID', async () => {
    const xml = sampleXml.replace('<ram:LineTotalAmount>', '<ram:LineTotalAmount currencyID="XYZ">');

    await expect(service.parseDocument(Buffer.from(xml, 'utf8'), 'application/xml')).rejects.toThrow(
      /Unsupported currency "XYZ"/,
    );
  });

  it('returns warnings for unsupported content', async () => {
    const result = await service.parseDocument(Buffer.from('not-an-invoice', 'utf8'), 'text/plain');

    expect(result.lineItems).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  // Factur-X / ZUGFeRD: the XML is an embedded file (Flate-compressed by pdf-lib, like in our own invoices).
  it('reads the e-invoice XML embedded in a PDF', async () => {
    const pdf = await PDFDocument.create();

    pdf.addPage();
    await pdf.attach(Buffer.from(sampleXml, 'utf8'), 'factur-x.xml', { mimeType: 'text/xml' });

    const result = await service.parseDocument(Buffer.from(await pdf.save()), 'application/pdf');

    expect(result.warnings).toEqual([]);
    expect(result.issueDate).toBe('2026-01-15');
    expect(result.lineItems).toHaveLength(1);
    expect(result.lineItems[0]?.description).toBe('Hosting');
  });

  it('rejects documents above the input size cap', async () => {
    await expect(
      service.parseDocument(Buffer.alloc(E_INVOICE_PARSE_MAX_INPUT_BYTES + 1), 'application/pdf'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('skips an embedded file that inflates beyond the output cap (decompression bomb)', async () => {
    const pdf = await PDFDocument.create();

    pdf.addPage();
    pdf.context.register(
      pdf.context.stream(deflateSync(Buffer.alloc(E_INVOICE_PARSE_MAX_INFLATED_BYTES + 1024)), {
        Type: 'EmbeddedFile',
        Filter: 'FlateDecode',
      }),
    );

    const bytes = Buffer.from(await pdf.save({ useObjectStreams: false }));
    const result = await service.parseDocument(bytes, 'application/pdf');

    expect(result.lineItems).toEqual([]);
    expect(result.warnings).toContain('Skipped an embedded file that could not be decompressed within the size limit');
  });

  it('skips embedded files with filters other than FlateDecode', async () => {
    const pdf = await PDFDocument.create();

    pdf.addPage();
    pdf.context.register(
      pdf.context.stream(Buffer.from('not decoded', 'utf8'), { Type: 'EmbeddedFile', Filter: 'LZWDecode' }),
    );

    const bytes = Buffer.from(await pdf.save({ useObjectStreams: false }));
    const result = await service.parseDocument(bytes, 'application/pdf');

    expect(result.warnings).toContain('No embedded ZUGFeRD/Factur-X XML found in PDF');
  });

  it('stops after the maximum number of embedded files', async () => {
    const pdf = await PDFDocument.create();

    pdf.addPage();

    for (let i = 0; i <= E_INVOICE_PARSE_MAX_EMBEDDED_STREAMS; i++) {
      pdf.context.register(pdf.context.stream(Buffer.from(`note ${i}`, 'utf8'), { Type: 'EmbeddedFile' }));
    }

    const bytes = Buffer.from(await pdf.save({ useObjectStreams: false }));
    const result = await service.parseDocument(bytes, 'application/pdf');

    expect(result.warnings).toContain('Too many embedded files in PDF; only the first ones were checked');
  });

  it('warns when a PDF has no e-invoice attachment', async () => {
    const pdf = await PDFDocument.create();

    pdf.addPage();
    await pdf.attach(Buffer.from('just notes', 'utf8'), 'notes.txt', { mimeType: 'text/plain' });

    const result = await service.parseDocument(Buffer.from(await pdf.save()), 'application/pdf');

    expect(result.lineItems).toEqual([]);
    expect(result.warnings).toContain('No embedded ZUGFeRD/Factur-X XML found in PDF');
  });
});
