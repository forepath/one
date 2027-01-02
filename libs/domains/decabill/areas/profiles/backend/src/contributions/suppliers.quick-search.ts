import {
  companyOrPerson,
  type HostQuickSearchSource,
  ofTenant,
} from '@forepath/decabill/backend/util-contributor-host';

import { SupplierProfileEntity } from '../entities/supplier-profile.entity';

export const supplierQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'supplier-profiles',
    area: 'admin',
    scopes: ['supplier_profile:admin'],
    scoped: ofTenant(SupplierProfileEntity, 'profile'),
    select: {
      id: 'profile.id',
      title: `COALESCE(${companyOrPerson('profile')}, profile.supplier_number)`,
      subtitle: 'profile.supplier_number',
      number: 'profile.supplier_number',
    },
    columns: ['profile.supplier_number', 'profile.company', 'profile.first_name', 'profile.last_name', 'profile.email'],
    orderBy: 'profile.updated_at',
  },
];
