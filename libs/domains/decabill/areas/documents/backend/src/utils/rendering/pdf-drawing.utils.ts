import type { DocumentFieldArea } from '@decabill/documents-api';
import { PDFArray, PDFDict, PDFDocument, type PDFFont, PDFHexString, PDFName, PDFString, rgb } from 'pdf-lib';

import { fieldIdFromAnchorHref } from '../document-markdown.utils';

/** One content PDF page area in PDF points (`Rect` of an annotation) and the page's media box. */
export interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const AREA_PRECISION = 1e6;

export function round(value: number): number {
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
  const clampX = (value: number): number => Math.min(Math.max(value, mediaBox.x), mediaBox.x + mediaBox.width);
  const clampY = (value: number): number => Math.min(Math.max(value, mediaBox.y), mediaBox.y + mediaBox.height);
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

export function annotationUri(annotation: PDFDict): string | null {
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
export function encodableText(font: PDFFont, text: string): string {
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

export function fitText(font: PDFFont, text: string, size: number, maxWidth: number): string {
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

export function hexToRgb(hex: string): ReturnType<typeof rgb> {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const value = match ? parseInt(match[1], 16) : 0x333333;

  return rgb(((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255);
}
