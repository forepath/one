import type { EmployeeProfileResponse, EmployeesApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import { toEmployeeProfile } from '../utils/employee-profile-answers.utils';

/** What employees see of their own record, and what other areas read. */
@Injectable()
export class EmployeeProfilesService implements EmployeesApi<EntityManager> {
  constructor(private readonly profiles: EmployeeProfilesRepository) {}

  async findByUserId(userId: string, manager?: EntityManager): Promise<EmployeeProfileEntity | null> {
    return await this.profiles.findByUserId(userId, manager);
  }

  async findOwn(userId: string): Promise<EmployeeProfileResponse<Date> | null> {
    const profile = await this.profiles.findByUserId(userId);

    return profile && toEmployeeProfile(profile);
  }
}
