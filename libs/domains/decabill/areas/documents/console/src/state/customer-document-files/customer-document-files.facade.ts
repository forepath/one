import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { DocumentsService } from '../../services/documents.service';

/** The PDFs of the own documents. */
@Injectable({ providedIn: 'root' })
export class CustomerDocumentFilesFacade {
  private readonly service = inject(DocumentsService);

  downloadContent(id: string): Observable<Blob> {
    return this.service.downloadContent(id);
  }

  downloadFinal(id: string): Observable<Blob> {
    return this.service.downloadFinal(id);
  }
}
