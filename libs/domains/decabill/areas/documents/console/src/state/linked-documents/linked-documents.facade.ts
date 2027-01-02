import { Injectable, inject } from '@angular/core';
import type { DocumentLinkType, LinkedDocumentListParams, PaginatedLinkedDocuments } from '@decabill/documents-api';
import type { Observable } from 'rxjs';

import { AdminLinkedDocumentsService } from '../../services/admin-linked-documents.service';

/** Documents that are linked to an entry of another area. */
@Injectable({ providedIn: 'root' })
export class LinkedDocumentsFacade {
  private readonly service = inject(AdminLinkedDocumentsService);

  list(
    linkType: DocumentLinkType,
    targetId: string,
    params: LinkedDocumentListParams,
  ): Observable<PaginatedLinkedDocuments> {
    return this.service.list(linkType, targetId, params);
  }
}
