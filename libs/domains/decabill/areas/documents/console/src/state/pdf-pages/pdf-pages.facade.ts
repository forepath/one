import { Injectable } from '@angular/core';

import { PDFJS_WORKER_SRC } from '../../constants/document-editor.constants';
import { PdfJsDocument } from '../../types/pdf-pages.types';

/** Loads pdf.js on first use (separate chunk) and opens PDFs from bytes. */
@Injectable({ providedIn: 'root' })
export class PdfPagesFacade {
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
