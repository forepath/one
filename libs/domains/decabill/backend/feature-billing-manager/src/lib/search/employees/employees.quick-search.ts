import { type HostQuickSearchSource, ofTenant, personName } from '@forepath/decabill/backend/util-contributor-host';

import { EmployeeProfileEntity } from '../../entities/employee-profile.entity';

export const employeeQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'employee-profiles',
    area: 'admin',
    scopes: ['employee_profile:admin'],
    adminOnly: true,
    scoped: ofTenant(EmployeeProfileEntity, 'profile'),
    select: {
      id: 'profile.id',
      title: `COALESCE(${personName('profile')}, profile.employee_number)`,
      subtitle: 'profile.employee_number',
      number: 'profile.employee_number',
    },
    columns: ['profile.employee_number', 'profile.first_name', 'profile.last_name', 'profile.email'],
    orderBy: 'profile.updated_at',
    index: {
      entityType: 'employee-profiles',
      idColumn: 'profile.id',
      fields: ['employeeNumber', 'firstName', 'lastName', 'email'],
    },
  },
];
