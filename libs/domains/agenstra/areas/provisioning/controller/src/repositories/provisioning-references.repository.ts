import type { ProvisionedServerRecord } from '@agenstra/provisioning-api';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ProvisioningReferenceEntity } from '../entities/provisioning-reference.entity';

@Injectable()
export class ProvisioningReferencesRepository {
  constructor(
    @InjectRepository(ProvisioningReferenceEntity)
    private readonly repository: Repository<ProvisioningReferenceEntity>,
  ) {}

  async findByClientId(clientId: string): Promise<ProvisioningReferenceEntity | null> {
    return await this.repository.findOne({ where: { clientId } });
  }

  async create(reference: Omit<ProvisionedServerRecord, 'id'>): Promise<ProvisioningReferenceEntity> {
    return await this.repository.save(this.repository.create(reference));
  }

  /** Throws `NotFoundException`. */
  async update(
    id: string,
    changes: Partial<Pick<ProvisionedServerRecord, 'serverName' | 'publicIp' | 'privateIp'>>,
  ): Promise<void> {
    const exists = await this.repository.existsBy({ id });

    if (!exists) throw new NotFoundException(`Provisioning reference with id '${id}' not found`);

    await this.repository.update(id, changes);
  }
}
