import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import type { InterconnectChangeStatus } from '../constants/interconnect.constants';
import { InterconnectChangeEntity } from '../entities/interconnect-change.entity';

@Injectable()
export class InterconnectChangesRepository {
  constructor(
    @InjectRepository(InterconnectChangeEntity)
    private readonly repository: Repository<InterconnectChangeEntity>,
  ) {}

  async create(params: {
    networkId: string | null;
    memberId: string | null;
    kind: string;
    details: Record<string, unknown>;
    actorUserId: string | null;
    asAdmin: boolean;
    status?: InterconnectChangeStatus;
  }): Promise<InterconnectChangeEntity> {
    return await this.repository.save(
      this.repository.create({
        tenantId: getRequiredTenantId(),
        networkId: params.networkId,
        memberId: params.memberId,
        kind: params.kind.slice(0, 48),
        status: params.status ?? 'pending',
        details: params.details,
        nmChangeId: null,
        actorUserId: params.actorUserId,
        asAdmin: params.asAdmin,
        error: null,
      }),
    );
  }

  async transitionStatus(
    id: string,
    from: readonly InterconnectChangeStatus[],
    status: InterconnectChangeStatus,
    extra: { error?: string | null; nmChangeId?: string | null } = {},
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: In([...from]) },
      {
        status,
        ...(extra.error !== undefined ? { error: extra.error ? extra.error.slice(0, 300) : null } : {}),
        ...(extra.nmChangeId !== undefined ? { nmChangeId: extra.nmChangeId } : {}),
      },
    );

    return (result.affected ?? 0) > 0;
  }

  async findRecentByNetworkId(networkId: string, limit = 50): Promise<InterconnectChangeEntity[]> {
    return await this.repository.find({
      where: { networkId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      take: Math.max(1, Math.min(200, limit)),
    });
  }

  async findRecentByMemberIds(memberIds: readonly string[], limit = 20): Promise<InterconnectChangeEntity[]> {
    if (memberIds.length === 0) return [];

    return await this.repository.find({
      where: { memberId: In([...memberIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      take: Math.max(1, Math.min(200, limit)),
    });
  }

  /** Retention over the whole tenant; pending changes are kept. */
  async deleteFinishedOlderThan(before: Date): Promise<void> {
    await this.repository.delete({
      tenantId: getRequiredTenantId(),
      createdAt: LessThan(before),
      status: In(['applied', 'rolled_back', 'failed']),
    });
  }
}
