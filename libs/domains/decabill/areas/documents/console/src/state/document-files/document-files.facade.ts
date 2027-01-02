import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { AdminDocumentsService } from '../../services/admin-documents.service';
import type { DocumentSpoolJob } from '../../types/document-spool-jobs.types';

/** The PDFs of a document for the administration. */
@Injectable({ providedIn: 'root' })
export class DocumentFilesFacade {
  private readonly service = inject(AdminDocumentsService);

  downloadContent(id: string): Observable<Blob> {
    return this.service.downloadContent(id);
  }

  downloadFinal(id: string): Observable<Blob> {
    return this.service.downloadFinal(id);
  }

  /** Puts the PDF into the print queue. */
  print(id: string, document: 'final' | 'content'): Observable<DocumentSpoolJob> {
    return this.service.spoolPdf(id, document);
  }
}
