import { DocumentBlockType, type DocumentFieldArea, type TemplateDefinition } from '@decabill/documents-api';
import { FILES_API, type FilesApi } from '@decabill/files-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { HtmlPdfRendererService } from '@forepath/shared/backend/util-html-pdf';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { degrees, PDFDocument, type PDFPage, rgb, StandardFonts } from 'pdf-lib';

import { DOCUMENT_TEXTS } from '../../constants/document-texts.constants';
import type {
  BuildingBlockMarkdownResolver,
  DocumentRenderInput,
  DocumentRenderResult,
  PdfSegment,
  SpecimenRenderOptions,
} from '../../types/document-render.types';
import { templateForLanguage } from '../../utils/document-definition.utils';
import { escapeHtml } from '../../utils/document-markdown.utils';
import { encodableText, extractFieldAreas, fitText, hexToRgb } from '../../utils/rendering/pdf-drawing.utils';
import { escapeMarkdownLiteral, splitRenderSegments } from '../../utils/rendering/render-segments.utils';

import { DocumentHtmlService } from './document-html.service';

/**
 * Renders signable documents and template specimens: markdown -> sanitized HTML -> Playwright PDF (A4, 12 mm margins,
 * JS off, network blocked), uploaded PDF pages merged with pdf-lib, footer with page numbers and the Document ID, and
 * the measured field areas (field boxes are links to `doc-field.invalid`; their link annotations give the exact areas
 * per page and are removed from the output).
 */
@Injectable()
export class DocumentRenderService {
  private readonly logger = new Logger(DocumentRenderService.name);

  constructor(
    private readonly htmlRenderer: HtmlPdfRendererService,
    private readonly fileStorage: FileStorageService,
    @Inject(FILES_API) private readonly storedFiles: FilesApi,
    private readonly html: DocumentHtmlService,
  ) {}

  /** Renders a frozen single-language definition to the content PDF and measures field areas. */
  async renderContent(input: DocumentRenderInput): Promise<DocumentRenderResult> {
    const output = await PDFDocument.create();
    const fieldAreas: Record<string, DocumentFieldArea[]> = {};
    const specimenPdfPages: Array<{ pageIndex: number; block: PdfSegment['block']; sourcePage: number }> = [];
    const segments = splitRenderSegments(input.definition.blocks ?? []);
    const hasPdfBlocks = segments.some((segment) => segment.kind === 'pdf');

    // A document without blocks still gets its title page.
    if (!segments.length && !hasPdfBlocks) {
      segments.push({ kind: 'html', blocks: [] });
    }

    let headerPrinted = false;

    for (const segment of segments) {
      const pageOffset = output.getPageCount();

      if (segment.kind === 'html') {
        const html = this.html.render(input, segment.blocks, !headerPrinted);

        headerPrinted = true;

        const rendered = await PDFDocument.load(await this.htmlRenderer.renderHtmlToPdf(html));
        const areas = extractFieldAreas(rendered, pageOffset);

        for (const [id, list] of Object.entries(areas)) {
          (fieldAreas[id] ??= []).push(...list);
        }

        const pages = await output.copyPages(rendered, rendered.getPageIndices());

        pages.forEach((page) => output.addPage(page));
        continue;
      }

      const source = await this.loadSourcePdf(segment.block, input.specimen === true && !input.strictSources);

      if (!source) {
        // Specimens / previews of drafts: a missing upload prints a placeholder page instead of failing.
        const html = this.html.render(input, [], !headerPrinted, [
          {
            html: `<p class="placeholder">${escapeHtml(this.t(input.language, 'documentRender.uploadedPdfMissing'))}</p>`,
          },
        ]);

        headerPrinted = true;

        const rendered = await PDFDocument.load(await this.htmlRenderer.renderHtmlToPdf(html));
        const pages = await output.copyPages(rendered, rendered.getPageIndices());

        pages.forEach((page) => output.addPage(page));
        continue;
      }

      const pages = await output.copyPages(source, source.getPageIndices());

      pages.forEach((page) => output.addPage(page));

      for (const field of segment.block.fields ?? []) {
        if (field.page < 1 || field.page > pages.length) continue;

        (fieldAreas[field.id] ??= []).push({
          page: pageOffset + field.page,
          x: field.x,
          y: field.y,
          w: field.w,
          h: field.h,
        });
      }

      if (input.specimen) {
        for (let i = 0; i < pages.length; i++) {
          specimenPdfPages.push({ pageIndex: pageOffset + i, block: segment.block, sourcePage: i + 1 });
        }
      }
    }

    if (input.specimen) {
      await this.markSpecimenPdfPages(output, input, specimenPdfPages);
    }

    await this.stampFooter(output, input);
    output.setTitle(input.number ? `${input.title} (${input.number})` : input.title);
    output.setLanguage(input.language);

    const pdf = Buffer.from(await output.save());

    return { pdf, pageCount: output.getPageCount(), fieldAreas };
  }

  /**
   * Specimen of a template in one language: variables as `[customer.company]` placeholders, field boxes outlined with
   * their role labels, a watermark, and (when archived) the Document ID in the footer.
   */
  async renderSpecimen(
    template: TemplateDefinition,
    language: OutputLanguage,
    buildingBlockMarkdown: BuildingBlockMarkdownResolver,
    options: SpecimenRenderOptions = {},
  ): Promise<DocumentRenderResult> {
    const definition = templateForLanguage(template, language);
    const missing = this.t(language, 'documentRender.buildingBlockMissing');

    definition.blocks = definition.blocks.map((block) =>
      block.type === DocumentBlockType.BUILDING_BLOCK
        ? { ...block, markdown: buildingBlockMarkdown(block) ?? escapeMarkdownLiteral(missing) }
        : block,
    );

    return await this.renderContent({
      definition,
      language,
      title: template.title?.[language] ?? '',
      number: options.number,
      parties: [],
      specimen: true,
      documentIdShort: options.documentIdShort,
      specimenNotice: options.specimenNotice,
      strictSources: options.strictSources,
    });
  }

  /** Uploaded source PDF of a PDF block (registry row of the current tenant in `documentSources`). */
  private async loadSourcePdf(block: PdfSegment['block'], lenient: boolean): Promise<PDFDocument | null> {
    const fail = (message: string): null => {
      if (lenient) {
        this.logger.warn(`${message} (block ${block.id})`);

        return null;
      }

      throw new BadRequestException(message);
    };

    if (!block.storedFileId) {
      return fail('Uploaded PDF is missing');
    }

    const row = await this.storedFiles.findById(block.storedFileId, {
      scopes: [FileStorageScope.documentSources],
      tenantId: getTenantIdOrDefault(),
    });

    if (!row) {
      return fail('Uploaded PDF not found');
    }

    try {
      const bytes = await this.fileStorage.readFile(FileStorageScope.documentSources, row.storageKey);
      const document = await PDFDocument.load(bytes);

      if (block.pageCount && document.getPageCount() !== block.pageCount) {
        return fail('Uploaded PDF page count changed');
      }

      return document;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;

      return fail(`Uploaded PDF could not be read: ${(error as Error).message}`);
    }
  }

  /** Specimens: uploaded pages get outlined field boxes with labels and the watermark. */
  private async markSpecimenPdfPages(
    output: PDFDocument,
    input: DocumentRenderInput,
    pages: Array<{ pageIndex: number; block: PdfSegment['block']; sourcePage: number }>,
  ): Promise<void> {
    if (!pages.length) return;

    const font = await output.embedFont(StandardFonts.Helvetica);
    const bold = await output.embedFont(StandardFonts.HelveticaBold);
    const accent = hexToRgb(this.html.accentColor());
    const watermark = encodableText(bold, this.t(input.language, 'documentRender.specimenWatermark'));

    for (const { pageIndex, block, sourcePage } of pages) {
      const page = output.getPage(pageIndex);
      const box = page.getMediaBox();

      page.drawText(watermark, {
        x: box.x + box.width * 0.18,
        y: box.y + box.height * 0.35,
        size: 72,
        font: bold,
        color: rgb(0, 0, 0),
        opacity: 0.05,
        rotate: degrees(30),
      });

      for (const field of block.fields.filter((entry) => entry.page === sourcePage)) {
        const x = box.x + field.x * box.width;
        const width = field.w * box.width;
        const height = field.h * box.height;
        const y = box.y + box.height - field.y * box.height - height;

        page.drawRectangle({
          x,
          y,
          width,
          height,
          borderColor: accent,
          borderWidth: 0.8,
          borderDashArray: [3, 2],
          color: rgb(0.95, 0.96, 0.98),
          opacity: 0.6,
        });

        const label = this.t(input.language, 'documentRender.fieldFor', {
          field: this.t(input.language, `documentRender.field.${field.type}`),
          role: this.html.roleLabel(input, field.role),
        });

        page.drawText(fitText(font, label, 6, Math.max(width - 4, 10)), {
          x: x + 2,
          y: y + height - 7,
          size: 6,
          font,
          color: rgb(0.4, 0.4, 0.4),
        });
      }
    }
  }

  /** Footer on every page: title (number) on the left, Document ID and page x of y on the right. */
  private async stampFooter(output: PDFDocument, input: DocumentRenderInput): Promise<void> {
    const font = await output.embedFont(StandardFonts.Helvetica);
    const size = 7;
    const color = rgb(0.4, 0.4, 0.4);
    const pages = output.getPages();
    const left = input.number ? `${input.title} (${input.number})` : input.title;
    const documentId = input.documentIdShort
      ? this.t(input.language, 'documentRender.footer.documentId', { id: input.documentIdShort })
      : '';

    pages.forEach((page: PDFPage, index) => {
      const box = page.getMediaBox();
      const margin = 34; // 12 mm
      const y = box.y + 14; // 5 mm above the bottom edge
      const pageLabel = this.t(input.language, 'documentRender.footer.page', { page: index + 1, pages: pages.length });
      const right = encodableText(font, [documentId, pageLabel].filter(Boolean).join('     '));
      const rightWidth = font.widthOfTextAtSize(right, size);

      page.drawText(fitText(font, left, size, Math.max(box.width - 2 * margin - rightWidth - 16, 30)), {
        x: box.x + margin,
        y,
        size,
        font,
        color,
      });
      page.drawText(right, { x: box.x + box.width - margin - rightWidth, y, size, font, color });
    });
  }

  private t(language: OutputLanguage, key: string, params?: Record<string, unknown>): string {
    return DOCUMENT_TEXTS.translate(language, key, params);
  }
}
