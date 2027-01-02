import type { ProfileLanguagesApi } from '@decabill/platform-api';
import { Injectable } from '@nestjs/common';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';

/** Tells the platform which languages people have chosen. */
@Injectable()
export class ProfileLanguagesService implements ProfileLanguagesApi {
  constructor(
    private readonly customers: CustomerProfilesRepository,
    private readonly employees: EmployeeProfilesRepository,
  ) {}

  async findCustomerLanguage(userId: string): Promise<string | null> {
    return (await this.customers.findByUserId(userId))?.language ?? null;
  }

  async findEmployeeLanguage(userId: string): Promise<string | null> {
    return (await this.employees.findByUserId(userId))?.language ?? null;
  }
}
