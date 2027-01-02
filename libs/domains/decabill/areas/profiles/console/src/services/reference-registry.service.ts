import { inject, Injectable } from '@angular/core';
import type {
  CustomerReferenceFile,
  CustomerReferenceList,
  CustomerReferenceScope,
  CustomerReferencesPayload,
  ProfileListQuery,
  ReferenceRegistryApi,
} from '@decabill/profiles-api';
import { type Observable, switchMap } from 'rxjs';

import { CustomerReferencesService } from './customer-references.service';

@Injectable()
export class ReferenceRegistryService implements ReferenceRegistryApi {
  private readonly references = inject(CustomerReferencesService);

  list(scope: CustomerReferenceScope, query: ProfileListQuery = {}): Observable<CustomerReferenceList> {
    return this.references.list(scope, query);
  }

  storeOrder(
    scope: CustomerReferenceScope,
    { orderReference, orderDate }: CustomerReferencesPayload,
    file: File,
  ): Observable<CustomerReferenceFile> {
    return this.references
      .create(scope, { kind: 'order', value: orderReference ?? '', issuedOn: orderDate ?? null })
      .pipe(switchMap(({ id }) => this.references.uploadDocument(scope, id, file)));
  }
}
