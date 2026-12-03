import { PDFDocument } from 'pdf-lib';

import { EInvoiceInboundParseService } from './e-invoice-inbound-parse.service';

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

  it('warns when a PDF has no e-invoice attachment', async () => {
    const pdf = await PDFDocument.create();

    pdf.addPage();
    await pdf.attach(Buffer.from('just notes', 'utf8'), 'notes.txt', { mimeType: 'text/plain' });

    const result = await service.parseDocument(Buffer.from(await pdf.save()), 'application/pdf');

    expect(result.lineItems).toEqual([]);
    expect(result.warnings).toContain('No embedded ZUGFeRD/Factur-X XML found in PDF');
  });
});
