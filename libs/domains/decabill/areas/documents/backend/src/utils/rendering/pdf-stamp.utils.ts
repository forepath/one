import type { DocumentFieldArea } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { PDFDict, PDFDocument, type PDFFont, type PDFImage, PDFName, type PDFPage, rgb } from 'pdf-lib';

import type { StampSignature } from '../../types/document-stamps.types';

import { signatureStampLines } from './signature-stamp.utils';

const INK = rgb(0.07, 0.07, 0.07);
const STAMP_INK = rgb(0.16, 0.24, 0.45);

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Areas use 1-based page numbers. */
export function pageOf(document: PDFDocument, page: number): PDFPage | undefined {
  const index = Number.isInteger(page) && page >= 1 ? page - 1 : 0;

  return index < document.getPageCount() ? document.getPage(index) : undefined;
}

/** Normalized area (origin top left) to PDF points (origin bottom left). */
export function toBox(page: PDFPage, area: DocumentFieldArea): Box {
  const { width, height } = page.getSize();
  const w = clamp01(area.w) * width;
  const h = clamp01(area.h) * height;

  return { x: clamp01(area.x) * width, y: height - clamp01(area.y) * height - h, w, h };
}

export function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export function drawImageFit(page: PDFPage, image: PDFImage, box: Box): void {
  if (box.w <= 0 || box.h <= 0) {
    return;
  }

  const scale = Math.min(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;

  page.drawImage(image, { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, width: w, height: h });
}

/** Longest prefix of `text` (with an ellipsis) that fits `maxWidth`. */
export function fitText(font: PDFFont, text: string, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) {
    return text;
  }

  let end = text.length;

  while (end > 0 && font.widthOfTextAtSize(`${text.slice(0, end)}…`, size) > maxWidth) {
    end--;
  }

  return end > 0 ? `${text.slice(0, end)}…` : '';
}

export function drawTextFit(page: PDFPage, font: PDFFont, text: string, box: Box): void {
  const size = Math.max(5, Math.min(10, box.h * 0.6));
  const line = fitText(font, text.replace(/\s+/g, ' '), size, box.w - 2);

  if (line) {
    page.drawText(line, { x: box.x + 1, y: box.y + (box.h - size) / 2 + size * 0.2, size, font, color: INK });
  }
}

export function drawCheck(page: PDFPage, box: Box): void {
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
export async function drawSignature(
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
export function stripSignatureFields(document: PDFDocument): void {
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

export function copyDocumentInfo(source: PDFDocument, target: PDFDocument): void {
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
