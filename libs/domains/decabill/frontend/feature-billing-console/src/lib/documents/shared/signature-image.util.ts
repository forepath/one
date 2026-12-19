/** Largest edge of exported signature images (the backend rejects larger ones). */
export const SIGNATURE_IMAGE_MAX_EDGE = 1200;
/** Pixels lighter than this (0..255 luminance) become transparent when cleaning scans. */
export const SCAN_BACKGROUND_THRESHOLD = 200;

/** Bounding box of non-transparent pixels, or null when the canvas is empty. */
export function inkBounds(data: ImageData): { x: number; y: number; w: number; h: number } | null {
  let minX = data.width;
  let minY = data.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < data.height; y += 1) {
    for (let x = 0; x < data.width; x += 1) {
      if (data.data[(y * data.width + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;

        if (x > maxX) maxX = x;

        if (y < minY) minY = y;

        if (y > maxY) maxY = y;
      }
    }
  }

  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Makes light (paper) pixels transparent and dark (ink) pixels opaque dark blue-black. */
export function removeScanBackground(data: ImageData, threshold = SCAN_BACKGROUND_THRESHOLD): ImageData {
  const pixels = data.data;

  for (let i = 0; i < pixels.length; i += 4) {
    const luminance = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];

    if (luminance >= threshold || pixels[i + 3] < 16) {
      pixels[i + 3] = 0;
    } else {
      // Keep the stroke's darkness as opacity so anti-aliased edges stay smooth.
      pixels[i + 3] = Math.round(255 * Math.min(1, (threshold - luminance) / threshold + 0.35));
      pixels[i] = 20;
      pixels[i + 1] = 30;
      pixels[i + 2] = 70;
    }
  }

  return data;
}

/**
 * Exports the inked part of a canvas as a trimmed PNG data URL (padding 8 px, longest edge capped), or null when
 * nothing is drawn.
 */
export function exportTrimmedPng(source: HTMLCanvasElement, padding = 8): string | null {
  const context = source.getContext('2d');

  if (!context) {
    return null;
  }

  const bounds = inkBounds(context.getImageData(0, 0, source.width, source.height));

  if (!bounds) {
    return null;
  }

  const scale = Math.min(1, SIGNATURE_IMAGE_MAX_EDGE / Math.max(bounds.w + padding * 2, bounds.h + padding * 2));
  const target = document.createElement('canvas');

  target.width = Math.max(1, Math.round((bounds.w + padding * 2) * scale));
  target.height = Math.max(1, Math.round((bounds.h + padding * 2) * scale));
  target
    .getContext('2d')
    ?.drawImage(
      source,
      bounds.x - padding,
      bounds.y - padding,
      bounds.w + padding * 2,
      bounds.h + padding * 2,
      0,
      0,
      target.width,
      target.height,
    );

  return target.toDataURL('image/png');
}

/**
 * Crops a region (normalized 0..1 of the canvas) of a rendered scan page, removes the paper background and returns a
 * trimmed PNG data URL (null when the region holds no ink).
 */
export function cropSignatureFromCanvas(
  page: HTMLCanvasElement,
  region: { x: number; y: number; w: number; h: number },
  threshold = SCAN_BACKGROUND_THRESHOLD,
): string | null {
  const sx = Math.max(0, Math.round(region.x * page.width));
  const sy = Math.max(0, Math.round(region.y * page.height));
  const sw = Math.max(1, Math.min(page.width - sx, Math.round(region.w * page.width)));
  const sh = Math.max(1, Math.min(page.height - sy, Math.round(region.h * page.height)));
  const crop = document.createElement('canvas');
  const context = crop.getContext('2d');

  if (!context) {
    return null;
  }

  crop.width = sw;
  crop.height = sh;
  context.drawImage(page, sx, sy, sw, sh, 0, 0, sw, sh);
  context.putImageData(removeScanBackground(context.getImageData(0, 0, sw, sh), threshold), 0, 0);

  return exportTrimmedPng(crop);
}
