import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';

import { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';

export type InterconnectNetworkCreate = Pick<
  InterconnectNetworkEntity,
  'userId' | 'name' | 'ipv4Cidr' | 'ipv6Cidr' | 'mode' | 'defaultTransport' | 'defaultPolicy'
> &
  Partial<Pick<InterconnectNetworkEntity, 'id' | 'description' | 'mtu' | 'asn' | 'ospfArea' | 'bfd'>>;

@Injectable()
export class InterconnectNetworksRepository {
  constructor(
    @InjectRepository(InterconnectNetworkEntity)
    private readonly repository: Repository<InterconnectNetworkEntity>,
  ) {}

  async findById(id: string): Promise<InterconnectNetworkEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  /** Ownership-checked lookup (customer endpoints). */
  async findByIdAndUserId(id: string, userId: string): Promise<InterconnectNetworkEntity | null> {
    return await this.repository.findOne({ where: { id, userId, tenantId: getRequiredTenantId() } });
  }

  async findByIds(ids: readonly string[]): Promise<InterconnectNetworkEntity[]> {
    if (ids.length === 0) return [];

    return await this.repository.find({ where: { id: In([...ids]), tenantId: getRequiredTenantId() } });
  }

  async findByUserId(userId: string): Promise<InterconnectNetworkEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC' },
    });
  }

  async findByUserIdAndName(userId: string, name: string): Promise<InterconnectNetworkEntity | null> {
    return await this.repository.findOne({ where: { userId, name, tenantId: getRequiredTenantId() } });
  }

  async countByUserId(userId: string): Promise<number> {
    return await this.repository.count({ where: { userId, tenantId: getRequiredTenantId() } });
  }

  /** Admin list across customers (newest first), optionally of one owner or matching a name. */
  async findPage(params: {
    userId?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: InterconnectNetworkEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('network')
      .where('network.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (params.userId) {
      qb.andWhere('network.user_id = :userId', { userId: params.userId });
    }

    if (params.search?.trim()) {
      qb.andWhere('network.name ILIKE :search', { search: `%${escapeLike(params.search.trim())}%` });
    }

    const [rows, total] = await qb
      .orderBy('network.created_at', 'DESC')
      .take(Math.max(1, Math.min(200, params.limit)))
      .skip(Math.max(0, params.offset))
      .getManyAndCount();

    return { rows, total };
  }

  /** Overlay ranges of every network of the tenant (allocation avoids all of them, so peerings never overlap). */
  async findAllCidrs(): Promise<{ id: string; userId: string; ipv4Cidr: string; ipv6Cidr: string | null }[]> {
    return await this.repository.find({
      select: { id: true, userId: true, ipv4Cidr: true, ipv6Cidr: true },
      where: { tenantId: getRequiredTenantId() },
    });
  }

  /** ASNs in use (dynamic networks). */
  async findUsedAsns(): Promise<number[]> {
    const rows = await this.repository.find({
      select: { asn: true },
      where: { tenantId: getRequiredTenantId(), asn: Not(IsNull()) },
    });

    return rows.map((row) => row.asn).filter((asn): asn is number => asn !== null);
  }

  build(params: InterconnectNetworkCreate): InterconnectNetworkEntity {
    return this.repository.create({
      ...(params.id ? { id: params.id } : {}),
      tenantId: getRequiredTenantId(),
      userId: params.userId,
      name: params.name,
      description: params.description ?? '',
      ipv4Cidr: params.ipv4Cidr,
      ipv6Cidr: params.ipv6Cidr,
      mode: params.mode,
      defaultTransport: params.defaultTransport,
      mtu: params.mtu ?? null,
      defaultPolicy: params.defaultPolicy,
      asn: params.asn ?? null,
      ospfArea: params.ospfArea ?? '0.0.0.0',
      bfd: params.bfd ?? false,
    });
  }

  async save(entity: InterconnectNetworkEntity): Promise<InterconnectNetworkEntity> {
    return await this.repository.save(entity);
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
