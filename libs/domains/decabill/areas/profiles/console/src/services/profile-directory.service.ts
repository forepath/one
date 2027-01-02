import { inject, Injectable } from '@angular/core';
import type {
  AdminCustomerProfileListItem,
  AdminEmployeeProfileListItem,
  AdminSupplierProfileListItem,
  ProfileDirectoryApi,
  ProfileListQuery,
  ProfilePage,
} from '@decabill/profiles-api';
import type { Observable } from 'rxjs';

import { AdminCustomerProfilesService } from './admin-customer-profiles.service';
import { AdminEmployeeProfilesService } from './admin-employee-profiles.service';
import { AdminSupplierProfilesService } from './admin-supplier-profiles.service';

@Injectable()
export class ProfileDirectoryService implements ProfileDirectoryApi {
  private readonly customers = inject(AdminCustomerProfilesService);
  private readonly suppliers = inject(AdminSupplierProfilesService);
  private readonly employees = inject(AdminEmployeeProfilesService);

  listCustomers(query: ProfileListQuery): Observable<ProfilePage<AdminCustomerProfileListItem>> {
    return this.customers.list(query);
  }

  listSuppliers(query: ProfileListQuery): Observable<ProfilePage<AdminSupplierProfileListItem>> {
    return this.suppliers.list(query);
  }

  listEmployees(query: ProfileListQuery): Observable<ProfilePage<AdminEmployeeProfileListItem>> {
    return this.employees.list(query);
  }
}
