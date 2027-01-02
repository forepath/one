import {
  type ReferenceDocumentAccess,
  ReferenceDocumentOwner,
  type ReferenceDocumentOwnerRecord,
  type ReferenceDocumentOwnerSource,
} from '@decabill/documents-api';
import {
  CUSTOMER_REFERENCES,
  type CustomerReferencesApi,
  REFERENCE_LOOKUP,
  type ReferenceLookupApi,
} from '@decabill/profiles-api';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

/** References of customers as owners of files. */
@Injectable()
export class CustomerReferenceOwnerService implements ReferenceDocumentOwnerSource {
  readonly ownerType = ReferenceDocumentOwner.CUSTOMER_REFERENCE;

  constructor(
    @Inject(REFERENCE_LOOKUP) private readonly lookup: ReferenceLookupApi,
    @Inject(CUSTOMER_REFERENCES) private readonly references: CustomerReferencesApi,
  ) {}

  async getOwner(ownerId: string, { isAdmin, userId }: ReferenceDocumentAccess): Promise<ReferenceDocumentOwnerRecord> {
    const reference = await this.lookup.findReference(ownerId);

    if (!reference || (!isAdmin && (!userId || reference.userId !== userId))) {
      throw new NotFoundException('Reference not found');
    }

    return { userId: reference.userId };
  }

  async isLocked(ownerId: string): Promise<boolean> {
    const reference = await this.lookup.findReference(ownerId);

    return reference ? await this.references.isInUse(reference) : true;
  }
}
