import type { ReferenceFile, ReferenceFilesApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { ReferenceDocumentOwner } from '../../constants/customer-reference.constants';
import { ReferenceDocumentEntity } from '../../entities/reference-document.entity';

const ownerType = ReferenceDocumentOwner.CUSTOMER_REFERENCE;

/** Files of references are still here, because supplier invoices have the same kind. */
@Injectable()
export class ReferenceFilesService implements ReferenceFilesApi<EntityManager> {
  constructor(@InjectRepository(ReferenceDocumentEntity) private readonly files: Repository<ReferenceDocumentEntity>) {}

  async listFiles(referenceIds: readonly string[]): Promise<ReferenceFile[]> {
    const rows = await this.files.find({
      where: { ownerType, ownerId: In([...referenceIds]) },
      order: { createdAt: 'ASC' },
    });

    return rows.map(({ id, ownerId, fileName, contentType, byteSize, caption, uploadedByAdmin, createdAt }) => ({
      id,
      ownerId,
      fileName,
      contentType,
      byteSize: Number(byteSize),
      caption: caption ?? null,
      uploadedByAdmin,
      createdAt,
    }));
  }

  async deleteFiles(referenceId: string, manager: EntityManager): Promise<void> {
    await manager.getRepository(ReferenceDocumentEntity).delete({ ownerType, ownerId: referenceId });
  }
}
