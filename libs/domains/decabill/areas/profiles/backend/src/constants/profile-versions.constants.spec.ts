import { findUnprotectedRoutes } from '@forepath/shared/backend/util-versions';

import { AdminCustomerProfilesController } from '../controllers/admin-customer-profiles.controller';
import { AdminCustomerReferencesController } from '../controllers/admin-customer-references.controller';
import { AdminEmployeeProfilesController } from '../controllers/admin-employee-profiles.controller';
import { AdminSupplierProfilesController } from '../controllers/admin-supplier-profiles.controller';
import { CustomerProfilesController } from '../controllers/customer-profiles.controller';
import { CustomerReferencesController } from '../controllers/customer-references.controller';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { SupplierProfileEntity } from '../entities/supplier-profile.entity';

import {
  CUSTOMER_DATA_VERSION,
  CUSTOMER_PROFILE_VERSION,
  CUSTOMER_REFERENCE_VERSION,
  EMPLOYEE_DATA_VERSION,
  EMPLOYEE_PROFILE_VERSION,
  SUPPLIER_DATA_VERSION,
  SUPPLIER_PROFILE_VERSION,
} from './profile-versions.constants';

describe('versions of profiles', () => {
  const profile = { firstName: 'Ada', customData: { crm: '1' } };
  const calculated = { trustScore: 12, trustLevel: 'red', trustScoreUpdatedAt: new Date(), updatedAt: new Date() };

  it.each([
    ['customer', CUSTOMER_PROFILE_VERSION, CUSTOMER_DATA_VERSION, CustomerProfileEntity],
    ['supplier', SUPPLIER_PROFILE_VERSION, SUPPLIER_DATA_VERSION, SupplierProfileEntity],
    ['employee', EMPLOYEE_PROFILE_VERSION, EMPLOYEE_DATA_VERSION, EmployeeProfileEntity],
  ] as const)('of a %s change with what people edit, the custom data on its own', (_kind, fields, data, Entity) => {
    const versions = (changes: object) => {
      const row = Object.assign(new Entity(), profile, changes) as never;

      return [fields.of(row), data.of(row)];
    };
    const [version, dataVersion] = versions({});

    expect(versions(calculated)).toEqual([version, dataVersion]);
    expect(versions({ city: 'Bonn' })[0]).not.toBe(version);
    expect(versions({ city: 'Bonn' })[1]).toBe(dataVersion);
    expect(versions({ customData: { crm: '2' } })[0]).toBe(version);
    expect(versions({ customData: { crm: '2' } })[1]).not.toBe(dataVersion);
  });

  it('of a customer do not change with the result of a check or the way to pay', () => {
    const version = CUSTOMER_PROFILE_VERSION.of(Object.assign(new CustomerProfileEntity(), profile));
    const later = { vatIdValidationStatus: 'valid', stripeCustomerId: 'cus_1', autoBillingEnabled: true };

    expect(CUSTOMER_PROFILE_VERSION.of(Object.assign(new CustomerProfileEntity(), profile, later))).toBe(version);
  });

  it('of a reference change with its route', () => {
    const reference = (email: string) =>
      Object.assign(new CustomerReferenceEntity(), { value: 'PO-1', notificationRoute: { email, cc: [] } });

    expect(CUSTOMER_REFERENCE_VERSION.of(reference('a@example.com'))).not.toBe(
      CUSTOMER_REFERENCE_VERSION.of(reference('b@example.com')),
    );
  });

  it('are checked by every route that changes an entry, or the route says why not', () => {
    expect(
      findUnprotectedRoutes([
        AdminCustomerProfilesController,
        AdminSupplierProfilesController,
        AdminEmployeeProfilesController,
        CustomerProfilesController,
        AdminCustomerReferencesController,
        CustomerReferencesController,
      ]),
    ).toEqual([]);
  });
});
