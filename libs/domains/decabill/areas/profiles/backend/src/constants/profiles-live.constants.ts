import { PROFILES_LIVE_AREAS } from '@decabill/profiles-api';
import { live, liveEntity } from '@forepath/shared/backend/util-live';

import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { SupplierProfileEntity } from '../entities/supplier-profile.entity';
import { CustomersLiveAccess } from '../guards/customers-live.access';
import { EmployeesLiveAccess } from '../guards/employees-live.access';
import { ReferencesLiveAccess } from '../guards/references-live.access';
import { SuppliersLiveAccess } from '../guards/suppliers-live.access';

/** Reading a list stores a new trust score. A notice for that would make the list load again and again. */
const quietColumns = ['trustScore', 'trustLevel', 'trustScoreUpdatedAt'] as const;

export const CUSTOMERS_LIVE = live(PROFILES_LIVE_AREAS.customers, {
  access: CustomersLiveAccess,
  scope: 'customer_profile:read',
  entities: [liveEntity(CustomerProfileEntity, { quietColumns })],
});

export const SUPPLIERS_LIVE = live(PROFILES_LIVE_AREAS.suppliers, {
  access: SuppliersLiveAccess,
  scope: 'supplier_profile:admin',
  entities: [liveEntity(SupplierProfileEntity, { quietColumns })],
});

export const EMPLOYEES_LIVE = live(PROFILES_LIVE_AREAS.employees, {
  access: EmployeesLiveAccess,
  scope: 'employee_profile:admin',
  entities: [liveEntity(EmployeeProfileEntity, { quietColumns })],
});

export const REFERENCES_LIVE = live(PROFILES_LIVE_AREAS.references, {
  access: ReferencesLiveAccess,
  scope: 'references:read',
  entities: [liveEntity(CustomerReferenceEntity)],
});
