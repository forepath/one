import { normalizeNotificationRoute } from '@decabill/notifications-api';
import { type CustomerReferenceItem, REFERENCE_FILES, type ReferenceFilesApi } from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { CUSTOMER_REFERENCE_VERSION } from '../../constants/profile-versions.constants';
import type { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { referenceKey } from '../../utils/reference-details.utils';
import { ProfileContributionsService } from '../profile-contributions.service';

/** Builds the answers about references, with their files and whether a final document uses them. */
@Injectable()
export class ReferenceAnswersService {
  constructor(
    private readonly contributions: ProfileContributionsService,
    @Inject(REFERENCE_FILES) private readonly files: ReferenceFilesApi<EntityManager>,
  ) {}

  async toItems(references: readonly CustomerReferenceEntity[]): Promise<CustomerReferenceItem<Date>[]> {
    if (references.length === 0) return [];

    const files = await this.files.listFiles(references.map(({ id }) => id));
    const used = new Map<string, ReadonlySet<string>>();

    for (const userId of new Set(references.map((reference) => reference.userId))) {
      const ofCustomer = references.filter((reference) => reference.userId === userId);

      used.set(userId, new Set((await this.contributions.listUsedReferences(userId, ofCustomer)).map(referenceKey)));
    }

    return references.map((reference) => {
      const inUse = used.get(reference.userId)?.has(referenceKey(reference)) ?? false;

      return {
        id: reference.id,
        userId: reference.userId,
        kind: reference.kind,
        value: reference.value,
        issuedOn: reference.issuedOn ?? null,
        validUntil: reference.validUntil ?? null,
        label: reference.label ?? null,
        notificationRoute: normalizeNotificationRoute(reference.notificationRoute),
        createdByAdmin: reference.createdByAdmin,
        inUse,
        documents: files
          .filter(({ ownerId }) => ownerId === reference.id)
          .map((file) => ({
            id: file.id,
            ownerType: 'customer_reference',
            ownerId: file.ownerId,
            fileName: file.fileName,
            contentType: file.contentType,
            byteSize: file.byteSize,
            caption: file.caption,
            uploadedByAdmin: file.uploadedByAdmin,
            deletable: !inUse,
            createdAt: file.createdAt,
          })),
        version: CUSTOMER_REFERENCE_VERSION.of(reference),
        createdAt: reference.createdAt,
        updatedAt: reference.updatedAt,
      };
    });
  }
}
