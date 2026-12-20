import { getTenantIdOrDefault, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { Repository } from 'typeorm';

import { StoredFileEntity } from '../../entities/stored-file.entity';
import { BILLING_MESSAGES, billingPdfHandlebars } from '../../i18n/billing-messages';
import {
  BillingDocumentBrandingConfigService,
  DEFAULT_DOCUMENT_BRANDING,
} from '../../services/billing-document-branding-config.service';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { resolveCountryDisplayName } from '../../utils/country-display-name.util';
import { DocumentBlockType, type DocumentPartyKind } from '../constants/document.constants';
import type { DocumentFieldArea } from '../entities/document-field.entity';
import { loadDocumentContentPdfTemplate } from '../templates/document-content-pdf-template.loader';
import type {
  ContractPartyEntry,
  DocumentBlock,
  DocumentDefinition,
  InlineFieldToken,
  TemplateDefinition,
} from '../utils/document-definition.types';
import { signatureBlockFieldId, templateForLanguage } from '../utils/document-definition.validation';

import {
  escapeHtml,
  fieldAnchorHref,
  fieldIdFromAnchorHref,
  renderDocumentMarkdown,
} from './document-markdown.renderer';

/** Party data the renderer prints (contract parties, signature lines). */
export interface RenderParty {
  roleKey: string;
  roleLabel: string;
  name: string;
  company?: string | null;
  addressLines?: string[] | null;
  email?: string | null;
  kind: DocumentPartyKind;
}

export interface DocumentRenderInput {
  definition: DocumentDefinition;
  language: OutputLanguage;
  title: string;
  number?: string;
  parties: RenderParty[];
  /** Template specimen: variables as placeholders, field boxes with role labels. */
  specimen?: boolean;
  /** Printed Document ID of the archived file. */
  documentIdShort?: string;
  /** Specimens: note printed under the title (which template / version). */
  specimenNotice?: string;
  /**
   * Specimens print a placeholder for a missing uploaded PDF (draft previews); `strictSources` fails instead
   * (publishing). Documents always fail.
   */
  strictSources?: boolean;
}

export interface DocumentRenderResult {
  pdf: Buffer;
  pageCount: number;
  /** Field id -> areas on the content PDF pages (normalized 0..1, origin top left, `page` 1-based). */
  fieldAreas: Record<string, DocumentFieldArea[]>;
}

/** Building block markdown of a block reference (already role-mapped and prefixed), `undefined` when unavailable. */
export type BuildingBlockMarkdownResolver = (
  block: Extract<DocumentBlock, { type: DocumentBlockType.BUILDING_BLOCK }>,
) => string | undefined;

export interface SpecimenRenderOptions {
  documentIdShort?: string;
  specimenNotice?: string;
  number?: string;
  /** Fail on missing uploaded PDFs instead of printing a placeholder (publishing). */
  strictSources?: boolean;
}

/** One content PDF page area in PDF points (`Rect` of an annotation) and the page's media box. */
interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const AREA_PRECISION = 1e6;

function round(value: number): number {
  return Math.round(value * AREA_PRECISION) / AREA_PRECISION;
}

/**
 * Converts an annotation rectangle (PDF points, origin bottom left, any corner order) into a field area normalized to
 * the page (0..1, origin top left), clamped to the page.
 */
export function normalizePdfRect(
  rect: [number, number, number, number],
  mediaBox: PdfBox,
  page: number,
): DocumentFieldArea {
  const [ax, ay, bx, by] = rect;
  const clampX = (value: number) => Math.min(Math.max(value, mediaBox.x), mediaBox.x + mediaBox.width);
  const clampY = (value: number) => Math.min(Math.max(value, mediaBox.y), mediaBox.y + mediaBox.height);
  const x1 = clampX(Math.min(ax, bx));
  const x2 = clampX(Math.max(ax, bx));
  const y1 = clampY(Math.min(ay, by));
  const y2 = clampY(Math.max(ay, by));

  return {
    page,
    x: round((x1 - mediaBox.x) / mediaBox.width),
    y: round((mediaBox.y + mediaBox.height - y2) / mediaBox.height),
    w: round((x2 - x1) / mediaBox.width),
    h: round((y2 - y1) / mediaBox.height),
  };
}

function annotationUri(annotation: PDFDict): string | null {
  const action = annotation.lookupMaybe(PDFName.of('A'), PDFDict);
  const uri = action?.lookup(PDFName.of('URI'));

  if (uri instanceof PDFString || uri instanceof PDFHexString) {
    return uri.decodeText();
  }

  return null;
}

/**
 * Reads the field boxes (link annotations to the field anchor host) of a rendered content PDF, returns their areas
 * (page = `pageOffset` + page index + 1) and removes these annotations from the document. Other links stay.
 */
export function extractFieldAreas(document: PDFDocument, pageOffset = 0): Record<string, DocumentFieldArea[]> {
  const areas: Record<string, DocumentFieldArea[]> = {};

  document.getPages().forEach((page, index) => {
    const annotations = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);

    if (!annotations) {
      return;
    }

    const mediaBox = page.getMediaBox();
    const kept: ReturnType<PDFArray['get']>[] = [];

    for (let i = 0; i < annotations.size(); i++) {
      const ref = annotations.get(i);
      const annotation = annotations.lookupMaybe(i, PDFDict);
      const fieldId = annotation ? fieldIdFromAnchorHref(annotationUri(annotation) ?? '') : null;
      const rect = annotation?.lookupMaybe(PDFName.of('Rect'), PDFArray);

      if (!fieldId || !rect || rect.size() !== 4) {
        kept.push(ref);
        continue;
      }

      const numbers = rect.asArray().map((entry) => Number(entry.toString())) as [number, number, number, number];

      if (numbers.every((value) => Number.isFinite(value))) {
        (areas[fieldId] ??= []).push(normalizePdfRect(numbers, mediaBox, pageOffset + index + 1));
      }
    }

    if (kept.length) {
      page.node.set(PDFName.of('Annots'), document.context.obj(kept));
    } else {
      page.node.delete(PDFName.of('Annots'));
    }
  });

  return areas;
}

/** Text the standard Helvetica font can encode (WinAnsi); other characters become `?`. */
function encodableText(font: PDFFont, text: string): string {
  return [...text]
    .map((char) => {
      try {
        font.encodeText(char);

        return char;
      } catch {
        return '?';
      }
    })
    .join('');
}

function fitText(font: PDFFont, text: string, size: number, maxWidth: number): string {
  const value = encodableText(font, text);

  if (font.widthOfTextAtSize(value, size) <= maxWidth) {
    return value;
  }

  let cut = value;

  while (cut.length > 0 && font.widthOfTextAtSize(`${cut}...`, size) > maxWidth) {
    cut = cut.slice(0, -1);
  }

  return `${cut.trimEnd()}...`;
}

type HtmlSegment = { kind: 'html'; blocks: DocumentBlock[] };
type PdfSegment = { kind: 'pdf'; block: Extract<DocumentBlock, { type: DocumentBlockType.PDF }> };

/** Splits the blocks into HTML runs and uploaded PDF blocks (each run starts on a new page). */
export function splitRenderSegments(blocks: DocumentBlock[]): Array<HtmlSegment | PdfSegment> {
  const segments: Array<HtmlSegment | PdfSegment> = [];
  let current: HtmlSegment | null = null;

  for (const block of blocks) {
    if (block.type === DocumentBlockType.PDF) {
      current = null;
      segments.push({ kind: 'pdf', block });
      continue;
    }

    if (!current) {
      current = { kind: 'html', blocks: [] };
      segments.push(current);
    }

    current.blocks.push(block);
  }

  for (const segment of segments) {
    if (segment.kind !== 'html') continue;

    // Segments start on a new page anyway: leading / trailing page breaks would only add blank pages.
    while (segment.blocks[0]?.type === DocumentBlockType.PAGE_BREAK) segment.blocks.shift();

    while (segment.blocks[segment.blocks.length - 1]?.type === DocumentBlockType.PAGE_BREAK) segment.blocks.pop();
  }

  return segments.filter((segment) => segment.kind === 'pdf' || segment.blocks.length > 0);
}

interface PartyEntryView {
  label: string;
  placeholder?: string;
  name?: string;
  company?: string;
  lines?: string[];
  note?: string;
  vatId?: string;
  email?: string;
}

interface BlockView {
  html?: string;
  pageBreak?: boolean;
  signatures?: Array<{ href: string; roleLabel: string; name?: string; company?: string; boxLabel?: string }>;
  parties?: { title?: string; entries: PartyEntryView[] };
}

/**
 * Renders signable documents and template specimens: markdown -> sanitized HTML -> Playwright PDF (A4, 12 mm margins,
 * JS off, network blocked), uploaded PDF pages merged with pdf-lib, footer with page numbers and the Document ID, and
 * the measured field areas (field boxes are links to `doc-field.invalid`; their link annotations give the exact areas
 * per page and are removed from the output).
 */
@Injectable()
export class DocumentRenderService {
  private readonly logger = new Logger(DocumentRenderService.name);
  private compiledTemplate?: ReturnType<typeof billingPdfHandlebars.compile>;

  constructor(
    private readonly htmlRenderer: InvoicePdfHtmlRendererService,
    private readonly fileStorage: FileStorageService,
    @InjectRepository(StoredFileEntity) private readonly storedFiles: Repository<StoredFileEntity>,
    @Optional() private readonly issuerConfig?: BillingIssuerConfigService,
    @Optional() private readonly brandingConfig?: BillingDocumentBrandingConfigService,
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
        const html = this.buildHtml(input, segment.blocks, !headerPrinted);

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
        const html = this.buildHtml(input, [], !headerPrinted, [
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

  /** HTML of one segment (exported for tests through {@link buildHtml}). */
  buildHtml(input: DocumentRenderInput, blocks: DocumentBlock[], showHeader: boolean, extra: BlockView[] = []): string {
    this.compiledTemplate ??= billingPdfHandlebars.compile(loadDocumentContentPdfTemplate());

    const branding = this.brandingConfig?.getBranding() ?? DEFAULT_DOCUMENT_BRANDING;
    const subtitle = input.number ? this.t(input.language, 'documentRender.number', { number: input.number }) : '';

    return this.compiledTemplate({
      lang: input.language,
      title: input.title,
      subtitle,
      showHeader,
      specimen: input.specimen === true,
      specimenNotice: input.specimen ? input.specimenNotice : undefined,
      branding,
      blocks: [...blocks.map((block) => this.blockView(input, block)), ...extra],
    });
  }

  private blockView(input: DocumentRenderInput, block: DocumentBlock): BlockView {
    switch (block.type) {
      case DocumentBlockType.TEXT:
        return { html: this.markdownHtml(input, block.markdown ?? '') };
      case DocumentBlockType.BUILDING_BLOCK:
        return {
          html: this.markdownHtml(
            input,
            block.markdown ?? escapeMarkdownLiteral(this.t(input.language, 'documentRender.buildingBlockMissing')),
          ),
        };
      case DocumentBlockType.PAGE_BREAK:
        return { pageBreak: true };
      case DocumentBlockType.SIGNATURE:
        return {
          signatures: (block.roles ?? []).map((role) => {
            const party = this.partyFor(input, role);
            const roleLabel = this.roleLabel(input, role);

            return {
              href: fieldAnchorHref(signatureBlockFieldId(block.id, role)),
              roleLabel,
              ...(party?.name ? { name: party.name } : {}),
              ...(party?.company ? { company: party.company } : {}),
              ...(input.specimen
                ? {
                    boxLabel: this.t(input.language, 'documentRender.fieldFor', {
                      field: this.t(input.language, 'documentRender.field.signature'),
                      role: roleLabel,
                    }),
                  }
                : {}),
            };
          }),
        };
      case DocumentBlockType.CONTRACT_PARTIES:
        return {
          parties: {
            title: block.title?.trim() || this.t(input.language, 'documentRender.contractParties'),
            entries: (block.entries ?? []).map((entry) => this.partyEntryView(input, entry)),
          },
        };
      default:
        return {};
    }
  }

  private markdownHtml(input: DocumentRenderInput, markdown: string): string {
    return renderDocumentMarkdown(markdown, {
      renderField: (token) => this.fieldHtml(input, token),
      ...(input.specimen
        ? { renderVariable: (name: string) => `<span class="doc-variable">[${escapeHtml(name)}]</span>` }
        : {}),
    });
  }

  /** Inline field box (an anchor to the field host; specimens show type and role). */
  fieldHtml(input: DocumentRenderInput, token: InlineFieldToken): string {
    const label = input.specimen
      ? `<span class="doc-field__label">${escapeHtml(
          `${this.t(input.language, 'documentRender.fieldFor', {
            field: this.t(input.language, `documentRender.field.${token.type}`),
            role: this.roleLabel(input, token.role),
          })}${token.required ? '' : ` (${this.t(input.language, 'documentRender.optional')})`}`,
        )}</span>`
      : '';
    const content = token.type === 'checkbox' ? '' : label;
    const box = `<a class="doc-field doc-field--${escapeHtml(token.type)}" href="${escapeHtml(fieldAnchorHref(token.id))}">${content}</a>`;

    if (input.specimen || token.type === 'checkbox') {
      return box;
    }

    // Signable documents: a caption below the box (outside the measured area, so stamped values never cover it) tells
    // paper signers which box is theirs.
    const caption = this.t(input.language, 'documentRender.fieldFor', {
      field: this.t(input.language, `documentRender.field.${token.type}`),
      role: this.roleLabel(input, token.role),
    });

    return `<span class="doc-field-wrap">${box}<span class="doc-field__caption">${escapeHtml(caption)}</span></span>`;
  }

  private partyFor(input: DocumentRenderInput, role: string): RenderParty | undefined {
    return input.parties.find((party) => party.roleKey === role);
  }

  private roleLabel(input: DocumentRenderInput, role: string): string {
    return (
      input.definition.roles?.find((entry) => entry.key === role)?.label?.trim() ||
      this.partyFor(input, role)?.roleLabel ||
      role
    );
  }

  private partyEntryView(input: DocumentRenderInput, entry: ContractPartyEntry): PartyEntryView {
    const label = entry.label?.trim() || this.t(input.language, 'documentRender.party.unknownRole');
    const source = entry.source;

    if (source?.type === 'custom') {
      return {
        label,
        name: source.name,
        ...(source.company ? { company: source.company } : {}),
        lines: (source.addressLines ?? []).filter((line) => line.trim().length > 0),
        ...(source.note ? { note: source.note } : {}),
        ...(source.email
          ? { email: this.t(input.language, 'documentRender.party.email', { email: source.email }) }
          : {}),
      };
    }

    if (source?.type === 'issuer') {
      const issuer = this.issuerConfig?.getConfig();

      if (!issuer?.name?.trim()) {
        return { label, placeholder: this.t(input.language, 'documentRender.party.placeholder', { role: label }) };
      }

      const country = resolveCountryDisplayName(issuer.country, input.language);

      return {
        label,
        name: issuer.name,
        lines: [
          issuer.addressLine1,
          issuer.addressLine2 ?? '',
          `${issuer.postalCode ?? ''} ${issuer.city ?? ''}`.trim(),
          country ?? '',
        ].filter((line) => (line ?? '').trim().length > 0),
        ...(issuer.vatId
          ? { vatId: this.t(input.language, 'documentRender.party.vatId', { vatId: issuer.vatId }) }
          : {}),
        ...(issuer.email?.trim()
          ? { email: this.t(input.language, 'documentRender.party.email', { email: issuer.email.trim() }) }
          : {}),
      };
    }

    const role = source?.type === 'role' ? source.role : '';
    const party = this.partyFor(input, role);

    if (!party || input.specimen) {
      return {
        label,
        placeholder: this.t(input.language, 'documentRender.party.placeholder', { role: this.roleLabel(input, role) }),
      };
    }

    return {
      label,
      name: party.name,
      ...(party.company ? { company: party.company } : {}),
      lines: (party.addressLines ?? []).filter((line) => line.trim().length > 0),
      ...(party.email ? { email: this.t(input.language, 'documentRender.party.email', { email: party.email }) } : {}),
    };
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

    const row = await this.storedFiles.findOne({
      where: { id: block.storedFileId, tenantId: getTenantIdOrDefault(), scope: FileStorageScope.documentSources },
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
    const accent = hexToRgb(this.brandingConfig?.getBranding()?.accentColor ?? DEFAULT_DOCUMENT_BRANDING.accentColor);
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
          role: this.roleLabel(input, field.role),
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
    return BILLING_MESSAGES.translate(language, key, params);
  }
}

/** Plain text as markdown (placeholders like `[Building block ...]` must not become links). */
function escapeMarkdownLiteral(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, (char) => `\\${char}`);
}

function hexToRgb(hex: string): ReturnType<typeof rgb> {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const value = match ? parseInt(match[1], 16) : 0x333333;

  return rgb(((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255);
}
