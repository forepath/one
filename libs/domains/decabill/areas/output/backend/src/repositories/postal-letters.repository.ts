import type { DeliverableDocumentType } from '@decabill/output-api';
import type { PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { PostalLetterEntity } from '../entities/postal-letter.entity';

@Injectable()
export class PostalLettersRepository {
  constructor(
    @InjectRepository(PostalLetterEntity)
    private readonly repository: Repository<PostalLetterEntity>,
  ) {}

  async create(dto: Partial<PostalLetterEntity>): Promise<PostalLetterEntity> {
    return await this.repository.save(this.repository.create(dto));
  }

  /**
   * Webhook lookup: provider events carry no tenant, so the letter is resolved by its provider id across tenants. The
   * caller verifies the event signature with the resolved tenant's signing key before trusting anything else in it.
   */
  async findByProviderExternalId(provider: string, externalId: string): Promise<PostalLetterEntity | null> {
    return await this.repository.findOne({ where: { provider, externalId } });
  }

  /** Letter already submitted for this delivery claim (spool retries must not post it twice). */
  async findByDocumentClaim(
    documentType: DeliverableDocumentType,
    documentId: string,
    claimedAt: Date,
  ): Promise<PostalLetterEntity | null> {
    return await this.repository.findOne({
      where: { tenantId: getRequiredTenantId(), documentType, documentId, claimedAt },
    });
  }

  /** Letters of the current tenant per status (one query; OTEL gauges). */
  async countByStatus(): Promise<Record<string, number>> {
    const rows = await this.repository
      .createQueryBuilder('letter')
      .select('letter.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('letter.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .groupBy('letter.status')
      .getRawMany<{ status: string; count: string }>();

    return Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
  }

  /** Moves a letter from `from` to `to` only while it is still in `from` (concurrent webhook deliveries apply once). */
  async transitionStatus(
    id: string,
    from: PostalLetterStatus,
    to: PostalLetterStatus,
    reason: string | null,
  ): Promise<boolean> {
    const result = await this.repository.update({ id, status: from }, { status: to, statusReason: reason });

    return (result.affected ?? 0) === 1;
  }
}
