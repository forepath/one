import {
  CUSTOMER_CURRENCIES,
  CUSTOMER_EMAIL_LANGUAGES,
  CUSTOMER_REFERENCES,
  CUSTOMER_TAX_PROFILES,
  CUSTOMER_VAT_ID_JOBS,
  CUSTOMERS,
  EMPLOYEES,
  REFERENCE_LOOKUP,
  SUPPLIERS,
  TRUST_SCORES,
} from '@decabill/profiles-api';
import { HOST_TABLES } from '@forepath/decabill/backend/util-contributor-host';
import { getMetadataArgsStorage } from 'typeorm';

import profiles from './profiles.area';

describe('the area for customers, suppliers and employees', () => {
  it('offers one interface per subject', () => {
    expect(profiles.key).toBe('profiles');
    expect(profiles.provides?.map(({ token }) => token)).toEqual([
      CUSTOMERS,
      CUSTOMER_CURRENCIES,
      SUPPLIERS,
      EMPLOYEES,
      CUSTOMER_REFERENCES,
      REFERENCE_LOOKUP,
      TRUST_SCORES,
      CUSTOMER_TAX_PROFILES,
      CUSTOMER_VAT_ID_JOBS,
      CUSTOMER_EMAIL_LANGUAGES,
    ]);
  });

  it('keeps its permissions, its job and its tables', () => {
    const tables = getMetadataArgsStorage().tables;

    expect(profiles.scopes).toEqual([
      'customer_profile:read',
      'customer_profile:write',
      'customer_profile:admin',
      'supplier_profile:admin',
      'employee_profile:admin',
      'references:read',
      'references:write',
      'references:admin',
    ]);
    expect(profiles.queueJobs?.map(({ name }) => name)).toEqual(['vat-id-validation']);
    expect(profiles.entities?.map((entity) => tables.find(({ target }) => target === entity)?.name)).toEqual([
      HOST_TABLES.customerProfiles,
      'billing_customer_number_sequences',
      'billing_customer_references',
      'billing_supplier_profiles',
      'billing_supplier_number_sequences',
      'billing_employee_profiles',
      'billing_employee_number_sequences',
    ]);
  });
});
