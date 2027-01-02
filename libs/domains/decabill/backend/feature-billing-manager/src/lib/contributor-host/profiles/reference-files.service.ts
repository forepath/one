import { REFERENCE_DOCUMENTS, ReferenceDocumentOwner, type ReferenceDocumentsApi } from '@decabill/documents-api';
import type { ReferenceFile, ReferenceFilesApi } from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/** The area for documents keeps the files of references. An area cannot offer the interfaces of another one. */
@Injectable()
export class ReferenceFilesService implements ReferenceFilesApi<EntityManager> {
  constructor(@Inject(REFERENCE_DOCUMENTS) private readonly documents: ReferenceDocumentsApi<Buffer, EntityManager>) {}

  async listFiles(referenceIds: readonly string[]): Promise<ReferenceFile[]> {
    return await this.documents.listByOwners(ReferenceDocumentOwner.CUSTOMER_REFERENCE, referenceIds);
  }

  async deleteFiles(referenceId: string, manager: EntityManager): Promise<void> {
    await this.documents.deleteByOwner(ReferenceDocumentOwner.CUSTOMER_REFERENCE, referenceId, manager);
  }
}
