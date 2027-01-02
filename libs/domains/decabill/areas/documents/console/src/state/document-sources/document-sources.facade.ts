import { Injectable, inject } from '@angular/core';
import type { DocumentSourceUploadResult } from '@decabill/documents-api';
import type { Observable } from 'rxjs';

import { AdminDocumentSourcesService } from '../../services/admin-document-sources.service';

/** PDFs that people upload as content. */
@Injectable({ providedIn: 'root' })
export class DocumentSourcesFacade {
  private readonly service = inject(AdminDocumentSourcesService);

  upload(file: File): Observable<DocumentSourceUploadResult> {
    return this.service.upload(file);
  }

  download(storedFileId: string): Observable<ArrayBuffer> {
    return this.service.download(storedFileId);
  }
}
