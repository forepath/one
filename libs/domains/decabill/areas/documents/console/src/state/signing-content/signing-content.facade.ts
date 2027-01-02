import { Injectable, inject } from '@angular/core';
import type { DocumentSigningTarget } from '@decabill/documents-api';
import type { Observable } from 'rxjs';

import { DocumentSigningService } from '../../services/document-signing.service';

/** The PDF that somebody is about to sign. */
@Injectable({ providedIn: 'root' })
export class SigningContentFacade {
  private readonly service = inject(DocumentSigningService);

  getContent(target: DocumentSigningTarget): Observable<ArrayBuffer> {
    return this.service.getContent(target);
  }
}
