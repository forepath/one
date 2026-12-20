import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, IsNull, Repository } from 'typeorm';

import { SigningKeyKind, SigningKeyOwnerType } from '../constants/signing.constants';
import { SigningKeyEntity } from '../entities/signing-key.entity';

/** Signing keys of the tenant PKI. All lookups are scoped by tenant. */
@Injectable()
export class SigningKeysRepository {
  constructor(@InjectRepository(SigningKeyEntity) private readonly repository: Repository<SigningKeyEntity>) {}

  async findActive(
    tenantId: string,
    kind: SigningKeyKind,
    ownerType: SigningKeyOwnerType,
    ownerId: string | null,
  ): Promise<SigningKeyEntity | null> {
    return await this.repository.findOne({
      where: { tenantId, kind, ownerType, ownerId: ownerId ?? IsNull(), retiredAt: IsNull() },
    });
  }

  async findById(tenantId: string, id: string): Promise<SigningKeyEntity | null> {
    return await this.repository.findOne({ where: { tenantId, id } });
  }

  async findByFingerprint(tenantId: string, fingerprint: string): Promise<SigningKeyEntity | null> {
    return await this.repository.findOne({ where: { tenantId, fingerprint } });
  }

  /** Every root certificate of the tenant (active and retired), newest first. */
  async findTenantCas(tenantId: string): Promise<SigningKeyEntity[]> {
    return await this.repository.find({
      where: { tenantId, kind: SigningKeyKind.TENANT_CA },
      order: { createdAt: 'DESC' },
    });
  }

  async list(
    tenantId: string,
    filter: { kind?: SigningKeyKind; ownerType?: SigningKeyOwnerType; ownerId?: string; search?: string },
    limit: number,
    offset: number,
  ): Promise<{ items: SigningKeyEntity[]; total: number }> {
    const qb = this.repository.createQueryBuilder('key').where('key.tenant_id = :tenantId', { tenantId });

    if (filter.kind) qb.andWhere('key.kind = :kind', { kind: filter.kind });

    if (filter.ownerType) qb.andWhere('key.owner_type = :ownerType', { ownerType: filter.ownerType });

    if (filter.ownerId) qb.andWhere('key.owner_id = :ownerId', { ownerId: filter.ownerId });

    const search = filter.search?.trim();

    if (search) {
      // Subject name, fingerprint or certificate serial (case-insensitive; LIKE wildcards in the input are literal).
      const pattern = `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

      qb.andWhere(
        new Brackets((where) => {
          where
            .where('key.subject_name ILIKE :pattern', { pattern })
            .orWhere('key.fingerprint ILIKE :pattern', { pattern })
            .orWhere('key.certificate_serial ILIKE :pattern', { pattern });
        }),
      );
    }

    const [items, total] = await qb.orderBy('key.created_at', 'DESC').take(limit).skip(offset).getManyAndCount();

    return { items, total };
  }

  async create(row: Omit<SigningKeyEntity, 'id' | 'createdAt' | 'retiredAt'>): Promise<SigningKeyEntity> {
    return await this.repository.save(this.repository.create({ ...row, retiredAt: null }));
  }

  async retire(id: string, at = new Date()): Promise<void> {
    await this.repository.update({ id, retiredAt: IsNull() }, { retiredAt: at });
  }
}
