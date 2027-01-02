import { type DocumentFieldArea } from '@decabill/documents-api';

import { PaperCropBox } from '../types/paper-signature.types';

/** Smallest crop box (normalized edge). */
const MIN_BOX = 0.02;

/** Box around a field area with some margin (signatures often run over the line). */
export function cropBoxAround(area: DocumentFieldArea | undefined, fallbackPage = 1): PaperCropBox {
  if (!area) {
    return { page: fallbackPage, x: 0.55, y: 0.75, w: 0.35, h: 0.1 };
  }

  const marginX = area.w * 0.15;
  const marginY = area.h * 0.35;
  const x = Math.max(0, area.x - marginX);
  const y = Math.max(0, area.y - marginY);

  return {
    page: area.page,
    x,
    y,
    w: Math.min(1 - x, area.w + marginX * 2),
    h: Math.min(1 - y, area.h + marginY * 2),
  };
}

/** Clamps a moved / resized box into the page. */
export function clampCropBox(box: PaperCropBox): PaperCropBox {
  const w = Math.min(1, Math.max(MIN_BOX, box.w));
  const h = Math.min(1, Math.max(MIN_BOX, box.h));

  return { page: box.page, w, h, x: Math.min(1 - w, Math.max(0, box.x)), y: Math.min(1 - h, Math.max(0, box.y)) };
}
