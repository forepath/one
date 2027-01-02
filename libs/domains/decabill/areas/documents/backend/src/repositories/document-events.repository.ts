import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { DocumentEventEntity } from '../entities/document-event.entity';
import type { DocumentEventInput } from '../types/document-events.types';

/** Append-only document log (no update or delete). */
@Injectable()
export class DocumentEventsRepository {
  constructor(@InjectRepository(DocumentEventEntity) private readonly repository: Repository<DocumentEventEntity>) {}

  async append(input: DocumentEventInput, manager?: EntityManager): Promise<DocumentEventEntity> {
    const repository = manager ? manager.getRepository(DocumentEventEntity) : this.repository;

    return await repository.save(
      repository.create({
        tenantId: getTenantIdOrDefault(),
        documentId: input.documentId,
        type: input.type,
        partyId: input.partyId ?? null,
        actorUserId: input.actorUserId ?? null,
        ipAddress: input.ipAddress?.slice(0, 64) ?? null,
        userAgent: input.userAgent?.slice(0, 512) ?? null,
        details: input.details ?? null,
      }),
    );
  }

  async listForDocument(documentId: string): Promise<DocumentEventEntity[]> {
    return await this.repository.find({
      where: { tenantId: getTenantIdOrDefault(), documentId },
      order: { createdAt: 'ASC' },
    });
  }
}
