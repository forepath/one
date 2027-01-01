import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import type { InterconnectLinkStatus } from '../constants/interconnect.constants';
import { InterconnectLinkEntity } from '../entities/interconnect-link.entity';

export type InterconnectLinkCreate = Pick<
  InterconnectLinkEntity,
  'networkId' | 'memberAId' | 'memberBId' | 'transport' | 'underlay' | 'interfaceName'
> &
  Partial<
    Pick<
      InterconnectLinkEntity,
      | 'id'
      | 'peeringId'
      | 'endpointA'
      | 'endpointB'
      | 'portA'
      | 'portB'
      | 'vni'
      | 'greKey'
      | 'pskEnabled'
      | 'transportPinned'
      | 'underlayPinned'
      | 'endpointPinA'
      | 'endpointPinB'
      | 'pskGeneration'
    >
  >;

@Injectable()
export class InterconnectLinksRepository {
  constructor(
    @InjectRepository(InterconnectLinkEntity)
    private readonly repository: Repository<InterconnectLinkEntity>,
  ) {}

  async findById(id: string): Promise<InterconnectLinkEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIdAndNetworkId(id: string, networkId: string): Promise<InterconnectLinkEntity | null> {
    return await this.repository.findOne({ where: { id, networkId, tenantId: getRequiredTenantId() } });
  }

  /** Links of a network (without peering links of other networks that end in it; see {@link findByMemberIds}). */
  async findByNetworkId(networkId: string): Promise<InterconnectLinkEntity[]> {
    return await this.repository.find({
      where: { networkId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByNetworkIds(networkIds: readonly string[]): Promise<InterconnectLinkEntity[]> {
    if (networkIds.length === 0) return [];

    return await this.repository.find({
      where: { networkId: In([...networkIds]), tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  /** Every link that ends in one of the members (either side; peering links included). */
  async findByMemberIds(memberIds: readonly string[]): Promise<InterconnectLinkEntity[]> {
    if (memberIds.length === 0) return [];

    const tenantId = getRequiredTenantId();
    const ids = In([...memberIds]);

    return await this.repository.find({
      where: [
        { memberAId: ids, tenantId },
        { memberBId: ids, tenantId },
      ],
      order: { createdAt: 'ASC' },
    });
  }

  async findByPeeringId(peeringId: string): Promise<InterconnectLinkEntity[]> {
    return await this.repository.find({ where: { peeringId, tenantId: getRequiredTenantId() } });
  }

  async countByMemberId(memberId: string): Promise<number> {
    const tenantId = getRequiredTenantId();

    return await this.repository.count({
      where: [
        { memberAId: memberId, tenantId },
        { memberBId: memberId, tenantId },
      ],
    });
  }

  build(params: InterconnectLinkCreate): InterconnectLinkEntity {
    return this.repository.create({
      ...(params.id ? { id: params.id } : {}),
      tenantId: getRequiredTenantId(),
      networkId: params.networkId,
      peeringId: params.peeringId ?? null,
      memberAId: params.memberAId,
      memberBId: params.memberBId,
      transport: params.transport,
      underlay: params.underlay,
      endpointA: params.endpointA ?? null,
      endpointB: params.endpointB ?? null,
      portA: params.portA ?? null,
      portB: params.portB ?? null,
      interfaceName: params.interfaceName,
      vni: params.vni ?? null,
      greKey: params.greKey ?? null,
      pskEnabled: params.pskEnabled ?? false,
      transportPinned: params.transportPinned ?? false,
      underlayPinned: params.underlayPinned ?? false,
      endpointPinA: params.endpointPinA ?? null,
      endpointPinB: params.endpointPinB ?? null,
      pskGeneration: params.pskGeneration ?? (params.pskEnabled ? 1 : 0),
      pskAppliedA: 0,
      pskAppliedB: 0,
      status: 'pending',
      lastHandshakeAt: null,
      rxBytes: 0,
      txBytes: 0,
      lastCollectedAt: null,
    });
  }

  async save(entity: InterconnectLinkEntity): Promise<InterconnectLinkEntity> {
    return await this.repository.save(entity);
  }

  async saveMany(entities: InterconnectLinkEntity[]): Promise<void> {
    if (entities.length > 0) {
      await this.repository.save(entities);
    }
  }

  /** Collected state of a link. Returns the previous status (link up / down events on change only). */
  async updateHealth(
    id: string,
    patch: {
      status: InterconnectLinkStatus;
      lastHandshakeAt?: Date | null;
      rxBytes?: number;
      txBytes?: number;
      lastCollectedAt: Date;
    },
  ): Promise<InterconnectLinkStatus | null> {
    const tenantId = getRequiredTenantId();
    const existing = await this.repository.findOne({ select: { id: true, status: true }, where: { id, tenantId } });

    if (!existing) return null;

    await this.repository.update(
      { id, tenantId },
      {
        status: patch.status,
        lastCollectedAt: patch.lastCollectedAt,
        ...(patch.lastHandshakeAt !== undefined ? { lastHandshakeAt: patch.lastHandshakeAt } : {}),
        ...(patch.rxBytes !== undefined ? { rxBytes: patch.rxBytes } : {}),
        ...(patch.txBytes !== undefined ? { txBytes: patch.txBytes } : {}),
      },
    );

    return existing.status;
  }

  /** Records the pre-shared key generation one end applied (never lowers it). */
  async markPskApplied(id: string, side: 'a' | 'b', generation: number): Promise<void> {
    const column = side === 'a' ? 'pskAppliedA' : 'pskAppliedB';

    await this.repository
      .createQueryBuilder()
      .update(InterconnectLinkEntity)
      .set({ [column]: generation })
      .where('id = :id AND tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
      .andWhere(`${side === 'a' ? 'psk_applied_a' : 'psk_applied_b'} < :generation`, { generation })
      .execute();
  }

  /** Starts a new pre-shared key generation for both ends (rotation, lost key). Returns the new generation. */
  async bumpPskGeneration(id: string): Promise<number> {
    const tenantId = getRequiredTenantId();

    await this.repository.increment({ id, tenantId }, 'pskGeneration', 1);

    const row = await this.repository.findOne({ select: { id: true, pskGeneration: true }, where: { id, tenantId } });

    return row?.pskGeneration ?? 0;
  }

  async deleteByIds(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;

    await this.repository.delete({ id: In([...ids]), tenantId: getRequiredTenantId() });
  }

  async deleteByPeeringId(peeringId: string): Promise<void> {
    await this.repository.delete({ peeringId, tenantId: getRequiredTenantId() });
  }
}
