import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { InterconnectUlaEntity } from '../entities/interconnect-ula.entity';

@Injectable()
export class InterconnectUlaRepository {
  constructor(
    @InjectRepository(InterconnectUlaEntity)
    private readonly repository: Repository<InterconnectUlaEntity>,
  ) {}

  async findPrefix(): Promise<string | null> {
    const row = await this.repository.findOne({ where: { tenantId: getRequiredTenantId() } });

    return row?.prefix ?? null;
  }

  /**
   * The tenant's ULA /48: stored once, the first caller wins (concurrent callers get the stored prefix, never their
   * own candidate).
   */
  async ensurePrefix(candidate: string): Promise<string> {
    const tenantId = getRequiredTenantId();

    await this.repository
      .createQueryBuilder()
      .insert()
      .into(InterconnectUlaEntity)
      .values({ tenantId, prefix: candidate })
      .orIgnore()
      .execute();

    const row = await this.repository.findOne({ where: { tenantId } });

    return row?.prefix ?? candidate;
  }
}
