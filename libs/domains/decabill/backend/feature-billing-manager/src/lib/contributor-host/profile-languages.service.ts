import type { ProfileLanguagesApi } from '@decabill/platform-api';
import { CUSTOMERS, type CustomersApi, EMPLOYEES, type EmployeesApi } from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';

/** Tells the platform which languages people have chosen. */
@Injectable()
export class ProfileLanguagesService implements ProfileLanguagesApi {
  constructor(
    @Inject(CUSTOMERS) private readonly customers: CustomersApi,
    @Inject(EMPLOYEES) private readonly employees: EmployeesApi,
  ) {}

  async findCustomerLanguage(userId: string): Promise<string | null> {
    return (await this.customers.findByUserId(userId))?.language ?? null;
  }

  async findEmployeeLanguage(userId: string): Promise<string | null> {
    return (await this.employees.findByUserId(userId))?.language ?? null;
  }
}
