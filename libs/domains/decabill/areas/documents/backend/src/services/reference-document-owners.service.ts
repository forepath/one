import {
  REFERENCE_DOCUMENT_OWNERS,
  REFERENCE_OWNER_SOURCES,
  type ReferenceDocumentAccess,
  type ReferenceDocumentOwner,
  type ReferenceDocumentOwnerRecord,
  type ReferenceDocumentOwnersApi,
  type ReferenceDocumentOwnerSource,
} from '@decabill/documents-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';

/** What reference documents belong to, asked from whoever keeps the records. */
@Injectable()
export class ReferenceDocumentOwnersService {
  constructor(
    private readonly registrations: Registrations,
    @Optional() @Inject(REFERENCE_OWNER_SOURCES) private readonly application?: ReferenceDocumentOwnersApi,
  ) {}

  /** Refuses the request when the person may not see the record. */
  async getOwner(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    access: ReferenceDocumentAccess,
  ): Promise<ReferenceDocumentOwnerRecord> {
    const source = this.findSource(ownerType);

    if (!source) throw new NotFoundException('Record not found');

    return await source.getOwner(ownerId, access);
  }

  /** Documents of records that nobody knows stay. */
  async isLocked(ownerType: ReferenceDocumentOwner, ownerId: string): Promise<boolean> {
    return (await this.findSource(ownerType)?.isLocked(ownerId)) ?? true;
  }

  private findSource(ownerType: ReferenceDocumentOwner): ReferenceDocumentOwnerSource | null {
    return (
      [
        ...(this.application?.listOwnerSources() ?? []),
        ...this.registrations.contributions(REFERENCE_DOCUMENT_OWNERS).map(({ value }) => value),
      ].find((source) => source.ownerType === ownerType) ?? null
    );
  }
}
