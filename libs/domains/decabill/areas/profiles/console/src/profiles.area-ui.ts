import { type EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import type { CanActivateFn, Route } from '@angular/router';
import { OWN_CUSTOMER, OWN_EMPLOYEE, PROFILE_DIRECTORY, REFERENCE_REGISTRY } from '@decabill/profiles-api';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import {
  defineDecabillAreaUi,
  navigationUi,
  offeredToken,
  OWN_PROFILE_DIALOG,
  REFERENCE_FIELDS,
  REFERENCE_ORDER_FIELDS,
  REFERENCE_SUMMARY,
  SUPPLIER_SELECT,
} from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { BillingAdminSupplierSelectComponent } from './components/billing-admin-supplier-select/billing-admin-supplier-select.component';
import { CustomerReferencesFieldsComponent } from './components/customer-references-fields/customer-references-fields.component';
import { CustomerReferencesOrderFormComponent } from './components/customer-references-order-form/customer-references-order-form.component';
import { CustomerReferencesSummaryComponent } from './components/customer-references-summary/customer-references-summary.component';
import { OwnProfileDialogComponent } from './components/own-profile-dialog/own-profile-dialog.component';
import { customersNavigation, employeesNavigation, suppliersNavigation } from './labels/profiles-navigation.labels';
import { profilesQuickSearch } from './labels/profiles-quick-search.labels';
import { OwnCustomerService } from './services/own-customer.service';
import { OwnEmployeeService } from './services/own-employee.service';
import { ProfileDirectoryService } from './services/profile-directory.service';
import { ReferenceRegistryService } from './services/reference-registry.service';
import * as customersEffects from './state/admin-customer-profiles/admin-customer-profiles.effects';
import { AdminCustomerProfilesFacade } from './state/admin-customer-profiles/admin-customer-profiles.facade';
import { adminCustomerProfilesReducer } from './state/admin-customer-profiles/admin-customer-profiles.reducer';
import * as employeesEffects from './state/admin-employee-profiles/admin-employee-profiles.effects';
import { AdminEmployeeProfilesFacade } from './state/admin-employee-profiles/admin-employee-profiles.facade';
import { adminEmployeeProfilesReducer } from './state/admin-employee-profiles/admin-employee-profiles.reducer';
import * as suppliersEffects from './state/admin-supplier-profiles/admin-supplier-profiles.effects';
import { AdminSupplierProfilesFacade } from './state/admin-supplier-profiles/admin-supplier-profiles.facade';
import { adminSupplierProfilesReducer } from './state/admin-supplier-profiles/admin-supplier-profiles.reducer';
import * as ownCustomerEffects from './state/customer-profile/customer-profile.effects';
import { customerProfileReducer } from './state/customer-profile/customer-profile.reducer';
import * as ownEmployeeEffects from './state/employee-profile/employee-profile.effects';
import {
  EMPLOYEE_PROFILE_FEATURE_KEY,
  employeeProfileReducer,
} from './state/employee-profile/employee-profile.reducer';

/** Customers, suppliers, employees and the references of customers. */
export default defineDecabillAreaUi({
  key: 'profiles',
  displayName: () => $localize`:@@profiles-name:Profiles`,
  quickSearch: profilesQuickSearch,
  contributes: [
    navigationUi(customersNavigation),
    navigationUi(employeesNavigation),
    navigationUi(suppliersNavigation),
  ],
});

/** What pages of other areas use of the profiles: the own ones, lists to choose from, and fields. */
export function provideProfiles(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideState('customerProfile', customerProfileReducer),
    provideState(EMPLOYEE_PROFILE_FEATURE_KEY, employeeProfileReducer),
    provideEffects({ ...ownCustomerEffects }, { ...ownEmployeeEffects }),
    { provide: offeredToken(OWN_CUSTOMER), useClass: OwnCustomerService },
    { provide: offeredToken(OWN_EMPLOYEE), useClass: OwnEmployeeService },
    { provide: offeredToken(PROFILE_DIRECTORY), useClass: ProfileDirectoryService },
    { provide: offeredToken(REFERENCE_REGISTRY), useClass: ReferenceRegistryService },
    { provide: OWN_PROFILE_DIALOG, useValue: OwnProfileDialogComponent },
    { provide: REFERENCE_FIELDS, useValue: CustomerReferencesFieldsComponent },
    { provide: REFERENCE_ORDER_FIELDS, useValue: CustomerReferencesOrderFormComponent },
    { provide: REFERENCE_SUMMARY, useValue: CustomerReferencesSummaryComponent },
    { provide: SUPPLIER_SELECT, useValue: BillingAdminSupplierSelectComponent },
  ]);
}

/** The pages for staff. The application decides who may open them. */
export function createProfilesRoutes(guards: {
  staff: CanActivateFn[];
  /** The records of employees. */
  fullAdmins: CanActivateFn[];
}): Route[] {
  return [
    {
      path: 'administration/customer-profiles',
      canActivate: guards.staff,
      loadComponent: () =>
        import('./pages/admin-customer-profiles-page/admin-customer-profiles-page.component').then(
          (m) => m.AdminCustomerProfilesPageComponent,
        ),
      title: () => buildPageTitle($localize`:@@featureContainer-adminProfilesPage:Customer profiles`),
      children: [
        { path: ':profileId', pathMatch: 'full', redirectTo: ':profileId/overview' },
        {
          path: ':profileId/:tab',
          loadComponent: () =>
            import('./pages/customer-profile-detail-page/customer-profile-detail-page.component').then(
              (m) => m.CustomerProfileDetailPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@featureContainer-customerProfileDetailPage:Customer profile`),
        },
      ],
      providers: [
        AdminCustomerProfilesFacade,
        provideState('adminCustomerProfiles', adminCustomerProfilesReducer),
        provideEffects({ ...customersEffects }),
      ],
    },
    {
      path: 'administration/employee-profiles',
      canActivate: guards.fullAdmins,
      loadComponent: () =>
        import('./pages/admin-employee-profiles-page/admin-employee-profiles-page.component').then(
          (m) => m.AdminEmployeeProfilesPageComponent,
        ),
      title: () => buildPageTitle($localize`:@@featureContainer-adminEmployeeProfilesPage:Employees`),
      children: [
        { path: ':profileId', pathMatch: 'full', redirectTo: ':profileId/overview' },
        {
          path: ':profileId/:tab',
          loadComponent: () =>
            import('./pages/employee-profile-detail-page/employee-profile-detail-page.component').then(
              (m) => m.EmployeeProfileDetailPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@featureContainer-employeeProfileDetailPage:Employee`),
        },
      ],
      providers: [
        AdminEmployeeProfilesFacade,
        provideState('adminEmployeeProfiles', adminEmployeeProfilesReducer),
        provideEffects({ ...employeesEffects }),
      ],
    },
    {
      path: 'administration/supplier-profiles',
      canActivate: guards.staff,
      loadComponent: () =>
        import('./pages/admin-supplier-profiles-page/admin-supplier-profiles-page.component').then(
          (m) => m.AdminSupplierProfilesPageComponent,
        ),
      title: () => buildPageTitle($localize`:@@featureContainer-adminSupplierProfilesPage:Supplier profiles`),
      children: [
        { path: ':profileId', pathMatch: 'full', redirectTo: ':profileId/overview' },
        {
          path: ':profileId/:tab',
          loadComponent: () =>
            import('./pages/supplier-profile-detail-page/supplier-profile-detail-page.component').then(
              (m) => m.SupplierProfileDetailPageComponent,
            ),
          title: () => buildPageTitle($localize`:@@featureContainer-supplierProfileDetailPage:Supplier profile`),
        },
      ],
      providers: [
        AdminSupplierProfilesFacade,
        provideState('adminSupplierProfiles', adminSupplierProfilesReducer),
        provideEffects({ ...suppliersEffects }),
      ],
    },
  ];
}
