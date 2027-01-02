/** Minimal surface of pdf.js used by the console (keeps the heavy module lazily loaded and mockable). */
export interface PdfJsPage {
  getViewport(options: { scale: number }): { width: number; height: number };
  render(options: { canvasContext: CanvasRenderingContext2D; viewport: unknown; canvas?: HTMLCanvasElement }): {
    promise: Promise<void>;
  };
}

export interface PdfJsDocument {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfJsPage>;
  destroy(): Promise<void>;
}

/** Size of a rendered page in CSS pixels. */
export interface PdfPageSize {
  page: number;
  width: number;
  height: number;
}

/** Context of the per-page overlay template (`<ng-template let-page>`). */
export interface PdfPageOverlayContext {
  $implicit: PdfPageSize;
}
