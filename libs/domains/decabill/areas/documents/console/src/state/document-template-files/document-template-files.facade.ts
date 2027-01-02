import { Injectable, inject } from '@angular/core';
import type {
  DocumentAuthoringListParams,
  DocumentLanguage,
  DocumentTemplateVersionResponse,
  PaginatedDocumentTemplatesResponse,
} from '@decabill/documents-api';
import type { Observable } from 'rxjs';

import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';

/** Templates to choose from, with their versions and PDFs. */
@Injectable({ providedIn: 'root' })
export class DocumentTemplateFilesFacade {
  private readonly service = inject(AdminDocumentTemplatesService);

  list(params: DocumentAuthoringListParams): Observable<PaginatedDocumentTemplatesResponse> {
    return this.service.list(params);
  }

  listVersions(id: string): Observable<DocumentTemplateVersionResponse[]> {
    return this.service.listVersions(id);
  }

  preview(id: string, language: DocumentLanguage): Observable<Blob> {
    return this.service.preview(id, language);
  }

  downloadSpecimen(id: string, versionId: string, language: DocumentLanguage): Observable<Blob> {
    return this.service.downloadSpecimen(id, versionId, language);
  }
}
