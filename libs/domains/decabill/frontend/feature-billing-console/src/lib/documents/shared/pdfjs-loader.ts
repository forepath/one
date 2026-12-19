import { Injectable } from '@angular/core';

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

/** Path of the pdf.js worker (copied by the console build from node_modules/pdfjs-dist/build). */
export const PDFJS_WORKER_SRC = '/assets/pdfjs/pdf.worker.min.mjs';

/** Loads pdf.js on first use (separate chunk) and opens PDFs from bytes. */
@Injectable({ providedIn: 'root' })
export class PdfJsLoader {
  private module?: Promise<typeof import('pdfjs-dist')>;

  async open(data: ArrayBuffer | Uint8Array): Promise<PdfJsDocument> {
    const pdfjs = await this.load();
    // pdf.js transfers the buffer to its worker: hand it a copy so callers keep theirs.
    const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0));

    return (await pdfjs.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false })
      .promise) as unknown as PdfJsDocument;
  }

  private load(): Promise<typeof import('pdfjs-dist')> {
    this.module ??= import('pdfjs-dist').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_SRC;

      return pdfjs;
    });

    return this.module;
  }
}
