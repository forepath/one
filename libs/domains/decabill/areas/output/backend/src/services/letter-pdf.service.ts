import { DOCUMENT_BRANDING, type DocumentBrandingApi } from '@decabill/platform-api';
import { HtmlPdfRendererService } from '@forepath/shared/backend/util-html-pdf';
import { outputFormatter } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';
import { PageSizes, PDFDocument } from 'pdf-lib';

import { LETTER_HANDLEBARS, LETTER_TEXTS } from '../constants/letter-texts.constants';
import type { LetterPdf, LetterPdfRequest } from '../types/letters.types';
import { readLetterCoverTemplate } from '../utils/letter-templates.utils';
import { formatRecipientLines } from '../utils/letters.utils';

const joinParts = (parts: (string | null | undefined)[], separator: string): string =>
  parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(separator);

/**
 * Creates the PDF that is printed: the document as it is stored, everything that goes with it, and the cover page.
 * Documents do not have the address where the window of an envelope is, so letters need that page.
 */
@Injectable()
export class LetterPdfService {
  private readonly coverTemplate = LETTER_HANDLEBARS.compile(readLetterCoverTemplate());

  constructor(
    private readonly renderer: HtmlPdfRendererService,
    @Inject(DOCUMENT_BRANDING) private readonly branding: DocumentBrandingApi,
  ) {}

  async build(request: LetterPdfRequest): Promise<LetterPdf> {
    const [document, ...attachments] = request.pdfs;

    if (!document) throw new Error('A letter needs at least one document');

    const letter = await PDFDocument.load(document, { updateMetadata: false });

    for (const attachment of attachments) {
      if (request.duplex && letter.getPageCount() % 2 === 1) letter.addPage(PageSizes.A4);

      const source = await PDFDocument.load(attachment, { updateMetadata: false });

      for (const page of await letter.copyPages(source, source.getPageIndices())) letter.addPage(page);
    }

    if (request.coverPage) await this.addCover(letter, request);

    return { pdf: Buffer.from(await letter.save()), pageCount: letter.getPageCount() };
  }

  renderCoverHtml(request: LetterPdfRequest): string {
    const { issuer, language, documentType, documentNumber, documentDate } = request;
    const t = LETTER_TEXTS.forLanguage(language);
    const town = joinParts([issuer.postalCode, issuer.city], ' ');

    return this.coverTemplate({
      lang: language,
      branding: this.branding.getBranding(),
      addressPosition: request.addressPosition,
      senderName: issuer.name,
      returnAddress: request.returnAddress ? joinParts([issuer.name, issuer.addressLine1, town], ', ') : null,
      recipientLines: formatRecipientLines(request.recipient, issuer.country),
      documentTitle: t(`postal.title.${documentType}`),
      documentNumber,
      dateLabel: documentDate ? outputFormatter(language).date(documentDate) : null,
      customerReference: request.customerReference?.trim() || null,
      coverNote: t(`postal.coverNote.${documentType}`, { number: documentNumber }),
      footerLine: joinParts(
        [issuer.name, issuer.vatId ? t('postal.vatId', { vatId: issuer.vatId }) : '', issuer.email],
        ' | ',
      ),
    });
  }

  private async addCover(letter: PDFDocument, request: LetterPdfRequest): Promise<void> {
    const html = this.renderCoverHtml(request);
    const cover = await PDFDocument.load(await this.renderer.renderHtmlToPdf(html, { cssPageSize: true }));
    const [page] = await letter.copyPages(cover, [0]);

    letter.insertPage(0, page);

    if (request.duplex) letter.insertPage(1, PageSizes.A4);
  }
}
