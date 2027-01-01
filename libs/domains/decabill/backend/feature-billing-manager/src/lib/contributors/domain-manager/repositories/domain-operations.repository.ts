import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { isUniqueConstraintViolation } from '../../../utils/postgres-unique-violation.util';
import type { DomainOperationKind, DomainOperationStatus } from '../constants/domain-manager.constants';
import { DomainOperationEntity } from '../entities/domain-operation.entity';
import type { DomainEntity } from '../entities/domain.entity';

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
  async findOpen(domainId: string): Promise<DomainOperationEntity[]> {
    return await this.repository.find({
      where: { domainId, status: In(['sending', 'waiting', 'unclear']) },
      order: { createdAt: 'ASC' },
    });
  }

  async hasOpen(domainId: string): Promise<boolean> {
    return (await this.findOpen(domainId)).length > 0;
  }

  async findByDomain(domainId: string): Promise<DomainOperationEntity[]> {
    return await this.repository.find({ where: { domainId }, order: { createdAt: 'DESC' }, take: 50 });
  }
}
