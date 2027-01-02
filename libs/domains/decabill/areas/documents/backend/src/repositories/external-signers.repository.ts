import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ExternalSignerEntity } from '../entities/external-signer.entity';
import { normalizeSignerEmail } from '../utils/document-signing.utils';

/** Identities of signers without an account (one per normalized email and tenant; they own a signer key). */
@Injectable()
export class ExternalSignersRepository {
  constructor(@InjectRepository(ExternalSignerEntity) private readonly repository: Repository<ExternalSignerEntity>) {}

  async findById(id: string): Promise<ExternalSignerEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getTenantIdOrDefault() } });
  }

  /** Identity of an email address; created on first use (a concurrent insert is settled by the unique index). */
  async getOrCreate(email: string, name: string): Promise<ExternalSignerEntity> {
    const tenantId = getTenantIdOrDefault();
    const normalized = normalizeSignerEmail(email);
    const existing = await this.repository.findOne({ where: { tenantId, email: normalized } });

    if (existing) {
      if (name.trim() && existing.name !== name.trim()) {
        existing.name = name.trim().slice(0, 200);

        return await this.repository.save(existing);
      }

      return existing;
    }

    try {
      return await this.repository.save(
        this.repository.create({ tenantId, email: normalized, name: name.trim().slice(0, 200) || normalized }),
      );
    } catch (error) {
      const raced = await this.repository.findOne({ where: { tenantId, email: normalized } });

      if (raced) {
        return raced;
      }

      throw error;
    }
  }
}
