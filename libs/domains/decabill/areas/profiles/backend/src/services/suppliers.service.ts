import type { SuppliersApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { SupplierProfileEntity } from '../entities/supplier-profile.entity';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';

/** What others read of suppliers. */
@Injectable()
export class SuppliersService implements SuppliersApi<EntityManager> {
  constructor(private readonly profiles: SupplierProfilesRepository) {}

  async findInAnyTenant(id: string, manager?: EntityManager): Promise<SupplierProfileEntity | null> {
    return await this.profiles.findInAnyTenant(id, manager);
  }

  async getById(id: string, manager?: EntityManager): Promise<SupplierProfileEntity> {
    return await this.profiles.getById(id, manager);
  }

  async countAll(): Promise<number> {
    return await this.profiles.countAll();
  }
}
