import { Injectable, inject } from '@angular/core';
import type {
  CustomerReferenceFile,
  CustomerReferenceItem,
  CustomerReferenceList,
  CustomerReferenceScope,
} from '@decabill/profiles-api';
import type { Observable } from 'rxjs';

import { CustomerReferencesService } from '../../services/customer-references.service';
import type {
  CreateCustomerReferenceDto,
  CustomerReferenceListParams,
  UpdateCustomerReferenceDto,
} from '../../types/profile-requests.types';

/** References are only read for the customer who is shown, so nothing of them is in the store. */
@Injectable({ providedIn: 'root' })
export class CustomerReferencesFacade {
  private readonly service = inject(CustomerReferencesService);

  list(scope: CustomerReferenceScope, params: CustomerReferenceListParams = {}): Observable<CustomerReferenceList> {
    return this.service.list(scope, params);
  }

  get(scope: CustomerReferenceScope, id: string): Observable<CustomerReferenceItem> {
    return this.service.get(scope, id);
  }

  create(scope: CustomerReferenceScope, dto: CreateCustomerReferenceDto): Observable<CustomerReferenceItem> {
    return this.service.create(scope, dto);
  }

  update(
    scope: CustomerReferenceScope,
    id: string,
    dto: UpdateCustomerReferenceDto,
    version: string,
  ): Observable<CustomerReferenceItem> {
    return this.service.update(scope, id, dto, version);
  }

  delete(scope: CustomerReferenceScope, id: string, version: string): Observable<void> {
    return this.service.delete(scope, id, version);
  }

  uploadDocument(
    scope: CustomerReferenceScope,
    referenceId: string,
    file: File,
    caption?: string | null,
  ): Observable<CustomerReferenceFile> {
    return this.service.uploadDocument(scope, referenceId, file, caption);
  }

  downloadDocument(scope: CustomerReferenceScope, documentId: string): Observable<Blob> {
    return this.service.downloadDocument(scope, documentId);
  }

  deleteDocument(scope: CustomerReferenceScope, documentId: string): Observable<void> {
    return this.service.deleteDocument(scope, documentId);
  }
}
