import type { CustomerPaymentPatch, CustomersApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { CUSTOMER_PROFILE_VERSION } from '../constants/profile-versions.constants';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { isProfileComplete } from '../utils/profile-fields.utils';

/** What others read of customers. Emails need it too, so it must not announce anything itself. */
@Injectable()
export class CustomersService implements CustomersApi<EntityManager> {
  constructor(private readonly profiles: CustomerProfilesRepository) {}

  async findByUserId(userId: string, manager?: EntityManager): Promise<CustomerProfileEntity | null> {
    return await this.profiles.findByUserId(userId, manager);
  }

  async listByUserIds(userIds: readonly string[], manager?: EntityManager): Promise<CustomerProfileEntity[]> {
    return await this.profiles.listByUserIds(userIds, manager);
  }

  async getById(id: string, manager?: EntityManager): Promise<CustomerProfileEntity> {
    return await this.profiles.getById(id, manager);
  }

  async countAll(): Promise<number> {
    return await this.profiles.countAll();
  }

  versionOf(profile: CustomerProfileEntity): string {
    return CUSTOMER_PROFILE_VERSION.of(profile);
  }

  isProfileComplete(profile: Parameters<typeof isProfileComplete>[0]): boolean {
    return isProfileComplete(profile);
  }

  async updatePayment(id: string, payment: CustomerPaymentPatch): Promise<CustomerProfileEntity> {
    return await this.profiles.update(id, payment);
  }
}
