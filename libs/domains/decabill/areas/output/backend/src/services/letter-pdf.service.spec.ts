import { DeliverableDocumentType } from '@decabill/output-api';
import { DEFAULT_DOCUMENT_BRANDING, type IssuerProfile } from '@decabill/platform-api';
import { PDFDocument, PageSizes } from 'pdf-lib';

import type { LetterPdfRequest } from '../types/letters.types';

import { LetterPdfService } from './letter-pdf.service';

async function pdfWithPages(count: number, label: string): Promise<Buffer> {
  const doc = await PDFDocument.create();

  for (let i = 0; i < count; i += 1) {
    doc.addPage(PageSizes.A4);
  }

  doc.setTitle(label);

  return Buffer.from(await doc.save());
}

describe('LetterPdfService', () => {
  const issuer: IssuerProfile = {
    name: 'Forepath <GmbH>',
    vatId: 'DE123',
    addressLine1: 'Weg 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
    email: 'billing@example.com',
  };
  const recipient = {
    nameLines: ['Acme & Co <script>alert(1)</script>'],
    streetLines: ['Rue 2'],
    postalCode: '75001',
    city: 'Paris',
    country: 'FR',
  };
  const renderer = { renderHtmlToPdf: jest.fn() };
  const service = new LetterPdfService(renderer as never, { getBranding: () => DEFAULT_DOCUMENT_BRANDING } as never);
  const request = (patch: Partial<LetterPdfRequest>): LetterPdfRequest => ({
    pdfs: [],
    recipient,
    issuer,
    documentType: DeliverableDocumentType.INVOICE,
    documentNumber: 'INV-1',
    documentDate: null,
    customerReference: null,
    language: 'en',
    addressPosition: 'left',
    coverPage: true,
    duplex: false,
    returnAddress: true,
    ...patch,
  });

  beforeEach(async () => {
    renderer.renderHtmlToPdf.mockReset();
    renderer.renderHtmlToPdf.mockResolvedValue(new Uint8Array(await pdfWithPages(1, 'cover')));
  });

  it('prepends the cover page and keeps the document pages', async () => {
    const result = await service.build(
      request({
        pdfs: [await pdfWithPages(2, 'invoice'), await pdfWithPages(1, 'effort report')],
      }),
    );

    expect(result.pageCount).toBe(4);
    expect(renderer.renderHtmlToPdf).toHaveBeenCalledWith(expect.any(String), { cssPageSize: true });
    await expect(PDFDocument.load(result.pdf)).resolves.toBeDefined();
  });

  it('starts every part on a new sheet in duplex', async () => {
    const result = await service.build(
      request({
        pdfs: [await pdfWithPages(1, 'invoice'), await pdfWithPages(1, 'effort report')],
        duplex: true,
      }),
    );

    // cover + blank back, invoice + blank back, effort report
    expect(result.pageCount).toBe(5);
  });

  it('sends the document unchanged without a cover page', async () => {
    const result = await service.build(
      request({
        pdfs: [await pdfWithPages(3, 'offer')],
        documentType: DeliverableDocumentType.OFFER,
        documentNumber: 'OFF-1',
        addressPosition: 'right',
        coverPage: false,
      }),
    );

    expect(result.pageCount).toBe(3);
    expect(renderer.renderHtmlToPdf).not.toHaveBeenCalled();
  });

  it('escapes every value in the cover page and places the window on the configured side', () => {
    const html = service.renderCoverHtml(
      request({
        documentType: DeliverableDocumentType.CREDIT_NOTE,
        documentNumber: 'INV-1-CN',
        documentDate: new Date('2026-11-25T10:00:00Z'),
        addressPosition: 'right',
      }),
    );

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Forepath &lt;GmbH&gt;, Weg 1, 10115 Berlin');
    expect(html).toContain('class="window right"');
    expect(html).toContain('25 Nov 2026');
    expect(html).toContain('FRANCE');
    expect(html).toContain('lang="en"');
    expect(html).toContain('Credit note');
    expect(html).toContain('Please find the credit note INV-1-CN enclosed.');
  });

  it('writes the cover page in the language of the posted document', () => {
    const html = service.renderCoverHtml(
      request({
        documentType: DeliverableDocumentType.OFFER,
        language: 'de',
        documentNumber: 'OFF-1',
        documentDate: new Date('2026-11-25T10:00:00Z'),
        customerReference: 'PO-7',
      }),
    );

    expect(html).toContain('lang="de"');
    expect(html).toContain('Angebot');
    expect(html).toContain('Anbei erhalten Sie das Angebot OFF-1.');
    expect(html).toContain('25.11.2026');
    expect(html).toContain('Ihr Zeichen: PO-7');
    expect(html).toContain('USt-IdNr. DE123');
  });

  it('leaves the zone above the address empty for providers that print their own sender block', () => {
    const html = service.renderCoverHtml(
      request({
        returnAddress: false,
      }),
    );

    expect(html).not.toContain('class="return-address"');
    expect(html).toContain('Rue 2');
  });

  it('needs a document', async () => {
    await expect(service.build(request({}))).rejects.toThrow('A letter needs at least one document');
  });
});
