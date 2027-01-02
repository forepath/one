import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { DocumentSignatureEntity } from '../entities/document-signature.entity';

/** Signature evidence (one row per signing party; immutable once written). */
@Injectable()
export class DocumentSignaturesRepository {
  constructor(
    @InjectRepository(DocumentSignatureEntity) private readonly repository: Repository<DocumentSignatureEntity>,
  ) {}

  async listForDocument(documentId: string): Promise<DocumentSignatureEntity[]> {
    return await this.repository.find({
      where: { tenantId: getTenantIdOrDefault(), documentId },
      order: { signedAt: 'ASC' },
    });
  }

  async findByParty(partyId: string): Promise<DocumentSignatureEntity | null> {
    return await this.repository.findOne({ where: { tenantId: getTenantIdOrDefault(), partyId } });
  }
}
