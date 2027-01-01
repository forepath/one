import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';

import type { InterconnectPeeringStatus } from '../constants/interconnect.constants';
import { InterconnectPeeringEntity } from '../entities/interconnect-peering.entity';

@Injectable()
export class InterconnectPeeringsRepository {
  constructor(
    @InjectRepository(InterconnectPeeringEntity)
    private readonly repository: Repository<InterconnectPeeringEntity>,
  ) {}

  async findById(id: string): Promise<InterconnectPeeringEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  /** Peerings where the network is side A or side B (newest first). */
  async findByNetworkId(networkId: string): Promise<InterconnectPeeringEntity[]> {
    const tenantId = getRequiredTenantId();

    return await this.repository.find({
      where: [
        { networkAId: networkId, tenantId },
        { networkBId: networkId, tenantId },
      ],
      order: { createdAt: 'DESC' },
    });
  }

  async findByNetworkIdAndId(networkId: string, id: string): Promise<InterconnectPeeringEntity | null> {
    const tenantId = getRequiredTenantId();

    return await this.repository.findOne({
      where: [
        { id, networkAId: networkId, tenantId },
        { id, networkBId: networkId, tenantId },
      ],
    });
  }

  /** Active peerings of any of the networks (desired host state of gateways). */
  async findActiveByNetworkIds(networkIds: readonly string[]): Promise<InterconnectPeeringEntity[]> {
    if (networkIds.length === 0) return [];

    const tenantId = getRequiredTenantId();
    const ids = In([...networkIds]);

    return await this.repository.find({
      where: [
        { networkAId: ids, tenantId, status: 'active' },
        { networkBId: ids, tenantId, status: 'active' },
      ],
    });
  }

  /** Pending invitation by the SHA-256 hash of its token (expiry is checked by the caller). */
  async findPendingByTokenHash(tokenHash: string): Promise<InterconnectPeeringEntity | null> {
    if (!/^[a-f0-9]{64}$/.test(tokenHash)) return null;

    return await this.repository.findOne({ where: { tokenHash, status: 'pending', tenantId: getRequiredTenantId() } });
  }

  /** Pending and active peerings of a network (limit check). */
  async countOpenByNetworkId(networkId: string): Promise<number> {
    const tenantId = getRequiredTenantId();
    const open = In(['pending', 'active']);

    return await this.repository.count({
      where: [
        { networkAId: networkId, tenantId, status: open },
        { networkBId: networkId, tenantId, status: open },
      ],
    });
  }

  async findExpiredPending(now: Date): Promise<InterconnectPeeringEntity[]> {
    return await this.repository.find({
      where: { status: 'pending', expiresAt: LessThan(now), tenantId: getRequiredTenantId() },
    });
  }

  build(params: {
    networkAId: string;
    gatewayAMemberId: string | null;
    tokenHash: string;
    expiresAt: Date;
    prefixesA: string[];
    createdByUserId: string;
  }): InterconnectPeeringEntity {
    return this.repository.create({
      tenantId: getRequiredTenantId(),
      networkAId: params.networkAId,
      networkBId: null,
      gatewayAMemberId: params.gatewayAMemberId,
      gatewayBMemberId: null,
      tokenHash: params.tokenHash,
      expiresAt: params.expiresAt,
      status: 'pending',
      prefixesA: params.prefixesA,
      prefixesB: [],
      pendingPrefixesA: null,
      pendingPrefixesB: null,
      linkId: null,
      createdByUserId: params.createdByUserId,
      acceptedByUserId: null,
    });
  }

  async save(entity: InterconnectPeeringEntity): Promise<InterconnectPeeringEntity> {
    return await this.repository.save(entity);
  }

  /**
   * Accepts a pending invitation atomically (single use: only one caller wins, the token hash is cleared).
   * Returns whether this call accepted it.
   */
  async accept(
    id: string,
    params: { networkBId: string; gatewayBMemberId: string; prefixesB: string[]; acceptedByUserId: string },
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: 'pending' },
      {
        status: 'active',
        tokenHash: null,
        networkBId: params.networkBId,
        gatewayBMemberId: params.gatewayBMemberId,
        prefixesB: params.prefixesB,
        acceptedByUserId: params.acceptedByUserId,
      },
    );

    return (result.affected ?? 0) > 0;
  }

  async transitionStatus(
    id: string,
    from: readonly InterconnectPeeringStatus[],
    status: InterconnectPeeringStatus,
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: In([...from]) },
      { status, ...(status !== 'active' ? { tokenHash: null } : {}) },
    );

    return (result.affected ?? 0) > 0;
  }

  /** Updates effective / pending prefixes of an open peering; false when it is no longer pending or active. */
  async updatePrefixes(
    id: string,
    patch: Partial<
      Pick<InterconnectPeeringEntity, 'prefixesA' | 'prefixesB' | 'pendingPrefixesA' | 'pendingPrefixesB'>
    >,
  ): Promise<boolean> {
    const result = await this.repository.update(
      { id, tenantId: getRequiredTenantId(), status: In(['pending', 'active']) },
      patch as Parameters<Repository<InterconnectPeeringEntity>['update']>[1],
    );

    return (result.affected ?? 0) > 0;
  }

  async setLinkId(id: string, linkId: string | null): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, { linkId });
  }
}
