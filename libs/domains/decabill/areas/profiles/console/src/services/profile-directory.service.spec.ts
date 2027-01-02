import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AdminCustomerProfilesService } from './admin-customer-profiles.service';
import { AdminEmployeeProfilesService } from './admin-employee-profiles.service';
import { AdminSupplierProfilesService } from './admin-supplier-profiles.service';
import { ProfileDirectoryService } from './profile-directory.service';

describe('ProfileDirectoryService', () => {
  it('asks the service of each kind of profile', () => {
    const [customers, suppliers, employees] = ['customers', 'suppliers', 'employees'].map((kind) => ({
      list: jest.fn(() => of(kind)),
    }));

    TestBed.configureTestingModule({
      providers: [
        ProfileDirectoryService,
        { provide: AdminCustomerProfilesService, useValue: customers },
        { provide: AdminSupplierProfilesService, useValue: suppliers },
        { provide: AdminEmployeeProfilesService, useValue: employees },
      ],
    });

    const directory = TestBed.inject(ProfileDirectoryService);
    const found: unknown[] = [];

    directory.listCustomers({ search: 'a' }).subscribe((page) => found.push(page));
    directory.listSuppliers({ search: 'b' }).subscribe((page) => found.push(page));
    directory.listEmployees({ search: 'c' }).subscribe((page) => found.push(page));

    expect(found).toEqual(['customers', 'suppliers', 'employees']);
    expect(customers.list).toHaveBeenCalledWith({ search: 'a' });
    expect(suppliers.list).toHaveBeenCalledWith({ search: 'b' });
    expect(employees.list).toHaveBeenCalledWith({ search: 'c' });
  });
});
