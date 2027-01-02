import { TestBed } from '@angular/core/testing';
import { OWN_CUSTOMER, OWN_EMPLOYEE, PROFILE_DIRECTORY, REFERENCE_REGISTRY } from '@decabill/profiles-api';
import {
  offeredToken,
  OWN_PROFILE_DIALOG,
  REFERENCE_FIELDS,
  SUPPLIER_SELECT,
} from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';

import { BillingAdminSupplierSelectComponent } from './components/billing-admin-supplier-select/billing-admin-supplier-select.component';
import { CustomerReferencesFieldsComponent } from './components/customer-references-fields/customer-references-fields.component';
import { OwnProfileDialogComponent } from './components/own-profile-dialog/own-profile-dialog.component';
import profiles, { createProfilesRoutes, provideProfiles } from './profiles.area-ui';
import { AdminCustomerProfilesService } from './services/admin-customer-profiles.service';
import { AdminEmployeeProfilesService } from './services/admin-employee-profiles.service';
import { AdminSupplierProfilesService } from './services/admin-supplier-profiles.service';
import { CustomerProfileService } from './services/customer-profile.service';
import { CustomerReferencesService } from './services/customer-references.service';
import { OwnCustomerService } from './services/own-customer.service';
import { OwnEmployeeService } from './services/own-employee.service';
import { ProfileDirectoryService } from './services/profile-directory.service';
import { ReferenceRegistryService } from './services/reference-registry.service';

describe('profiles', () => {
  it('has the key of its backend part', () => {
    expect(profiles).toMatchObject({ key: 'profiles' });
  });

  it('opens its pages only for the people the application names', () => {
    const staff = [() => true];
    const fullAdmins = [() => false];
    const routes = createProfilesRoutes({ staff, fullAdmins });

    expect(routes.map(({ path, canActivate }) => [path, canActivate])).toEqual([
      ['administration/customer-profiles', staff],
      ['administration/employee-profiles', fullAdmins],
      ['administration/supplier-profiles', staff],
    ]);
  });

  it('offers profiles and fields to other areas', () => {
    TestBed.configureTestingModule({
      providers: [
        provideStore(),
        provideEffects(),
        ...[
          AdminCustomerProfilesService,
          AdminEmployeeProfilesService,
          AdminSupplierProfilesService,
          CustomerProfileService,
          CustomerReferencesService,
        ].map((service) => ({ provide: service, useValue: {} })),
        provideProfiles(),
      ],
    });

    expect(TestBed.inject(offeredToken(OWN_CUSTOMER))).toBeInstanceOf(OwnCustomerService);
    expect(TestBed.inject(offeredToken(OWN_EMPLOYEE))).toBeInstanceOf(OwnEmployeeService);
    expect(TestBed.inject(offeredToken(PROFILE_DIRECTORY))).toBeInstanceOf(ProfileDirectoryService);
    expect(TestBed.inject(offeredToken(REFERENCE_REGISTRY))).toBeInstanceOf(ReferenceRegistryService);
    expect(TestBed.inject(OWN_PROFILE_DIALOG)).toBe(OwnProfileDialogComponent);
    expect(TestBed.inject(REFERENCE_FIELDS)).toBe(CustomerReferencesFieldsComponent);
    expect(TestBed.inject(SUPPLIER_SELECT)).toBe(BillingAdminSupplierSelectComponent);
  });
});
