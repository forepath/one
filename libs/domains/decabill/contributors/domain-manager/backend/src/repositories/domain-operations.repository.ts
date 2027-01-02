import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { DomainOperationEntity } from '../entities/domain-operation.entity';
import type { DomainEntity } from '../entities/domain.entity';
import type { DomainOperationKind, DomainOperationStatus } from '../types/domain-manager.types';

@Injectable()
export class DomainOperationsRepository {
  constructor(
    @InjectRepository(DomainOperationEntity)
    private readonly repository: Repository<DomainOperationEntity>,
  ) {}

  /**
   * Books an operation before it is sent. Null when the same one was sent already; a refused one may be sent again.
   */
  async begin(
    domain: DomainEntity,
    kind: DomainOperationKind,
    dedupeKey: string,
    actorUserId: string | null,
  ): Promise<DomainOperationEntity | null> {
    const existing = await this.repository.findOne({ where: { domainId: domain.id, dedupeKey } });

    if (existing) {
      const again = await this.repository.update(
        { id: existing.id, status: 'failed' },
        { status: 'sending', errorCode: null, actorUserId, attempts: existing.attempts + 1 },
      );

      return again.affected
        ? { ...existing, status: 'sending', errorCode: null, actorUserId, attempts: existing.attempts + 1 }
        : null;
    }

    try {
      return await this.repository.save(
        this.repository.create({
          tenantId: domain.tenantId,
          domainId: domain.id,
          kind,
          dedupeKey,
          status: 'sending',
          actorUserId,
          attempts: 1,
        }),
      );
    } catch (error) {
      if (isUniqueConstraintViolation(error)) return null;

      throw error;
    }
  }

  async finish(id: string, status: DomainOperationStatus, errorCode: string | null = null): Promise<void> {
    await this.repository.update({ id }, { status, errorCode });
  }

  /** Sent or possibly sent, without a known result. */
  async listOpen(domainId: string): Promise<DomainOperationEntity[]> {
    return await this.repository.find({
      where: { domainId, status: In(['sending', 'waiting', 'unclear']) },
      order: { createdAt: 'ASC' },
    });
  }

  async hasOpen(domainId: string): Promise<boolean> {
    return (await this.listOpen(domainId)).length > 0;
  }

  async listByDomain(domainId: string): Promise<DomainOperationEntity[]> {
    return await this.repository.find({ where: { domainId }, order: { createdAt: 'DESC' }, take: 50 });
  }
}
