import * as fs from 'fs';
import * as path from 'path';

import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import * as fontkitModule from '@pdf-lib/fontkit';
import { PDFDict, PDFDocument, PDFName, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';

import { BILLING_MESSAGES } from '../../i18n/billing-messages';
import { DocumentFieldType, DocumentSignatureMethod } from '../constants/document.constants';
import type { DocumentFieldArea } from '../entities/document-field.entity';

/** `@pdf-lib/fontkit` is a UMD bundle: default export with interop, the module itself without. */
const fontkit = ((fontkitModule as unknown as { default?: unknown }).default ?? fontkitModule) as Parameters<
  PDFDocument['registerFontkit']
>[0];
const FONT_FILE_NAME = 'LiberationSans-Regular.ttf';
let cachedFont: Buffer | undefined;

/** Unicode font (Liberation Sans, SIL OFL) for stamps and field values. */
export function loadDocumentStampFont(): Buffer {
  if (cachedFont) {
    return cachedFont;
  }

  const candidates = [
    path.join(__dirname, 'assets', 'fonts', FONT_FILE_NAME),
    path.join(__dirname, 'fonts', FONT_FILE_NAME),
    path.join(__dirname, '..', 'assets', 'fonts', FONT_FILE_NAME),
    path.resolve(
      process.cwd(),
      'libs/domains/decabill/backend/feature-billing-manager/src/lib/documents/assets/fonts',
      FONT_FILE_NAME,
    ),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedFont = fs.readFileSync(candidate);

      return cachedFont;
    }
  }

  throw new Error(`Document stamp font not found (${FONT_FILE_NAME})`);
}

/** The signature of one signer as printed on the document. */
export interface StampSignature {
  roleKey: string;
  signerName: string;
  signedAt: Date;
  timeZone: string;
  location?: string | null;
  method: DocumentSignatureMethod;
  /** Short evidence id (first characters of the signature id). */
  signatureIdShort: string;
  /** Short key fingerprint (`sha256:` + 16 hex). */
  keyFingerprintShort: string;
  signatureImage?: Buffer | null;
  initialsImage?: Buffer | null;
}

/** A field of the sent document with its filled value. */
export interface StampField {
  fieldKey: string;
  type: DocumentFieldType;
  roleKey: string;
  areas: DocumentFieldArea[];
  value?: string | null;
}

const INK = rgb(0.07, 0.07, 0.07);
const STAMP_INK = rgb(0.16, 0.24, 0.45);

/** Date and time in the signer's time zone (`19 Dec 2026, 14:05 (Europe/Berlin)`); unknown zones fall back to UTC. */
export function formatSignedAt(language: OutputLanguage, signedAt: Date, timeZone: string): string {
  try {
    return `${outputFormatter(language).dateTime(signedAt, timeZone)} (${timeZone})`;
  } catch {
    return `${outputFormatter(language).dateTime(signedAt, 'UTC')} (UTC)`;
  }
}

/** Stamp lines under a signature image, in the document language. */
export function signatureStampLines(language: OutputLanguage, signature: StampSignature): string[] {
  const t = (key: string, params?: Record<string, string>) => BILLING_MESSAGES.translate(language, key, params);
  const lines = [
    t(signature.method === DocumentSignatureMethod.PAPER ? 'documents.stamp.paper' : 'documents.stamp.signedBy', {
      name: signature.signerName,
    }),
    formatSignedAt(language, signature.signedAt, signature.timeZone),
  ];

  if (signature.location?.trim()) {
    lines.push(t('documents.stamp.location', { location: signature.location.trim() }));
  }

  lines.push(
    `${t('documents.stamp.signatureId', { id: signature.signatureIdShort })}, ${t('documents.stamp.key', {
      fingerprint: signature.keyFingerprintShort,
    })}`,
  );

  return lines;
}

/**
 * Prints the signatures and field values into the content PDF: signature and initials images in their areas, a
 * stamp under every signature (signer, date and time with time zone, location, signature id, key), text values and
 * checkbox marks. The content's own seal is removed (the final file gets new signatures); everything else stays.
 */
@Injectable()
export class DocumentStampService {
  async stamp(input: {
    contentPdf: Buffer;
    language: OutputLanguage;
    fields: StampField[];
    signatures: StampSignature[];
  }): Promise<Buffer> {
    const source = await PDFDocument.load(input.contentPdf, { updateMetadata: false });

    stripSignatureFields(source);

    // Fresh document with the content pages only: drops the old seal dictionaries and earlier revisions.
    const document = await PDFDocument.create({ updateMetadata: false });
    const pages = await document.copyPages(source, source.getPageIndices());

    pages.forEach((page) => document.addPage(page));
    copyDocumentInfo(source, document);
    document.registerFontkit(fontkit);

    const font = await document.embedFont(loadDocumentStampFont(), { subset: true });
    const byRole = new Map(input.signatures.map((signature) => [signature.roleKey, signature]));
    const images = new Map<Buffer, PDFImage>();
    const embed = async (bytes: Buffer): Promise<PDFImage> => {
      let image = images.get(bytes);

      if (!image) {
        image = await document.embedPng(bytes);
        images.set(bytes, image);
      }

      return image;
    };

    for (const field of input.fields) {
      const signature = byRole.get(field.roleKey);

      for (const area of field.areas) {
        const page = pageOf(document, area.page);

        if (!page) {
          continue;
        }

        const box = toBox(page, area);

        switch (field.type) {
          case DocumentFieldType.SIGNATURE:
            if (signature) {
              await drawSignature(page, box, font, signature, input.language, embed);
            }

            break;

          case DocumentFieldType.INITIALS: {
            const bytes = signature?.initialsImage ?? signature?.signatureImage;

            if (bytes) {
              drawImageFit(page, await embed(bytes), box);
            }

            break;
          }

          case DocumentFieldType.CHECKBOX:
            if (field.value === 'true') {
              drawCheck(page, box);
            }

            break;

          default:
            if (field.value?.trim()) {
              drawTextFit(page, font, field.value.trim(), box);
            }
        }
      }
    }

    return Buffer.from(await document.save({ useObjectStreams: false, addDefaultPage: false }));
  }
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Areas use 1-based page numbers. */
function pageOf(document: PDFDocument, page: number): PDFPage | undefined {
  const index = Number.isInteger(page) && page >= 1 ? page - 1 : 0;

  return index < document.getPageCount() ? document.getPage(index) : undefined;
}

/** Normalized area (origin top left) to PDF points (origin bottom left). */
function toBox(page: PDFPage, area: DocumentFieldArea): Box {
  const { width, height } = page.getSize();
  const w = clamp01(area.w) * width;
  const h = clamp01(area.h) * height;

  return { x: clamp01(area.x) * width, y: height - clamp01(area.y) * height - h, w, h };
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function drawImageFit(page: PDFPage, image: PDFImage, box: Box): void {
  if (box.w <= 0 || box.h <= 0) {
    return;
  }

  const scale = Math.min(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;

  page.drawImage(image, { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, width: w, height: h });
}

/** Longest prefix of `text` (with an ellipsis) that fits `maxWidth`. */
function fitText(font: PDFFont, text: string, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) {
    return text;
  }

  let end = text.length;

  while (end > 0 && font.widthOfTextAtSize(`${text.slice(0, end)}…`, size) > maxWidth) {
    end--;
  }

  return end > 0 ? `${text.slice(0, end)}…` : '';
}

function drawTextFit(page: PDFPage, font: PDFFont, text: string, box: Box): void {
  const size = Math.max(5, Math.min(10, box.h * 0.6));
  const line = fitText(font, text.replace(/\s+/g, ' '), size, box.w - 2);

  if (line) {
    page.drawText(line, { x: box.x + 1, y: box.y + (box.h - size) / 2 + size * 0.2, size, font, color: INK });
  }
}

function drawCheck(page: PDFPage, box: Box): void {
  const inset = Math.min(box.w, box.h) * 0.2;
  const thickness = Math.max(0.8, Math.min(box.w, box.h) * 0.08);

  page.drawLine({
    start: { x: box.x + inset, y: box.y + inset },
    end: { x: box.x + box.w - inset, y: box.y + box.h - inset },
    thickness,
    color: INK,
  });
  page.drawLine({
    start: { x: box.x + inset, y: box.y + box.h - inset },
    end: { x: box.x + box.w - inset, y: box.y + inset },
    thickness,
    color: INK,
  });
}

/** Signature image in the upper part of the box, the stamp lines below it. */
async function drawSignature(
  page: PDFPage,
  box: Box,
  font: PDFFont,
  signature: StampSignature,
  language: OutputLanguage,
  embed: (bytes: Buffer) => Promise<PDFImage>,
): Promise<void> {
  const lines = signatureStampLines(language, signature);
  const size = Math.max(3.5, Math.min(6, (box.h * 0.45) / (lines.length * 1.2)));
  const textHeight = lines.length * size * 1.2;
  const imageBox = { x: box.x, y: box.y + textHeight, w: box.w, h: Math.max(0, box.h - textHeight) };

  if (signature.signatureImage) {
    drawImageFit(page, await embed(signature.signatureImage), imageBox);
  }

  page.drawLine({
    start: { x: box.x, y: box.y + textHeight },
    end: { x: box.x + box.w, y: box.y + textHeight },
    thickness: 0.4,
    color: STAMP_INK,
  });

  lines.forEach((text, index) => {
    const line = fitText(font, text, size, box.w);

    if (line) {
      page.drawText(line, {
        x: box.x,
        y: box.y + textHeight - (index + 1) * size * 1.2 + size * 0.25,
        size,
        font,
        color: STAMP_INK,
      });
    }
  });
}

/** Removes signature fields (widgets with `/FT /Sig`) from the pages and the AcroForm of the content PDF. */
function stripSignatureFields(document: PDFDocument): void {
  const signatureType = PDFName.of('Sig');
  const fieldType = PDFName.of('FT');

  for (const page of document.getPages()) {
    const annots = page.node.Annots();

    if (!annots) {
      continue;
    }

    for (let index = annots.size() - 1; index >= 0; index--) {
      const annotation = annots.lookup(index);

      if (annotation instanceof PDFDict && annotation.get(fieldType) === signatureType) {
        annots.remove(index);
      }
    }
  }

  document.catalog.delete(PDFName.of('AcroForm'));
}

function copyDocumentInfo(source: PDFDocument, target: PDFDocument): void {
  const title = source.getTitle();
  const language = source.catalog.get(PDFName.of('Lang'));

  if (title) {
    target.setTitle(title);
  }

  if (language) {
    target.catalog.set(PDFName.of('Lang'), language);
  }

  target.setProducer('Decabill');
}
