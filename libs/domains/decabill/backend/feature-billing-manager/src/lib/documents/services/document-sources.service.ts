import { randomUUID } from 'node:crypto';

import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  type PDFObject,
  type PDFPage,
} from 'pdf-lib';
import { In, Repository } from 'typeorm';

import { StoredFileEntity } from '../../entities/stored-file.entity';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { DOCUMENT_UPLOAD_MAX_BYTES, DocumentFieldType } from '../constants/document.constants';
import type { PdfFieldDefinition } from '../utils/document-definition.types';

/** Most pages an uploaded source PDF may have. */
export const DOCUMENT_SOURCE_MAX_PAGES = 200;

const PDF_MAGIC = Buffer.from('%PDF-', 'latin1');
const SOURCE_SCOPES = [FileStorageScope.documentSources, FileStorageScope.documentTemplates] as const;
const PAGE_COUNT_CACHE_LIMIT = 500;

export interface UploadedDocumentSourceFile {
  buffer?: Buffer;
  size?: number;
  originalname?: string;
}

/** A signature field found in the uploaded PDF (suggested as a field; the original signature is dropped). */
export type SuggestedPdfField = Omit<PdfFieldDefinition, 'id' | 'role' | 'required'> & { name: string | null };

export interface DocumentSourceUploadResult {
  storedFileId: string;
  pageCount: number;
  fileName: string;
  /** Existing signature fields (normalized, origin top left) the editor offers as signature fields. */
  suggestedFields: SuggestedPdfField[];
}

function sanitizeFileName(name: string | undefined): string {
  const base = (name ?? '')
    .split(/[\\/]/)
    .pop()
    ?.replace(/[^\p{L}\p{N}._ -]/gu, '_')
    .trim()
    .slice(0, 120);

  return base && /\.pdf$/i.test(base) ? base : `${base || 'document'}.pdf`;
}

/** Readable partial field name (`/T`). */
function fieldName(value: PDFObject | undefined): string | null {
  let name: string | null = null;

  if (value instanceof PDFString || value instanceof PDFHexString) name = value.decodeText();
  else if (value instanceof PDFName) name = value.decodeText();

  const trimmed = [...(name ?? '')]
    .filter((char) => char.charCodeAt(0) >= 0x20)
    .join('')
    .trim();

  return trimmed ? trimmed.slice(0, 100) : null;
}

/** Widget annotation rectangles of a page, normalized to the page (origin top left). */
function signatureWidgets(page: PDFPage, pageNumber: number): SuggestedPdfField[] {
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);

  if (!annots) return [];

  const { x: originX, y: originY, width, height } = page.getMediaBox();
  const fields: SuggestedPdfField[] = [];

  for (let i = 0; i < annots.size(); i += 1) {
    const annot = annots.lookupMaybe(i, PDFDict);

    if (!annot || annot.get(PDFName.of('Subtype')) !== PDFName.of('Widget')) continue;

    const parent = annot.lookupMaybe(PDFName.of('Parent'), PDFDict);
    const fieldType = annot.get(PDFName.of('FT')) ?? parent?.get(PDFName.of('FT'));

    if (fieldType !== PDFName.of('Sig')) continue;

    const rect = annot.lookupMaybe(PDFName.of('Rect'), PDFArray);

    if (!rect || rect.size() !== 4) continue;

    const [x1, y1, x2, y2] = [0, 1, 2, 3].map((index) => rect.lookupMaybe(index, PDFNumber)?.asNumber() ?? 0);
    const left = Math.max(0, (Math.min(x1, x2) - originX) / width);
    const top = Math.max(0, 1 - (Math.max(y1, y2) - originY) / height);
    const w = Math.min(1 - left, Math.abs(x2 - x1) / width);
    const h = Math.min(1 - top, Math.abs(y2 - y1) / height);

    if (w <= 0 || h <= 0) continue;

    const nameObject = annot.get(PDFName.of('T')) ?? parent?.get(PDFName.of('T'));

    fields.push({
      type: DocumentFieldType.SIGNATURE,
      page: pageNumber,
      x: Number(left.toFixed(5)),
      y: Number(top.toFixed(5)),
      w: Number(w.toFixed(5)),
      h: Number(h.toFixed(5)),
      name: fieldName(nameObject),
    });
  }

  return fields;
}

/**
 * Uploaded source PDFs (scope `documentSources`): content sniffed, size and page limits, parsed with pdf-lib and
 * rewritten once into a fresh file (form widgets, existing signatures, incremental updates and xref streams of the
 * original are dropped; the pages' visual content stays). Existing signature fields are returned as suggestions.
 */
@Injectable()
export class DocumentSourcesService {
  private readonly pageCounts = new Map<string, number>();

  constructor(
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    @InjectRepository(StoredFileEntity) private readonly storedFiles: Repository<StoredFileEntity>,
  ) {}

  async upload(file: UploadedDocumentSourceFile | undefined): Promise<DocumentSourceUploadResult> {
    const buffer = file?.buffer;

    if (!buffer?.length) {
      throw new BadRequestException('A PDF file is required (form field "document")');
    }

    if (buffer.length > DOCUMENT_UPLOAD_MAX_BYTES || (file?.size ?? 0) > DOCUMENT_UPLOAD_MAX_BYTES) {
      throw new PayloadTooLargeException(`PDF files may have at most ${DOCUMENT_UPLOAD_MAX_BYTES} bytes`);
    }

    if (!buffer.subarray(0, 1024).includes(PDF_MAGIC)) {
      throw new BadRequestException('Only PDF files can be uploaded');
    }

    const { content, pageCount, suggestedFields } = await this.normalize(buffer);
    const tenantId = getTenantIdOrDefault();
    const storageKey = `${tenantId}/${new Date().getUTCFullYear()}/${randomUUID()}.pdf`;

    await this.fileStorage.writeFile(FileStorageScope.documentSources, storageKey, content);

    const stored = await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.documentSources,
      storageKey,
      content,
    });

    this.rememberPageCount(stored.id, pageCount);

    return { storedFileId: stored.id, pageCount, fileName: sanitizeFileName(file?.originalname), suggestedFields };
  }

  /** Parses and rewrites an uploaded PDF (throws 400 for broken or encrypted files and too many pages). */
  async normalize(
    buffer: Buffer,
  ): Promise<{ content: Buffer; pageCount: number; suggestedFields: SuggestedPdfField[] }> {
    try {
      return await this.rewrite(buffer);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;

      throw new BadRequestException('The file is not a readable PDF document');
    }
  }

  private async rewrite(
    buffer: Buffer,
  ): Promise<{ content: Buffer; pageCount: number; suggestedFields: SuggestedPdfField[] }> {
    let source: PDFDocument;

    try {
      source = await PDFDocument.load(buffer, { updateMetadata: false, throwOnInvalidObject: false });
    } catch (error) {
      const encrypted = /encrypt/i.test((error as Error)?.message ?? '');

      throw new BadRequestException(
        encrypted ? 'Encrypted PDF files are not supported' : 'The file is not a readable PDF document',
      );
    }

    const pageCount = source.getPageCount();

    if (pageCount < 1) {
      throw new BadRequestException('The PDF has no pages');
    }

    if (pageCount > DOCUMENT_SOURCE_MAX_PAGES) {
      throw new BadRequestException(`PDF files may have at most ${DOCUMENT_SOURCE_MAX_PAGES} pages`);
    }

    const suggestedFields = source.getPages().flatMap((page, index) => signatureWidgets(page, index + 1));

    // Form widgets (incl. signed signature fields) are removed before copying, so neither they nor the fields and
    // signature values they reference end up in the new file.
    for (const page of source.getPages()) {
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);

      if (!annots) continue;

      const kept = annots
        .asArray()
        .filter((ref) => source.context.lookupMaybe(ref, PDFDict)?.get(PDFName.of('Subtype')) !== PDFName.of('Widget'));

      if (kept.length) page.node.set(PDFName.of('Annots'), source.context.obj(kept));
      else page.node.delete(PDFName.of('Annots'));
    }

    const target = await PDFDocument.create({ updateMetadata: false });

    for (const page of await target.copyPages(source, source.getPageIndices())) {
      target.addPage(page);
    }

    return {
      content: Buffer.from(await target.save({ useObjectStreams: false })),
      pageCount,
      suggestedFields,
    };
  }

  /** The stored file row of a source PDF of the current tenant (404 otherwise). */
  async findSourceOrThrow(storedFileId: string): Promise<StoredFileEntity> {
    const row = await this.storedFiles.findOne({
      where: { id: storedFileId, tenantId: getTenantIdOrDefault(), scope: In([...SOURCE_SCOPES]) },
    });

    if (!row || !row.contentSha256) {
      throw new NotFoundException(`Source PDF ${storedFileId} not found`);
    }

    return row;
  }

  /** PDF bytes of a source of the current tenant (editor viewer, renderer). */
  async read(storedFileId: string): Promise<{ buffer: Buffer; filename: string }> {
    const row = await this.findSourceOrThrow(storedFileId);
    const buffer = await this.fileStorage.readFile(row.scope as (typeof SOURCE_SCOPES)[number], row.storageKey);

    return { buffer, filename: row.storageKey.split('/').pop() ?? `${storedFileId}.pdf` };
  }

  /** Page count of a source PDF of the current tenant (cached per stored file; files are immutable). */
  async pageCount(storedFileId: string): Promise<number> {
    const row = await this.findSourceOrThrow(storedFileId);
    const cached = this.pageCounts.get(row.id);

    if (cached !== undefined) return cached;

    const buffer = await this.fileStorage.readFile(row.scope as (typeof SOURCE_SCOPES)[number], row.storageKey);
    const count = (await PDFDocument.load(buffer, { updateMetadata: false })).getPageCount();

    this.rememberPageCount(row.id, count);

    return count;
  }

  /**
   * Checks the uploaded PDFs a definition references: each belongs to the tenant and has the stated page count.
   * Returns readable errors.
   */
  async validateSources(
    sources: Array<{ blockId: string; storedFileId: string; pageCount: number }>,
  ): Promise<string[]> {
    const errors: string[] = [];

    for (const source of sources) {
      try {
        const actual = await this.pageCount(source.storedFileId);

        if (actual !== source.pageCount) {
          errors.push(`block "${source.blockId}": page count ${source.pageCount} does not match the PDF (${actual})`);
        }
      } catch {
        errors.push(`block "${source.blockId}": uploaded PDF not found`);
      }
    }

    return errors;
  }

  private rememberPageCount(id: string, count: number): void {
    if (this.pageCounts.size >= PAGE_COUNT_CACHE_LIMIT) {
      const oldest = this.pageCounts.keys().next().value;

      if (oldest !== undefined) this.pageCounts.delete(oldest);
    }

    this.pageCounts.set(id, count);
  }
}
